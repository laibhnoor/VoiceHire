import { AnimatePresence, motion } from 'framer-motion'
import { Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Button, Logo } from '../components/ui'

const links = [
  { to: '/#features', label: 'Features' },
  { to: '/#how-it-works', label: 'How it works' },
  { to: '/#interview-types', label: 'Interview types' },
]

export default function AppLayout() {
  const loc = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [loc.pathname, loc.hash])
  const live = loc.pathname.startsWith('/interview/')

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-cream/90 backdrop-blur print:hidden">
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-[auto_1fr_auto] items-center gap-6 px-5 sm:px-6">
          <Link to="/" aria-label="VoiceHire home"><Logo /></Link>
          <nav className="hidden items-center justify-center gap-9 md:flex" aria-label="Main">
            {links.map((l) => <Link key={l.to} to={l.to} className="nav-link">{l.label}</Link>)}
          </nav>
          <div className="flex items-center justify-end gap-5">
            <NavLink to="/history" className={({ isActive }) => `nav-link hidden sm:block ${isActive ? '!text-ink after:scale-x-100' : ''}`}>History</NavLink>
            <Button variant="dark" to="/setup" className="btn-sm">Get started</Button>
            <button className="grid h-10 w-10 place-items-center rounded-md border border-line-strong transition-colors hover:bg-white md:hidden" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Toggle menu">
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
        <AnimatePresence>
          {open && (
            <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t border-line bg-cream md:hidden" aria-label="Mobile">
              <div className="flex flex-col px-5 py-2 sm:px-6">
                {[...links, { to: '/history', label: 'History' }, { to: '/setup', label: 'New interview' }].map((l) => (
                  <Link key={l.to} to={l.to} className="nav-link w-fit py-3">{l.label}</Link>
                ))}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <AnimatePresence mode="wait">
        <motion.main key={loc.pathname} className="flex-1" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
          <Outlet />
        </motion.main>
      </AnimatePresence>

      {!live && (
        <footer className="border-t border-line print:hidden">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-8 sm:px-6 text-xs text-ink-soft sm:flex-row">
            <Logo className="!text-xs" />
            <p>Practice interviews with an AI that listens. Scores reflect your answers only — never your voice or personality.</p>
          </div>
        </footer>
      )}
    </div>
  )
}
