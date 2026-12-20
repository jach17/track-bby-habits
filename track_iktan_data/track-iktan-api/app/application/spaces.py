from uuid import UUID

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
from app.domain.user import User
from app.ports.clock import Clock
from app.ports.spaces import DeviceTokenRepository, PushMessenger, SpaceRepository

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
    """Avisa a los dispositivos del espacio que hay cambios, salvo al que los subió."""

    def __init__(self, devices: DeviceTokenRepository, messenger: PushMessenger) -> None:
        self._devices = devices
        self._messenger = messenger

    async def execute(self, space_id: UUID, exclude_token: str | None = None) -> int:
        tokens = [t for t in await self._devices.tokens_for_space(space_id) if t != exclude_token]
        if not tokens:
            return 0
        invalid = await self._messenger.send_sync(tokens)
        if invalid:
            await self._devices.delete(invalid)
        return len(tokens) - len(invalid)
