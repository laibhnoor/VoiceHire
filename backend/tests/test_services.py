import asyncio
import io
import os
import types
import wave

import pytest

from app.core.errors import LLMError, TranscriptionError, TTSError
from app.schemas.agent import QuestionOut
from app.services import llm_service
from app.services.llm_service import DeepSeekLLM
from app.services.stt_service import FasterWhisperSTT
from app.services.tts_service import EdgeTTS


@pytest.fixture(scope="module")
def stt():
    return FasterWhisperSTT()


def silent_wav(seconds=2) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(16000)
        w.writeframes(b"\x00\x00" * 16000 * seconds)
    return buf.getvalue()


def test_stt_empty_audio(stt):
    with pytest.raises(TranscriptionError) as e:
        stt.transcribe(b"")
    assert e.value.code == "empty_audio"


def test_stt_silence_detected(stt):
    with pytest.raises(TranscriptionError) as e:
        stt.transcribe(silent_wav(), ".wav")
    assert e.value.code == "no_speech"


def test_stt_corrupt_audio(stt):
    with pytest.raises(TranscriptionError) as e:
        stt.transcribe(os.urandom(4000), ".webm")
    assert e.value.code == "undecodable_audio"


def test_tts_then_stt_roundtrip(stt):
    """Real Edge TTS -> real faster-whisper. Skipped only if Edge TTS is unreachable."""
    try:
        audio = asyncio.run(EdgeTTS().synthesize("A tuple is immutable, so it can be used as a dictionary key."))
    except TTSError as exc:
        pytest.skip(f"Edge TTS unavailable: {exc}")
    assert len(audio) > 5000
    text = stt.transcribe(audio, ".mp3", "A technical interview about Python. Terms: tuple, list, dictionary.").lower()
    assert "tuple" in text and "immutable" in text


def test_tts_empty_text():
    with pytest.raises(TTSError):
        asyncio.run(EdgeTTS().synthesize("   "))


class _Client:
    def __init__(self, replies):
        self.replies = list(replies)
        self.chat = types.SimpleNamespace(completions=types.SimpleNamespace(create=self.create))

    def create(self, **kw):
        r = self.replies.pop(0)
        if isinstance(r, Exception):
            raise r
        return types.SimpleNamespace(choices=[types.SimpleNamespace(message=types.SimpleNamespace(content=r))])


def llm_with(replies, monkeypatch):
    llm = DeepSeekLLM()
    llm._client = _Client(replies)
    monkeypatch.setattr(llm, "_get_client", lambda: llm._client)
    return llm


def test_llm_valid_json_and_fenced(monkeypatch):
    ok = '{"ack": "", "question": "What is a decorator in Python?", "topic": "functions"}'
    assert llm_with([ok], monkeypatch).structured("s", "u", QuestionOut).topic == "functions"
    assert llm_with(["```json\n" + ok + "\n```"], monkeypatch).structured("s", "u", QuestionOut).question


def test_llm_invalid_json_repaired_once(monkeypatch):
    ok = '{"question": "What is a decorator in Python?"}'
    assert llm_with(["not json", ok], monkeypatch).structured("s", "u", QuestionOut).question


def test_llm_invalid_twice_raises(monkeypatch):
    with pytest.raises(LLMError):
        llm_with(["nope", '{"question": "x"}'], monkeypatch).structured("s", "u", QuestionOut)


def test_llm_api_failure_and_missing_key(monkeypatch):
    with pytest.raises(LLMError):
        llm_with([TimeoutError()], monkeypatch).structured("s", "u", QuestionOut)
    monkeypatch.setattr("app.services.llm_service.get_settings", lambda: types.SimpleNamespace(deepseek_api_key=""))
    with pytest.raises(LLMError, match="not configured"):
        DeepSeekLLM()._get_client()
