from fastapi import APIRouter
from sqlalchemy import text

from app.core.config import get_settings
from app.database.session import engine
from app.services import stt_service

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
def health():
    s = get_settings()
    db_ok = True
    try:
        with engine.connect() as c:
            c.execute(text("select 1"))
    except Exception:
        db_ok = False
    stt = stt_service._stt
    llm_ok = bool(s.deepseek_api_key) and not s.deepseek_api_key.startswith("your-")
    return {
        "status": "ok" if db_ok and llm_ok else "degraded",
        "database": db_ok,
        "llm_configured": llm_ok,
        "llm_model": s.llm_model,
        "stt_model": s.whisper_model,
        "stt_loaded": bool(getattr(stt, "loaded", False)),
        "tts_voice": s.tts_voice,
    }
