# VoiceHire AI

A voice-based AI interviewer. It speaks a question, listens to your spoken answer, evaluates it, and adapts the next question — then produces a detailed report. Interview history is stored in PostgreSQL.

**Stack:** React + Vite + TypeScript + Tailwind · FastAPI · LangGraph (Postgres checkpointing) · DeepSeek (LLM) · faster-whisper (local STT) · Edge TTS · PostgreSQL + SQLAlchemy + Alembic.

## Prerequisites
Python 3.10–3.12 (3.10 tested; avoid 3.13), Node 20+, Docker, a DeepSeek API key, a microphone, internet (Edge TTS + first-time Whisper model download ≈150 MB).

## Setup (Windows PowerShell; adjust paths for macOS/Linux)
```powershell
# 1. Database (host port 5434)
docker compose up -d db

# 2. Backend
cd backend
py -3.10 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env            # then edit .env and set DEEPSEEK_API_KEY
.venv\Scripts\alembic upgrade head
.venv\Scripts\python -m uvicorn app.main:app --port 8000

# 3. Frontend (new terminal)
cd frontend
npm install
npm run dev                        # http://localhost:5173 (proxies /api to :8000)
```
Open http://localhost:5173, allow the microphone, and start an interview. `GET /api/health` shows backend status.

## Tests
```powershell
docker exec voicehire-db psql -U voicehire -d voicehire -c "create database voicehire_test"   # once
cd backend; .venv\Scripts\python -m pytest -q
cd ..\frontend; npm run build
```
Tests use a scripted fake LLM (isolated tests only), a real Postgres test DB and real faster-whisper. `test_tts_then_stt_roundtrip` uses the live Edge TTS service and skips if it is unreachable. Live DeepSeek behavior is **not** covered by automated tests (see PROGRESS.md).

## Configuration (`backend/.env`)
`DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `LLM_MODEL`, `LLM_TIMEOUT_SECONDS`, `WHISPER_MODEL` (`base.en` default; `small.en` is more accurate but slower), `TTS_VOICE`, `DATABASE_URL`, `MAX_AUDIO_BYTES`, `STORAGE_DIR`, `CORS_ORIGINS`.

## Architecture
```
frontend/ (React)  --/api-->  backend/app/api  -->  agents/ (LangGraph)  -->  services/llm_service (DeepSeek)
                                   |                    |  checkpoints -> PostgreSQL
                                   +-> services/stt_service (faster-whisper)   +-> models/ (SQLAlchemy)
                                   +-> services/tts_service (Edge TTS, mp3 cached in storage/audio)
```
LangGraph (`agents/graph.py`), checkpointed per interview (`thread_id` = interview id):
- `start`: initialize_interview → generate_question
- `turn`: evaluate_answer → decide_next_action → update_interview_state → generate_followup (follow-up/clarify) | generate_question (new topic) | generate_final_report (end)
- `finalize`: generate_final_report (candidate ends early)

STT/TTS run in the API layer around the graph, since the graph pauses between turns. Nodes are idempotent per turn, so a failed turn (LLM error) can be retried safely. Overall scores are computed from evaluation scores, never produced by the LLM.

## API
| Method & path | Purpose |
|---|---|
| `POST /api/interviews` | Create (`candidate_name, role, level, interview_type, duration_minutes ∈ {10,20,30}, skills[]`) |
| `POST /api/documents/extract` | multipart `file` (.txt/.md/.pdf, ≤2 MB) → `{text, chars, truncated}`. Used by the setup page to read an uploaded job description or resume |
| `GET /api/progress/topics` | Per-topic average/attempts/latest across **finished** interviews, weakest first (`needs_work` below 60) |
| `GET /api/interviews` | History (newest first) |
| `GET /api/interviews/{id}` | Detail incl. messages, progress, current question |
| `POST /api/interviews/{id}/start` | Plan + first question + audio URL (idempotent for in-progress) |
| `POST /api/interviews/{id}/transcribe` | multipart `audio` → `{transcript}`. Speech-to-text only, no state change, so the candidate can review/edit the text |
| `POST /api/interviews/{id}/audio` | multipart with either `text` (reviewed transcript) or `audio`, plus optional `turn` = last seen `turn_seq`. Evaluates, returns next question or closing |
| `POST /api/interviews/{id}/end` | End early, generate report |
| `GET /api/interviews/{id}/report` | Final report (409 until finished) |
| `GET /api/interviews/{id}/messages/{mid}/audio` | MP3 of an interviewer message (regenerated on demand if TTS had failed) |
| `GET /api/health` | DB / LLM-configured / STT status |

Errors: `{"error": {"code": "...", "message": "..."}}` (e.g. `empty_audio`, `no_speech`, `llm_error`, `stale_turn` 409, `busy` 409, `tts_error` 502). Interviewer speech is synthesized in the background; the audio endpoint waits for it, so a TTS failure never blocks the question text.

## Voice features
- **Review before sending:** each recording is transcribed first; the candidate can edit the text, then send it.
- **Hands-free mode:** the mic opens after each question, stops after ~2 s of silence, and the answer auto-sends after a 3 s cancellable countdown. **Space** starts/stops recording.
- **Prompt-injection defense:** candidate text is delimited and treated as data; answers that try to steer the grader have their scores capped.

- **Job-description tailoring:** paste or upload a job posting/resume on the setup page; the plan and every question prompt use it (treated as untrusted reference text, size-capped). Scanned PDFs are not supported (no OCR).
- **Report export:** *Download PDF* (the browser's print dialog → Save as PDF, with a print stylesheet that hides navigation and expands every answer) and *Copy summary* (plain text).
- **Topic progress & practice mode:** History shows per-topic performance from real evaluations; *Practice weak topics* opens the setup page prefilled with your weakest topics. Topic names come from the model and are only loosely normalized, so the same skill can appear under slightly different names.

## Known limitations
- Edge TTS is an unofficial online service; if it fails the question is shown as text with a replay retry.
- Whisper `base.en` can mishear technical terms; a role/skills vocabulary hint is used, `small.en` improves it.
- Single-user app: no authentication; interview history is shared by everyone using the instance.
