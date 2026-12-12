import { motion } from 'framer-motion'
import { AlertTriangle, Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router-dom'

type Variant = 'primary' | 'dark' | 'secondary' | 'danger'

const VARIANT_CLASS: Record<Variant, string> = {
  primary: 'btn-primary',
  dark: 'btn-dark',
  secondary: 'btn-secondary',
  danger: 'btn-danger',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  loading?: boolean
  to?: string
  icon?: ReactNode
}

/** Shared button: terracotta primary, secondary, dark and danger variants with a loading state. */
export function Button({ variant = 'primary', loading, to, icon, children, className = '', disabled, ...rest }: ButtonProps) {
  const cls = `${VARIANT_CLASS[variant]} ${className}`
  if (to) return <Link to={to} className={cls}>{icon}{children}</Link>
  return (
    <button className={cls} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 className="animate-spin" size={15} /> : icon}
      {children}
    </button>
  )
}

export function Eyebrow({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return <span className="eyebrow">{icon}{children}</span>
}

/** Fade/slide-in wrapper used for page and section transitions. */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-md bg-sand ${className}`} aria-hidden>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/60 to-transparent" />
    </div>
  )
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sm text-ink-soft" role="status">
      <Loader2 className="animate-spin text-terra" size={18} /> {label ?? 'Loading…'}
    </div>
  )
}

export function ErrorBanner({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg border border-bad/30 bg-bad-light p-4 text-sm text-bad">
      <AlertTriangle size={17} className="mt-0.5 shrink-0" />
      <div className="flex-1 text-ink">{message}</div>
      {action}
    </div>
  )
}

export function ScoreRing({ value, size = 150, label }: { value: number | null; size?: number; label?: string }) {
  const r = size / 2 - 9
  const c = 2 * Math.PI * r
  const v = value ?? 0
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#E5E1DA" strokeWidth="8" fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} stroke="#C9684F" strokeWidth="8" fill="none" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v / 100) }}
          transition={{ duration: 1, ease: 'easeOut' }} />
      </svg>
      <div className="absolute text-center">
        <div className="font-display text-4xl font-bold text-ink">{value === null ? '—' : Math.round(v)}</div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">{label ?? 'out of 100'}</div>
      </div>
    </div>
  )
}

/** Horizontal score bar; colour reflects performance (green strong, terracotta mid, amber low). */
export function ScoreBar({ label, value, max = 10 }: { label: string; value: number; max?: number }) {
  const pct = (value / max) * 100
  const color = pct >= 75 ? 'bg-ok' : pct >= 45 ? 'bg-terra' : 'bg-warn'
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs">
        <span className="text-ink-soft">{label}</span>
        <span className="font-semibold tabular-nums text-ink">{Number.isInteger(value) ? value : value.toFixed(1)}/{max}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-sand">
        <motion.div className={`h-full rounded-full ${color}`} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8, ease: 'easeOut' }} />
      </div>
    </div>
  )
}

export type WaveMode = 'idle' | 'speaking' | 'recording' | 'processing'

/** Audio visualisation. `speaking`/`processing` are state animations; `recording` follows the live mic level. */
export function Waveform({ mode, level = 0 }: { mode: WaveMode; level?: number }) {
  const bars = 40
  return (
    <div className="flex h-16 items-center justify-center gap-[3px]" aria-hidden>
      {Array.from({ length: bars }, (_, i) => {
        const env = 0.35 + 0.65 * Math.abs(Math.sin(i * 0.55))
        if (mode === 'recording') {
          const h = 4 + level * 56 * env
          return <span key={i} className="w-[3px] rounded-full bg-terra transition-[height] duration-100" style={{ height: h }} />
        }
        if (mode === 'idle') return <span key={i} className="h-1 w-[3px] rounded-full bg-line-strong" />
        const cls = mode === 'speaking' ? 'bg-terra/80' : 'bg-ink-muted/60'
        return (
          <span key={i} className={`h-full w-[3px] origin-center animate-wave rounded-full ${cls}`}
            style={{ animationDelay: `${(i % 9) * 0.09}s`, animationDuration: mode === 'processing' ? '1.6s' : `${0.8 + (i % 5) * 0.12}s`, maxHeight: `${28 + env * 36}px` }} />
        )
      })}
    </div>
  )
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 font-display text-[15px] font-bold uppercase tracking-[0.14em] text-ink ${className}`}>
      <span className="flex h-5 items-end gap-[2px]" aria-hidden>
        {[8, 16, 11, 20, 13, 7].map((h, i) => <span key={i} className="w-[2.5px] rounded-full bg-terra" style={{ height: h }} />)}
      </span>
      VoiceHire
    </span>
  )
}

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
