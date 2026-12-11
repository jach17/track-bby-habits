from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.adapters.http.dependencies import get_login_user, get_register_user, require_app_key
from app.adapters.http.schemas import (
    ErrorResponse,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.application.auth import LoginUser, RegisterUser

router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(require_app_key)])


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=UserResponse,
    responses={409: {"model": ErrorResponse}},
)
async def register(
    body: RegisterRequest, uc: Annotated[RegisterUser, Depends(get_register_user)]
) -> UserResponse:
    user = await uc.execute(body.email, body.password)
    return UserResponse(id=user.id, email=user.email, created_at=user.created_at)


@router.post("/login", response_model=TokenResponse, responses={401: {"model": ErrorResponse}})
async def login(body: LoginRequest, uc: Annotated[LoginUser, Depends(get_login_user)]) -> TokenResponse:
    token = await uc.execute(body.email, body.password)
    return TokenResponse(access_token=token.token, expires_in=token.expires_in)
