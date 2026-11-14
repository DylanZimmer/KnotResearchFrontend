export type NumPair = [number, number];
export type NumPairs = NumPair[];

/** Serialized values of com.knots.backend.models.dtos.MoveType. */
export type MoveType =
  | 'startExperiment'
  | 'mirror'
  | 'flip'
  | 'addTwist'
  | 'addPoke'
  | 'slide'
  | 'saddle'
  | 'remTwist'
  | 'remPoke'
  | 'remPokesAndTwists'
  | 'switchPlacement';

export enum Sign {
  Negative = -1,
  Positive = 1,
}

export type SignName = 'pos' | 'neg';

export type CrossingSpec = [
  crossing_id: number,
  under_line: number | null,
  over_line: number | null,
  crossing_x: number,
  crossing_y: number,
];
export type CrossingSpecs = CrossingSpec[];

export type Placement = 'over' | 'under';

/** One row of FullNotation as serialized by the Java backend: one strand passing through one crossing. */
export interface KnotVisit {
  knotId: number;
  crossingId: number;
  placement: Placement;
  cidBefore: number;
  cidAfter: number;
  strandBefore: number;
  strandAfter: number;
  sign: SignName;
}
/** The FullNotation list (List<FullNotation> on the backend). */
export type KnotNotation = KnotVisit[];

/** LongPair from get_oriented_boundaries: x = strand, y = 1 if it runs with the boundary, 0 if against. */
export type OrientedStrand = { x: number; y: number };

export type Handedness = "R" | "L";

export type Geometry = {
  vertex_positions: NumPairs
  arrows: NumPairs
  crossing_specs: CrossingSpecs
  handedness?: Handedness
};

export type RolfKnotName = {
  numCrossings: string
  rolfIndexes: string[]
};
export type RolfKnotNames = RolfKnotName[];

/** Values of com.knots.backend.models.dtos.InvariantType. */
export const invariantTypes = ['Alexander_Polynomial', 'Determinant', 'Writhe'] as const;
export type InvariantType = typeof invariantTypes[number];

/** InvariantsDto: only the invariants that are known are present. */
export type Invariants = {
  values: Partial<Record<InvariantType, string | number>>
};

export type ExperimentStateKey = {
  experimentId: number
  ogKnotId: number
  stateNum: number
  subStateNum: number
};

/** One saved state of an experiment (ExperimentStates entity). */
export type ExperimentState = {
  id: ExperimentStateKey
  moveType: MoveType | null
  experimentStatus: string | null
  invariants: Invariants | null
  parentSubStateNum: number | null
  moveDetail: string | null
};

export type Experiment = {
  experimentId: number
  experimentStatus: string | null
};
