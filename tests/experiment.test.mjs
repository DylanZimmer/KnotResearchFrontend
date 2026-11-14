import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../services/experiment.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } })
const { createExperimentStep, experimentMoves, strandName, defaultStrandProperties, toMoveRequests, hasRepeatCount, toGoal, defaultGoalDraft } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)

test('poke and saddle accept one boundary and serialize nullable constraints', () => {
  for (const move of ['addPoke', 'saddle']) {
    const step = createExperimentStep(1, move)
    assert.deepEqual(step.locations, [{ type: 'boundary', source: 'any' }])
    assert.deepEqual(toMoveRequests([step], [], [])[0].location, {
      strands: null, crossings: null, numCrossings: null,
    })
    step.locations[0] = { type: 'boundary', source: 'built', boundaryId: 'b' }
    const crossings = [{ id: 'c', sign: 'positive', role: 'any' }]
    const strands = [{ id: 's', firstCrossingId: '', secondCrossingId: 'c', orientation: 'any' }]
    const boundaries = [{ id: 'b', strandIds: ['s', 's'], crossingIds: ['c'], numCrossings: 3 }]
    const request = toMoveRequests([step], crossings, strands, boundaries)[0]
    assert.equal(request.type, move)
    assert.deepEqual(request.location, {
      strands: Array(2).fill({ crossing_before: null, crossing_after: { sign: 'pos', placement: null }, orientedWith: null }),
      crossings: [{ sign: 'pos', placement: null }], numCrossings: 3,
    })
    assert.throws(() => toMoveRequests([step], crossings, strands), /boundary no longer exists/)
    boundaries[0] = { id: 'b', strandIds: null, crossingIds: null, numCrossings: null }
    assert.deepEqual(toMoveRequests([step], crossings, strands, boundaries)[0].location, { strands: null, crossings: null, numCrossings: null })
  }
})

test('strand names continue beyond Z and new builder drafts are independent', () => {
  assert.deepEqual([0, 1, 25, 26, 27, 51, 52].map(strandName),
    ['Strand A', 'Strand B', 'Strand Z', 'Strand AA', 'Strand AB', 'Strand AZ', 'Strand BA'])
  const draft = defaultStrandProperties()
  draft.firstCrossingId = 'crossing-0'
  assert.deepEqual(defaultStrandProperties(), { firstCrossingId: '', secondCrossingId: '', orientation: 'any' })
})

test('Add Twist requests use the existing Java record fields and enum values', () => {
  const step = createExperimentStep(1, 'addTwist')
  assert.deepEqual(toMoveRequests([step], [], []), [{
    type: 'addTwist', location: { crossing_before: null, crossing_after: null, orientedWith: null },
    typeSpecificChoice: 'pos', numTimes: 1,
  }])
  step.twistSign = 'neg'
  step.numTimes = 5
  step.locations[0] = { type: 'strand', source: 'built', strandId: 'strand-0' }
  const crossings = [
    { id: 'a', sign: 'positive', role: 'over' },
    { id: 'b', sign: 'any', role: 'under' },
  ]
  const strands = [{ id: 'strand-0', firstCrossingId: 'a', secondCrossingId: 'b', orientation: 'against' }]
  assert.deepEqual(toMoveRequests([step], crossings, strands)[0], {
    type: 'addTwist', location: { crossing_before: { sign: 'pos', placement: 'over' }, crossing_after: { sign: null, placement: 'under' }, orientedWith: false },
    typeSpecificChoice: 'neg', numTimes: 5,
  })
  assert.throws(() => toMoveRequests([step], crossings, []), /strand no longer exists/)
  // NoArgsRequest only has `type`.
  assert.deepEqual(toMoveRequests([createExperimentStep(2, 'mirror')], [], []), [{ type: 'mirror' }])
})

test('repeat counts exclude Mirror and Orientation Flip and reject invalid counts', () => {
  for (const move of Object.keys(experimentMoves)) {
    assert.equal(hasRepeatCount(move), !['mirror', 'flip', 'remPokesAndTwists'].includes(move))
  }
  const step = createExperimentStep(1, 'addTwist')
  for (const numTimes of [NaN, 0, -1, 1.5, Infinity]) {
    step.numTimes = numTimes
    assert.throws(() => toMoveRequests([step], [], []), /positive whole number/)
  }
  // "Everywhere at once" is sent as numTimes 0, whatever the count box holds.
  step.allAtOnce = true
  assert.equal(toMoveRequests([step], [], [])[0].numTimes, 0)
})

test('removal moves send the backend request shapes', () => {
  const removeTwist = createExperimentStep(1, 'remTwist')
  assert.deepEqual(removeTwist.locations, [{ type: 'crossing', source: 'any' }])
  assert.deepEqual(toMoveRequests([removeTwist], [], []), [{ type: 'remTwist', location: { sign: null, placement: null }, numTimes: 1 }])
  removeTwist.locations[0] = { type: 'crossing', source: 'built', crossingId: 'c' }
  removeTwist.numTimes = 3
  assert.deepEqual(toMoveRequests([removeTwist], [{ id: 'c', sign: 'negative', role: 'any' }], [])[0],
    { type: 'remTwist', location: { sign: 'neg', placement: null }, numTimes: 3 })
  const removePoke = createExperimentStep(2, 'remPoke')
  removePoke.allAtOnce = true
  assert.deepEqual(toMoveRequests([removePoke], [], []), [{ type: 'remPoke', numTimes: 0 }])
  assert.deepEqual(toMoveRequests([createExperimentStep(3, 'remPokesAndTwists')], [], []), [{ type: 'remPokesAndTwists' }])
  assert.equal(hasRepeatCount('remPokesAndTwists'), false)
  assert.equal(hasRepeatCount('remPoke'), true)
})

test('Switch Crossing Placement sends a crossing sign filter and a repeat count', () => {
  const step = createExperimentStep(4, 'switchPlacement')
  assert.deepEqual(toMoveRequests([step], [], []), [{ type: 'switchPlacement', location: { sign: null, placement: null }, numTimes: 1 }])
  step.locations[0] = { type: 'crossing', source: 'built', crossingId: 'c' }
  step.allAtOnce = true
  assert.deepEqual(toMoveRequests([step], [{ id: 'c', sign: 'positive', role: 'any' }], []),
    [{ type: 'switchPlacement', location: { sign: 'pos', placement: null }, numTimes: 0 }])
})

test('goals send only the chosen invariants, with whole numbers for determinant and writhe', () => {
  const draft = defaultGoalDraft()
  assert.deepEqual(toGoal(draft), { values: { Determinant: 1 } })
  draft.Alexander_Polynomial = { enabled: true, value: ' t^2 - t + 1 ' }
  draft.Writhe = { enabled: true, value: '-3' }
  assert.deepEqual(toGoal(draft), { values: { Alexander_Polynomial: 't^2 - t + 1', Determinant: 1, Writhe: -3 } })
  draft.Writhe.value = '1.5'
  assert.throws(() => toGoal(draft), /Writhe must be a whole number/)
  draft.Writhe.value = ''
  assert.throws(() => toGoal(draft), /Writhe must be a whole number/)
  for (const type of Object.keys(draft)) draft[type].enabled = false
  assert.throws(() => toGoal(draft), /at least one invariant/)
})
