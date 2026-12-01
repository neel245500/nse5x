"""Environment-based configuration."""
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # LIVE or DEMO. DEMO uses synthetic data and is labelled as such everywhere.
    data_mode: str = "DEMO"
    provider: str = "nse-live"  # live provider name (nse-live or kite)

    proxyscrape_enabled: bool = True
    proxyscrape_api_url: str = (
        "https://api.proxyscrape.com/v2/"
        "?request=displayproxies&protocol=http&timeout=5000&country=all&ssl=yes&anonymity=all"
    )
    proxyscrape_max_attempts: int = 5
    proxyscrape_cache_seconds: int = 300

    # Render free-tier keep-alive self-ping (uses KEEP_ALIVE_URL or RENDER_EXTERNAL_URL)
    keep_alive_enabled: bool = True
    keep_alive_url: str = ""
    keep_alive_interval_seconds: int = 600

    database_url: str = "sqlite:///./nse5x.db"

    scan_interval_seconds: int = 5
    scan_start: str = "09:16:00"
    scan_end: str = "15:30:00"
    session_open: str = "09:15:00"
    session_close: str = "15:30:00"
    session_minutes: int = 375

    min_price: float = 100.0
    min_change_pct: float = 1.0
    spike_multiple: float = 5.0
    alert_dedup_minutes: int = 30
    stale_quote_seconds: int = 600

    kite_api_key: str = ""
    kite_api_secret: str = ""
    kite_access_token: str = ""

    telegram_bot_token: str = ""
    telegram_chat_id: str = ""

    api_key: str = ""  # if set, required as X-API-Key on mutating/sensitive endpoints
    cors_origins: str = "http://localhost:5173"

    holidays_file: str = "holidays.json"  # {"2026-11-10": "Diwali Laxmi Pujan (muhurat only)", ...}
    demo_force_open: bool = True  # in DEMO mode, scan even outside market hours so the UI can be tried


@lru_cache
def get_settings() -> Settings:
    return Settings()
