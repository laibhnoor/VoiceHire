import { useCallback, useEffect, useRef, useState } from 'react'

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
const MAX_SECONDS = 180
const VOICE_LEVEL = 0.12 // normalised mic level that counts as speech
const SILENCE_STOP_MS = 2000 // stop after this long without speech (once the candidate has spoken)
const NO_SPEECH_STOP_MS = 12000 // stop if nothing is said at all

export interface RecorderOptions {
  /** Stop automatically when the candidate stops talking (hands-free mode). */
  autoStop?: boolean
}

export type RecorderState = 'idle' | 'recording' | 'recorded'

export function useRecorder(options: RecorderOptions = {}) {
  const autoStopRef = useRef(!!options.autoStop)
  autoStopRef.current = !!options.autoStop
  const [state, setState] = useState<RecorderState>('idle')
  const [seconds, setSeconds] = useState(0)
  const [level, setLevel] = useState(0)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [error, setError] = useState<string | null>(null)
  const recRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const timer = useRef<number>(0)
  const raf = useRef<number>(0)
  const ctxRef = useRef<AudioContext | null>(null)

  const cleanup = useCallback(() => {
    window.clearInterval(timer.current)
    cancelAnimationFrame(raf.current)
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    void ctxRef.current?.close().catch(() => {})
    ctxRef.current = null
    setLevel(0)
  }, [])

  useEffect(() => () => cleanup(), [cleanup])

  const stop = useCallback(() => {
    if (recRef.current && recRef.current.state !== 'inactive') recRef.current.stop()
  }, [])

  const start = useCallback(async () => {
    setError(null)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('This browser does not support audio recording. Use a recent Chrome, Edge, Firefox or Safari.')
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (e) {
      const name = (e as DOMException).name
      setError(
        name === 'NotAllowedError' || name === 'SecurityError'
          ? 'Microphone access was blocked. Allow the microphone in your browser settings and try again.'
          : name === 'NotFoundError'
            ? 'No microphone was found. Connect one and try again.'
            : 'Could not access the microphone.',
      )
      return
    }
    streamRef.current = stream
    const mimeType = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m))
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    chunks.current = []
    rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data)
    rec.onstop = () => {
      const b = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' })
      cleanup()
      setBlob(b)
      setState('recorded')
    }
    recRef.current = rec

    // live input level for the waveform
    try {
      const ctx = new AudioContext()
      ctxRef.current = ctx
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      ctx.createMediaStreamSource(stream).connect(analyser)
      const buf = new Uint8Array(analyser.fftSize)
      const startedAt = performance.now()
      let lastVoice = 0
      const tick = () => {
        analyser.getByteTimeDomainData(buf)
        let peak = 0
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128))
        const lvl = Math.min(1, peak / 80)
        setLevel(lvl)
        const now = performance.now()
        if (lvl > VOICE_LEVEL) lastVoice = now
        if (autoStopRef.current) {
          const silentFor = now - (lastVoice || startedAt)
          if ((lastVoice && silentFor > SILENCE_STOP_MS) || (!lastVoice && silentFor > NO_SPEECH_STOP_MS)) { stop(); return }
        }
        raf.current = requestAnimationFrame(tick)
      }
      tick()
    } catch { /* level meter is optional */ }

    rec.start(250)
    setSeconds(0)
    setBlob(null)
    setState('recording')
    timer.current = window.setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS) stop()
        return s + 1
      })
    }, 1000)
  }, [cleanup, stop])

  const reset = useCallback(() => {
    setBlob(null)
    setSeconds(0)
    setState('idle')
    setError(null)
  }, [])

  return { state, seconds, level, blob, error, start, stop, reset, maxSeconds: MAX_SECONDS }
}
