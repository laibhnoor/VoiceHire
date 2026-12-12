import { motion } from 'framer-motion'
import { ArrowRight, BarChart3, BrainCircuit, CheckCircle2, ChevronRight, History as HistoryIcon, Mic, Sparkles, TrendingUp, Volume2 } from 'lucide-react'
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { Button, Eyebrow, Reveal, ScoreBar, Waveform } from '../components/ui'

const steps = [
  { n: '01', icon: ChevronRight, title: 'Choose your interview', text: 'Select a job role, experience level and interview type.' },
  { n: '02', icon: Mic, title: 'Start talking', text: 'Our AI interviewer asks questions, listens to your answers and adapts the conversation.' },
  { n: '03', icon: TrendingUp, title: 'Improve your performance', text: 'Receive detailed evaluations, identify knowledge gaps and track your progress.' },
]

const roles = ['Python Developer', 'AI/ML Engineer', 'Data Scientist', 'Backend Developer', 'Frontend Developer', 'Full Stack Developer']
const types = [
  { t: 'Technical', d: 'Concepts, problem solving and role-specific depth, adjusted to your level.' },
  { t: 'Behavioral', d: 'Real-experience questions about teamwork, ownership and decisions.' },
  { t: 'Mixed', d: 'A realistic blend of technical and behavioral questions in one session.' },
]

/** Illustrative composition of the real product screens (sample content, not user data). */
function ProductPreview() {
  return (
    <div className="relative mx-auto mt-16 max-w-5xl text-left" aria-label="Preview of the VoiceHire interface">
            <div className="grid items-stretch gap-4 md:grid-cols-[0.85fr_1.25fr_0.95fr]">
        <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.05 }}
          className="hidden flex-col rounded-lg border border-line bg-white p-5 shadow-soft md:flex">
          <div className="text-xs font-semibold text-ink">Interview setup</div>
          <div className="mt-4 flex flex-1 flex-col justify-between gap-3">
            {[['Role', 'Backend Developer'], ['Level', 'Intermediate'], ['Type', 'Technical'], ['Duration', '20 min']].map(([k, v]) => (
              <div key={k}><div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">{k}</div>
                <div className="mt-1 rounded-md border border-line-strong px-3 py-2 text-xs text-ink">{v}</div></div>
            ))}
            <div className="rounded-md bg-terra py-2 text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-white">Begin interview</div>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          className="relative z-[1] flex flex-col rounded-lg border border-line bg-white p-5 shadow-lift">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-ink">Interview report</div>
            <span className="rounded bg-ok-light px-2 py-0.5 text-[10px] font-semibold text-ok">Completed</span>
          </div>
          <div className="mt-4 rounded-md border border-line bg-cream p-3 text-xs leading-relaxed text-ink-soft">
            Solid grasp of fundamentals. Needs more depth on concurrency trade-offs and failure handling.
          </div>
          <div className="mt-4 grid grid-cols-[1fr_auto] items-center gap-5">
            <div className="space-y-3">
              <ScoreBar label="Technical accuracy" value={8} />
              <ScoreBar label="Completeness" value={6} />
              <ScoreBar label="Relevance" value={9} />
              <ScoreBar label="Clarity" value={7} />
            </div>
            <div className="rounded-lg border border-line p-4 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Overall</div>
              <div className="font-display text-3xl font-bold text-terra">74</div>
              <div className="text-[10px] text-ink-muted">/ 100</div>
            </div>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.1 }}
          className="flex flex-col rounded-lg border border-ink bg-ink p-5 text-white shadow-soft">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.12em]">
            <span className="text-white/60">Live interview</span><span className="flex items-center gap-1.5 text-terra"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-terra" /> Rec</span>
          </div>
          <p className="mt-4 font-display text-base font-medium leading-snug">How would you design an API that stays reliable when a downstream service is slow?</p>
          <div className="my-4"><Waveform mode="speaking" /></div>
          <div className="mt-auto grid h-11 w-11 place-items-center rounded-full bg-terra"><Mic size={18} /></div>
        </motion.div>
      </div>
      <p className="mt-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Illustrative example — sample content, not real results</p>
    </div>
  )
}

const features = [
  { icon: Volume2, title: 'Natural voice conversations', text: 'The interviewer speaks every question aloud and listens to your spoken answer — genuinely voice-first, not a chat box with a mic icon.', span: 'lg:col-span-2' },
  { icon: BrainCircuit, title: 'Adaptive AI questioning', text: 'Follow-ups probe the gaps in your answers and difficulty rises or falls with your performance.', span: '' },
  { icon: BarChart3, title: 'Intelligent answer evaluation', text: 'Each answer is scored for accuracy, completeness, relevance and clarity. Length alone is never rewarded.', span: '' },
  { icon: HistoryIcon, title: 'Interview history', text: 'Every session is saved so you can revisit the full transcript and report.', span: '' },
  { icon: TrendingUp, title: 'Performance tracking', text: 'Compare scores across sessions and watch real progress, not made-up trends.', span: '' },
  { icon: Sparkles, title: 'Personalized feedback', text: 'See what you got right, what was missing, and a stronger example answer for every question, with a tailored study plan.', span: 'lg:col-span-2' },
]

export default function Landing() {
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 60)
    else window.scrollTo(0, 0)
  }, [hash])

  return (
    <div>
      <section className="mx-auto max-w-6xl px-5 pb-20 pt-14 text-center sm:px-6 sm:pt-20">
        <Reveal><Eyebrow icon={<Sparkles size={12} />}>AI-powered interview platform</Eyebrow></Reveal>
        <Reveal delay={0.08}>
          <h1 className="mx-auto mt-8 max-w-4xl text-[2.4rem] font-bold leading-[1.08] sm:text-[3.4rem]">
            Real Conversations.<br />Better Interview <span className="text-terra">Preparation.</span>
          </h1>
        </Reveal>
        <Reveal delay={0.16}>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">
            Practice with an AI interviewer that listens, adapts, and helps you become interview-ready through intelligent voice conversations.
          </p>
        </Reveal>
        <Reveal delay={0.24} className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          <Button to="/setup" icon={<Mic size={14} />}>Start your interview</Button>
          <Button variant="secondary" to="/#how-it-works">Explore how it works <ArrowRight size={14} /></Button>
        </Reveal>
        <ProductPreview />
      </section>

      <section id="how-it-works" className="border-y border-line bg-sand/60 py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="text-center"><h2 className="text-3xl font-bold sm:text-4xl">How it works</h2>
            <p className="mx-auto mt-3 max-w-md text-ink-soft">Three steps from setup to a report you can act on.</p></div>
          <ol className="mt-12 grid gap-5 md:grid-cols-3">
            {steps.map((s, i) => (
              <motion.li key={s.n} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.08 }} className="card card-hover">
                <div className="flex items-center justify-between"><span className="font-display text-sm font-bold tracking-widest text-terra">{s.n}</span>
                  <span className="grid h-9 w-9 place-items-center rounded-md bg-terra-light text-terra-dark"><s.icon size={17} /></span></div>
                <h3 className="mt-6 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{s.text}</p>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-5 py-20 sm:px-6">
        <div className="max-w-xl"><h2 className="text-3xl font-bold sm:text-4xl">Built to make you interview-ready</h2>
          <p className="mt-3 text-ink-soft">Everything you need to practice out loud, understand your gaps and keep improving.</p></div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f, i) => (
            <motion.div key={f.title} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (i % 3) * 0.06 }}
              className={`card card-hover ${f.span} ${i === 0 ? 'bg-terra-light/60' : ''}`}>
              <f.icon size={20} className="text-terra" />
              <h3 className="mt-5 text-base font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">{f.text}</p>
            </motion.div>
          ))}
        </div>
      </section>

      <section id="interview-types" className="border-t border-line bg-sand/60 py-20">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-6 md:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold sm:text-4xl">Interviews for your role</h2>
            <p className="mt-3 text-ink-soft">Pick a preset role or enter your own, and choose the focus skills you want to be asked about.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              {roles.map((r) => <span key={r} className="rounded-md border border-line-strong bg-white px-3 py-1.5 text-xs font-medium text-ink">{r}</span>)}
              <span className="rounded-md border border-dashed border-line-strong px-3 py-1.5 text-xs text-ink-soft">+ any custom role</span>
            </div>
          </div>
          <div className="space-y-3">
            {types.map((t) => (
              <div key={t.t} className="card card-hover flex gap-4">
                <CheckCircle2 className="mt-0.5 shrink-0 text-ok" size={18} />
                <div><h3 className="font-semibold">{t.t}</h3><p className="mt-1 text-sm text-ink-soft">{t.d}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-5 py-20 text-center sm:px-6">
        <h2 className="text-3xl font-bold sm:text-4xl">Ready for your first conversation?</h2>
        <p className="mt-3 text-ink-soft">Ten minutes is enough to find out where you stand.</p>
        <div className="mt-8"><Button to="/setup" icon={<Mic size={14} />}>Start your interview</Button></div>
      </section>
    </div>
  )
}
