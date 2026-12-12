"""Text-to-speech. Swap providers by implementing TextToSpeech."""
import asyncio
import logging
from typing import Protocol

from app.core.config import get_settings
from app.core.errors import TTSError

log = logging.getLogger(__name__)


class TextToSpeech(Protocol):
    async def synthesize(self, text: str) -> bytes:
        """Return playable audio bytes (mp3)."""


class EdgeTTS:
    async def synthesize(self, text: str) -> bytes:
        text = text.strip()
        if not text:
            raise TTSError("Nothing to synthesize.")
        try:
            import edge_tts

            comm = edge_tts.Communicate(text, get_settings().tts_voice)
            chunks = bytearray()

            async def run() -> None:
                async for chunk in comm.stream():
                    if chunk["type"] == "audio":
                        chunks.extend(chunk["data"])

            await asyncio.wait_for(run(), timeout=30)
        except Exception as exc:
            log.warning("TTS failed: %s", exc)
            raise TTSError(f"Speech synthesis failed: {exc}") from exc
        if not chunks:
            raise TTSError("Speech synthesis returned no audio.")
        return bytes(chunks)


_tts: TextToSpeech | None = None


def get_tts() -> TextToSpeech:
    global _tts
    if _tts is None:
        _tts = EdgeTTS()
    return _tts
