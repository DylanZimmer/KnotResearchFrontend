import { useCallback, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import * as research from '../services/research'
import type { Note, QuestionSummary, QuestionTree, ResearchNode } from '../services/research'

const POLL_MS = 5000
const CLOSED = new Set(['verified', 'dead_end', 'exhausted', 'pruned', 'done', 'failed', 'judged'])

const statusLabel = (status: string) => status.replaceAll('_', ' ')

function StatusPill({ status }: { status: string }) {
  return <span className={`ai_pill ai_pill--${status}`}>{statusLabel(status)}</span>
}

function Thought({ label, children, tone }: { label: string; children: ReactNode; tone?: string }) {
  return (
    <div className={`ai_thought${tone ? ` ai_thought--${tone}` : ''}`}>
      <div className="ai_thought_label">{label}</div>
      <div className="ai_thought_body">{children}</div>
    </div>
  )
}

function ExperimentThoughts({ node }: { node: ResearchNode }) {
  const { notes, judgment, reused_from: reusedFrom, last_error: lastError } = node.data
  const exp = node.experiment
  return (
    <div className="ai_experiment">
      <div className="ai_node_header">
        <strong>Experiment #{node.id}: {node.title}</strong>
        <StatusPill status={node.status} />
      </div>
      {exp?.spec && (
        <div className="ai_meta">
          Knots {exp.spec.knots.join(', ')} · {exp.spec.moves.length} move{exp.spec.moves.length === 1 ? '' : 's'}
          {exp.spec.goal ? ' · with goal' : ''}{exp.spec.branch ? ' · branching' : ''}
          {exp.backend_experiment_id != null && ` · backend experiment ${exp.backend_experiment_id}`}
          {exp.run_status && ` · ${statusLabel(exp.run_status)}`}
          {reusedFrom != null && ` · reused results of #${reusedFrom}`}
        </div>
      )}
      {notes?.hypothesis && <Thought label="Hypothesis">{notes.hypothesis}</Thought>}
      {(notes?.supports_if || notes?.refutes_if) && (
        <Thought label="What would decide it">
          {notes.supports_if && <p><em>Supports if:</em> {notes.supports_if}</p>}
          {notes.refutes_if && <p><em>Refutes if:</em> {notes.refutes_if}</p>}
        </Thought>
      )}
      {exp?.error && <Thought label="Backend error" tone="bad">{exp.error}</Thought>}
      {judgment && (
        <Thought label="Judgment" tone="judge">
          <p>{judgment.summary}</p>
          {judgment.no_finding_reason && <p><em>No finding:</em> {judgment.no_finding_reason}</p>}
          {judgment.findings && judgment.findings.length > 0 && (
            <ul>{judgment.findings.map((f, i) => <li key={i}><strong>{f.claim}</strong> — {f.evidence}</li>)}</ul>
          )}
        </Thought>
      )}
      {lastError && <Thought label={`Step error (${node.data.failures ?? 1}×)`} tone="bad">{lastError}</Thought>}
    </div>
  )
}

/** One line of inquiry (the root question or an idea): its rounds of reasoning, experiments and synthesis, then its child ideas. */
function InquiryThoughts({ node, byParent, onPrune }: {
  node: ResearchNode
  byParent: Map<number, ResearchNode[]>
  onPrune: (node: ResearchNode) => void
}) {
  const kids = byParent.get(node.id) ?? []
  const experiments = kids.filter(k => k.kind === 'experiment')
  const ideas = kids.filter(k => k.kind === 'idea')
  const { proposals = [], syntheses = [], classification, conclusion, claim, evidence, previous_claims: previous } = node.data
  const rounds = Array.from(new Set([
    ...proposals.map(p => p.round), ...syntheses.map(s => s.round), ...experiments.map(e => e.round),
  ])).sort((a, b) => a - b)

  return (
    <section className={`ai_inquiry ai_inquiry--${node.kind}`}>
      <div className="ai_node_header">
        <strong>{node.kind === 'root' ? 'Question' : `Idea #${node.id}`}: {claim ?? node.title}</strong>
        <span className="ai_node_header_right">
          <span className="ai_promise" title="Promise (1–5)">{'★'.repeat(node.promise)}</span>
          <StatusPill status={node.status} />
          {node.kind === 'idea' && !CLOSED.has(node.status) && (
            <button type="button" className="ai_link_button" onClick={() => onPrune(node)}>Prune</button>
          )}
        </span>
      </div>
      {evidence && <Thought label="Evidence">{evidence}</Thought>}
      {previous && previous.length > 0 && <Thought label="Earlier wording">{previous.filter(Boolean).join(' → ')}</Thought>}
      {node.checks?.map(check => (
        <Thought key={check.id} label={`Check: ${check.method} — ${check.outcome}`}
          tone={check.outcome === 'passed' ? 'good' : check.outcome === 'failed' ? 'bad' : undefined}>
          {check.detail}
        </Thought>
      ))}

      {rounds.map(round => {
        const proposal = proposals.find(p => p.round === round)
        const synthesis = syntheses.find(s => s.round === round)
        const roundExperiments = experiments.filter(e => e.round === round)
        return (
          <div key={round} className="ai_round">
            <div className="ai_round_title">Round {round}</div>
            {proposal && (
              <Thought label="Planning" tone="plan">
                <p>{proposal.reasoning}</p>
                {proposal.none_reason && <p><em>Nothing new to try:</em> {proposal.none_reason}</p>}
                {proposal.skipped && proposal.skipped.length > 0 && (
                  <ul>{proposal.skipped.map((s, i) => <li key={i}>Skipped “{s.title}”: {s.reason}</li>)}</ul>
                )}
              </Thought>
            )}
            {roundExperiments.map(e => <ExperimentThoughts key={e.id} node={e} />)}
            {synthesis && <Thought label="Synthesis" tone="synth">{synthesis.summary}</Thought>}
          </div>
        )
      })}

      {ideas.length > 0 && (
        <div className="ai_ideas">
          {ideas.map(idea => <InquiryThoughts key={idea.id} node={idea} byParent={byParent} onPrune={onPrune} />)}
        </div>
      )}
      {classification && (
        <Thought label={`Classified${classification.decision ? `: ${statusLabel(classification.decision)}` : ''}`}>
          <p>{classification.reason}</p>
          {classification.revised_claim && <p><em>Revised claim:</em> {classification.revised_claim}</p>}
        </Thought>
      )}
      {conclusion && (
        <Thought label="Conclusion" tone="good">
          <p><strong>{conclusion.answer}</strong></p>
          <p>{conclusion.summary}</p>
          {conclusion.open_questions && conclusion.open_questions.length > 0 && (
            <ul>{conclusion.open_questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
          )}
        </Thought>
      )}
      {node.data.last_error && node.kind !== 'experiment' && (
        <Thought label={`Step error (${node.data.failures ?? 1}×)`} tone="bad">{node.data.last_error}</Thought>
      )}
    </section>
  )
}

function NoteItem({ note }: { note: Note }) {
  return (
    <li className={`ai_note ai_note--${note.kind}`}>
      <div className="ai_note_head">
        <span>{statusLabel(note.kind)}</span>
        <time>{new Date(note.created_at * 1000).toLocaleString()}</time>
      </div>
      <p>{note.text}</p>
      {note.knots.length > 0 && <small>{note.knots.join(', ')}</small>}
    </li>
  )
}

function SetAIExperiment() {
  const [question, setQuestion] = useState('')
  const [context, setContext] = useState('')
  const [showContext, setShowContext] = useState(false)
  const [starting, setStarting] = useState(false)
  const [questions, setQuestions] = useState<QuestionSummary[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [tree, setTree] = useState<QuestionTree | null>(null)
  const [report, setReport] = useState<string | null>(null)
  const [view, setView] = useState<'thoughts' | 'report'>('thoughts')
  const [noteText, setNoteText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const list = await research.listQuestions()
      setQuestions(list)
      if (selectedId !== null) setTree(await research.fetchQuestion(selectedId))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [selectedId])

  useEffect(() => {
    // Polls while the page is open; the worker keeps writing as the loop runs.
    void refresh()
    const timer = window.setInterval(() => { if (!document.hidden) void refresh() }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [refresh])

  useEffect(() => {
    setReport(null)
    setTree(null)
  }, [selectedId])

  useEffect(() => {
    if (view !== 'report' || selectedId === null) return
    research.fetchReport(selectedId).then(setReport).catch(e => setError(e instanceof Error ? e.message : String(e)))
  }, [view, selectedId, tree?.question.status])

  const start = async (event: FormEvent) => {
    event.preventDefault()
    if (!question.trim() || starting) return
    setStarting(true)
    try {
      const { id } = await research.startResearch(question.trim(), context)
      setQuestion('')
      setContext('')
      setShowContext(false)
      setView('thoughts')
      setSelectedId(id)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setStarting(false)
    }
  }

  const control = async (action: (id: number) => Promise<unknown>) => {
    if (selectedId === null) return
    try {
      await action(selectedId)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const submitNote = async (event: FormEvent) => {
    event.preventDefault()
    if (selectedId === null || !noteText.trim()) return
    await control(id => research.addNote(id, noteText.trim()))
    setNoteText('')
  }

  const prune = (node: ResearchNode) => {
    if (window.confirm(`Prune idea #${node.id} and everything under it?`)) {
      void control(() => research.pruneNode(node.id))
    }
  }

  const byParent = new Map<number, ResearchNode[]>()
  for (const n of tree?.nodes ?? []) {
    if (n.parent_id !== null) byParent.set(n.parent_id, [...(byParent.get(n.parent_id) ?? []), n])
  }
  const root = tree?.nodes.find(n => n.kind === 'root')
  const status = tree?.question.status
  const questionNotes = tree?.notes ?? []

  return (
    <div className="ai_page">
      <form className="ai_input_bar" onSubmit={start}>
        <div className="ai_input_row">
          <input
            className="ai_question_input"
            value={question}
            onChange={e => setQuestion(e.target.value)}
            placeholder="Ask a research question, e.g. “Can 8_20 reach the unknot with at most 3 saddle moves?”"
            aria-label="Research question"
          />
          <button type="button" className="ai_secondary_button" onClick={() => setShowContext(v => !v)}
            aria-expanded={showContext}>{showContext ? 'Hide context' : 'Add context'}</button>
          <button type="submit" className="ai_primary_button" disabled={!question.trim() || starting}>
            {starting ? 'Starting…' : 'Start research'}
          </button>
        </div>
        {showContext && (
          <textarea className="ai_context_input" value={context} onChange={e => setContext(e.target.value)}
            placeholder="Optional: anything else the model should know" rows={3} aria-label="Context" />
        )}
        <small className="ai_hint">Starting a question approves the loop to propose and run experiments on the backend until every line of inquiry closes or you stop it.</small>
      </form>

      {error && <div className="ai_error" role="alert">{error}</div>}

      <div className="ai_body">
        <aside className="ai_card ai_questions">
          <h2>Questions</h2>
          {questions.length === 0 && <p className="ai_muted">None yet. Ask one above.</p>}
          <ul>
            {questions.map(q => (
              <li key={q.id}>
                <button type="button" className={`ai_question_item${q.id === selectedId ? ' ai_question_item--active' : ''}`}
                  onClick={() => setSelectedId(q.id)}>
                  <span className="ai_question_text">#{q.id} {q.question}</span>
                  <span className="ai_question_meta">
                    <StatusPill status={q.status} />
                    <span>{q.nodes.experiment ? Object.values(q.nodes.experiment).reduce((a, b) => a + b, 0) : 0} exp · {q.nodes.idea ? Object.values(q.nodes.idea).reduce((a, b) => a + b, 0) : 0} ideas</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="ai_card ai_thoughts">
          {!tree && <p className="ai_muted">Select a question to read what the AI is thinking.</p>}
          {tree && (
            <>
              <header className="ai_thoughts_header">
                <div>
                  <h2>{tree.question.text}</h2>
                  {tree.question.context && <p className="ai_muted">{tree.question.context}</p>}
                </div>
                <div className="ai_controls">
                  {status && <StatusPill status={status} />}
                  {status === 'running' && <button type="button" className="ai_secondary_button" onClick={() => control(research.pauseQuestion)}>Pause</button>}
                  {status === 'paused' && <button type="button" className="ai_secondary_button" onClick={() => control(research.resumeQuestion)}>Resume</button>}
                  {(status === 'running' || status === 'paused') && (
                    <button type="button" className="ai_danger_button"
                      onClick={() => window.confirm('Stop this question? It writes its report and does not continue.') && control(research.stopQuestion)}>Stop</button>
                  )}
                </div>
              </header>
              <div className="ai_view_tabs" role="tablist">
                <button type="button" role="tab" aria-selected={view === 'thoughts'}
                  className={view === 'thoughts' ? 'ai_view_tab--active' : ''} onClick={() => setView('thoughts')}>Thoughts</button>
                <button type="button" role="tab" aria-selected={view === 'report'}
                  className={view === 'report' ? 'ai_view_tab--active' : ''} onClick={() => setView('report')}>Report</button>
              </div>
              <div className="ai_thoughts_scroll">
                {view === 'thoughts' && root && <InquiryThoughts node={root} byParent={byParent} onPrune={prune} />}
                {view === 'thoughts' && root && root.status === 'propose' && !root.data.proposals?.length && (
                  <p className="ai_muted">Waiting for the worker to plan the first round…</p>
                )}
                {view === 'report' && <pre className="ai_report">{report ?? 'Loading report…'}</pre>}
              </div>
            </>
          )}
        </section>

        <aside className="ai_card ai_notebook">
          <h2>Notebook</h2>
          {tree && (
            <form className="ai_note_form" onSubmit={submitNote}>
              <textarea value={noteText} onChange={e => setNoteText(e.target.value)} rows={3}
                placeholder="Steer the loop: a note every later step reads" aria-label="Note for the research loop" />
              <button type="submit" className="ai_secondary_button" disabled={!noteText.trim()}>Add note</button>
            </form>
          )}
          {!tree && <p className="ai_muted">Findings, patterns, dead ends and verified results appear here.</p>}
          <ul className="ai_notes">{questionNotes.map(n => <NoteItem key={n.id} note={n} />)}</ul>
        </aside>
      </div>
    </div>
  )
}

export default SetAIExperiment
