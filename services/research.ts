// Client for the AI_Service research loop (AI_Service/research/api.py).

// The deployed AI service. For local work, set VITE_AI_BASE_URL in KnotResearchFull/.env (read by `npm run dev` only).
export const aiBaseUrl = (import.meta.env.VITE_AI_BASE_URL || 'https://kr-ai-service.onrender.com').replace(/\/$/, '')

export type QuestionStatus = 'running' | 'paused' | 'stopped' | 'done'

export type QuestionSummary = {
  id: number
  question: string
  status: QuestionStatus
  nodes: Record<string, Record<string, number>>
}

export type Question = {
  id: number
  text: string
  context: string | null
  status: QuestionStatus
  report: string | null
  created_at: number
  updated_at: number
}

export type Check = {
  id: number
  method: string
  outcome: 'passed' | 'failed' | 'inconclusive' | 'unavailable'
  detail: string
  certificate: unknown
  created_at: number
}

// node.data is free-form JSON written by research/loop.py; these are the fields it writes.
export type NodeData = {
  claim?: string
  kind?: string
  evidence?: string
  knots?: string[]
  verification?: Record<string, unknown> | null
  notes?: { hypothesis?: string; supports_if?: string; refutes_if?: string; watch?: unknown[] }
  reused_from?: number | null
  proposals?: { round: number; reasoning: string; none_reason?: string | null; skipped?: { title: string; reason: string }[] }[]
  syntheses?: { round: number; summary: string }[]
  judgment?: { summary: string; no_finding_reason?: string | null; findings?: { claim: string; evidence: string; knots?: string[] }[] }
  classification?: { decision?: string; reason: string; revised_claim?: string | null }
  conclusion?: { answer: string; summary: string; open_questions?: string[] }
  previous_claims?: string[]
  failures?: number
  last_error?: string
}

export type ResearchNode = {
  id: number
  parent_id: number | null
  kind: 'root' | 'idea' | 'experiment'
  status: string
  title: string
  promise: number
  depth: number
  round: number
  data: NodeData
  experiment?: {
    spec: { knots: string[]; moves: unknown[]; goal: unknown; branch: boolean } | null
    backend_experiment_id: number | null
    run_status: string | null
    stats: Record<string, unknown> | null
    error: string | null
  }
  checks?: Check[]
}

export type Note = {
  id: number
  question_id: number | null
  node_id: number | null
  kind: string
  text: string
  knots: string[]
  created_at: number
}

export type QuestionTree = { question: Question; nodes: ResearchNode[]; notes: Note[] }

async function call<T>(path: string, init?: { method?: 'GET' | 'POST'; body?: unknown; text?: boolean }): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${aiBaseUrl}${path}`, {
      method: init?.method ?? 'GET',
      headers: init?.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    })
  } catch {
    throw new Error(`Can't reach the AI service at ${aiBaseUrl}. Is ai-service running?`)
  }
  const text = await res.text()
  if (!res.ok) {
    let detail = text
    try { detail = JSON.parse(text)?.detail ?? text } catch { /* plain text */ }
    throw new Error(`AI service error (${res.status})${detail ? `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`)
  }
  return (init?.text ? text : text.trim() ? JSON.parse(text) : undefined) as T
}

export const startResearch = (question: string, context?: string) =>
  call<{ id: number; status: QuestionStatus }>('/research/questions', {
    method: 'POST', body: { question, context: context?.trim() ? context : null },
  })
export const listQuestions = () => call<QuestionSummary[]>('/research/questions')
export const fetchQuestion = (id: number) => call<QuestionTree>(`/research/questions/${id}`)
export const fetchReport = (id: number) => call<string>(`/research/questions/${id}/report`, { text: true })
export const pauseQuestion = (id: number) => call(`/research/questions/${id}/pause`, { method: 'POST' })
export const resumeQuestion = (id: number) => call(`/research/questions/${id}/resume`, { method: 'POST' })
export const stopQuestion = (id: number) => call(`/research/questions/${id}/stop`, { method: 'POST' })
export const addNote = (id: number, text: string, knots: string[] = []) =>
  call<{ id: number }>(`/research/questions/${id}/notes`, { method: 'POST', body: { text, knots } })
export const pruneNode = (nodeId: number) => call<{ closed: number }>(`/research/nodes/${nodeId}/prune`, { method: 'POST' })
