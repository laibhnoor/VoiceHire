export type Level = 'Beginner' | 'Intermediate' | 'Experienced'
export type InterviewType = 'Technical' | 'Behavioral' | 'Mixed'

export interface InterviewCreate {
  candidate_name: string
  role: string
  level: Level
  interview_type: InterviewType
  duration_minutes: 10 | 20 | 30
  skills: string[]
  job_description?: string
}

export interface Message {
  id: string
  seq: number
  role: 'interviewer' | 'candidate'
  text: string
  audio_url: string | null
  created_at: string
}

export interface Progress {
  answered: number
  planned_questions: number
  elapsed_minutes: number
  duration_minutes: number
}

export interface InterviewSummary {
  id: string
  candidate_name: string
  role: string
  level: string
  interview_type: string
  duration_minutes: number
  status: 'created' | 'in_progress' | 'completed' | 'ended_early'
  overall_score: number | null
  answered: number
  created_at: string
  ended_at: string | null
  actual_minutes: number | null
}

export interface InterviewDetail extends InterviewSummary {
  skills: string[]
  tailored: boolean
  difficulty: number
  turn_seq: number
  progress: Progress
  messages: Message[]
  current_question: Message | null
}

export interface StartResponse { interview: InterviewDetail; message: Message }

export interface TurnResponse {
  transcript: string
  candidate_message: Message
  interviewer_message: Message | null
  closing_message: Message | null
  finished: boolean
  progress: Progress
}

export interface Scores {
  technical_accuracy: number
  completeness: number
  relevance: number
  clarity: number
  overall: number
}

export interface AnswerReview {
  question: string
  answer: string
  topic: string
  difficulty: number
  scores: Scores
  right: string[]
  missing: string[]
  incorrect: string[]
  improved_answer: string
  how_to_improve: string
}

export interface Report {
  interview_id: string
  candidate_name: string
  role: string
  level: string
  interview_type: string
  duration_minutes: number
  date: string
  actual_duration_minutes: number | null
  status: string
  finish_reason: string
  overall_score: number | null
  averages: Scores | null
  summary: string
  strengths: string[]
  weak_areas: string[]
  incorrect_concepts: string[]
  learning_topics: string[]
  recommendations: string[]
  weak_topics: string[]
  answers: AnswerReview[]
}

export interface TopicStat {
  topic: string
  attempts: number
  average: number
  latest: number
  first: number
  last_seen: string
  needs_work: boolean
}

export interface TopicProgress {
  answered: number
  interviews: number
  topics: TopicStat[]
  practice_role: string | null
  practice_level: string | null
}
