import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.agents import runtime
from app.api import health, interviews, progress
from app.core.config import get_settings
from app.core.errors import AppError
from app.services.stt_service import get_stt

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    runtime.init_graph()  # Postgres-backed LangGraph checkpointer
    warm = getattr(get_stt(), "warm_up", None)
    if warm:  # load Whisper in the background so the first answer isn't slow
        asyncio.get_running_loop().run_in_executor(None, warm)
    yield
    runtime.shutdown_graph()


app = FastAPI(title="VoiceHire AI", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in get_settings().cors_origins.split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(AppError)
async def app_error_handler(_: Request, exc: AppError):
    return JSONResponse(status_code=exc.status_code, content={"error": {"code": exc.code, "message": exc.message}})


@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception):
    logging.getLogger("app").exception("Unhandled error")
    return JSONResponse(status_code=500, content={"error": {"code": "internal", "message": "Something went wrong on the server."}})


app.include_router(health.router)
app.include_router(interviews.router)
app.include_router(interviews.documents)
app.include_router(progress.router)
