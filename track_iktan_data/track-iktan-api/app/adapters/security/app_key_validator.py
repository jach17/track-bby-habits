import hmac
from collections.abc import Iterable


class EnvAppKeyValidator:
    """Valida el header X-App-Key contra las llaves configuradas (comparación en tiempo constante)."""

    def __init__(self, keys: Iterable[str]) -> None:
        self._keys = tuple(k.encode() for k in keys if k)

    def is_valid(self, key: str | None) -> bool:
        if not key:
            return False
        candidate = key.encode()
        return any(hmac.compare_digest(candidate, k) for k in self._keys)
