import { useEffect, useRef, useState } from 'react'
import * as api from '../services/api'
import { buildSvg } from '../services/buildSvg'
import { formatInvariants, formatMove } from '../services/experiment'
import type { ExperimentState } from '../services/types'

type Props = {
  /** Unique per tab, so several See Experiment tabs can sit side by side. */
  tabKey: string
  /** Called with the loaded experiment number (or null) so the tab can be labelled. */
  onExperimentLoaded: (experimentId: number | null) => void
}

type Loaded = { experimentId: number; status: string | null; states: ExperimentState[] }
type Drawing = { svg: string | null; error: string | null }

const stateKey = (state: ExperimentState) => `${state.id.ogKnotId}:${state.id.stateNum}:${state.id.subStateNum}`
const byOrder = (a: ExperimentState, b: ExperimentState) =>
  a.id.ogKnotId - b.id.ogKnotId || a.id.stateNum - b.id.stateNum || a.id.subStateNum - b.id.subStateNum

export default function SeeExperiment({ tabKey, onExperimentLoaded }: Props) {
  const [idInput, setIdInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [knotFilter, setKnotFilter] = useState<'all' | number>('all')
  const [index, setIndex] = useState(0)
  const [jumpInput, setJumpInput] = useState('1')
  const [drawings, setDrawings] = useState<Record<string, Drawing>>({})
  const requested = useRef(new Set<string>())
  const [knotNames, setKnotNames] = useState<{ anchorId: number; anchorIndex: number; names: string[] } | null>(null)

  // Knot IDs are consecutive in Rolfsen order, so a name is found by counting from 3_1's ID.
  useEffect(() => {
    let cancelled = false
    Promise.all([api.fetchRolfNames(), api.fetchKnotId('3', '1')])
      .then(([rolfNames, anchorId]) => {
        const names = rolfNames.flatMap(g => g.rolfIndexes.map(i => `${g.numCrossings}_${i}`))
        if (!cancelled) setKnotNames({ anchorId, anchorIndex: names.indexOf('3_1'), names })
      })
      .catch(() => { /* Fall back to knot IDs. */ })
    return () => { cancelled = true }
  }, [])
  const knotName = (knotId: number) => {
    const name = knotNames && knotNames.anchorIndex >= 0 ? knotNames.names[knotNames.anchorIndex + knotId - knotNames.anchorId] : undefined
    return name ? `Knot ${name}` : `Knot #${knotId}`
  }

  const visible = loaded
    ? loaded.states.filter(state => knotFilter === 'all' || state.id.ogKnotId === knotFilter)
    : []
  const current = visible[Math.min(index, visible.length - 1)] as ExperimentState | undefined
  const knots = loaded ? [...new Set(loaded.states.map(state => state.id.ogKnotId))].sort((a, b) => a - b) : []

  async function load() {
    const experimentId = Number(idInput.trim())
    if (idInput.trim() === '' || !Number.isSafeInteger(experimentId) || experimentId < 0) {
      setLoadError('Enter a whole experiment number.')
      return
    }
    setLoading(true)
    setLoadError(null)
    try {
      const [experiment, states] = await Promise.all([api.fetchExperiment(experimentId), api.fetchExperimentStates(experimentId)])
      if (!states || states.length === 0) throw new Error(`Experiment ${experimentId} has no saved states.`)
      requested.current = new Set()
      setDrawings({})
      setLoaded({ experimentId, status: experiment?.experimentStatus ?? null, states: [...states].sort(byOrder) })
      setKnotFilter('all')
      goTo(0)
      onExperimentLoaded(experimentId)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load this experiment.')
    } finally {
      setLoading(false)
    }
  }

  function goTo(next: number) {
    setIndex(next)
    setJumpInput(String(next + 1))
  }

  // Draw the current state, and the ones either side of it so stepping through is quick.
  useEffect(() => {
    if (!loaded || !current) return
    const at = visible.indexOf(current)
    for (const state of [current, visible[at + 1], visible[at - 1]]) {
      if (!state) continue
      const key = stateKey(state)
      if (requested.current.has(key)) continue
      requested.current.add(key)
      api.fetchStateNotation(loaded.experimentId, state.id.ogKnotId, state.id.stateNum, state.id.subStateNum)
        .then(notation => ({ svg: buildSvg(notation), error: null }))
        .catch(error => {
          requested.current.delete(key)
          return { svg: null, error: error instanceof Error ? error.message : 'Could not draw this state.' }
        })
        .then(drawing => setDrawings(all => ({ ...all, [key]: drawing })))
    }
  })

  const step = (delta: number) => {
    if (visible.length === 0) return
    goTo(Math.max(0, Math.min(visible.length - 1, index + delta)))
  }

  const drawing = current ? drawings[stateKey(current)] : undefined
  const position = current ? visible.indexOf(current) : 0

  return (
    <div className="see_experiment">
      <div className="see_experiment_card">
        <h1>See Experiment</h1>
        <form className="see_experiment_load" onSubmit={event => { event.preventDefault(); void load() }}>
          <label htmlFor={`${tabKey}-id`}>Experiment number</label>
          <input id={`${tabKey}-id`} type="number" min={0} step={1} inputMode="numeric" value={idInput}
            onChange={event => setIdInput(event.target.value)} disabled={loading} />
          <button type="submit" className="experiment_add_knots" disabled={loading}>{loading ? 'Loading...' : 'Show'}</button>
        </form>
        {loadError && <p role="alert">{loadError}</p>}

        {loaded && <>
          <p className="see_experiment_summary">
            <strong>Experiment {loaded.experimentId}</strong> · Status: {loaded.status ?? 'Unknown'} · {loaded.states.length} saved
            state{loaded.states.length === 1 ? '' : 's'} across {knots.length} knot{knots.length === 1 ? '' : 's'}
          </p>

          <div className="see_experiment_controls"
            onKeyDown={event => {
              if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
              if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1) }
              if (event.key === 'ArrowRight') { event.preventDefault(); step(1) }
            }}>
            <label htmlFor={`${tabKey}-knot`}>Knot
              <select id={`${tabKey}-knot`} value={knotFilter} onChange={event => {
                setKnotFilter(event.target.value === 'all' ? 'all' : Number(event.target.value))
                goTo(0)
              }}>
                <option value="all">All knots</option>
                {knots.map(knot => <option key={knot} value={knot}>{knotName(knot)}</option>)}
              </select>
            </label>
            <div className="see_experiment_nav">
              <button type="button" className="experiment_add_knots" onClick={() => goTo(0)} disabled={position === 0} aria-label="First state">«</button>
              <button type="button" className="experiment_add_knots" onClick={() => step(-1)} disabled={position === 0}>‹ Previous</button>
              <form className="see_experiment_jump" onSubmit={event => {
                event.preventDefault()
                const n = Number(jumpInput)
                if (Number.isSafeInteger(n)) goTo(Math.max(0, Math.min(visible.length - 1, n - 1)))
                else setJumpInput(String(position + 1))
              }}>
                <input type="number" min={1} max={visible.length} value={jumpInput} aria-label="State to show"
                  onChange={event => setJumpInput(event.target.value)}
                  onBlur={() => setJumpInput(String(position + 1))} />
                <span>of {visible.length}</span>
              </form>
              <button type="button" className="experiment_add_knots" onClick={() => step(1)} disabled={position >= visible.length - 1}>Next ›</button>
              <button type="button" className="experiment_add_knots" onClick={() => goTo(visible.length - 1)} disabled={position >= visible.length - 1} aria-label="Last state">»</button>
            </div>
            <input type="range" className="see_experiment_slider" min={0} max={Math.max(0, visible.length - 1)} value={position}
              aria-label="Scroll through states" onChange={event => goTo(Number(event.target.value))} />
          </div>

          {current && <div className="see_experiment_view">
            <div className="knot_svg see_experiment_svg" tabIndex={0} aria-label="Knot diagram. Use the left and right arrow keys to step through states."
              onKeyDown={event => {
                if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1) }
                if (event.key === 'ArrowRight') { event.preventDefault(); step(1) }
              }}>
              {drawing?.error ? <p role="alert">{drawing.error}</p>
                : drawing?.svg ? <div className="knot_svg_canvas" dangerouslySetInnerHTML={{ __html: drawing.svg }} />
                  : <p role="status">Loading diagram...</p>}
            </div>
            <dl className="see_experiment_details">
              <dt>Knot</dt><dd>{knotName(current.id.ogKnotId)}</dd>
              <dt>State</dt><dd>{current.id.stateNum}{current.id.subStateNum ? `, branch ${current.id.subStateNum}` : ''}</dd>
              {current.parentSubStateNum !== null && current.id.stateNum > 0 && <><dt>From branch</dt><dd>{current.parentSubStateNum}</dd></>}
              <dt>Move</dt><dd>{formatMove(current)}</dd>
              <dt>Invariants</dt><dd>{formatInvariants(current.invariants)}</dd>
              {current.experimentStatus && <><dt>Status</dt><dd>{current.experimentStatus}</dd></>}
            </dl>
          </div>}
        </>}
      </div>
    </div>
  )
}
