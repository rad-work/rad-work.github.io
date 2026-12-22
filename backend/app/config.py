"""Настройки берутся из переменных окружения (или файла .env рядом с приложением)."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', extra='ignore')

    database_url: str = 'postgresql+psycopg://vrritm:vrritm@localhost:5434/vrritm'
    # Секрет для подписи токенов админов. В проде — длинная случайная строка.
    secret_key: str = 'dev-secret-change-me'
    token_ttl_days: int = 7
    # Откуда сайт может обращаться к API, через запятую.
    allowed_origins: str = 'http://localhost:8081,http://127.0.0.1:8081'
    # Папка для загруженных фото и файлов.
    media_dir: Path = Path('media')

    @property
    def origins(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(',') if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
