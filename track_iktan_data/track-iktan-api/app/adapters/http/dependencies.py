"""Cableado puerto -> adaptador por petición. Los tests sustituyen estas funciones con
`app.dependency_overrides`."""

import logging
from collections.abc import AsyncIterator
from typing import Annotated
from uuid import UUID

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.postgres.space_repository import SqlDeviceTokenRepository, SqlSpaceRepository
from app.adapters.postgres.sync_store import SqlSyncStore
from app.adapters.postgres.user_repository import SqlUserRepository
from app.application.auth import GetCurrentUser, LoginUser, RegisterUser
from app.application.spaces import (
    BuildChangeNotifications,
    CreateInvite,
    GetCurrentSpace,
    JoinSpace,
    LeaveSpace,
    NotifySpaceChanged,
    RegisterDevice,
    RemoveMember,
    UnregisterDevice,
)
from app.application.sync import PullChanges, PushChanges
from app.domain.sync import AppliedChange
from app.domain.user import User
from app.logging_config import kv, request_id_var
from app.ports.clock import Clock
from app.ports.security import AppKeyValidator, PasswordHasher, TokenService
from app.ports.spaces import DeviceTokenRepository, SpaceRepository
from app.ports.sync import SyncStore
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
    request: Request,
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
    user = await GetCurrentUser(users, tokens).execute(credentials.credentials)
    # Para la línea de log de la petición (RequestLoggingMiddleware lee scope["state"]).
    request.state.user_id = user.id
    request.state.space_id = user.space_id
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


# ---- sincronización ----


def get_clock(request: Request) -> Clock:
    return request.app.state.clock


def get_sync_store(session: Annotated[AsyncSession, Depends(get_session)]) -> SyncStore:
    return SqlSyncStore(session)


def get_push_changes(
    store: Annotated[SyncStore, Depends(get_sync_store)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> PushChanges:
    return PushChanges(store, clock)


def get_pull_changes(store: Annotated[SyncStore, Depends(get_sync_store)]) -> PullChanges:
    return PullChanges(store)


# ---- espacios compartidos y dispositivos ----


def get_space_repository(session: Annotated[AsyncSession, Depends(get_session)]) -> SpaceRepository:
    return SqlSpaceRepository(session)


def get_device_repository(session: Annotated[AsyncSession, Depends(get_session)]) -> DeviceTokenRepository:
    return SqlDeviceTokenRepository(session)


SpaceRepo = Annotated[SpaceRepository, Depends(get_space_repository)]
DeviceRepo = Annotated[DeviceTokenRepository, Depends(get_device_repository)]
AppClock = Annotated[Clock, Depends(get_clock)]


def get_current_space(spaces: SpaceRepo) -> GetCurrentSpace:
    return GetCurrentSpace(spaces)


def get_create_invite(spaces: SpaceRepo, clock: AppClock) -> CreateInvite:
    return CreateInvite(spaces, clock)


def get_join_space(spaces: SpaceRepo, clock: AppClock) -> JoinSpace:
    return JoinSpace(spaces, clock)


def get_leave_space(spaces: SpaceRepo) -> LeaveSpace:
    return LeaveSpace(spaces)


def get_remove_member(spaces: SpaceRepo) -> RemoveMember:
    return RemoveMember(spaces)


def get_register_device(devices: DeviceRepo, clock: AppClock) -> RegisterDevice:
    return RegisterDevice(devices, clock)


def get_unregister_device(devices: DeviceRepo) -> UnregisterDevice:
    return UnregisterDevice(devices)


_log = logging.getLogger(__name__)


class SpaceNotifier:
    """Avisa por push a los dispositivos de un espacio. Corre como tarea en segundo plano, después de
    responder, así que abre su propia sesión de BD y nunca propaga errores."""

    def __init__(self, request: Request) -> None:
        self._state = request.app.state
        self._request_id = request_id_var.get()  # la tarea corre después: conserva el id de la petición

    async def notify(
        self,
        space_id: UUID,
        exclude_token: str | None,
        changes: tuple[AppliedChange, ...] = (),
        actor_email: str = "",
    ) -> None:
        request_id_var.set(self._request_id)
        messenger = getattr(self._state, "push_messenger", None)
        if messenger is None:
            _log.debug("push omitido: avisos desactivados %s", kv(space=space_id))
            return
        try:
            async with self._state.sessionmaker() as session:
                messages = await BuildChangeNotifications(SqlSyncStore(session)).execute(
                    space_id, changes, actor_email, self._state.clock.now()
                )
                uc = NotifySpaceChanged(SqlDeviceTokenRepository(session), messenger)
                sent = await uc.execute(space_id, exclude_token, messages)
            kinds = ",".join(sorted({m["type"] for m in messages})) or "sync"
            _log.info(
                "push avisos %s",
                kv(space=space_id, kinds=kinds, messages=len(messages) or 1, delivered_devices=sent),
            )
        except Exception:
            _log.exception("No se pudo avisar por push al espacio %s", space_id)


def get_space_notifier(request: Request) -> SpaceNotifier:
    return SpaceNotifier(request)
