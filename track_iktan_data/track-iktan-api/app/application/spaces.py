from collections.abc import Iterable
from datetime import datetime, timedelta
from uuid import UUID

from app.domain.notifications import (
    DUE_GRACE,
    EntryLogged,
    ReminderDone,
    actor_name,
    detect_events,
    entry_messages,
    reminder_done_message,
    reminder_due_message,
)
from app.domain.spaces import (
    INVITE_TTL,
    AlreadyInSpace,
    InvalidInvite,
    Invite,
    MemberNotFound,
    NotInSharedSpace,
    NotOwner,
    OwnerCannotLeave,
    SpaceView,
    new_invite_code,
    normalize_invite_code,
)
from app.domain.sync import AppliedChange
from app.domain.user import User
from app.ports.clock import Clock
from app.ports.spaces import DeviceTokenRepository, PushMessenger, SpaceRepository
from app.ports.sync import SyncStore

_CODE_ATTEMPTS = 5


async def _view(spaces: SpaceRepository, space_id: UUID) -> SpaceView:
    members = await spaces.members(space_id)
    # El dueño es el usuario cuyo espacio personal es este (mismo id).
    return SpaceView(id=space_id, owner_id=space_id, is_shared=len(members) > 1, members=tuple(members))


class GetCurrentSpace:
    def __init__(self, spaces: SpaceRepository) -> None:
        self._spaces = spaces

    async def execute(self, user: User) -> SpaceView:
        return await _view(self._spaces, user.space_id)


class CreateInvite:
    """Cualquier miembro puede invitar al espacio en el que está."""

    def __init__(self, spaces: SpaceRepository, clock: Clock) -> None:
        self._spaces = spaces
        self._clock = clock

    async def execute(self, user: User) -> Invite:
        expires_at = self._clock.now() + INVITE_TTL
        for _ in range(_CODE_ATTEMPTS):
            invite = Invite(
                code=new_invite_code(), space_id=user.space_id, created_by=user.id, expires_at=expires_at
            )
            try:
                await self._spaces.add_invite(invite)
                return invite
            except KeyError:  # colisión de código: improbable, se intenta con otro
                continue
        raise RuntimeError("No se pudo generar un código de invitación único")


class JoinSpace:
    """Mueve al usuario al espacio del código. Sus datos personales se quedan en su espacio personal."""

    def __init__(self, spaces: SpaceRepository, clock: Clock) -> None:
        self._spaces = spaces
        self._clock = clock

    async def execute(self, user: User, code: str) -> SpaceView:
        now = self._clock.now()
        invite = await self._spaces.get_invite(normalize_invite_code(code))
        if invite is None or invite.used_by is not None or invite.expires_at <= now:
            raise InvalidInvite()
        if invite.space_id == user.space_id:
            raise AlreadyInSpace()
        if not await self._spaces.join(user.id, invite.code, invite.space_id, now):
            raise InvalidInvite()  # otra cuenta lo usó en ese mismo instante
        return await _view(self._spaces, invite.space_id)


class LeaveSpace:
    """Vuelve al espacio personal (con los datos que tenía antes de unirse)."""

    def __init__(self, spaces: SpaceRepository) -> None:
        self._spaces = spaces

    async def execute(self, user: User) -> SpaceView:
        if user.space_id == user.id:
            others = [m for m in await self._spaces.members(user.id) if m.user_id != user.id]
            raise OwnerCannotLeave() if others else NotInSharedSpace()
        await self._spaces.set_space(user.id, user.id)
        return await _view(self._spaces, user.id)


class RemoveMember:
    """El dueño saca a un miembro; este vuelve a su espacio personal."""

    def __init__(self, spaces: SpaceRepository) -> None:
        self._spaces = spaces

    async def execute(self, user: User, member_id: UUID) -> SpaceView:
        if user.space_id != user.id:
            raise NotOwner()
        members = await self._spaces.members(user.id)
        if member_id == user.id or all(m.user_id != member_id for m in members):
            raise MemberNotFound()
        await self._spaces.set_space(member_id, member_id)
        return await _view(self._spaces, user.id)


# ---- dispositivos y avisos push ----


class RegisterDevice:
    def __init__(self, devices: DeviceTokenRepository, clock: Clock) -> None:
        self._devices = devices
        self._clock = clock

    async def execute(self, user: User, token: str, platform: str) -> None:
        await self._devices.upsert(token, user.id, platform, self._clock.now())


class UnregisterDevice:
    def __init__(self, devices: DeviceTokenRepository) -> None:
        self._devices = devices

    async def execute(self, token: str) -> None:
        await self._devices.delete([token])


class NotifySpaceChanged:
    """Envía mensajes push a los dispositivos del espacio, salvo al que originó el cambio.
    Sin mensajes visibles manda un aviso silencioso de "hay cambios" para que sincronicen."""

    def __init__(self, devices: DeviceTokenRepository, messenger: PushMessenger) -> None:
        self._devices = devices
        self._messenger = messenger

    async def execute(
        self, space_id: UUID, exclude_token: str | None = None, messages: list[dict[str, str]] | None = None
    ) -> int:
        tokens = [t for t in await self._devices.tokens_for_space(space_id) if t != exclude_token]
        if not tokens:
            return 0
        invalid: set[str] = set()
        for message in messages or [{"type": "sync"}]:
            invalid.update(await self._messenger.send([t for t in tokens if t not in invalid], message))
        if invalid:
            await self._devices.delete(sorted(invalid))
        return len(tokens) - len(invalid)


class BuildChangeNotifications:
    """Mensajes visibles para lo que otro miembro acaba de hacer (registrar actividad, marcar "Hecho")."""

    def __init__(self, store: SyncStore) -> None:
        self._store = store

    async def execute(
        self, space_id: UUID, changes: Iterable[AppliedChange], actor_email: str, now: datetime
    ) -> list[dict[str, str]]:
        events = detect_events(changes, now)
        if not events:
            return []
        actor = actor_name(actor_email)
        entries = [e for e in events if isinstance(e, EntryLogged)]
        types = await self._store.types_by_id(space_id, sorted({e.entry.type_id for e in entries}))
        messages = entry_messages(entries, types, actor) if entries else []
        messages += [reminder_done_message(e, actor) for e in events if isinstance(e, ReminderDone)]
        return messages


class NotifyDueReminders:
    """Avisa a todos los miembros cuando un recordatorio llega a su hora. Cada vencimiento se reclama una
    sola vez; los que el servidor detecta muy tarde (p. ej. tras estar caído) se reclaman sin avisar."""

    def __init__(
        self, store: SyncStore, devices: DeviceTokenRepository, messenger: PushMessenger, clock: Clock
    ):
        self._store = store
        self._devices = devices
        self._messenger = messenger
        self._clock = clock

    async def execute(self) -> int:
        now = self._clock.now()
        notified = 0
        for space_id, reminder in await self._store.claim_due_reminders(now):
            due_at = reminder.anchor + timedelta(minutes=reminder.interval_minutes)
            if now - due_at > DUE_GRACE:
                continue
            notify = NotifySpaceChanged(self._devices, self._messenger)
            notified += await notify.execute(space_id, messages=[reminder_due_message(reminder)])
        return notified
