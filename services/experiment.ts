import type { ExperimentState, InvariantType, Invariants, MoveType, Placement } from './types'

export type LocationType = 'strand' | 'crossing' | 'boundary'
export type LocationArgument =
  | { type: 'strand'; source: 'any' }
  | { type: 'strand'; source: 'built'; strandId: string }
  | { type: 'crossing'; source: 'any' }
  | { type: 'crossing'; source: 'built'; crossingId: string }
  | { type: 'boundary'; source: 'any' }
  | { type: 'boundary'; source: 'built'; boundaryId: string }

export type CrossingProperties = {
  sign: 'any' | 'positive' | 'negative'
  role: 'any' | Placement
}
export type BuiltCrossing = CrossingProperties & { id: string; name: string }
export type StrandProperties = {
  firstCrossingId: string
  secondCrossingId: string
  orientation: 'any' | 'with' | 'against'
}
export type BuiltStrand = StrandProperties & { id: string; name: string }
export type BoundaryProperties = { strandIds: string[] | null; crossingIds: string[] | null; numCrossings: number | null }
export type BuiltBoundary = BoundaryProperties & { id: string; name: string }
export type LocationRequirement = { types: readonly LocationType[]; allowAny: boolean }
type MoveDefinition = { label: string; locationArguments: readonly LocationRequirement[]; repeat: boolean }
const strand: LocationRequirement = { types: ['strand'], allowAny: true }
const boundary: LocationRequirement = { types: ['boundary'], allowAny: true }
const crossing: LocationRequirement = { types: ['crossing'], allowAny: true }

export const experimentMoves = {
  mirror: { label: 'Mirror', locationArguments: [], repeat: false },
  flip: { label: 'Orientation Flip', locationArguments: [], repeat: false },
  addTwist: { label: 'Add Twist', locationArguments: [strand], repeat: true },
  addPoke: { label: 'Add Poke', locationArguments: [boundary], repeat: true },
  slide: { label: 'Slide', locationArguments: [crossing, strand], repeat: true },
  saddle: { label: 'Saddle', locationArguments: [boundary], repeat: true },
  remTwist: { label: 'Remove Twist', locationArguments: [crossing], repeat: true },
  remPoke: { label: 'Remove Poke', locationArguments: [], repeat: true },
  remPokesAndTwists: { label: 'Remove All Twists and Pokes', locationArguments: [], repeat: false },
  switchPlacement: { label: 'Switch Crossing Placement', locationArguments: [crossing], repeat: true },
} satisfies Record<Exclude<MoveType, 'startExperiment'>, MoveDefinition>

export type ExperimentMove = keyof typeof experimentMoves
/** numTimes: how many times the move is applied (its location found again each time) before the next step.
 *  allAtOnce: apply it at every fitting location at once instead (sent as numTimes = 0). */
export type ExperimentStep = { id: number; algorithm: ExperimentMove; locations: LocationArgument[]; twistSign: 'pos' | 'neg'; numTimes: number; allAtOnce: boolean }
export const hasRepeatCount = (move: ExperimentMove): boolean => experimentMoves[move].repeat
export function createExperimentStep(id: number, algorithm: ExperimentMove): ExperimentStep {
  const definition: MoveDefinition = experimentMoves[algorithm]
  return { id, algorithm, twistSign: 'pos', numTimes: 1, allAtOnce: false, locations: definition.locationArguments.map(({ types }) => ({ type: types[0], source: 'any' })) }
}
export type CrossingTypeDto = { sign: 'pos' | 'neg' | null; placement: Placement | null }
export type StrandTypeDto = { crossing_before: CrossingTypeDto | null; crossing_after: CrossingTypeDto | null; orientedWith: boolean | null }
export type BoundaryTypeDto = { strands: StrandTypeDto[] | null; crossings: CrossingTypeDto[] | null; numCrossings: number | null }
export type SlideLoc = { crossing: CrossingTypeDto; strand: StrandTypeDto }

export type AddTwistRequest = {
  type: Extract<MoveType, 'addTwist'>
  location: StrandTypeDto
  typeSpecificChoice: 'pos' | 'neg'
  numTimes: number
}

/** The backend's MoveRequest JSON (the subtype is chosen by `type`). */
export type MoveRequest = AddTwistRequest
  | { type: 'mirror' | 'flip' | 'remPokesAndTwists' }
  | { type: 'remTwist' | 'switchPlacement'; location: CrossingTypeDto; numTimes: number }
  | { type: 'remPoke'; numTimes: number }
  | { type: 'addPoke' | 'saddle'; location: BoundaryTypeDto; numTimes: number }
  | { type: 'slide'; location: SlideLoc; numTimes: number }

export function toMoveRequests(steps: ExperimentStep[], crossings: BuiltCrossing[], strands: BuiltStrand[], boundaries: BuiltBoundary[] = []): MoveRequest[] {
  const crossingDto = (id: string): CrossingTypeDto => {
    const crossing = crossings.find((item) => item.id === id)
    if (!crossing) throw new Error('A selected crossing no longer exists.')
    return { sign: crossing.sign === 'any' ? null : crossing.sign === 'positive' ? 'pos' as const : 'neg' as const, placement: crossing.role === 'any' ? null : crossing.role }
  }
  const strandDto = (selection: LocationArgument | undefined): StrandTypeDto => {
    if (!selection || selection.type !== 'strand') throw new Error('This move requires a strand location.')
    if (selection.source === 'any') return { crossing_before: null, crossing_after: null, orientedWith: null }
    const strand = strands.find((item) => item.id === selection.strandId)
    if (!strand) throw new Error('A selected strand no longer exists.')
    return { crossing_before: strand.firstCrossingId ? crossingDto(strand.firstCrossingId) : null, crossing_after: strand.secondCrossingId ? crossingDto(strand.secondCrossingId) : null, orientedWith: strand.orientation === 'any' ? null : strand.orientation === 'with' }
  }
  return steps.map((step): MoveRequest => {
    if (step.algorithm === 'mirror' || step.algorithm === 'flip' || step.algorithm === 'remPokesAndTwists') {
      return { type: step.algorithm }
    }
    if (!step.allAtOnce && (!Number.isSafeInteger(step.numTimes) || step.numTimes < 1)) throw new Error('Move repetitions must be a positive whole number.')
    const numTimes = step.allAtOnce ? 0 : step.numTimes
    if (step.algorithm === 'addPoke' || step.algorithm === 'saddle') {
      const selection = step.locations[0]
      if (!selection || selection.type !== 'boundary') throw new Error('This move requires a boundary location.')
      const boundary = selection.source === 'built' ? boundaries.find((item) => item.id === selection.boundaryId) : null
      if (selection.source === 'built' && !boundary) throw new Error('A selected boundary no longer exists.')
      if (boundary?.numCrossings != null && (!Number.isSafeInteger(boundary.numCrossings) || boundary.numCrossings < 0)) throw new Error('Number of crossings must be a nonnegative whole number.')
      const location: BoundaryTypeDto = {
        strands: boundary?.strandIds?.map((strandId) => strandDto({ type: 'strand', source: 'built', strandId })) ?? null,
        crossings: boundary?.crossingIds?.map(crossingDto) ?? null,
        numCrossings: boundary?.numCrossings ?? null,
      }
      return { type: step.algorithm, location, numTimes }
    }
    if (step.algorithm === 'remPoke') {
      return { type: 'remPoke', numTimes }
    }
    if (step.algorithm === 'remTwist' || step.algorithm === 'switchPlacement') {
      // Only the crossing's sign narrows which crossings: every crossing has an over and an under passage.
      const selection = step.locations[0]
      if (!selection || selection.type !== 'crossing') throw new Error(`${experimentMoves[step.algorithm].label} requires a crossing location.`)
      return { type: step.algorithm, location: selection.source === 'any' ? { sign: null, placement: null } : crossingDto(selection.crossingId), numTimes }
    }
    if (step.algorithm === 'slide') {
      const selection = step.locations[0]
      if (!selection || selection.type !== 'crossing') throw new Error('Slide requires a crossing location.')
      return { type: 'slide', location: { crossing: selection.source === 'any' ? { sign: null, placement: null } : crossingDto(selection.crossingId), strand: strandDto(step.locations[1]) }, numTimes }
    }
    return { type: 'addTwist', location: strandDto(step.locations[0]), typeSpecificChoice: step.twistSign, numTimes }
  })
}
export const defaultStrandProperties = (): StrandProperties => ({ firstCrossingId: '', secondCrossingId: '', orientation: 'any' })
export const defaultCrossingProperties = (): CrossingProperties => ({ sign: 'any', role: 'any' })
export function crossingName(index: number): string {
  return objectName('Crossing', index)
}
export function strandName(index: number): string {
  return objectName('Strand', index)
}
export function boundaryName(index: number): string {
  return objectName('Boundary', index)
}
function objectName(type: string, index: number): string {
  let letters = ''
  for (let number = index + 1; number > 0; number = Math.floor((number - 1) / 26)) {
    letters = String.fromCharCode(65 + (number - 1) % 26) + letters
  }
  return `${type} ${letters}`
}

// ── Goal: the invariants an experiment loops until it reaches ──────────────

export const invariantLabels: Record<InvariantType, string> = {
  Alexander_Polynomial: 'Alexander polynomial',
  Determinant: 'Determinant',
  Writhe: 'Writhe',
}

export type GoalDraft = Record<InvariantType, { enabled: boolean; value: string }>

export const defaultGoalDraft = (): GoalDraft => ({
  Alexander_Polynomial: { enabled: false, value: '1' },
  Determinant: { enabled: true, value: '1' },
  Writhe: { enabled: false, value: '0' },
})

/** The chosen invariants as the backend's InvariantsDto. Determinant and writhe must be whole numbers. */
export function toGoal(draft: GoalDraft): Invariants {
  const values: Invariants['values'] = {}
  for (const type of Object.keys(invariantLabels) as InvariantType[]) {
    const { enabled, value } = draft[type]
    if (!enabled) continue
    const trimmed = value.trim()
    if (type === 'Alexander_Polynomial') {
      if (!trimmed) throw new Error('Enter the Alexander polynomial to reach, e.g. 1 or t^2 - t + 1.')
      values[type] = trimmed
    } else {
      const number = Number(trimmed)
      if (trimmed === '' || !Number.isSafeInteger(number)) throw new Error(`${invariantLabels[type]} must be a whole number.`)
      values[type] = number
    }
  }
  if (Object.keys(values).length === 0) throw new Error('Choose at least one invariant for the goal.')
  return { values }
}

/** "Alexander polynomial: ..., Writhe: ..." for the invariants a state has, or a dash. */
export function formatInvariants(invariants: Invariants | null) {
  if (!invariants) return '—'
  return (Object.keys(invariantLabels) as InvariantType[])
    .filter(type => invariants.values[type] !== undefined)
    .map(type => `${invariantLabels[type]}: ${invariants.values[type]}`)
    .join(', ') || '—'
}

/** The move that produced a state ("Start" for the starting state). */
export function formatMove(state: ExperimentState) {
  if (!state.moveType || state.moveType === 'startExperiment') return 'Start'
  return state.moveDetail ? `${state.moveType} (${state.moveDetail})` : state.moveType
}
