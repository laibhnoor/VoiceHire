import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Mic, Play, RotateCcw, Send, Square, StopCircle, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button, ErrorBanner, Skeleton, Waveform, fmtTime } from '../components/ui'
import type { WaveMode } from '../components/ui'
import { useAudioPlayer } from '../hooks/useAudioPlayer'
import { useRecorder } from '../hooks/useRecorder'
import { api } from '../services/api'
import type { InterviewDetail, Message, Progress } from '../types'

type Busy = 'none' | 'starting' | 'processing' | 'ending'

function ProcessingDots() {
  return <span className="inline-flex gap-1" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-dots rounded-full bg-terra" style={{ animationDelay: `${i * 0.2}s` }} />)}</span>
}

export default function Interview() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const player = useAudioPlayer()
  const [handsFree, setHandsFree] = useState(() => localStorage.getItem('vh_handsfree') === '1')
  const rec = useRecorder({ autoStop: handsFree })

  const [iv, setIv] = useState<InterviewDetail | null>(null)
  const [began, setBegan] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [question, setQuestion] = useState<Message | null>(null)
  const [turn, setTurn] = useState(0)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [busy, setBusy] = useState<Busy>('none')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [finished, setFinished] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [transcribing, setTranscribing] = useState(false)
  const [txError, setTxError] = useState<string | null>(null)
  const [txTry, setTxTry] = useState(0)
  const [autoSendIn, setAutoSendIn] = useState<number | null>(null)
  const autoCancelled = useRef(false)
  const autoRecord = useRef(false)
  const wasPlaying = useRef(false)
  const transcriptEnd = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api.getInterview(id).then((d) => {
      if (d.status === 'completed' || d.status === 'ended_early') { nav(`/results/${id}`, { replace: true }); return }
      setIv(d); setMessages(d.messages); setTurn(d.turn_seq); setProgress(d.progress)
      setElapsed(Math.round(d.progress.elapsed_minutes * 60))
    }).catch((e) => setLoadError(e.message))
  }, [id, nav])

  useEffect(() => {
    if (!began || finished) return
    const t = window.setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => window.clearInterval(t)
  }, [began, finished])

  useEffect(() => { transcriptEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [messages])

  const speak = useCallback((m: Message, isFinal = false) => {
    setNotice(null)
    autoRecord.current = !isFinal // hands-free: open the mic once the interviewer finishes talking
    if (m.audio_url) void player.play(m.audio_url)
  }, [player])

  const begin = async () => {
    setBusy('starting'); setError(null)
    try {
      const r = await api.start(id)
      setIv(r.interview); setMessages(r.interview.messages); setQuestion(r.message)
      setProgress(r.interview.progress); setTurn(r.interview.turn_seq)
      setElapsed(Math.round(r.interview.progress.elapsed_minutes * 60))
      setBegan(true); speak(r.message)
    } catch (e) { setError((e as Error).message) } finally { setBusy('none') }
  }

  const send = async () => {
    const text = transcript.trim()
    if (!text) return
    setBusy('processing'); setError(null); setAutoSendIn(null); player.stop()
    try {
      const r = await api.submitAnswer(id, text, turn)
      setTurn((t) => t + 1)
      setProgress(r.progress)
      const added = [r.candidate_message, r.interviewer_message ?? r.closing_message].filter(Boolean) as Message[]
      setMessages((m) => [...m, ...added])
      rec.reset(); setTranscript('')
      if (r.finished && r.closing_message) { setFinished(true); setQuestion(r.closing_message); speak(r.closing_message, true) }
      else if (r.interviewer_message) { setQuestion(r.interviewer_message); speak(r.interviewer_message) }
    } catch (e) {
      setError((e as Error).message)
    } finally { setBusy('none') }
  }
  const sendRef = useRef(send)
  sendRef.current = send

  // Transcribe each finished recording so the candidate can review/edit before it is evaluated.
  useEffect(() => {
    if (!rec.blob) return
    let cancelled = false
    setTranscribing(true); setTranscript(''); setTxError(null); setError(null); autoCancelled.current = false
    api.transcribe(id, rec.blob)
      .then((r) => { if (!cancelled) setTranscript(r.transcript) })
      .catch((e) => { if (!cancelled) setTxError((e as Error).message) })
      .finally(() => { if (!cancelled) setTranscribing(false) })
    return () => { cancelled = true }
  }, [rec.blob, id, txTry])

  // Hands-free: when the interviewer finishes speaking (or audio is unavailable), start recording.
  const handsFreeRef = useRef(handsFree)
  handsFreeRef.current = handsFree
  const maybeAutoRecord = useCallback(() => {
    if (autoRecord.current && handsFreeRef.current && rec.state === 'idle' && busy === 'none') {
      autoRecord.current = false
      void rec.start()
    }
  }, [rec, busy])
  useEffect(() => {
    if (wasPlaying.current && !player.playing) maybeAutoRecord()
    wasPlaying.current = player.playing
  }, [player.playing, maybeAutoRecord])
  useEffect(() => { if (player.error) maybeAutoRecord() }, [player.error, maybeAutoRecord])

  // Hands-free: send automatically a few seconds after the transcript appears, unless the candidate edits it.
  useEffect(() => {
    if (!handsFree || transcribing || busy !== 'none' || rec.state !== 'recorded' || !transcript.trim() || error || txError || autoCancelled.current) {
      setAutoSendIn(null); return
    }
    setAutoSendIn(3)
    const t = window.setInterval(() => setAutoSendIn((n) => (n === null ? null : n - 1)), 1000)
    return () => window.clearInterval(t)
  }, [handsFree, transcribing, busy, rec.state, transcript, error, txError])
  useEffect(() => { if (autoSendIn === 0) { setAutoSendIn(null); void sendRef.current() } }, [autoSendIn])

  const toggleHandsFree = () => {
    const next = !handsFree
    setHandsFree(next); localStorage.setItem('vh_handsfree', next ? '1' : '0')
    if (!next) { autoRecord.current = false; setAutoSendIn(null) }
  }

  // Space bar starts/stops recording when no control is focused.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return
      if ((e.target as HTMLElement).closest('input,textarea,select,button,a,audio,[contenteditable]')) return
      if (!began || finished || busy !== 'none' || transcribing || confirmEnd) return
      if (rec.state === 'recording') { e.preventDefault(); rec.stop() }
      else if (rec.state === 'idle') { e.preventDefault(); player.stop(); void rec.start() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [began, finished, busy, transcribing, confirmEnd, rec, player])

  const endNow = async () => {
    setConfirmEnd(false); setBusy('ending'); setError(null); player.stop()
    try {
      const r = await api.end(id)
      if (r.closing_message) { setMessages((m) => [...m, r.closing_message!]); setQuestion(r.closing_message); speak(r.closing_message, true) }
      setFinished(true)
    } catch (e) { setError((e as Error).message) } finally { setBusy('none') }
  }

  const blobUrl = useMemo(() => (rec.blob ? URL.createObjectURL(rec.blob) : null), [rec.blob])
  useEffect(() => () => { if (blobUrl) URL.revokeObjectURL(blobUrl) }, [blobUrl])

  if (loadError) return <div className="page max-w-xl"><ErrorBanner message={loadError} action={<Link to="/history" className="text-xs font-semibold uppercase underline">History</Link>} /></div>
  if (!iv) return (
    <div className="page grid gap-6 lg:grid-cols-[1fr_320px]">
      <Skeleton className="h-96" /><Skeleton className="h-64" />
    </div>
  )

  if (!began) {
    return (
      <div className="mx-auto flex min-h-[70vh] w-full max-w-lg items-center px-5 py-12 sm:px-6">
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="card w-full text-center sm:!p-9">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-terra-light text-terra"><Volume2 size={24} /></div>
          <h1 className="mt-6 text-3xl font-bold">Ready, {iv.candidate_name.split(' ')[0]}?</h1>
          <p className="mt-2 text-sm text-ink-soft">{iv.role} · {iv.level} · {iv.interview_type} · {iv.duration_minutes} min</p>
          <ul className="mx-auto mt-6 max-w-sm space-y-2.5 text-left text-sm text-ink-soft">
            {['Turn your volume up — the interviewer speaks aloud.', 'Press the microphone to answer, then send.', 'Replay any question, or re-record before sending.'].map((t) => (
              <li key={t} className="flex gap-2.5"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-ok" />{t}</li>
            ))}
          </ul>
          {error && <div className="mt-5 text-left"><ErrorBanner message={error} /></div>}
          <Button className="mt-8" onClick={begin} loading={busy === 'starting'} icon={<Play size={14} />}>
            {busy === 'starting' ? 'Preparing your interviewer…' : iv.status === 'in_progress' ? 'Resume interview' : 'Start interview'}
          </Button>
        </motion.div>
      </div>
    )
  }

  const total = progress?.planned_questions ?? 0
  const answered = progress?.answered ?? 0
  const overtime = iv.duration_minutes * 60 - elapsed < 0
  const working = busy !== 'none'

  const status: { mode: WaveMode; label: string; tone: string } = finished
    ? { mode: 'idle', label: 'Interview complete', tone: 'bg-ok-light text-ok' }
    : busy === 'processing' || transcribing ? { mode: 'processing', label: transcribing ? 'Transcribing' : 'Thinking', tone: 'bg-sand text-ink-soft' }
    : player.playing ? { mode: 'speaking', label: 'Interviewer speaking', tone: 'bg-terra-light text-terra-dark' }
    : rec.state === 'recording' ? { mode: 'recording', label: 'Recording your answer', tone: 'bg-bad-light text-bad' }
    : { mode: 'idle', label: rec.state === 'recorded' ? 'Review your answer' : 'Your turn', tone: 'bg-white text-ink-soft border border-line-strong' }

  return (
    <div className="page grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-6">
        <section className="card !p-0 overflow-hidden" aria-label="Interviewer">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4 sm:px-10">
            <div className="flex items-center gap-3">
              <div className="relative grid h-10 w-10 place-items-center rounded-full bg-terra text-white">
                {player.playing && <span className="absolute inset-0 animate-ring rounded-full bg-terra" />}
                <Volume2 size={17} className="relative" />
              </div>
              <div><div className="text-sm font-semibold">AI Interviewer</div><div className="text-xs text-ink-soft">{iv.role}</div></div>
            </div>
            <span className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] ${status.tone}`} aria-live="polite">
              {busy === 'processing' || transcribing ? <ProcessingDots /> : <span className={`h-1.5 w-1.5 rounded-full ${rec.state === 'recording' ? 'animate-pulse bg-bad' : 'bg-current'}`} />}
              {status.label}
            </span>
          </div>

          <div className="px-6 py-8 sm:px-10">
            <AnimatePresence mode="wait">
              <motion.p key={question?.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}
                className="font-display text-2xl font-medium leading-snug sm:text-[1.7rem]" aria-live="polite">
                {question?.text}
              </motion.p>
            </AnimatePresence>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {question && <Button variant="secondary" className="btn-sm" onClick={() => question.audio_url && player.play(question.audio_url)} disabled={!question.audio_url} icon={<RotateCcw size={13} />}>Replay</Button>}
              {player.blocked && <Button className="btn-sm" onClick={() => question?.audio_url && player.play(question.audio_url)} icon={<Play size={13} />}>Play question</Button>}
            </div>
            {(player.error || notice) && <p className="mt-3 text-sm text-warn">{player.error ?? notice}</p>}
          </div>

          <div className="border-t border-line bg-cream/60 px-6 py-8 sm:px-10">
            {finished ? (
              <div className="text-center">
                <CheckCircle2 className="mx-auto text-ok" size={30} />
                <h2 className="mt-3 text-xl font-semibold">Interview complete</h2>
                <Button className="mt-5" to={`/results/${id}`}>View your report</Button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-5">
                <Waveform mode={status.mode} level={rec.level} />
                <div className="relative grid place-items-center">
                  {rec.state === 'recording' && <span className="absolute h-[72px] w-[72px] animate-ring rounded-full bg-terra/60" />}
                  {rec.state !== 'recording' ? (
                    <motion.button whileTap={{ scale: 0.94 }} whileHover={{ scale: 1.04 }}
                      className="relative grid h-[72px] w-[72px] place-items-center rounded-full bg-terra text-white shadow-lift transition-colors duration-200 hover:bg-terra-dark disabled:opacity-50"
                      onClick={() => { player.stop(); void rec.start() }} disabled={working || transcribing} aria-label={rec.state === 'recorded' ? 'Record again' : 'Start recording'}>
                      <Mic size={28} />
                    </motion.button>
                  ) : (
                    <motion.button whileTap={{ scale: 0.94 }} className="relative grid h-[72px] w-[72px] place-items-center rounded-full bg-ink text-white" onClick={rec.stop} aria-label="Stop recording">
                      <Square size={22} fill="currentColor" />
                    </motion.button>
                  )}
                </div>
                <div className="text-sm text-ink-soft" aria-live="polite">
                  {rec.state === 'recording' ? <span className="font-mono tabular-nums text-ink">{fmtTime(rec.seconds)} <span className="text-ink-muted">/ {fmtTime(rec.maxSeconds)}</span>{handsFree && <span className="ml-2 font-sans text-ink-soft">· stops when you pause</span>}</span>
                    : busy === 'processing' ? 'Evaluating your answer and preparing the next question…'
                    : transcribing ? 'Transcribing your answer…'
                    : rec.state === 'recorded' ? 'Check the transcript below, fix anything that was misheard, then send'
                    : <>Press the microphone or <kbd className="rounded border border-line-strong bg-white px-1.5 py-0.5 font-sans text-[11px] text-ink">Space</kbd> and answer out loud</>}
                </div>
                <AnimatePresence>
                  {rec.state === 'recorded' && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="flex w-full flex-col items-center gap-4 overflow-hidden">
                      <div className="w-full max-w-xl">
                        <label htmlFor="answer-text" className="label">Your answer <span className="normal-case tracking-normal text-ink-muted">— editable</span></label>
                        {transcribing ? <Skeleton className="h-24" />
                          : txError ? <ErrorBanner message={txError} action={<Button variant="secondary" className="btn-sm" onClick={() => setTxTry((n) => n + 1)}>Retry</Button>} />
                          : <textarea id="answer-text" className="input !h-auto min-h-24 resize-y py-3 leading-relaxed" rows={4} value={transcript} maxLength={4000}
                              onChange={(e) => { autoCancelled.current = true; setAutoSendIn(null); setTranscript(e.target.value) }} disabled={busy === 'processing'} />}
                      </div>
                      {blobUrl && <audio controls src={blobUrl} className="h-10 w-full max-w-md" />}
                      <div className="flex w-full max-w-sm gap-3 [&>*]:flex-1 [&>*]:px-3">
                        <Button variant="secondary" onClick={() => { autoCancelled.current = true; setAutoSendIn(null); rec.reset(); setTranscript(''); setTxError(null) }} disabled={busy !== 'none'} icon={<RotateCcw size={13} />}>Re-record</Button>
                        <Button onClick={send} loading={busy === 'processing'} disabled={transcribing || !transcript.trim()} icon={<Send size={13} />}>
                          {autoSendIn !== null && autoSendIn > 0 ? `Sending in ${autoSendIn}…` : 'Send answer'}
                        </Button>
                      </div>
                      {autoSendIn !== null && autoSendIn > 0 && <button className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-soft underline-offset-4 hover:text-ink hover:underline" onClick={() => { autoCancelled.current = true; setAutoSendIn(null) }}>Cancel auto-send</button>}
                    </motion.div>
                  )}
                </AnimatePresence>
                {(rec.error || error) && (
                  <div className="w-full max-w-lg"><ErrorBanner message={(rec.error ?? error)!} action={error && transcript.trim() ? <Button variant="secondary" className="btn-sm" onClick={send} disabled={working}>Retry</Button> : undefined} /></div>
                )}
                <button type="button" role="switch" aria-checked={handsFree} onClick={toggleHandsFree}
                  className="group flex items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-white">
                  <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${handsFree ? 'bg-terra' : 'bg-line-strong'}`}>
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-soft transition-all duration-200 ${handsFree ? 'left-[18px]' : 'left-0.5'}`} />
                  </span>
                  <span className="text-xs text-ink-soft"><span className="font-semibold text-ink">Hands-free mode</span> — the mic opens after each question, stops when you pause, and your answer is sent after a short countdown</span>
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="card" aria-label="Transcript">
          <h2 className="text-base font-semibold">Conversation</h2>
          <div className="mt-4 max-h-80 space-y-5 overflow-y-auto pr-1">
            {messages.map((m) => (
              <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`flex gap-3 ${m.role === 'candidate' ? 'flex-row-reverse' : ''}`}>
                <div className={`max-w-[85%] rounded-lg px-4 py-3 text-sm leading-relaxed ${m.role === 'interviewer' ? 'bg-sand text-ink' : 'border border-terra/20 bg-terra-light text-ink'}`}>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">{m.role === 'interviewer' ? 'Interviewer' : 'You'}</div>
                  {m.text}
                </div>
              </motion.div>
            ))}
            {busy === 'processing' && <p className="flex items-center gap-2 text-xs text-ink-soft"><ProcessingDots /> Processing your answer</p>}
            <div ref={transcriptEnd} />
          </div>
        </section>
      </div>

      <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
        <div className="card">
          <h2 className="text-base font-semibold">Progress</h2>
          <div className="mt-4 flex gap-1.5" role="img" aria-label={`${answered} of about ${total} questions answered`}>
            {Array.from({ length: total }, (_, i) => (
              <div key={i} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i < answered ? 'bg-terra' : i === answered && !finished ? 'bg-terra/35' : 'bg-sand'}`} />
            ))}
          </div>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-ink-soft">Questions answered</dt><dd className="font-semibold tabular-nums">{answered} / ~{total}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Elapsed</dt><dd className={`font-semibold tabular-nums ${overtime ? 'text-warn' : ''}`}>{fmtTime(elapsed)} / {iv.duration_minutes}:00</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Difficulty</dt><dd className="font-semibold tabular-nums">{iv.difficulty} / 5</dd></div>
          </dl>
        </div>
        <div className="card">
          <h2 className="text-base font-semibold">Interview details</h2>
          <dl className="mt-4 space-y-2.5 text-sm">
            {[['Candidate', iv.candidate_name], ['Role', iv.role], ['Level', iv.level], ['Type', iv.interview_type]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3"><dt className="text-ink-soft">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>
          {(iv.skills.length > 0 || iv.tailored) && <div className="mt-4 flex flex-wrap gap-1.5">{iv.tailored && <span className="rounded bg-terra-light px-2 py-1 text-[11px] font-medium text-terra-dark">Tailored to your job description</span>}{iv.skills.map((s) => <span key={s} className="rounded bg-sand px-2 py-1 text-[11px] text-ink-soft">{s}</span>)}</div>}
        </div>
        {!finished && <Button variant="danger" className="w-full" onClick={() => setConfirmEnd(true)} disabled={working || rec.state === 'recording'} loading={busy === 'ending'} icon={<StopCircle size={14} />}>End interview</Button>}
      </aside>

      <AnimatePresence>
        {confirmEnd && (
          <motion.div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setConfirmEnd(false)}>
            <motion.div role="dialog" aria-modal="true" aria-labelledby="end-title" initial={{ scale: 0.96, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, opacity: 0 }}
              className="card w-full max-w-sm sm:!p-7" onClick={(e) => e.stopPropagation()}>
              <h2 id="end-title" className="text-xl font-semibold">End this interview?</h2>
              <p className="mt-2 text-sm text-ink-soft">Your report will be generated from the {answered} answer{answered === 1 ? '' : 's'} so far.</p>
              <div className="mt-6 flex justify-end gap-3">
                <Button variant="secondary" onClick={() => setConfirmEnd(false)}>Continue</Button>
                <Button variant="danger" onClick={endNow}>End interview</Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
