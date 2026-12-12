import type { InterviewCreate, InterviewDetail, InterviewSummary, Report, StartResponse, TopicProgress, TurnResponse } from '../types'

export class ApiError extends Error {
  status: number
  code: string
  constructor(message: string, status: number, code: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, init)
  } catch {
    throw new ApiError('Cannot reach the server. Is the backend running?', 0, 'network')
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    let code = 'error'
    try {
      const body = await res.json()
      if (body?.error) { msg = body.error.message; code = body.error.code }
      else if (Array.isArray(body?.detail)) msg = body.detail.map((d: { msg: string }) => d.msg).join('; ')
    } catch { /* non-JSON error */ }
    throw new ApiError(msg, res.status, code)
  }
  return res.json() as Promise<T>
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  createInterview: (b: InterviewCreate) => request<InterviewSummary>('/interviews', json(b)),
  listInterviews: () => request<InterviewSummary[]>('/interviews'),
  getInterview: (id: string) => request<InterviewDetail>(`/interviews/${id}`),
  start: (id: string) => request<StartResponse>(`/interviews/${id}/start`, { method: 'POST' }),
  end: (id: string) => request<TurnResponse>(`/interviews/${id}/end`, { method: 'POST' }),
  getReport: (id: string) => request<Report>(`/interviews/${id}/report`),
  /** Speech-to-text only: lets the candidate review and edit the transcript before submitting. */
  transcribe: (id: string, blob: Blob) => {
    const ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm'
    const form = new FormData()
    form.append('audio', blob, `answer.${ext}`)
    return request<{ transcript: string }>(`/interviews/${id}/transcribe`, { method: 'POST', body: form })
  },
  /** Submit the reviewed answer text for evaluation. */
  submitAnswer: (id: string, text: string, turn: number) => {
    const form = new FormData()
    form.append('text', text)
    form.append('turn', String(turn))
    return request<TurnResponse>(`/interviews/${id}/audio`, { method: 'POST', body: form })
  },
  /** Extract plain text from an uploaded job description / resume (txt, md, pdf). */
  extractDocument: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<{ text: string; chars: number; truncated: boolean }>('/documents/extract', { method: 'POST', body: form })
  },
  topicProgress: () => request<TopicProgress>('/progress/topics'),
  health: () => request<Record<string, unknown>>('/health'),
}
