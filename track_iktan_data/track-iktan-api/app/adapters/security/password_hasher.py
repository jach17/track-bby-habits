import asyncio

from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError


class Argon2PasswordHasher:
    """Argon2id vía pwdlib. El hash es CPU-bound: se ejecuta en un hilo para no bloquear el event loop."""

    def __init__(self) -> None:
        self._ph = PasswordHash.recommended()
        self._dummy_hash = self._ph.hash("timing-equalizer-not-a-real-password")

    async def hash(self, password: str) -> str:
        return await asyncio.to_thread(self._ph.hash, password)

    async def verify(self, password: str, password_hash: str | None) -> bool:
        target = password_hash if password_hash is not None else self._dummy_hash
        try:
            ok = await asyncio.to_thread(self._ph.verify, password, target)
        except UnknownHashError:
            return False
        return ok and password_hash is not None
