from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt

from app.domain.auth import AccessToken, TokenClaims
from app.domain.errors import InvalidToken
from app.domain.user import User

_ALGORITHM = "HS256"


def _utcnow() -> datetime:
    return datetime.now(UTC)


class JwtTokenService:
    """JWT HS256 firmado por la API: `sub` es el id del usuario."""

    def __init__(
        self,
        secret: str,
        issuer: str,
        expires_minutes: int,
        clock: Callable[[], datetime] = _utcnow,
    ) -> None:
        self._secret = secret
        self._issuer = issuer
        self._ttl = timedelta(minutes=expires_minutes)
        self._clock = clock

    def issue(self, user: User) -> AccessToken:
        now = self._clock()
        payload = {
            "sub": str(user.id),
            "email": user.email,
            "iss": self._issuer,
            "iat": now,
            "exp": now + self._ttl,
        }
        token = jwt.encode(payload, self._secret, algorithm=_ALGORITHM)
        return AccessToken(token=token, expires_in=int(self._ttl.total_seconds()))

    def verify(self, token: str) -> TokenClaims:
        try:
            payload = jwt.decode(
                token,
                self._secret,
                algorithms=[_ALGORITHM],
                issuer=self._issuer,
                options={"require": ["sub", "iss", "iat", "exp"]},
            )
            return TokenClaims(user_id=UUID(payload["sub"]), email=str(payload.get("email", "")))
        except (jwt.PyJWTError, ValueError, TypeError) as exc:
            raise InvalidToken() from exc
