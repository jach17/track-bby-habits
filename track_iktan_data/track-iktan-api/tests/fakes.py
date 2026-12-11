from dataclasses import dataclass, field
from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.domain.auth import AccessToken, TokenClaims
from app.domain.errors import EmailAlreadyRegistered, InvalidToken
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
