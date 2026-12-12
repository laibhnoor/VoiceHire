import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, BookOpen, Check, CheckCircle2, ChevronDown, Copy, Download, Lightbulb, Repeat, Target } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button, ErrorBanner, Reveal, ScoreBar, ScoreRing, Skeleton, fmtDateTime } from '../components/ui'
import { api } from '../services/api'
import { practiceLink } from '../services/practice'
import type { AnswerReview, Report } from '../types'

function Panel({ title, items, icon: Icon, tone, className = '' }: { title: string; items: string[]; icon: ComponentType<{ size?: number }>; tone: string; className?: string }) {
  return (
    <div className={`card ${className}`}>
      <h3 className={`flex items-center gap-2 text-sm font-semibold ${tone}`}><Icon size={17} /> <span className="text-ink">{title}</span></h3>
      {items.length ? <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-ink-soft">{items.map((s, i) => <li key={i} className="flex gap-2.5"><span className={`mt-2 h-1 w-1 shrink-0 rounded-full bg-current ${tone}`} />{s}</li>)}</ul>
        : <p className="mt-4 text-sm text-ink-muted">Nothing to report.</p>}
    </div>
  )
}

function Bullets({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  if (!items.length) return null
  return <div><div className={`label !mb-1.5 ${tone}`}>{title}</div><ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">{items.map((x, k) => <li key={k}>{x}</li>)}</ul></div>
}

function Answer({ a, i, forceOpen }: { a: AnswerReview; i: number; forceOpen: boolean }) {
  const [open, setOpen] = useState(false)
  const shown = open || forceOpen
  const s = a.scores.overall
  const tone = s >= 75 ? 'bg-ok-light text-ok' : s >= 45 ? 'bg-terra-light text-terra-dark' : 'bg-warn-light text-warn'
  return (
    <div className="card card-hover !p-0">
      <button className="flex w-full items-center gap-4 p-5 text-left" onClick={() => setOpen(!open)} aria-expanded={shown}>
        <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-md font-display text-base font-bold transition-colors ${tone}`}>{Math.round(s)}</div>
        <div className="min-w-0 flex-1">
          <div className="text-xs text-ink-muted">Question {i + 1} · {a.topic} · difficulty {a.difficulty}/5</div>
          <div className="truncate font-medium">{a.question}</div>
        </div>
        <ChevronDown className={`shrink-0 text-ink-soft transition print:hidden ${shown ? 'rotate-180' : ''}`} size={18} />
      </button>
      {forceOpen ? (
        // Printing: render statically so no height animation can clip the content.
        <div className="space-y-5 border-t border-line p-5">
          <div><div className="label">Your answer</div><p className="text-sm leading-relaxed text-ink">{a.answer}</p></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <ScoreBar label="Technical accuracy" value={a.scores.technical_accuracy} />
            <ScoreBar label="Completeness" value={a.scores.completeness} />
            <ScoreBar label="Relevance" value={a.scores.relevance} />
            <ScoreBar label="Clarity" value={a.scores.clarity} />
          </div>
          <Bullets title="What you got right" items={a.right} tone="!text-ok" />
          <Bullets title="What was missing" items={a.missing} tone="!text-warn" />
          <Bullets title="Incorrect statements" items={a.incorrect} tone="!text-bad" />
          <div className="rounded-md border border-line bg-cream p-4"><div className="label">Improved example answer</div><p className="text-sm leading-relaxed">{a.improved_answer}</p></div>
          <p className="text-sm text-ink-soft"><span className="font-semibold text-ink">How to improve: </span>{a.how_to_improve}</p>
        </div>
      ) : (
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="space-y-5 border-t border-line p-5">
              <div><div className="label">Your answer</div><p className="text-sm leading-relaxed text-ink">{a.answer}</p></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <ScoreBar label="Technical accuracy" value={a.scores.technical_accuracy} />
                <ScoreBar label="Completeness" value={a.scores.completeness} />
                <ScoreBar label="Relevance" value={a.scores.relevance} />
                <ScoreBar label="Clarity" value={a.scores.clarity} />
              </div>
              <Bullets title="What you got right" items={a.right} tone="!text-ok" />
              <Bullets title="What was missing" items={a.missing} tone="!text-warn" />
              <Bullets title="Incorrect statements" items={a.incorrect} tone="!text-bad" />
              <div className="rounded-md border border-line bg-cream p-4"><div className="label">Improved example answer</div><p className="text-sm leading-relaxed">{a.improved_answer}</p></div>
              <p className="text-sm text-ink-soft"><span className="font-semibold text-ink">How to improve: </span>{a.how_to_improve}</p>
            </div>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  )
}

function Meta({ children }: { children: ReactNode }) { return <span className="rounded bg-sand px-2 py-1 text-xs text-ink-soft">{children}</span> }

/** Plain-text version of the report for pasting into notes or an email. */
function summaryText(r: Report): string {
  const list = (title: string, items: string[]) => (items.length ? `\n${title}\n${items.map((x) => `- ${x}`).join('\n')}\n` : '')
  return [
    `Interview report: ${r.candidate_name} — ${r.role} (${r.level}, ${r.interview_type})`,
    `Date: ${fmtDateTime(r.date)}${r.actual_duration_minutes ? ` · ${r.actual_duration_minutes.toFixed(1)} min` : ''} · ${r.answers.length} answers`,
    r.overall_score === null ? 'Overall score: n/a (no answers recorded)' : `Overall score: ${Math.round(r.overall_score)}/100`,
    r.averages ? `Technical accuracy ${r.averages.technical_accuracy}/10 · Completeness ${r.averages.completeness}/10 · Relevance ${r.averages.relevance}/10 · Clarity ${r.averages.clarity}/10` : '',
    `\n${r.summary}`,
    list('Strengths', r.strengths), list('Areas for improvement', r.weak_areas), list('Incorrect concepts', r.incorrect_concepts),
    list('Suggested learning topics', r.learning_topics), list('Preparation plan', r.recommendations),
  ].filter((x) => x !== '').join('\n').trim()
}

export default function Results() {
  const { id = '' } = useParams()
  const [r, setR] = useState<Report | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [printing, setPrinting] = useState(false)
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle')
  useEffect(() => { api.getReport(id).then(setR).catch((e) => setErr(e.message)) }, [id])

  // Expand every answer while printing (also covers Ctrl+P / the browser's own print command).
  useEffect(() => {
    const before = () => setPrinting(true)
    const after = () => setPrinting(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after) }
  }, [])
  const downloadPdf = () => {
    setPrinting(true)
    setTimeout(() => window.print(), 250) // let React render the expanded answers first
  }
  const copySummary = async () => {
    if (!r) return
    try { await navigator.clipboard.writeText(summaryText(r)); setCopied('ok') } catch { setCopied('fail') }
    setTimeout(() => setCopied('idle'), 2500)
  }

  if (err) return <div className="page max-w-xl"><ErrorBanner message={err} action={<Link to={`/interview/${id}`} className="text-xs font-semibold uppercase underline">Back to interview</Link>} /></div>
  if (!r) return <div className="page space-y-5"><Skeleton className="h-48" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>

  return (
    <div className="page space-y-6">
      <Reveal>
        <div className="card flex flex-col items-center gap-8 sm:flex-row sm:!p-8">
          <ScoreRing value={r.overall_score} size={156} />
          <div className="flex-1 text-center sm:text-left">
            <div className="flex items-center justify-between gap-3">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-terra-dark">Interview report <span className="hidden print:inline">· VoiceHire</span></div>
              <div className="flex gap-2 print:hidden">
                <button onClick={copySummary} className="btn-secondary btn-sm" aria-live="polite">
                  {copied === 'ok' ? <Check size={13} className="text-ok" /> : <Copy size={13} />}{copied === 'ok' ? 'Copied' : copied === 'fail' ? 'Copy failed' : 'Copy summary'}
                </button>
                <button onClick={downloadPdf} className="btn-secondary btn-sm"><Download size={13} /> Download PDF</button>
              </div>
            </div>
            <h1 className="mt-1 text-3xl font-bold">{r.candidate_name} · {r.role}</h1>
            <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
              <Meta>{r.level}</Meta><Meta>{r.interview_type}</Meta><Meta>{fmtDateTime(r.date)}</Meta>
              {r.actual_duration_minutes ? <Meta>{r.actual_duration_minutes.toFixed(1)} min</Meta> : null}
              <Meta>{r.answers.length} answers</Meta>{r.status === 'ended_early' && <Meta>Ended early</Meta>}
            </div>
            <p className="mt-5 leading-relaxed text-ink-soft">{r.summary}</p>
            {r.overall_score === null && <p className="mt-2 text-sm text-warn">No answers were recorded, so no score is available.</p>}
          </div>
        </div>
      </Reveal>

      {r.averages && (
        <Reveal delay={0.06}>
          <div className="card grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <ScoreBar label="Technical accuracy" value={r.averages.technical_accuracy} />
            <ScoreBar label="Answer completeness" value={r.averages.completeness} />
            <ScoreBar label="Relevance" value={r.averages.relevance} />
            <ScoreBar label="Communication clarity" value={r.averages.clarity} />
          </div>
        </Reveal>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Strengths" items={r.strengths} icon={CheckCircle2} tone="text-ok" />
        <Panel title="Areas for improvement" items={r.weak_areas} icon={Target} tone="text-warn" />
        <Panel title="Incorrect concepts" items={r.incorrect_concepts} icon={AlertCircle} tone="text-bad" />
        <Panel title="Suggested learning topics" items={r.learning_topics} icon={BookOpen} tone="text-terra" />
      </div>
      <Panel title="Personalized preparation plan" items={r.recommendations} icon={Lightbulb} tone="text-terra" />

      <div>
        <h2 className="mb-4 text-xl font-semibold">Question-by-question review</h2>
        <div className="space-y-3">{r.answers.map((a, i) => <Answer key={i} a={a} i={i} forceOpen={printing} />)}</div>
      </div>
      <div className="flex flex-wrap gap-3 print:hidden">
        {r.weak_topics.length > 0 && <Button to={practiceLink({ topics: r.weak_topics, role: r.role, level: r.level })} icon={<Repeat size={14} />}>Practice weak topics</Button>}
        <Button variant={r.weak_topics.length > 0 ? 'secondary' : 'primary'} to="/setup">Practice again</Button>
        <Button variant="secondary" to="/history">All interviews</Button>
      </div>
    </div>
  )
}
