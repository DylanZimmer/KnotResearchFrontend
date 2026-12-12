import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

async function load(relative) {
  const source = (await readFile(new URL(relative, import.meta.url), 'utf8')).replaceAll('import.meta.env', '({ DEV: true })')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 } })
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
}
const api = await load('../services/api.ts')
const { geometryToNotation } = await load('../services/geometryNotation.ts')
const queries = await load('../services/notationQueries.ts')

const requests = []
let reply = { status: 200, body: '[]' }
const fakeResponse = ({ status, body }) => ({ ok: status < 400, status, text: async () => body })
// Per-route replies (e.g. /removable has its own shape); everything else gets `reply`.
const routeReplies = {}
globalThis.fetch = async (url, init) => {
  const parsed = new URL(url)
  requests.push({ url: parsed, init, body: init?.body && JSON.parse(init.body) })
  return fakeResponse(routeReplies[parsed.pathname] ?? reply)
}
const fn = [{ knotId: 1, crossingId: 2 }]

test('every Visual Component move posts the notation to its MovesController route', async () => {
  const cases = [
    [{ move: 'mirror' }, '/api/moves/mirror', {}],
    [{ move: 'orientation_flip' }, '/api/moves/orientation_flip', {}],
    [{ move: 'crossingChange', cid: 4 }, '/api/moves/switch_placement', { cid: '4' }],
    [{ move: 'addTwist', strand: 0, sign: 'neg' }, '/api/moves/addTwist', { strand: '0', sign: 'neg' }],
    [{ move: 'addPoke', under: { x: 0, y: 1 }, over: { x: 2, y: 0 } }, '/api/moves/addPoke', { underStrandOriented: '0,1', overStrandOriented: '2,0' }],
    [{ move: 'saddle', strand1: 3, strand2: 5 }, '/api/moves/saddle', { strand1: '3', strand2: '5' }],
    [{ move: 'remTwist', cid: 4 }, '/api/moves/remTwist', { cid: '4' }],
    [{ move: 'remPoke', cid1: 2, cid2: 5 }, '/api/moves/remPoke', { cid1: '2', cid2: '5' }],
    [{ move: 'remPokesAndTwists' }, '/api/moves/remPokesAndTwists', {}],
  ]
  for (const [move, path, params] of cases) {
    await api.applyNotationMove(fn, move)
    const request = requests.at(-1)
    assert.equal(request.url.pathname, path)
    assert.equal(request.init.method, 'POST')
    assert.deepEqual(request.body, fn)
    assert.deepEqual(Object.fromEntries(request.url.searchParams), params)
    assert.ok(api.describeNotationMove(move).length > 0)
  }
  // SlideReq: the triangle goes in `boundary`.
  await api.applyNotationMove(fn, { move: 'slide', triangle: [0, 1, 2] })
  assert.equal(requests.at(-1).url.pathname, '/api/moves/Slide')
  assert.deepEqual(requests.at(-1).body, { fnList: fn, boundary: [0, 1, 2], strand: null, cid: null })
})

test('move options read regions, slideable triangles and what can be removed', async () => {
  reply = { status: 200, body: JSON.stringify([[{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 2, y: 1 }]]) }
  routeReplies['/api/moves/removable'] = { status: 200, body: JSON.stringify({ twists: [4], pokes: [{ x: 2, y: 5 }] }) }
  const start = requests.length
  const options = await api.fetchMoveOptions(fn)
  const paths = requests.slice(start).map(r => r.url.pathname)
  assert.deepEqual(paths.sort(), ['/api/moves/get_oriented_boundaries', '/api/moves/removable', '/api/moves/slideableList'])
  const slideable = requests.slice(start).find(r => r.url.pathname === '/api/moves/slideableList')
  assert.deepEqual(slideable.body, { fnList: fn, boundaries: [[0, 1, 2]] })
  assert.equal(options.boundaries.length, 1)
  assert.deepEqual(options.twists, [4])
  // LongPair {x, y} pairs become [cid1, cid2].
  assert.deepEqual(options.pokes, [[2, 5]])
  // The unknot has nothing to ask about.
  const before = requests.length
  assert.deepEqual(await api.fetchMoveOptions([]), { boundaries: [], triangles: [], twists: [], pokes: [] })
  assert.equal(requests.length, before)
  delete routeReplies['/api/moves/removable']
  reply = { status: 200, body: '[]' }
})

test('experiments use the ExperimentsController routes and the goal request body', async () => {
  reply = { status: 200, body: '12' }
  assert.equal(await api.startExperiment([1, 2]), 12)
  reply = { status: 200, body: '' }
  const moves = [{ type: 'mirror' }]
  await api.runExperimentNoGoal(12, moves)
  assert.equal(requests.at(-1).url.pathname, '/api/exp/run_experiment_no_goal')
  assert.equal(requests.at(-1).url.searchParams.get('experimentId'), '12')
  assert.deepEqual(requests.at(-1).body, moves)
  reply = { status: 200, body: '[]' }
  const goal = { values: { Determinant: 1 } }
  await api.runExperimentWithGoal(12, moves, goal, true)
  assert.equal(requests.at(-1).url.pathname, '/api/exp/run_experiment_with_goal')
  assert.deepEqual(requests.at(-1).body, { moveRequests: moves, goal, branch: true })
  await api.runExperimentWithGoal(12, moves, goal, true, 4)
  assert.deepEqual(requests.at(-1).body, { moveRequests: moves, goal, branch: true, maxDepth: 4 })
  await api.fetchStateNotation(12, 7, 3, 2)
  assert.equal(requests.at(-1).url.pathname, '/api/exp/state_notation')
  assert.deepEqual(Object.fromEntries(requests.at(-1).url.searchParams), { experimentId: '12', ogKnotId: '7', stateNum: '3', subStateNum: '2' })
  await assert.rejects(api.runExperimentNoGoal(-1, moves), /valid experiment ID/)
})

test('server errors surface the Spring error message', async () => {
  reply = { status: 400, body: JSON.stringify({ status: 400, error: 'Bad Request', message: 'Choose at least one goal invariant' }) }
  await assert.rejects(api.runExperimentWithGoal(1, [], { values: {} }, false), /Failed to run the experiment \(400\): Choose at least one goal invariant/)
  reply = { status: 500, body: 'boom' }
  await assert.rejects(api.performMirror(fn), /Failed to mirror \(500\): boom/)
  reply = { status: 200, body: '[]' }
})

// One crossing (C1), strands 0 and 1.
const loop = [
  { knotId: 1, crossingId: 1, placement: 'over', cidBefore: 1, cidAfter: 1, strandBefore: 0, strandAfter: 1, sign: 'pos' },
  { knotId: 1, crossingId: 1, placement: 'under', cidBefore: 1, cidAfter: 1, strandBefore: 1, strandAfter: 0, sign: 'pos' },
]

test('strand and crossing lists come from the notation', () => {
  assert.deepEqual(queries.crossingIds(loop), [1])
  const strands = queries.strandInfo(loop)
  assert.deepEqual(strands.map(s => s.id), [0, 1])
  assert.deepEqual(strands[1], { id: 1, from: { crossingId: 1, placement: 'over' }, to: { crossingId: 1, placement: 'under' } })
  assert.equal(queries.describeStrand(strands[1]), 'S1: C1 over → C1 under')
})

test('poke and saddle choices follow the region orientations', () => {
  const region = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 2, y: 1 }]
  const pokes = queries.pokeChoices(region)
  assert.equal(pokes.length, 6)
  assert.ok(pokes.every(p => p.first.x !== p.second.x))
  // Saddles pair strands running the same way around the region (same y).
  assert.deepEqual(queries.saddleChoices(region).map(p => [p.first.x, p.second.x]), [[0, 2]])
  assert.deepEqual(queries.saddleChoices([{ x: 0, y: 1 }, { x: 1, y: 0 }]), [])
  assert.deepEqual(queries.saddleChoices([{ x: 4, y: 0 }, { x: 5, y: 0 }, { x: 4, y: 0 }]).map(p => [p.first.x, p.second.x]), [[4, 5]])
})

test('highlight CSS targets the drawing data attributes', () => {
  const css = queries.highlightCss('.knot_svg', [3, 4], [2])
  assert.match(css, /\.knot_svg \[data-strand="3"\], \.knot_svg \[data-strand="4"\]/)
  assert.match(css, /\.knot_svg \[data-crossing="2"\] path/)
  assert.equal(queries.highlightCss('.knot_svg', [], []), '')
})

test('database geometry reconstructs crossing visits in traversal order', () => {
  const geometry = {
    vertex_positions: [[0, 0], [4, 0], [4, 4], [2, 4], [2, -2], [0, -2]],
    arrows: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]],
    crossing_specs: [[7, 0, 3, 2, 0]], handedness: 'R',
  }
  const fn = geometryToNotation(geometry, 42)
  assert.equal(fn.length, 2)
  assert.deepEqual(fn.map(v => [v.crossingId, v.placement, v.sign]), [[7, 'under', 'neg'], [7, 'over', 'neg']])
  assert.deepEqual(fn.map(v => [v.strandBefore, v.strandAfter]), [[0, 1], [1, 0]])
  assert.ok(fn.every(v => v.knotId === 42 && v.cidBefore === 7 && v.cidAfter === 7))
  assert.deepEqual(geometryToNotation({ ...geometry, handedness: 'L' }, 42).map(v => v.placement), ['over', 'under'])
})

test('Rolfsen geometry crossing triples recover crossing coordinates', () => {
  const geometry = api.normalizeGeometry({
    vertex_positions: [[0, 0], [4, 0], [4, 4], [2, 4], [2, -2], [0, -2]],
    crossing_specs: [[7, 0, 3]],
  })
  assert.deepEqual(geometry.crossing_specs, [[7, 0, 3, 2, 0]])
})
