import pytest

from app.application.auth import GetCurrentUser, LoginUser, RegisterUser
from app.domain.errors import EmailAlreadyRegistered, InvalidCredentials, InvalidToken, WeakPassword
from tests.fakes import FakePasswordHasher, FakeTokenService, InMemoryUserRepository


@pytest.fixture
def repo() -> InMemoryUserRepository:
    return InMemoryUserRepository()


@pytest.fixture
def hasher() -> FakePasswordHasher:
    return FakePasswordHasher()


class TestRegisterUser:
    async def test_creates_user_with_normalized_email(self, repo, hasher):
        user = await RegisterUser(repo, hasher).execute("  Ana@Example.COM ", "secreto123")

        assert user.email == "ana@example.com"
        assert await repo.get_by_email("ana@example.com") == user

    async def test_never_stores_plain_password(self, repo, hasher):
        user = await RegisterUser(repo, hasher).execute("ana@example.com", "secreto123")

        assert user.password_hash != "secreto123"
        assert await hasher.verify("secreto123", user.password_hash)

    async def test_rejects_duplicate_email_case_insensitive(self, repo, hasher):
        uc = RegisterUser(repo, hasher)
        await uc.execute("ana@example.com", "secreto123")

        with pytest.raises(EmailAlreadyRegistered):
            await uc.execute("ANA@example.com", "otra-clave-1")

    async def test_rejects_short_password(self, repo, hasher):
        with pytest.raises(WeakPassword):
            await RegisterUser(repo, hasher).execute("ana@example.com", "1234567")
        assert repo.items == {}


class TestLoginUser:
    @pytest.fixture
    async def registered(self, repo, hasher):
        return await RegisterUser(repo, hasher).execute("ana@example.com", "secreto123")

    async def test_returns_token_for_valid_credentials(self, repo, hasher, registered):
        token = await LoginUser(repo, hasher, FakeTokenService()).execute("ana@example.com", "secreto123")

        assert token.token == f"token:{registered.id}"
        assert token.expires_in > 0

    async def test_email_is_normalized_on_login(self, repo, hasher, registered):
        token = await LoginUser(repo, hasher, FakeTokenService()).execute(" ANA@example.com", "secreto123")
        assert token.token == f"token:{registered.id}"

    async def test_wrong_password_fails(self, repo, hasher, registered):
        with pytest.raises(InvalidCredentials):
            await LoginUser(repo, hasher, FakeTokenService()).execute("ana@example.com", "incorrecta")

    async def test_unknown_email_fails_with_same_error_and_still_hashes(self, repo, hasher):
        with pytest.raises(InvalidCredentials) as exc:
            await LoginUser(repo, hasher, FakeTokenService()).execute("nadie@example.com", "secreto123")

        assert exc.value.message == InvalidCredentials.message
        assert hasher.verified_without_hash == 1


class TestGetCurrentUser:
    async def test_resolves_user_from_token(self, repo, hasher):
        user = await RegisterUser(repo, hasher).execute("ana@example.com", "secreto123")
        tokens = FakeTokenService()

        assert await GetCurrentUser(repo, tokens).execute(tokens.issue(user).token) == user

    async def test_invalid_token_fails(self, repo):
        with pytest.raises(InvalidToken):
            await GetCurrentUser(repo, FakeTokenService()).execute("basura")

    async def test_token_of_deleted_user_fails(self, repo, hasher):
        user = await RegisterUser(repo, hasher).execute("ana@example.com", "secreto123")
        tokens = FakeTokenService()
        token = tokens.issue(user).token
        repo.items.clear()

        with pytest.raises(InvalidToken):
            await GetCurrentUser(repo, tokens).execute(token)
