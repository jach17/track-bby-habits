from fastapi import APIRouter, Depends

from app.adapters.http.dependencies import CurrentUser, require_app_key
from app.adapters.http.schemas import ErrorResponse, UserResponse

router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(require_app_key)])


@router.get("/me", response_model=UserResponse, responses={401: {"model": ErrorResponse}})
async def me(user: CurrentUser) -> UserResponse:
    return UserResponse(id=user.id, email=user.email, created_at=user.created_at)
