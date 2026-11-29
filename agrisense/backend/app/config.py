"""Environment-driven backend configuration."""

from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_path: str = ""
    cors_origins: str = "http://localhost:5173,http://localhost:4173,http://localhost:3000"
    log_level: str = "INFO"
    max_simulations: int = 500
    max_request_bytes: int = 131072
    environment: str = "local"

    model_config = SettingsConfigDict(
        env_prefix="AGRISENSE_", env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    @property
    def allowed_origins(self) -> list[str]:
        values = [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
        return values or ["http://localhost:5173"]


settings = Settings()
