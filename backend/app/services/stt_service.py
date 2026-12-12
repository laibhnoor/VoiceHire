"""Speech-to-text. Swap providers by implementing SpeechToText."""
import logging
import os
import tempfile
import threading
from typing import Protocol

from app.core.config import get_settings
from app.core.errors import TranscriptionError

log = logging.getLogger(__name__)

MIN_WORDS = 1


class SpeechToText(Protocol):
    def transcribe(self, audio: bytes, suffix: str = ".webm", prompt: str | None = None) -> str: ...


class FasterWhisperSTT:
    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()

    @property
    def loaded(self) -> bool:
        return self._model is not None

    def _get_model(self):
        if self._model is None:
            with self._lock:
                if self._model is None:
                    from faster_whisper import WhisperModel

                    s = get_settings()
                    log.info("Loading whisper model %s", s.whisper_model)
                    self._model = WhisperModel(
                        s.whisper_model, device=s.whisper_device, compute_type=s.whisper_compute_type
                    )
        return self._model

    def warm_up(self) -> None:
        """Load the model ahead of the first request (it takes several seconds)."""
        try:
            self._get_model()
        except Exception:  # surfaced properly on first real transcription
            log.exception("Whisper warm-up failed")

    def transcribe(self, audio: bytes, suffix: str = ".webm", prompt: str | None = None) -> str:
        if not audio:
            raise TranscriptionError("The recording was empty.", 422, "empty_audio")
        fd, path = tempfile.mkstemp(suffix=suffix)
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(audio)
            try:
                model = self._get_model()
                segments, _info = model.transcribe(
                    path, language="en", vad_filter=True, beam_size=1, condition_on_previous_text=False,
                    initial_prompt=prompt,
                )
                text = " ".join(seg.text.strip() for seg in segments).strip()
            except TranscriptionError:
                raise
            except Exception as exc:  # undecodable audio, model load failure, ...
                log.exception("Transcription failed")
                raise TranscriptionError(
                    "Could not read the audio. Please record again.", 422, "undecodable_audio"
                ) from exc
        finally:
            try:
                os.remove(path)
            except OSError:
                pass
        if len(text.split()) < MIN_WORDS:
            raise TranscriptionError(
                "No speech was detected. Check your microphone and try again.", 422, "no_speech"
            )
        return text


_stt: SpeechToText | None = None


def get_stt() -> SpeechToText:
    global _stt
    if _stt is None:
        _stt = FasterWhisperSTT()
    return _stt
