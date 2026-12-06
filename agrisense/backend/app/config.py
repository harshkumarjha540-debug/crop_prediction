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

    mysql_host: str = "localhost"
    mysql_port: int = 3306
    mysql_user: str = "root"
    mysql_password: str = ""
    mysql_database: str = "agrisense"
    database_url: str = ""
    session_secret: str = "change-me-in-development"

    model_config = SettingsConfigDict(
        env_prefix="AGRISENSE_", env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    @property
    def allowed_origins(self) -> list[str]:
        values = [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
        return values or ["http://localhost:5173"]

    @property
    def sqlalchemy_database_url(self) -> str:
        if self.database_url:
            url = self.database_url
            # Hosted providers (Render, Neon, Heroku) hand out bare
            # postgres:// or postgresql:// URLs. Point them at psycopg 3.
            for prefix in ("postgres://", "postgresql://"):
                if url.startswith(prefix):
                    return "postgresql+psycopg://" + url[len(prefix):]
            return url
        from urllib.parse import quote_plus

        user = quote_plus(self.mysql_user)
        password = quote_plus(self.mysql_password)
        return (
            f"mysql+pymysql://{user}:{password}@{self.mysql_host}:{self.mysql_port}/"
            f"{self.mysql_database}?charset=utf8mb4"
        )


settings = Settings()
