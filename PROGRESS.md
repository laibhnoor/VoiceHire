# Progress

## Phase 1 — Working MVP
- [x] Project structure, docker-compose (Postgres :5434), `.env.example`, venv, Vite app
- [x] DB models + Alembic migration (applied, verified tables)
- [x] STT (faster-whisper): real TTS→STT round trip verified; silence / corrupt / empty handling tested
- [x] TTS (Edge TTS, cached mp3, text fallback). Note: edge-tts 6.1.18 was broken (403); pinned 7.4.2
- [x] LLM service (DeepSeek, JSON validation, one repair retry) — unit-tested with a stub client
- [x] LangGraph agent + Postgres checkpointer — 16 agent tests incl. restart recovery
- [x] REST API with validation, duplicate guard, error model — tests
- [x] Frontend: Landing, Setup, Live Interview, Results, History (builds with `tsc` + `vite build`)
- [x] Backend starts; API verified against real Postgres; clean error when key missing
- [x] Live end-to-end via API with real DeepSeek + Whisper + Edge TTS (spoken answers synthesized, not a human mic): 4-question interview completed, report generated. Found+fixed a report 500 (float averages)
- [ ] **Browser microphone run by a human — pending**
- [~] Prompt quality: evaluations were fair and off-topic answers handled; needs more human-driven runs

## Phase 2 / 3
Partly delivered early (adaptive difficulty, follow-ups, checkpointing, report, history + trend). Remaining: prompt tuning from live runs, UI polish pass in a real browser, deployment notes.

## Test status (last run)
`pytest`: 36 passed. Server-side turn latency ≈ 5 s (STT 1.3 s + agent 3-4 s) + TTS.

## Roadmap batch A (done)
- [x] Editable transcript before sending (`/transcribe` + text submit)
- [x] Hands-free mode, silence auto-stop, Space shortcut
- [x] Prompt-injection hardening (live-checked: manipulation attempts scored 0)
- [x] Latency: TTS no longer blocks responses, Whisper warms up at startup; next question ~3 s after sending in a real-speech browser run
- Tests: 44 passed (backend). Browser: real-speech flow verified with Chromium fake mic (manual + hands-free). Not done: LLM streaming, real human-microphone test.

## Roadmap item 5 (done): job description / resume tailoring
- [x] `job_description` on interview create, `POST /api/documents/extract` (txt/md/pdf via pypdf), setup UI with paste + upload, "Tailored" chip in the live interview
- [x] Live DeepSeek check: with a Kafka/payments JD the first question was about exactly-once delivery and idempotent consumers; without it, a generic PUT vs PATCH question
- [x] Tests: 51 passed (backend). Browser: real PDF upload + bad-type rejection verified.

## Roadmap items 6 and 7 (done)
- [x] Report: Download PDF (print stylesheet, answers rendered statically while printing), Copy summary
- [x] Topic performance endpoint + History card; `weak_topics` on the report; Practice weak topics prefills setup (role, level, topics)
- [x] Tests: 59 passed (backend). Browser-verified on real data: topic card, prefilled setup, clipboard text, print() call, and PDF text extraction (nav/buttons absent; all answer sections present).
- Caveat: *Download PDF* uses the browser print dialog (user picks Save as PDF); no server-side PDF generation.
