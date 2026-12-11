from app.domain.auth import AccessToken
from app.domain.errors import EmailAlreadyRegistered, InvalidCredentials, InvalidToken, WeakPassword
from app.domain.user import MIN_PASSWORD_LENGTH, User, normalize_email
from app.ports.security import PasswordHasher, TokenService
from app.ports.users import UserRepository


class RegisterUser:
    def __init__(self, users: UserRepository, hasher: PasswordHasher) -> None:
        self._users = users
        self._hasher = hasher

    async def execute(self, email: str, password: str) -> User:
        email = normalize_email(email)
        if len(password) < MIN_PASSWORD_LENGTH:
            raise WeakPassword()
        if await self._users.get_by_email(email) is not None:
            raise EmailAlreadyRegistered()
        return await self._users.add(email, await self._hasher.hash(password))


class LoginUser:
    def __init__(self, users: UserRepository, hasher: PasswordHasher, tokens: TokenService) -> None:
        self._users = users
        self._hasher = hasher
        self._tokens = tokens

    async def execute(self, email: str, password: str) -> AccessToken:
        user = await self._users.get_by_email(normalize_email(email))
        # Se verifica aunque el usuario no exista para que ambos fallos tarden lo mismo.
        valid = await self._hasher.verify(password, user.password_hash if user else None)
        if user is None or not valid:
            raise InvalidCredentials()
        return self._tokens.issue(user)


class GetCurrentUser:
    def __init__(self, users: UserRepository, tokens: TokenService) -> None:
        self._users = users
        self._tokens = tokens

    async def execute(self, token: str) -> User:
        claims = self._tokens.verify(token)
        user = await self._users.get_by_id(claims.user_id)
        if user is None:  # usuario borrado después de emitir el token
            raise InvalidToken()
        return user
