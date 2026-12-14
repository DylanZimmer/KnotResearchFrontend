import type {
  CrossingSpec, Experiment, ExperimentState, Geometry, Handedness, Invariants, KnotNotation,
  OrientedStrand, RolfKnotNames, SignName,
} from './types'
import type { MoveRequest } from './experiment'

// The deployed backend. For local work, set VITE_API_BASE_URL in KnotResearchFull/.env (read by `npm run dev` only).
export const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'https://knots-backend-smjr.onrender.com').replace(/\/$/, '');

type RequestOptions = {
  method?: 'GET' | 'POST'
  params?: Record<string, string | number>
  body?: unknown
}

/** Pull a readable message out of a Spring error response (JSON with message/error, or plain text). */
async function errorMessage(res: Response, action: string): Promise<string> {
  let detail = ''
  try {
    const text = await res.text()
    try {
      const payload = JSON.parse(text)
      detail = payload?.message || payload?.error || text
    } catch {
      detail = text
    }
  } catch {
    // No body to read.
  }
  return `Failed to ${action} (${res.status})${detail ? `: ${detail}` : ''}`
}

/** Send one request to the backend and parse the JSON response (undefined for an empty body). */
async function request<T>(path: string, action: string, { method = 'GET', params, body }: RequestOptions = {}): Promise<T> {
  const query = params ? `?${new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]))}` : ''
  const res = await fetch(`${apiBaseUrl}${path}${query}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new Error(await errorMessage(res, action))
  const text = await res.text()
  return (text.trim() ? JSON.parse(text) : undefined) as T
}

// ── Knots ─────────────────────────────────────────────────────────────────

export const fetchRolfNames = () => request<RolfKnotNames>('/api/knots/rolf_names', 'load knot names')

export const fetchKnotId = (numCrossings: string, rolfIndex: string) =>
  request<number>('/api/knots/knot_id', 'load knot id', { params: { num_crossings: numCrossings, rolf_index: rolfIndex } })

/** The knot's stored FullNotation. */
export const fetchFullNotation = (knotId: number) =>
  request<KnotNotation>('/api/knots/full_notation', 'load the knot notation', { params: { knotId } })

export const fetchInvariantInfo = (knotId: number) =>
  request<Invariants>('/api/rolf/rolf_invariants', 'load invariant info', { params: { knotId } })

/** Copies the knot's stored drawing into the backend's current diagram, then reads it back. */
export async function fetchStoredGeometry(knotId: number): Promise<Geometry> {
  await request<void>('/api/geom/switch_display', 'load the stored drawing', { method: 'POST', params: { knotId } })
  return normalizeGeometry(await request<unknown>('/api/geom/diagram_info', 'load the stored drawing'))
}

// ── Moves (stateless: send the notation, get the changed notation back) ─────

const moveRequest = <T>(endpoint: string, body: unknown, params?: Record<string, string | number>) =>
  request<T>(`/api/moves/${endpoint}`, endpoint.replaceAll('_', ' '), { method: 'POST', body, params })

export const performMirror = (fnList: KnotNotation) => moveRequest<KnotNotation>('mirror', fnList)
export const performOrientationFlip = (fnList: KnotNotation) => moveRequest<KnotNotation>('orientation_flip', fnList)
export const performAddTwist = (fnList: KnotNotation, strand: number, sign: SignName) =>
  moveRequest<KnotNotation>('addTwist', fnList, { strand, sign })
/** under / over are strands with their direction relative to the shared boundary (LongPair "x,y"). */
export const performPoke = (fnList: KnotNotation, under: OrientedStrand, over: OrientedStrand) =>
  moveRequest<KnotNotation>('addPoke', fnList, {
    underStrandOriented: `${under.x},${under.y}`, overStrandOriented: `${over.x},${over.y}`,
  })
/** Slides the triangle bounded by these three strands (Reidemeister III). */
export const performSlide = (fnList: KnotNotation, triangle: number[]) =>
  moveRequest<KnotNotation>('Slide', { fnList, boundary: triangle, strand: null, cid: null })
export const performSaddle = (fnList: KnotNotation, strand1: number, strand2: number) =>
  moveRequest<KnotNotation>('saddle', fnList, { strand1, strand2 })
/** Undo a twist (R1) at a twist crossing. */
export const performRemTwist = (fnList: KnotNotation, cid: number) =>
  moveRequest<KnotNotation>('remTwist', fnList, { cid })
/** Undo a poke (R2) between its two crossings. */
export const performRemPoke = (fnList: KnotNotation, cid1: number, cid2: number) =>
  moveRequest<KnotNotation>('remPoke', fnList, { cid1, cid2 })
/** Remove twists and pokes until none are left. */
export const performRemPokesAndTwists = (fnList: KnotNotation) =>
  moveRequest<KnotNotation>('remPokesAndTwists', fnList)
/** Twist crossings, and pairs of crossings forming pokes, that can be removed right now. */
export const fetchRemovable = (fnList: KnotNotation) =>
  moveRequest<{ twists: number[]; pokes: OrientedStrand[] }>('removable', fnList)
    .then(({ twists, pokes }) => ({ twists, pokes: pokes.map(({ x, y }) => [x, y] as [number, number]) }))

/** Crossing change: swaps over and under at one crossing. */
export const performCrossingChange = (fnList: KnotNotation, cid: number) =>
  moveRequest<KnotNotation>('switch_placement', fnList, { cid })

export const fetchOrientedBoundaries = (fnList: KnotNotation) =>
  moveRequest<OrientedStrand[][]>('get_oriented_boundaries', fnList)
export const fetchSlideableTriangles = (fnList: KnotNotation, boundaries: number[][]) =>
  moveRequest<number[][]>('slideableList', { fnList, boundaries })
/** Alexander polynomial and determinant (via SageMath) plus writhe for any notation. */
export const calculateInvariants = (fnList: KnotNotation) =>
  moveRequest<Invariants>('calculate_invariants', fnList)

export async function fetchMoveOptions(fnList: KnotNotation) {
  if (fnList.length === 0) return { boundaries: [], triangles: [], twists: [], pokes: [] }
  const boundaries = await fetchOrientedBoundaries(fnList)
  const [triangles, removable] = await Promise.all([
    fetchSlideableTriangles(fnList, boundaries.map(b => b.map(s => s.x))),
    fetchRemovable(fnList),
  ])
  return { boundaries, triangles, ...removable }
}

export type NotationMove =
  | { move: 'mirror' | 'orientation_flip' }
  | { move: 'crossingChange'; cid: number }
  | { move: 'addTwist'; strand: number; sign: SignName }
  | { move: 'addPoke'; under: OrientedStrand; over: OrientedStrand }
  | { move: 'slide'; triangle: number[] }
  | { move: 'saddle'; strand1: number; strand2: number }
  | { move: 'remTwist'; cid: number }
  | { move: 'remPoke'; cid1: number; cid2: number }
  | { move: 'remPokesAndTwists' };

export function applyNotationMove(fnList: KnotNotation, move: NotationMove): Promise<KnotNotation> {
  switch (move.move) {
    case 'mirror': return performMirror(fnList)
    case 'orientation_flip': return performOrientationFlip(fnList)
    case 'crossingChange': return performCrossingChange(fnList, move.cid)
    case 'addTwist': return performAddTwist(fnList, move.strand, move.sign)
    case 'addPoke': return performPoke(fnList, move.under, move.over)
    case 'slide': return performSlide(fnList, move.triangle)
    case 'saddle': return performSaddle(fnList, move.strand1, move.strand2)
    case 'remTwist': return performRemTwist(fnList, move.cid)
    case 'remPoke': return performRemPoke(fnList, move.cid1, move.cid2)
    case 'remPokesAndTwists': return performRemPokesAndTwists(fnList)
  }
}

export function describeNotationMove(move: NotationMove): string {
  switch (move.move) {
    case 'mirror': return 'Mirror'
    case 'orientation_flip': return 'Flip orientation'
    case 'crossingChange': return `Crossing change at C${move.cid}`
    case 'addTwist': return `${move.sign === 'pos' ? 'Right' : 'Left'}-handed twist on S${move.strand}`
    case 'addPoke': return `Poke S${move.under.x} under S${move.over.x}`
    case 'slide': return `Slide triangle ${move.triangle.map(s => `S${s}`).join(', ')}`
    case 'saddle': return `Saddle S${move.strand1} and S${move.strand2}`
    case 'remTwist': return `Remove twist at C${move.cid}`
    case 'remPoke': return `Remove poke C${move.cid1}, C${move.cid2}`
    case 'remPokesAndTwists': return 'Remove all twists and pokes'
  }
}

// ── Experiments ───────────────────────────────────────────────────────────

const validExperimentId = (experimentId: number) => {
  if (!Number.isSafeInteger(experimentId) || experimentId < 0) {
    throw new Error('A valid experiment ID is required to run an experiment.')
  }
}

export async function startExperiment(knotIds: number[]): Promise<number> {
  const experimentId = await request<unknown>('/api/exp/start_experiment', 'start the experiment', { method: 'POST', body: knotIds })
  if (typeof experimentId !== 'number' || !Number.isSafeInteger(experimentId) || experimentId < 0) {
    throw new Error('The experiment was started, but the server returned an invalid experiment ID.')
  }
  return experimentId
}

/** Applies the requests once, in order (one saved state per request). */
export async function runExperimentNoGoal(experimentId: number, requests: readonly MoveRequest[]): Promise<void> {
  validExperimentId(experimentId)
  await request<void>('/api/exp/run_experiment_no_goal', 'run the experiment', { method: 'POST', params: { experimentId }, body: requests })
}

/**
 * Repeats the requests until every invariant in goal matches (or 1000 passes). With branch, every
 * fitting location becomes its own substate. maxDepth, if given, is the most moves any branch may
 * use before that knot stops ("Stopped: Depth Limit Reached"). Returns the states that reached the goal.
 */
export async function runExperimentWithGoal(experimentId: number, requests: readonly MoveRequest[], goal: Invariants, branch: boolean,
  maxDepth: number | null = null) {
  validExperimentId(experimentId)
  return request<ExperimentState[]>('/api/exp/run_experiment_with_goal', 'run the experiment', {
    method: 'POST', params: { experimentId }, body: { moveRequests: requests, goal, branch, ...(maxDepth === null ? {} : { maxDepth }) },
  })
}

export const fetchExperiment = (experimentId: number) =>
  request<Experiment>('/api/exp/experiment', 'load the experiment', { params: { experimentId } })

export const fetchExperimentStates = (experimentId: number) =>
  request<ExperimentState[]>('/api/exp/experiment_states', 'load experiment states', { params: { experimentId } })

export const fetchStateNotation = (experimentId: number, ogKnotId: number, stateNum: number, subStateNum: number) =>
  request<KnotNotation>('/api/exp/state_notation', 'load the state diagram', { params: { experimentId, ogKnotId, stateNum, subStateNum } })

// ── Stored drawings ───────────────────────────────────────────────────────

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNumber(value: unknown, field: string): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) {
    throw new Error(`Invalid ${field} in diagram info`);
  }
  return number;
}

function asNullableNumber(value: unknown, field: string): number | null {
  return value === null || value === undefined ? null : asNumber(value, field);
}

/** Convert database-shaped diagram rows to the compact format used by buildSvg. */
export function normalizeGeometry(payload: unknown): Geometry {
  if (!isRecord(payload)) {
    throw new Error('Unexpected diagram info response');
  }

  const crossings = payload.crossing_specs;
  if (!Array.isArray(crossings)) {
    throw new Error('Diagram info is missing crossing_specs');
  }

  const vertexRows = payload.vertices_and_arrows;
  const sortedVertices = Array.isArray(vertexRows)
    ? vertexRows.map((row) => {
        if (!isRecord(row)) throw new Error('Invalid vertices_and_arrows row');
        return {
          point: asNumber(row.point, 'point'),
          position: [
            asNumber(row.strand_x, 'strand_x'),
            asNumber(row.strand_y, 'strand_y'),
          ] as [number, number],
        };
      }).sort((left, right) => left.point - right.point)
    : Array.isArray(payload.vertex_positions)
      ? payload.vertex_positions.map((position, point) => {
          if (!Array.isArray(position) || position.length < 2) {
            throw new Error('Invalid vertex_positions entry');
          }
          return {
            point,
            position: [
              asNumber(position[0], 'vertex x'),
              asNumber(position[1], 'vertex y'),
            ] as [number, number],
          };
        })
      : (() => { throw new Error('Diagram info is missing vertex positions'); })();

  if (sortedVertices.length === 0) {
    throw new Error('Diagram info contains no vertices');
  }

  const pointIndexes = new Map(sortedVertices.map((vertex, index) => [vertex.point, index]));
  // `point` is the traversal order. Each line runs to the next point and the
  // final line closes the knot back to the first point.
  const arrows = sortedVertices.map((vertex, index) => {
    const nextPoint = sortedVertices[(index + 1) % sortedVertices.length].point;
    return [pointIndexes.get(vertex.point)!, pointIndexes.get(nextPoint)!] as [number, number];
  });

  const crossing_specs: CrossingSpec[] = crossings.map((row): CrossingSpec => {
    if (Array.isArray(row)) {
      const cid = asNumber(row[0], 'crossing_id');
      const under = asNullableNumber(row[1], 'under_line');
      const over = asNullableNumber(row[2], 'over_line');
      if (row.length >= 5) return [cid, under, over, asNumber(row[3], 'crossing_x'), asNumber(row[4], 'crossing_y')];
      if (under === null || over === null || !arrows[under] || !arrows[over]) {
        throw new Error(`Crossing C${cid} is missing its position`);
      }
      // diagram_info_rolf returns triples; recover their line intersection.
      const [a, b] = arrows[under].map(i => sortedVertices[i].position);
      const [c, d] = arrows[over].map(i => sortedVertices[i].position);
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1];
      const determinant = ux * vy - uy * vx;
      if (determinant === 0) throw new Error(`Crossing C${cid} has parallel lines`);
      const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / determinant;
      return [cid, under, over, a[0] + t * ux, a[1] + t * uy];
    }
    if (!isRecord(row)) throw new Error('Invalid crossing_specs row');
    const underLine = asNullableNumber(row.under_line, 'under_line');
    const overLine = asNullableNumber(row.over_line, 'over_line');
    return [
      asNumber(row.crossing_id, 'crossing_id'),
      underLine === null ? null : pointIndexes.get(underLine) ?? underLine,
      overLine === null ? null : pointIndexes.get(overLine) ?? overLine,
      asNumber(row.crossing_x, 'crossing_x'),
      asNumber(row.crossing_y, 'crossing_y'),
    ];
  }).sort((left, right) => left[0] - right[0]);

  const handedness: Handedness = payload.handedness === 'L' ? 'L' : 'R';

  return {
    vertex_positions: sortedVertices.map((vertex) => vertex.position),
    arrows,
    crossing_specs,
    handedness
  };
}
