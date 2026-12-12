from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    database_url: str = "postgresql+psycopg://voicehire:voicehire_dev@localhost:5434/voicehire"

    deepseek_api_key: str = ""
    deepseek_base_url: str = "https://api.deepseek.com"
    llm_model: str = "deepseek-chat"
    llm_timeout_seconds: float = 60

    whisper_model: str = "base.en"
    whisper_device: str = "cpu"
    whisper_compute_type: str = "int8"

    tts_voice: str = "en-US-AriaNeural"

    max_audio_bytes: int = 15 * 1024 * 1024
    min_audio_bytes: int = 1500
    storage_dir: str = "storage"
    cors_origins: str = "http://localhost:5173"

    @property
    def storage_path(self) -> Path:
        p = Path(self.storage_dir)
        return p if p.is_absolute() else BACKEND_DIR / p

    @property
    def psycopg_url(self) -> str:
        """Plain libpq URL (for the LangGraph checkpointer)."""
        return self.database_url.replace("postgresql+psycopg://", "postgresql://")


@lru_cache
def get_settings() -> Settings:
    return Settings()
