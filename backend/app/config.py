from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="RUTA_", env_file=".env")

    # Rol de la aplicación: sin BYPASSRLS y sin ser dueño de las tablas.
    database_url: str = "postgresql+psycopg://ruta_app:RutaApp2026!Segura@localhost:5433/ruta"
    # Rol dueño: solo para migraciones.
    admin_database_url: str = "postgresql+psycopg://postgres@localhost:5433/ruta"
    jwt_secret: str = "cambiar-en-produccion-clave-de-32-bytes-minimo"
    jwt_minutes: int = 60
    invitation_days: int = 7
    survey_link_days: int = 14
    password_reset_hours: int = 24
    storage_dir: str = "storage"
    max_upload_mb: int = 25
    inline_jobs: bool = False  # pruebas: True
    public_url: str = "http://localhost:5173"
    cors_origins: str = "http://localhost:5173,http://localhost:8080"
    llm_provider: str = "stub"          # "stub" | "anthropic" | "openai" | "groq"
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-sonnet-5"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"


settings = Settings()
