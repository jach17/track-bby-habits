from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    """Configuración leída de variables de entorno (o de `.env` al correr fuera de Docker)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://iktan:iktan@localhost:5432/iktan"
    jwt_secret: str = Field(min_length=32)
    jwt_issuer: str = "track-iktan-api"
    jwt_expires_minutes: int = Field(default=60, gt=0)
    app_keys: Annotated[list[str], NoDecode] = []
    cors_origins: Annotated[list[str], NoDecode] = []
    # JSON de la cuenta de servicio de Firebase en base64 (una línea). Vacío = sin avisos push.
    firebase_service_account_b64: str = ""
    # Trazabilidad: DEBUG incluye los healthchecks; json para herramientas de logs.
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    log_format: Literal["text", "json"] = "text"

    @field_validator("app_keys", "cors_origins", mode="before")
    @classmethod
    def _split_csv(cls, value: object) -> object:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value


@lru_cache
def load_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]  # jwt_secret viene del entorno
