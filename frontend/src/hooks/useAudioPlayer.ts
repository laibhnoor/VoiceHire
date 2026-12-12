import { useCallback, useEffect, useRef, useState } from 'react'

export function useAudioPlayer() {
  const el = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    const a = new Audio()
    a.onplay = () => setPlaying(true)
    a.onpause = () => setPlaying(false)
    a.onended = () => setPlaying(false)
    a.onerror = () => {
      setPlaying(false)
      if (a.src) setError('Could not load the interviewer audio. You can still read the question.')
    }
    el.current = a
    return () => { a.pause(); a.src = '' }
  }, [])

  const play = useCallback(async (url: string) => {
    const a = el.current
    if (!a) return
    setError(null)
    setBlocked(false)
    a.src = url
    try {
      await a.play()
    } catch (e) {
      if ((e as DOMException).name === 'NotAllowedError') setBlocked(true)
      else setError('Could not play the interviewer audio. You can still read the question.')
    }
  }, [])

  const stop = useCallback(() => { el.current?.pause() }, [])
  return { play, stop, playing, error, blocked }
}
