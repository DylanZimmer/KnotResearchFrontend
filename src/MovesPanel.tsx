import { useEffect, useState } from 'react'
import type { NotationMove } from '../services/api'
import { crossingIds, describeStrand, pokeChoices, saddleChoices, strandInfo } from '../services/notationQueries'
import type { KnotNotation, OrientedStrand, SignName } from '../services/types'

/** Regions and slideable triangles, plus the twists and pokes that can be removed right now. */
export type MoveOptions = { boundaries: OrientedStrand[][]; triangles: number[][]; twists: number[]; pokes: [number, number][] }

type Section = 'crossing' | 'twist' | 'poke' | 'slide' | 'saddle' | 'remTwist' | 'remPoke' | null

type Props = {
  notation: KnotNotation
  options: MoveOptions
  optionsLoading: boolean
  optionsError: string | null
  onRetryOptions: () => void
  busy: boolean
  onMove: (move: NotationMove) => void
  /** Strands / crossings to highlight in the drawing for the section being edited. */
  onHighlight: (strands: number[], crossings: number[]) => void
}

const boundaryLabel = (boundary: OrientedStrand[], index: number) =>
  `Region ${index + 1}: ${boundary.map(s => `S${s.x}`).join(', ')}`

/** Every move on the current FullNotation. The parent remounts it (key) whenever the notation changes. */
export default function MovesPanel({ notation, options, optionsLoading, optionsError, onRetryOptions, busy, onMove, onHighlight }: Props) {
  const crossings = crossingIds(notation)
  const strands = strandInfo(notation)
  const [section, setSection] = useState<Section>(null)
  const [crossing, setCrossing] = useState(crossings[0] ?? null)
  const [twistStrand, setTwistStrand] = useState(strands[0]?.id ?? null)
  const [twistSign, setTwistSign] = useState<SignName>('pos')
  const [pokeRegion, setPokeRegion] = useState(0)
  const [pokePair, setPokePair] = useState(0)
  const [triangle, setTriangle] = useState(0)
  const [saddleRegion, setSaddleRegion] = useState(0)
  const [saddlePair, setSaddlePair] = useState(0)
  const [removeTwist, setRemoveTwist] = useState(0)
  const [removePoke, setRemovePoke] = useState(0)

  const pokes = pokeChoices(options.boundaries[pokeRegion] ?? [])
  const poke = pokes[pokePair]
  // Only regions that have a saddle are offered.
  const saddleRegions = options.boundaries
    .map((boundary, index) => ({ index, pairs: saddleChoices(boundary) }))
    .filter(region => region.pairs.length > 0)
  const saddles = saddleRegions[saddleRegion]?.pairs ?? []
  const saddle = saddles[saddlePair]
  const slideTriangle = options.triangles[triangle]
  const optionsReady = !optionsLoading && !optionsError
  const twistToRemove = options.twists[removeTwist]
  const pokeToRemove = options.pokes[removePoke]

  const highlightStrands =
    section === 'twist' && twistStrand !== null ? [twistStrand]
      : section === 'poke' && poke ? [poke.first.x, poke.second.x]
        : section === 'slide' && slideTriangle ? slideTriangle
          : section === 'saddle' && saddle ? [saddle.first.x, saddle.second.x]
            : []
  const highlightCrossings =
    section === 'crossing' && crossing !== null ? [crossing]
      : section === 'remTwist' && twistToRemove !== undefined ? [twistToRemove]
        : section === 'remPoke' && pokeToRemove ? pokeToRemove
          : []
  const highlightKey = `${highlightStrands.join(',')}|${highlightCrossings.join(',')}`

  useEffect(() => {
    const [strandPart, crossingPart] = highlightKey.split('|')
    const parse = (part: string) => part ? part.split(',').map(Number) : []
    onHighlight(parse(strandPart), parse(crossingPart))
  }, [highlightKey, onHighlight])

  const focus = (next: Section) => ({ onFocus: () => setSection(next), onMouseEnter: () => setSection(next) })

  return (
    <div className="moves_panel">
      <fieldset className="move_fieldset" disabled={busy}>
        <div className="move_list">
          <button type="button" className="move_action_button" onClick={() => onMove({ move: 'mirror' })}>Mirror</button>
          <button type="button" className="move_action_button" onClick={() => onMove({ move: 'orientation_flip' })}>Flip orientation</button>
        </div>
      </fieldset>

      <fieldset className="move_fieldset move_group" disabled={busy || crossings.length === 0} {...focus('crossing')}>
        <legend>Crossing change</legend>
        {crossings.length === 0 ? <p className="move_hint">This diagram has no crossings.</p> : <div className="move_row">
          <label>Crossing
            <select value={crossing ?? ''} onChange={e => setCrossing(Number(e.target.value))}>
              {crossings.map(c => <option key={c} value={c}>C{c}</option>)}
            </select>
          </label>
          <button type="button" className="move_action_button" disabled={crossing === null}
            onClick={() => crossing !== null && onMove({ move: 'crossingChange', cid: crossing })}>Change crossing</button>
        </div>}
      </fieldset>

      <fieldset className="move_fieldset move_group" disabled={busy || strands.length === 0} {...focus('twist')}>
        <legend>Add twist</legend>
        {strands.length === 0 ? <p className="move_hint">The unknot has no strands to twist in this notation.</p> : <div className="move_row">
          <label>Strand
            <select value={twistStrand ?? ''} onChange={e => setTwistStrand(Number(e.target.value))}>
              {strands.map(s => <option key={s.id} value={s.id}>{describeStrand(s)}</option>)}
            </select>
          </label>
          <div className="placement_toggle" role="group" aria-label="Twist handedness">
            {(['pos', 'neg'] as const).map(sign => (
              <button key={sign} type="button" aria-pressed={twistSign === sign}
                className={`placement_option${twistSign === sign ? ' placement_option--selected' : ''}`}
                aria-label={sign === 'pos' ? 'Right-handed (+)' : 'Left-handed (-)'} onClick={() => setTwistSign(sign)}>
                {sign === 'pos' ? 'R' : 'L'}
              </button>
            ))}
          </div>
          <button type="button" className="move_action_button" disabled={twistStrand === null}
            onClick={() => twistStrand !== null && onMove({ move: 'addTwist', strand: twistStrand, sign: twistSign })}>Add twist</button>
        </div>}
      </fieldset>

      {optionsLoading && <p className="move_hint" role="status">Finding regions and slideable triangles...</p>}
      {optionsError && <p className="move_feedback" role="alert">{optionsError} <button type="button" onClick={onRetryOptions}>Retry</button></p>}

      <fieldset className="move_fieldset move_group" disabled={busy || !optionsReady || options.boundaries.length === 0} {...focus('poke')}>
        <legend>Poke (R2)</legend>
        {optionsReady && options.boundaries.length === 0 ? <p className="move_hint">No regions to poke across.</p> : <div className="move_row">
          <label>Region
            <select value={pokeRegion} onChange={e => { setPokeRegion(Number(e.target.value)); setPokePair(0) }}>
              {options.boundaries.map((b, i) => <option key={i} value={i}>{boundaryLabel(b, i)}</option>)}
            </select>
          </label>
          <label>Strands
            <select value={pokePair} onChange={e => setPokePair(Number(e.target.value))}>
              {pokes.map((p, i) => <option key={i} value={i}>
                S{p.first.x} ({p.first.y ? 'with' : 'against'}) under S{p.second.x} ({p.second.y ? 'with' : 'against'})
              </option>)}
            </select>
          </label>
          <button type="button" className="move_action_button" disabled={!poke}
            onClick={() => poke && onMove({ move: 'addPoke', under: poke.first, over: poke.second })}>Poke</button>
        </div>}
      </fieldset>

      <fieldset className="move_fieldset move_group" disabled={busy || !optionsReady || options.triangles.length === 0} {...focus('slide')}>
        <legend>Slide (R3)</legend>
        {optionsReady && options.triangles.length === 0 ? <p className="move_hint">No triangle in this diagram can be slid.</p> : <div className="move_row">
          <label>Triangle
            <select value={triangle} onChange={e => setTriangle(Number(e.target.value))}>
              {options.triangles.map((t, i) => <option key={i} value={i}>{t.map(s => `S${s}`).join(', ')}</option>)}
            </select>
          </label>
          <button type="button" className="move_action_button" disabled={!slideTriangle}
            onClick={() => slideTriangle && onMove({ move: 'slide', triangle: slideTriangle })}>Slide</button>
        </div>}
      </fieldset>

      <fieldset className="move_fieldset move_group" disabled={busy || !optionsReady || saddleRegions.length === 0} {...focus('saddle')}>
        <legend>Saddle</legend>
        {optionsReady && saddleRegions.length === 0 ? <p className="move_hint">No region has two strands running the same way around it.</p> : <div className="move_row">
          <label>Region
            <select value={saddleRegion} onChange={e => { setSaddleRegion(Number(e.target.value)); setSaddlePair(0) }}>
              {saddleRegions.map((region, i) => <option key={region.index} value={i}>{boundaryLabel(options.boundaries[region.index], region.index)}</option>)}
            </select>
          </label>
          <label>Strands
            <select value={saddlePair} onChange={e => setSaddlePair(Number(e.target.value))}>
              {saddles.map((p, i) => <option key={i} value={i}>S{p.first.x} and S{p.second.x}</option>)}
            </select>
          </label>
          <button type="button" className="move_action_button" disabled={!saddle}
            onClick={() => saddle && onMove({ move: 'saddle', strand1: saddle.first.x, strand2: saddle.second.x })}>Saddle</button>
        </div>}
      </fieldset>

      <fieldset className="move_fieldset move_group" disabled={busy || !optionsReady || options.twists.length === 0} {...focus('remTwist')}>
        <legend>Remove twist (R1)</legend>
        {optionsReady && options.twists.length === 0 ? <p className="move_hint">No twists to remove.</p> : <div className="move_row">
          <label>Twist crossing
            <select value={removeTwist} onChange={e => setRemoveTwist(Number(e.target.value))}>
              {options.twists.map((cid, i) => <option key={cid} value={i}>C{cid}</option>)}
            </select>
          </label>
          <button type="button" className="move_action_button" disabled={twistToRemove === undefined}
            onClick={() => twistToRemove !== undefined && onMove({ move: 'remTwist', cid: twistToRemove })}>Remove twist</button>
        </div>}
      </fieldset>

      <fieldset className="move_fieldset move_group" disabled={busy || !optionsReady || options.pokes.length === 0} {...focus('remPoke')}>
        <legend>Remove poke (R2)</legend>
        {optionsReady && options.pokes.length === 0 ? <p className="move_hint">No pokes to remove.</p> : <div className="move_row">
          <label>Poke crossings
            <select value={removePoke} onChange={e => setRemovePoke(Number(e.target.value))}>
              {options.pokes.map(([a, b], i) => <option key={`${a},${b}`} value={i}>C{a} and C{b}</option>)}
            </select>
          </label>
          <button type="button" className="move_action_button" disabled={!pokeToRemove}
            onClick={() => pokeToRemove && onMove({ move: 'remPoke', cid1: pokeToRemove[0], cid2: pokeToRemove[1] })}>Remove poke</button>
        </div>}
      </fieldset>

      <fieldset className="move_fieldset" disabled={busy || !optionsReady || (options.twists.length === 0 && options.pokes.length === 0)}>
        <div className="move_list">
          <button type="button" className="move_action_button" onClick={() => onMove({ move: 'remPokesAndTwists' })}>
            Remove all twists and pokes
          </button>
        </div>
      </fieldset>
    </div>
  )
}
