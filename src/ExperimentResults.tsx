import { useState } from 'react'
import * as api from '../services/api'
import { buildSvg } from '../services/buildSvg'
import { invariantLabels } from '../services/experiment'
import { invariantTypes } from '../services/types'
import type { ExperimentState, Invariants } from '../services/types'

export type ExperimentRun = {
  experimentId: number
  status: string | null
  states: ExperimentState[]
  /** The states that matched the goal (only for runs with a goal). */
  goalStates: ExperimentState[] | null
}

type Props = { run: ExperimentRun; knotName: (knotId: number) => string }

const MAX_ROWS = 300
const stateKey = (knot: number, state: number, sub: number) => `${knot}:${state}:${sub}`
const keyOf = (state: ExperimentState) => stateKey(state.id.ogKnotId, state.id.stateNum, state.id.subStateNum)

function formatInvariants(invariants: Invariants | null) {
  if (!invariants) return '—'
  return invariantTypes
    .filter(type => invariants.values[type] !== undefined)
    .map(type => `${invariantLabels[type]}: ${invariants.values[type]}`)
    .join(', ') || '—'
}

function formatMove(state: ExperimentState) {
  if (!state.moveType || state.moveType === 'startExperiment') return 'Start'
  return state.moveDetail ? `${state.moveType} (${state.moveDetail})` : state.moveType
}

/** The states from the start state to this one, following parentSubStateNum back one level at a time. */
function pathTo(state: ExperimentState, byKey: Map<string, ExperimentState>): ExperimentState[] {
  const path = [state]
  let current = state
  while (current.id.stateNum > 0 && current.parentSubStateNum !== null) {
    const parent = byKey.get(stateKey(current.id.ogKnotId, current.id.stateNum - 1, current.parentSubStateNum))
    if (!parent) break
    path.unshift(parent)
    current = parent
  }
  return path
}

export default function ExperimentResults({ run, knotName }: Props) {
  const [preview, setPreview] = useState<{ title: string; svg: string | null; error: string | null } | null>(null)
  const byKey = new Map(run.states.map(state => [keyOf(state), state]))
  const knots = [...new Set(run.states.map(state => state.id.ogKnotId))].sort((a, b) => a - b)
  const goalKeys = new Set((run.goalStates ?? []).map(keyOf))

  async function draw(state: ExperimentState) {
    const title = `${knotName(state.id.ogKnotId)}, state ${state.id.stateNum}${state.id.subStateNum ? `.${state.id.subStateNum}` : ''}`
    setPreview({ title, svg: null, error: null })
    try {
      const notation = await api.fetchStateNotation(run.experimentId, state.id.ogKnotId, state.id.stateNum, state.id.subStateNum)
      setPreview({ title, svg: buildSvg(notation), error: null })
    } catch (error) {
      setPreview({ title, svg: null, error: error instanceof Error ? error.message : 'Could not draw this state.' })
    }
  }

  const drawButton = (state: ExperimentState) => (
    <button type="button" className="algorithm_delete" onClick={() => void draw(state)}>Draw</button>
  )

  return (
    <section className="experiment_results" aria-labelledby="experiment-results-label">
      <h2 id="experiment-results-label">Experiment {run.experimentId} results</h2>
      <p><strong>Status:</strong> {run.status ?? 'Unknown'} · {run.states.length} saved states</p>

      {preview && <div className="experiment_preview">
        <div className="experiment_preview_header">
          <strong>{preview.title}</strong>
          <button type="button" className="algorithm_delete" onClick={() => setPreview(null)}>Close</button>
        </div>
        {preview.error ? <p role="alert">{preview.error}</p>
          : preview.svg ? <div className="knot_svg experiment_preview_svg" dangerouslySetInnerHTML={{ __html: preview.svg }} />
            : <p role="status">Loading diagram...</p>}
      </div>}

      {run.goalStates !== null && (
        <div className="experiment_goal_paths">
          <h3>Ways the goal was reached ({run.goalStates.length})</h3>
          {run.goalStates.length === 0 && <p>No state reached the goal.</p>}
          {run.goalStates.map(goal => (
            <details key={keyOf(goal)} className="experiment_goal_path">
              <summary>
                {knotName(goal.id.ogKnotId)}: {goal.id.stateNum} move{goal.id.stateNum === 1 ? '' : 's'} · {formatInvariants(goal.invariants)}
              </summary>
              <ol start={0}>
                {pathTo(goal, byKey).map(step => <li key={keyOf(step)}>{formatMove(step)} {drawButton(step)}</li>)}
              </ol>
            </details>
          ))}
        </div>
      )}

      {knots.map(knot => {
        const knotStates = run.states
          .filter(state => state.id.ogKnotId === knot)
          .sort((a, b) => a.id.stateNum - b.id.stateNum || a.id.subStateNum - b.id.subStateNum)
        return (
          <details key={knot} className="experiment_state_table">
            <summary>{knotName(knot)}: {knotStates.length} states</summary>
            <div className="experiment_table_scroll">
              <table>
                <thead>
                  <tr><th>State</th><th>Branch</th><th>From</th><th>Move</th><th>Invariants</th><th>Status</th><th /></tr>
                </thead>
                <tbody>
                  {knotStates.slice(0, MAX_ROWS).map(state => (
                    <tr key={keyOf(state)} className={goalKeys.has(keyOf(state)) ? 'experiment_goal_state' : undefined}>
                      <td>{state.id.stateNum}</td>
                      <td>{state.id.subStateNum}</td>
                      <td>{state.parentSubStateNum ?? '—'}</td>
                      <td>{formatMove(state)}</td>
                      <td>{formatInvariants(state.invariants)}</td>
                      <td>{state.experimentStatus ?? ''}</td>
                      <td>{drawButton(state)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {knotStates.length > MAX_ROWS && <p>Showing the first {MAX_ROWS} of {knotStates.length} states.</p>}
          </details>
        )
      })}
    </section>
  )
}
