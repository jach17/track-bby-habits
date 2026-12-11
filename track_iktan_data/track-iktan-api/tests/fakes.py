from dataclasses import dataclass, field
from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.domain.auth import AccessToken, TokenClaims
from app.domain.errors import EmailAlreadyRegistered, InvalidToken
from app.domain.sync import ApplyResult, Changes, SyncBatch, SyncRecord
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
        user = User(id=uuid4(), email=email, password_hash=password_hash, created_at=datetime.now(UTC))
        self.items[user.id] = user
        return user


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
    """Misma semántica que SqlSyncStore: última-escritura-gana estricta y revisión por usuario."""

    revisions: dict[UUID, int] = field(default_factory=dict)
    rows: dict[tuple[str, UUID, str], tuple[SyncRecord, int]] = field(default_factory=dict)
    applied_batches: list[SyncBatch] = field(default_factory=list)

    async def apply(self, user_id: UUID, batch: SyncBatch) -> ApplyResult:
        self.applied_batches.append(batch)
        current = self.revisions.get(user_id, 0)
        revision = current + 1
        writes = []
        for kind, items in (("t", batch.activity_types), ("e", batch.entries), ("r", batch.reminders)):
            for item in items:
                key = (kind, user_id, item.id)
                existing = self.rows.get(key)
                if existing is None or existing[0].updated_at < item.updated_at:
                    writes.append((key, item))
        if not writes:
            return ApplyResult(revision=current, applied=0)
        for key, item in writes:
            self.rows[key] = (item, revision)
        self.revisions[user_id] = revision
        return ApplyResult(revision=revision, applied=len(writes))

    async def changes_since(self, user_id: UUID, since: int, include_deleted: bool) -> Changes:
        def pick(kind: str) -> tuple:
            return tuple(
                rec
                for (k, uid, _), (rec, rev) in sorted(self.rows.items(), key=lambda kv: kv[1][1])
                if k == kind and uid == user_id and rev > since and (include_deleted or not rec.deleted)
            )

        return Changes(
            revision=self.revisions.get(user_id, 0),
            activity_types=pick("t"),
            entries=pick("e"),
            reminders=pick("r"),
        )
