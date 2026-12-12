/** Build a /setup link that prefills a practice interview focused on the given topics. */
export function practiceLink(opts: { topics: string[]; role?: string | null; level?: string | null }): string {
  const q = new URLSearchParams()
  if (opts.role) q.set('role', opts.role)
  if (opts.level) q.set('level', opts.level)
  if (opts.topics.length) q.set('topics', opts.topics.slice(0, 6).join('|'))
  return `/setup?${q.toString()}`
}
