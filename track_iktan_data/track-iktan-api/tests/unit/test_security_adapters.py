import pytest

from app.adapters.security.app_key_validator import EnvAppKeyValidator
from app.adapters.security.password_hasher import Argon2PasswordHasher


@pytest.fixture(scope="module")
def hasher() -> Argon2PasswordHasher:
    return Argon2PasswordHasher()


class TestArgon2PasswordHasher:
    async def test_hash_is_argon2_and_not_plain(self, hasher):
        h = await hasher.hash("secreto123")
        assert h.startswith("$argon2id$")
        assert "secreto123" not in h

    async def test_verify_accepts_correct_password(self, hasher):
        assert await hasher.verify("secreto123", await hasher.hash("secreto123"))

    async def test_verify_rejects_wrong_password(self, hasher):
        assert not await hasher.verify("otra", await hasher.hash("secreto123"))

    async def test_verify_without_hash_is_false(self, hasher):
        assert not await hasher.verify("timing-equalizer-not-a-real-password", None)

    async def test_verify_with_malformed_hash_is_false(self, hasher):
        assert not await hasher.verify("secreto123", "no-es-un-hash")


class TestEnvAppKeyValidator:
    def test_accepts_any_configured_key(self):
        v = EnvAppKeyValidator(["k1", "k2"])
        assert v.is_valid("k1")
        assert v.is_valid("k2")

    @pytest.mark.parametrize("key", [None, "", "k3", "K1", "k1 "])
    def test_rejects_missing_or_unknown_key(self, key):
        assert not EnvAppKeyValidator(["k1", "k2"]).is_valid(key)

    def test_no_configured_keys_rejects_everything(self):
        assert not EnvAppKeyValidator(["", ""]).is_valid("")
