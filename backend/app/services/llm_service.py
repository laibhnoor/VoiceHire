"""DeepSeek (OpenAI-compatible) client returning validated structured output."""
import json
import logging
import re
from typing import Protocol, TypeVar

from pydantic import BaseModel, ValidationError

from app.core.config import get_settings
from app.core.errors import LLMError

log = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


class LLM(Protocol):
    def structured(self, system: str, user: str, schema: type[T], temperature: float = 0.4) -> T: ...


def _extract_json(raw: str) -> dict:
    raw = raw.strip()
    fenced = re.search(r"```(?:json)?\s*(.*?)```", raw, re.S)
    if fenced:
        raw = fenced.group(1).strip()
    return json.loads(raw)


class DeepSeekLLM:
    def __init__(self) -> None:
        self._client = None

    def _get_client(self):
        s = get_settings()
        if not s.deepseek_api_key or s.deepseek_api_key.startswith("your-"):
            raise LLMError("DEEPSEEK_API_KEY is not configured on the server.")
        if self._client is None:
            from openai import OpenAI

            self._client = OpenAI(
                api_key=s.deepseek_api_key,
                base_url=s.deepseek_base_url,
                timeout=s.llm_timeout_seconds,
                max_retries=1,
            )
        return self._client

    def _call(self, messages: list[dict], temperature: float) -> str:
        client = self._get_client()
        try:
            resp = client.chat.completions.create(
                model=get_settings().llm_model,
                messages=messages,
                temperature=temperature,
                response_format={"type": "json_object"},
            )
        except Exception as exc:
            log.warning("LLM call failed: %s", type(exc).__name__)
            raise LLMError(f"The AI service failed ({type(exc).__name__}). Please retry.") from exc
        return resp.choices[0].message.content or ""

    def structured(self, system: str, user: str, schema: type[T], temperature: float = 0.4) -> T:
        schema_hint = json.dumps(schema.model_json_schema())
        sys_msg = (
            f"{system}\n\nRespond ONLY with a single JSON object matching this JSON schema "
            f"(no prose, no markdown):\n{schema_hint}"
        )
        messages = [{"role": "system", "content": sys_msg}, {"role": "user", "content": user}]
        raw = self._call(messages, temperature)
        try:
            return schema.model_validate(_extract_json(raw))
        except (ValueError, ValidationError) as first_err:
            log.warning("Invalid LLM JSON, retrying once: %s", str(first_err)[:200])
            messages += [
                {"role": "assistant", "content": raw},
                {
                    "role": "user",
                    "content": f"That response was invalid ({str(first_err)[:300]}). "
                    "Return only a corrected JSON object matching the schema.",
                },
            ]
            raw2 = self._call(messages, 0.0)
            try:
                return schema.model_validate(_extract_json(raw2))
            except (ValueError, ValidationError) as exc:
                raise LLMError("The AI returned an invalid response twice. Please retry.") from exc


_llm: LLM | None = None


def get_llm() -> LLM:
    global _llm
    if _llm is None:
        _llm = DeepSeekLLM()
    return _llm
