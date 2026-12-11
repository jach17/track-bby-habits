"""Cableado puerto -> adaptador por petición. Los tests sustituyen estas funciones con
`app.dependency_overrides`."""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.postgres.user_repository import SqlUserRepository
from app.application.auth import GetCurrentUser, LoginUser, RegisterUser
from app.domain.user import User
from app.ports.security import AppKeyValidator, PasswordHasher, TokenService
from app.ports.users import UserRepository


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    async with request.app.state.sessionmaker() as session:
        yield session


def get_user_repository(session: Annotated[AsyncSession, Depends(get_session)]) -> UserRepository:
    return SqlUserRepository(session)


def get_password_hasher(request: Request) -> PasswordHasher:
    return request.app.state.password_hasher


def get_token_service(request: Request) -> TokenService:
    return request.app.state.token_service


def get_app_key_validator(request: Request) -> AppKeyValidator:
    return request.app.state.app_key_validator


async def require_app_key(
    validator: Annotated[AppKeyValidator, Depends(get_app_key_validator)],
    x_app_key: Annotated[str | None, Header()] = None,
) -> None:
    if not validator.is_valid(x_app_key):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Aplicación no autorizada.")


def get_register_user(
    users: Annotated[UserRepository, Depends(get_user_repository)],
    hasher: Annotated[PasswordHasher, Depends(get_password_hasher)],
) -> RegisterUser:
    return RegisterUser(users, hasher)


def get_login_user(
    users: Annotated[UserRepository, Depends(get_user_repository)],
    hasher: Annotated[PasswordHasher, Depends(get_password_hasher)],
    tokens: Annotated[TokenService, Depends(get_token_service)],
) -> LoginUser:
    return LoginUser(users, hasher, tokens)


_bearer = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    users: Annotated[UserRepository, Depends(get_user_repository)],
    tokens: Annotated[TokenService, Depends(get_token_service)],
) -> User:
    if credentials is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            detail="Falta el token de acceso.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return await GetCurrentUser(users, tokens).execute(credentials.credentials)


CurrentUser = Annotated[User, Depends(get_current_user)]
