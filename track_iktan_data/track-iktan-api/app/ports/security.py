from typing import Protocol

from app.domain.auth import AccessToken, TokenClaims
from app.domain.user import User


class PasswordHasher(Protocol):
    async def hash(self, password: str) -> str: ...

    async def verify(self, password: str, password_hash: str | None) -> bool:
        """Con `password_hash=None` hace el mismo trabajo y devuelve False (evita filtrar
        por tiempo de respuesta qué correos existen)."""
        ...


class TokenService(Protocol):
    def issue(self, user: User) -> AccessToken: ...

    def verify(self, token: str) -> TokenClaims:
        """Lanza InvalidToken si la firma, la expiración o el emisor no son válidos."""
        ...


class AppKeyValidator(Protocol):
    def is_valid(self, key: str | None) -> bool: ...
