import { ArrowRight, Mic } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { practiceLink } from '../services/practice'
import { Button, ErrorBanner, Reveal, Skeleton, fmtDate } from '../components/ui'
import { api } from '../services/api'
import type { InterviewSummary, TopicProgress } from '../types'

const statusMeta: Record<string, { label: string; cls: string }> = {
  created: { label: 'Not started', cls: 'bg-sand text-ink-soft' },
  in_progress: { label: 'In progress', cls: 'bg-warn-light text-warn' },
  completed: { label: 'Completed', cls: 'bg-ok-light text-ok' },
  ended_early: { label: 'Ended early', cls: 'bg-sand text-ink-soft' },
}

/** Score trend over real, scored interviews only (oldest → newest). */
function Trend({ items }: { items: InterviewSummary[] }) {
  const w = 640, h = 150, px = 28, py = 18
  const pts = items.map((it, i) => [px + (i * (w - 2 * px)) / (items.length - 1), h - py - ((it.overall_score as number) / 100) * (h - 2 * py)])
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Overall score for each interview over time">
      {[0, 50, 100].map((g) => {
        const y = h - py - (g / 100) * (h - 2 * py)
        return <g key={g}><line x1={px} x2={w - px} y1={y} y2={y} stroke="#E5E1DA" strokeDasharray="3 4" /><text x={0} y={y + 3} fontSize="9" fill="#A19B94">{g}</text></g>
      })}
      <polyline points={pts.map((q) => q.join(',')).join(' ')} fill="none" stroke="#C9684F" strokeWidth="2" strokeLinejoin="round" />
      {pts.map(([x, y], i) => <g key={items[i].id}><circle cx={x} cy={y} r="4.5" fill="#fff" stroke="#C9684F" strokeWidth="2" /><title>{`${items[i].role} · ${fmtDate(items[i].created_at)} · ${Math.round(items[i].overall_score as number)}`}</title></g>)}
    </svg>
  )
}

export default function History() {
  const [rows, setRows] = useState<InterviewSummary[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [topics, setTopics] = useState<TopicProgress | null>(null)
  useEffect(() => { api.listInterviews().then(setRows).catch((e) => setErr(e.message)) }, [])
  useEffect(() => { api.topicProgress().then(setTopics).catch(() => setTopics(null)) }, [])

  if (err) return <div className="page max-w-xl"><ErrorBanner message={err} /></div>
  if (!rows) return <div className="page space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-40" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>

  const scored = rows.filter((r) => r.overall_score !== null).slice().reverse()
  const scores = scored.map((r) => r.overall_score as number)
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null
  const best = scores.length ? Math.max(...scores) : null
  const delta = scores.length >= 2 ? scores[scores.length - 1] - scores[scores.length - 2] : null
  const prevScore = (i: number) => {
    for (let j = i + 1; j < rows.length; j++) if (rows[j].role === rows[i].role && rows[j].overall_score !== null) return rows[j].overall_score
    return null
  }

  return (
    <div className="page">
      <Reveal className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-4xl font-bold">Interview history</h1><p className="mt-2 text-ink-soft">{rows.length} interview{rows.length === 1 ? '' : 's'} · {scores.length} scored</p></div>
        <Button to="/setup" icon={<Mic size={14} />}>New interview</Button>
      </Reveal>

      {scores.length > 0 && (
        <Reveal delay={0.06} className="mt-8">
          <div className="card">
            <div className="grid gap-6 sm:grid-cols-3">
              <div><div className="label !mb-1">Average score</div><div className="font-display text-3xl font-bold">{avg!.toFixed(0)}</div></div>
              <div><div className="label !mb-1">Best score</div><div className="font-display text-3xl font-bold text-terra">{best!.toFixed(0)}</div></div>
              <div><div className="label !mb-1">Latest vs previous</div>
                {delta === null ? <div className="font-display text-3xl font-bold text-ink-muted">—</div>
                  : <div className={`font-display text-3xl font-bold ${delta >= 0 ? 'text-ok' : 'text-warn'}`}>{delta >= 0 ? '+' : ''}{delta.toFixed(0)}</div>}</div>
            </div>
            {scored.length >= 2 ? <div className="mt-6 border-t border-line pt-5"><div className="label">Score trend</div><Trend items={scored} /></div>
              : <p className="mt-5 border-t border-line pt-4 text-sm text-ink-soft">Complete another interview to see your score trend.</p>}
          </div>
        </Reveal>
      )}

      {topics && topics.topics.length > 0 && (
        <Reveal delay={0.1} className="mt-6">
          <div className="card">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">Topic performance</h2>
                <p className="mt-1 text-sm text-ink-soft">From {topics.answered} answer{topics.answered === 1 ? '' : 's'} across {topics.interviews} finished interview{topics.interviews === 1 ? '' : 's'}. Weakest first.</p>
              </div>
              {topics.topics.some((t) => t.needs_work) && (
                <Button variant="secondary" className="btn-sm" to={practiceLink({ topics: topics.topics.filter((t) => t.needs_work).map((t) => t.topic), role: topics.practice_role, level: topics.practice_level })}>
                  Practice weak topics <ArrowRight size={13} />
                </Button>
              )}
            </div>
            <ul className="mt-5 grid gap-x-10 gap-y-4 md:grid-cols-2">
              {topics.topics.slice(0, 10).map((t) => {
                const change = t.attempts >= 2 ? t.latest - t.first : null
                return (
                  <li key={t.topic}>
                    <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate font-medium" title={t.topic}>{t.topic}</span>
                      <span className="shrink-0 text-xs tabular-nums text-ink-soft">
                        {t.attempts}× · <span className="font-semibold text-ink">{Math.round(t.average)}</span>
                        {change !== null && <span className={change >= 0 ? 'text-ok' : 'text-warn'}> {change >= 0 ? '↑' : '↓'}{Math.abs(Math.round(change))}</span>}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-sand"><div className={`h-full rounded-full transition-all duration-700 ${t.needs_work ? 'bg-warn' : 'bg-ok'}`} style={{ width: `${Math.max(3, t.average)}%` }} /></div>
                  </li>
                )
              })}
            </ul>
          </div>
        </Reveal>
      )}

      {rows.length === 0 ? (
        <div className="card mt-8 py-14 text-center">
          <p className="text-ink-soft">No interviews yet.</p>
          <Button className="mt-5" to="/setup">Start your first interview</Button>
        </div>
      ) : (
        <div className="mt-8 space-y-3">
          {rows.map((r, i) => {
            const prev = prevScore(i)
            const d = r.overall_score !== null && prev !== null ? r.overall_score - prev : null
            const finished = r.status === 'completed' || r.status === 'ended_early'
            const meta = statusMeta[r.status]
            return (
              <Reveal key={r.id} delay={Math.min(i, 6) * 0.03}>
                <div className="card card-hover flex flex-wrap items-center gap-x-5 gap-y-3">
                  <div className={`grid h-14 w-14 shrink-0 place-items-center rounded-md font-display text-xl font-bold ${r.overall_score === null ? 'bg-sand text-ink-muted' : 'bg-terra-light text-terra-dark'}`}>{r.overall_score === null ? '—' : Math.round(r.overall_score)}</div>
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="truncate font-semibold">{r.role}</div>
                    <div className="mt-0.5 text-xs text-ink-soft">{r.candidate_name} · {r.level} · {r.interview_type}</div>
                    <div className="mt-0.5 text-xs text-ink-muted">{fmtDate(r.created_at)} · {r.actual_minutes != null ? `${r.actual_minutes.toFixed(1)} min` : `${r.duration_minutes} min planned`} · {r.answered} answers</div>
                  </div>
                  <div className="flex items-center gap-4 sm:ml-auto">
                  <span className={`w-24 rounded px-2 py-1 text-center text-[11px] font-semibold ${meta.cls}`}>{meta.label}</span>
                  <span className={`hidden w-28 text-right text-xs font-semibold md:block ${d !== null && d >= 0 ? 'text-ok' : 'text-warn'}`}>{d !== null ? `${d >= 0 ? '+' : ''}${d.toFixed(0)} vs previous` : ''}</span>
                  <Link to={finished ? `/results/${r.id}` : `/interview/${r.id}`} className="btn-secondary btn-sm w-36">
                    {finished ? 'View report' : r.status === 'created' ? 'Start' : 'Resume'} <ArrowRight size={13} />
                  </Link>
                  </div>
                </div>
              </Reveal>
            )
          })}
        </div>
      )}
    </div>
  )
}
