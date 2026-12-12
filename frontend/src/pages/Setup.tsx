import { FileText, Loader2, Mic, Upload, X } from 'lucide-react'
import { useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, ErrorBanner, Reveal } from '../components/ui'
import { api } from '../services/api'
import type { InterviewType, Level } from '../types'

const ROLES = ['Python Developer', 'AI/ML Engineer', 'Data Scientist', 'Backend Developer', 'Frontend Developer', 'Full Stack Developer']
const SUGGESTED: Record<string, string[]> = {
  'Python Developer': ['Python basics', 'OOP', 'asyncio', 'Testing', 'Data structures'],
  'AI/ML Engineer': ['Machine learning', 'Deep learning', 'NLP', 'Model evaluation', 'MLOps'],
  'Data Scientist': ['Statistics', 'SQL', 'pandas', 'Feature engineering', 'Experiment design'],
  'Backend Developer': ['REST APIs', 'Databases', 'Caching', 'System design', 'Authentication'],
  'Frontend Developer': ['JavaScript', 'React', 'CSS', 'Accessibility', 'Performance'],
  'Full Stack Developer': ['React', 'Node.js', 'SQL', 'REST APIs', 'Deployment'],
}
const LEVELS: Level[] = ['Beginner', 'Intermediate', 'Experienced']
const TYPES: InterviewType[] = ['Technical', 'Behavioral', 'Mixed']
const DURATIONS = [10, 20, 30] as const

function Segmented<T extends string | number>({ options, value, onChange, suffix = '', name }: { options: readonly T[]; value: T; onChange: (v: T) => void; suffix?: string; name: string }) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-2" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <button type="button" key={o} role="radio" aria-checked={o === value} onClick={() => onChange(o)}
          className={`h-11 rounded-md border px-3 text-sm font-medium transition-all duration-200 active:scale-[0.98] ${o === value ? 'border-terra bg-terra-light text-terra-dark' : 'border-line-strong bg-white text-ink-soft hover:-translate-y-px hover:border-ink-muted hover:text-ink'}`}>
          {o}{suffix}
        </button>
      ))}
    </div>
  )
}

export default function Setup() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const pRole = params.get('role')
  const pLevel = params.get('level') as Level | null
  const pTopics = (params.get('topics') ?? '').split('|').map((t) => t.trim().slice(0, 50)).filter(Boolean).slice(0, 12)
  const practice = pTopics.length > 0
  const [name, setName] = useState('')
  const [role, setRole] = useState(pRole && pRole.length <= 80 ? pRole : ROLES[0])
  const [custom, setCustom] = useState(!!pRole && !ROLES.includes(pRole))
  const [level, setLevel] = useState<Level>(pLevel && LEVELS.includes(pLevel) ? pLevel : 'Intermediate')
  const [type, setType] = useState<InterviewType>('Technical')
  const [duration, setDuration] = useState<10 | 20 | 30>(10)
  const [skills, setSkills] = useState<string[]>(pTopics)
  const [skillInput, setSkillInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [jd, setJd] = useState('')
  const [jdFile, setJdFile] = useState<string | null>(null)
  const [jdBusy, setJdBusy] = useState(false)
  const [jdNote, setJdNote] = useState<{ ok: boolean; text: string } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)

  const addSkill = (s: string) => {
    s = s.trim()
    if (s && !skills.some((x) => x.toLowerCase() === s.toLowerCase()) && skills.length < 12) setSkills([...skills, s])
    setSkillInput('')
  }
  const onSkillKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addSkill(skillInput) }
  }

  const MAX_JD = 6000
  const onFile = async (file: File | undefined) => {
    if (!file) return
    setJdBusy(true); setJdNote(null)
    try {
      const r = await api.extractDocument(file)
      setJd(r.text); setJdFile(file.name)
      setJdNote({ ok: true, text: r.truncated ? `Read ${file.name} — trimmed to the first ${MAX_JD.toLocaleString()} characters.` : `Read ${file.name}. Review the text below before you start.` })
    } catch (err) {
      setJdNote({ ok: false, text: (err as Error).message })
    } finally { setJdBusy(false); if (fileInput.current) fileInput.current.value = '' }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const pending = skillInput.trim()
      const finalSkills = pending && !skills.some((x) => x.toLowerCase() === pending.toLowerCase()) ? [...skills, pending] : skills
      const created = await api.createInterview({ candidate_name: name, role, level, interview_type: type, duration_minutes: duration, skills: finalSkills, job_description: jd.trim() })
      nav(`/interview/${created.id}`)
    } catch (err) {
      setError((err as Error).message); setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-6 sm:py-12">
      <Reveal className="text-center">
        <h1 className="text-4xl font-bold">{practice ? 'Practice your weak topics' : 'Set up your interview'}</h1>
        <p className="mx-auto mt-3 max-w-md text-ink-soft">{practice ? 'We prefilled the topics you scored lowest on. Add your name and begin — you can change anything.' : "Tell us what you're preparing for. The interviewer tailors every question to your choices."}</p>
      </Reveal>
      <Reveal delay={0.08}>
        <form onSubmit={submit} className="card mt-9 space-y-7 sm:!p-8">
          <div>
            <label className="label" htmlFor="name">Your name</label>
            <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="e.g. Alex Morgan" autoComplete="name" />
          </div>
          <div>
            <label className="label" htmlFor="role">Target role</label>
            <select id="role" className="input" value={custom ? '__custom' : role}
              onChange={(e) => { if (e.target.value === '__custom') { setCustom(true); setRole('') } else { setCustom(false); setRole(e.target.value) } }}>
              {ROLES.map((r) => <option key={r}>{r}</option>)}
              <option value="__custom">Custom role…</option>
            </select>
            {custom && <input className="input mt-2" value={role} onChange={(e) => setRole(e.target.value)} required minLength={2} maxLength={80} placeholder="e.g. DevOps Engineer" aria-label="Custom role" autoFocus />}
          </div>
          <div><span className="label">Experience level</span><Segmented name="Experience level" options={LEVELS} value={level} onChange={setLevel} /></div>
          <div><span className="label">Interview type</span><Segmented name="Interview type" options={TYPES} value={type} onChange={setType} /></div>
          <div><span className="label">Duration</span><Segmented name="Duration" options={DURATIONS} value={duration} onChange={setDuration} suffix=" min" /></div>
          <div>
            <label className="label" htmlFor="skill">Focus skills or topics <span className="normal-case tracking-normal text-ink-muted">(optional)</span></label>
            <input id="skill" className="input" value={skillInput} onChange={(e) => setSkillInput(e.target.value)} onKeyDown={onSkillKey} placeholder="Type a skill and press Enter" maxLength={50} />
            <div className="mt-3 flex flex-wrap gap-2">
              {skills.map((s) => (
                <span key={s} className="inline-flex items-center gap-1.5 rounded-md bg-terra-light px-2.5 py-1.5 text-xs font-medium text-terra-dark">
                  {s}<button type="button" aria-label={`Remove ${s}`} onClick={() => setSkills(skills.filter((x) => x !== s))}><X size={12} /></button>
                </span>
              ))}
              {(SUGGESTED[role] ?? []).filter((s) => !skills.includes(s)).map((s) => (
                <button type="button" key={s} onClick={() => addSkill(s)} className="chip !text-ink-soft">+ {s}</button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <label className="label !mb-0" htmlFor="jd">Job description or resume <span className="normal-case tracking-normal text-ink-muted">(optional)</span></label>
              <input ref={fileInput} type="file" accept=".txt,.md,.pdf" className="sr-only" id="jd-file" onChange={(e) => void onFile(e.target.files?.[0])} />
              <label htmlFor="jd-file" className={`btn-secondary btn-sm cursor-pointer ${jdBusy ? 'pointer-events-none opacity-50' : ''}`}>
                {jdBusy ? <Loader2 className="animate-spin" size={13} /> : <Upload size={13} />} Upload file
              </label>
            </div>
            <textarea id="jd" className="input !h-auto min-h-28 resize-y py-3 leading-relaxed" rows={5} value={jd} maxLength={MAX_JD}
              onChange={(e) => { setJd(e.target.value); setJdFile(null); setJdNote(null) }}
              placeholder="Paste the job posting you're preparing for, or your resume, and the interviewer will tailor its questions to it." />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className={jdNote ? (jdNote.ok ? 'text-ok' : 'text-bad') : 'text-ink-muted'}>
                {jdNote ? jdNote.text : <span className="inline-flex items-center gap-1.5"><FileText size={12} /> .txt, .md or .pdf up to 2 MB. Sent to the AI service to write your questions.</span>}
              </span>
              <span className="flex items-center gap-3 text-ink-muted">
                {jd && <button type="button" className="font-semibold uppercase tracking-[0.1em] text-ink-soft hover:text-ink" onClick={() => { setJd(''); setJdFile(null); setJdNote(null) }}>Clear{jdFile ? ` ${jdFile}` : ''}</button>}
                <span className="tabular-nums">{jd.length.toLocaleString()} / {MAX_JD.toLocaleString()}</span>
              </span>
            </div>
          </div>
          {error && <ErrorBanner message={error} />}
          <div className="flex flex-col-reverse items-center justify-between gap-4 border-t border-line pt-6 sm:flex-row">
            <p className="text-xs text-ink-soft">You'll need a microphone and speakers. Chrome or Edge recommended.</p>
            <Button loading={busy} disabled={!name.trim() || !role.trim()} icon={<Mic size={14} />}>Begin interview</Button>
          </div>
        </form>
      </Reveal>
    </div>
  )
}
