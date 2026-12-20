import logging

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse

from app.domain.errors import (
    DomainError,
    EmailAlreadyRegistered,
    InvalidCredentials,
    InvalidToken,
    WeakPassword,
)
from app.domain.spaces import AlreadyInSpace, MemberNotFound, NotOwner, OwnerCannotLeave, SpaceChanged

_STATUS: dict[type[DomainError], int] = {
    EmailAlreadyRegistered: status.HTTP_409_CONFLICT,
    WeakPassword: status.HTTP_422_UNPROCESSABLE_CONTENT,
    InvalidCredentials: status.HTTP_401_UNAUTHORIZED,
    InvalidToken: status.HTTP_401_UNAUTHORIZED,
    SpaceChanged: status.HTTP_409_CONFLICT,
    AlreadyInSpace: status.HTTP_409_CONFLICT,
    OwnerCannotLeave: status.HTTP_409_CONFLICT,
    NotOwner: status.HTTP_403_FORBIDDEN,
    MemberNotFound: status.HTTP_404_NOT_FOUND,
}


log = logging.getLogger("app.errors")


async def _domain_error_handler(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, DomainError)  # noqa: S101
    code = next((c for t, c in _STATUS.items() if isinstance(exc, t)), status.HTTP_400_BAD_REQUEST)
    log.info("regla de negocio %s %r", type(exc).__name__, exc.message)
    headers = {"WWW-Authenticate": "Bearer"} if isinstance(exc, InvalidToken) else None
    return JSONResponse({"detail": exc.message}, status_code=code, headers=headers)


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(DomainError, _domain_error_handler)
