from collections.abc import AsyncIterator

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.adapters.http.dependencies import get_password_hasher, get_user_repository
from app.config import Settings
from app.main import create_app
from tests.fakes import FakePasswordHasher, InMemoryUserRepository

APP_KEY = "test-app-key"


@pytest.fixture
def settings() -> Settings:
    return Settings(
        jwt_secret="x" * 48,
        app_keys=[APP_KEY],
        cors_origins=["http://localhost:8100"],
        database_url="postgresql+asyncpg://unused/unused",
    )


@pytest.fixture
def users() -> InMemoryUserRepository:
    return InMemoryUserRepository()


@pytest.fixture
def app(settings: Settings, users: InMemoryUserRepository) -> FastAPI:
    """App real (JWT y app key reales) con persistencia en memoria y hasher rápido; no requiere BD."""
    app = create_app(settings)
    app.dependency_overrides[get_user_repository] = lambda: users
    app.dependency_overrides[get_password_hasher] = FakePasswordHasher
    return app


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test", headers={"X-App-Key": APP_KEY}) as c:
        yield c
