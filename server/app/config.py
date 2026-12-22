from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg2://leafora:leafora_dev_password@localhost:5432/leafora"
    jwt_secret: str = "dev-only-secret-change-in-production-32bytes"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7

    cookie_secure: bool = False
    cookie_samesite: str = "lax"
    access_cookie_name: str = "leafora_access"
    refresh_cookie_name: str = "leafora_refresh"

    require_roster: bool = False
    cors_origins: str = "http://localhost:5173,https://localhost:5173"

    campus_geojson_path: str = str(
        Path(__file__).resolve().parents[2] / "public" / "data" / "campus.geojson"
    )
    media_root: str = str(Path(__file__).resolve().parents[1] / "media")
    max_photo_bytes: int = 8 * 1024 * 1024

    encoder_path: str = str(Path(__file__).resolve().parents[1] / "models" / "encoder.onnx")
    ml_threads: int = 3

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
