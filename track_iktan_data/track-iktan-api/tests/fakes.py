from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from app.domain.auth import AccessToken, TokenClaims
from app.domain.errors import EmailAlreadyRegistered, InvalidToken
from app.domain.spaces import Invite, Member
from app.domain.sync import ActivityType, AppliedChange, ApplyResult, Changes, Reminder, SyncBatch, SyncRecord
from app.domain.user import User


@dataclass
class InMemoryUserRepository:
    items: dict[UUID, User] = field(default_factory=dict)

    async def get_by_id(self, user_id: UUID) -> User | None:
        return self.items.get(user_id)

    async def get_by_email(self, email: str) -> User | None:
        return next((u for u in self.items.values() if u.email == email), None)

    async def add(self, email: str, password_hash: str) -> User:
        if await self.get_by_email(email):
            raise EmailAlreadyRegistered()
        uid = uuid4()
        user = User(
            id=uid, email=email, password_hash=password_hash, created_at=datetime.now(UTC), space_id=uid
        )
        self.items[user.id] = user
        return user


@dataclass
class InMemorySpaceRepository:
    """Comparte los usuarios con InMemoryUserRepository (el espacio activo vive en User.space_id)."""

    users: InMemoryUserRepository
    invites: dict[str, Invite] = field(default_factory=dict)

    async def members(self, space_id: UUID) -> list[Member]:
        found = [
            Member(user_id=u.id, email=u.email) for u in self.users.items.values() if u.space_id == space_id
        ]
        return sorted(found, key=lambda m: m.email)

    async def add_invite(self, invite: Invite) -> None:
        if invite.code in self.invites:
            raise KeyError(invite.code)
        self.invites[invite.code] = invite

    async def get_invite(self, code: str) -> Invite | None:
        return self.invites.get(code)

    async def join(self, user_id: UUID, code: str, space_id: UUID, at: datetime) -> bool:
        invite = self.invites[code]
        if invite.used_by is not None:
            return False
        self.invites[code] = replace(invite, used_by=user_id)
        await self.set_space(user_id, space_id)
        return True

    async def set_space(self, user_id: UUID, space_id: UUID) -> None:
        self.users.items[user_id] = replace(self.users.items[user_id], space_id=space_id)


@dataclass
class InMemoryDeviceTokenRepository:
    users: InMemoryUserRepository
    tokens: dict[str, UUID] = field(default_factory=dict)

    async def upsert(self, token: str, user_id: UUID, platform: str, at: datetime) -> None:
        self.tokens[token] = user_id

    async def delete(self, tokens: list[str]) -> None:
        for t in tokens:
            self.tokens.pop(t, None)

    async def tokens_for_space(self, space_id: UUID) -> list[str]:
        return [t for t, uid in self.tokens.items() if self.users.items[uid].space_id == space_id]


@dataclass
class FakeMessenger:
    invalid: set[str] = field(default_factory=set)
    sent: list[list[str]] = field(default_factory=list)
    messages: list[tuple[list[str], dict[str, str]]] = field(default_factory=list)

    async def send(self, tokens: list[str], data: dict[str, str]) -> list[str]:
        self.sent.append(tokens)
        self.messages.append((tokens, data))
        return [t for t in tokens if t in self.invalid]


@dataclass
class RecordingNotifier:
    """Sustituye a SpaceNotifier en los tests HTTP: registra a qué espacio se avisó."""

    calls: list[tuple[UUID, str | None]] = field(default_factory=list)
    changes: list[tuple] = field(default_factory=list)

    async def notify(
        self, space_id: UUID, exclude_token: str | None, changes: tuple = (), actor_email: str = ""
    ) -> None:
        self.calls.append((space_id, exclude_token))
        self.changes.append((changes, actor_email))


class FakePasswordHasher:
    """Hash reversible y rápido; registra si se llamó a verify sin hash (protección de timing)."""

    def __init__(self) -> None:
        self.verified_without_hash = 0

    async def hash(self, password: str) -> str:
        return f"hashed:{password}"

    async def verify(self, password: str, password_hash: str | None) -> bool:
        if password_hash is None:
            self.verified_without_hash += 1
            return False
        return password_hash == f"hashed:{password}"


class FakeTokenService:
    def issue(self, user: User) -> AccessToken:
        return AccessToken(token=f"token:{user.id}", expires_in=3600)

    def verify(self, token: str) -> TokenClaims:
        if not token.startswith("token:"):
            raise InvalidToken()
        return TokenClaims(user_id=UUID(token.removeprefix("token:")), email="")


@dataclass
class FixedClock:
    current: datetime = field(default_factory=lambda: datetime(2026, 12, 1, 12, 0, tzinfo=UTC))

    def now(self) -> datetime:
        return self.current


@dataclass
class InMemorySyncStore:
    """Misma semántica que SqlSyncStore: última-escritura-gana estricta, revisión por espacio y reporte de
    la versión previa de registros y recordatorios aplicados."""

    revisions: dict[UUID, int] = field(default_factory=dict)
    rows: dict[tuple[str, UUID, str], tuple[SyncRecord, int]] = field(default_factory=dict)
    applied_batches: list[SyncBatch] = field(default_factory=list)
    due_notified: dict[tuple[UUID, str], datetime] = field(default_factory=dict)

    async def apply(self, space_id: UUID, batch: SyncBatch) -> ApplyResult:
        self.applied_batches.append(batch)
        current = self.revisions.get(space_id, 0)
        revision = current + 1
        writes = []
        for kind, items in (("t", batch.activity_types), ("e", batch.entries), ("r", batch.reminders)):
            for item in items:
                key = (kind, space_id, item.id)
                existing = self.rows.get(key)
                if existing is None or existing[0].updated_at < item.updated_at:
                    writes.append((key, item, existing[0] if existing else None))
        if not writes:
            return ApplyResult(revision=current, applied=0)
        for key, item, _ in writes:
            self.rows[key] = (item, revision)
        self.revisions[space_id] = revision
        changes = tuple(AppliedChange(before=b, after=i) for (k, _, _), i, b in writes if k in ("e", "r"))
        return ApplyResult(revision=revision, applied=len(writes), changes=changes)

    async def claim_due_reminders(self, now: datetime) -> list[tuple[UUID, Reminder]]:
        claimed = []
        for (kind, space_id, rid), (rec, _) in self.rows.items():
            if kind != "r" or rec.deleted or self.due_notified.get((space_id, rid)) == rec.anchor:
                continue
            if rec.anchor + timedelta(minutes=rec.interval_minutes) <= now:
                self.due_notified[(space_id, rid)] = rec.anchor
                claimed.append((space_id, rec))
        return claimed

    async def types_by_id(self, space_id: UUID, ids: list[str]) -> dict[str, ActivityType]:
        return {
            rid: rec
            for (kind, sid, rid), (rec, _) in self.rows.items()
            if kind == "t" and sid == space_id and rid in ids
        }

    async def changes_since(self, space_id: UUID, since: int, include_deleted: bool) -> Changes:
        def pick(kind: str) -> tuple:
            return tuple(
                rec
                for (k, uid, _), (rec, rev) in sorted(self.rows.items(), key=lambda kv: kv[1][1])
                if k == kind and uid == space_id and rev > since and (include_deleted or not rec.deleted)
            )

        return Changes(
            revision=self.revisions.get(space_id, 0),
            activity_types=pick("t"),
            entries=pick("e"),
            reminders=pick("r"),
        )
