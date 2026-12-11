import pytest
from pydantic import ValidationError

from app.config import Settings


def test_csv_env_values_are_split(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "x" * 32)
    monkeypatch.setenv("APP_KEYS", "a, b ,,c")
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:8100")

    s = Settings(_env_file=None)

    assert s.app_keys == ["a", "b", "c"]
    assert s.cors_origins == ["http://localhost:8100"]


def test_short_jwt_secret_is_rejected(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "corto")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)
