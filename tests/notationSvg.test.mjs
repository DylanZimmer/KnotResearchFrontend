import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../services/notationSvg.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 } })
const { buildNotationSvg } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
const trefoil = [1, 2, 3, 1, 2, 3].map((crossingId, i, cids) => ({
  knotId: 1, crossingId, placement: i % 2 ? 'under' : 'over', sign: 'pos',
  strandBefore: (i + 5) % 6, strandAfter: i,
  cidBefore: cids[(i + 5) % 6], cidAfter: cids[(i + 1) % 6],
}))

test('notation renderer preserves every strand and crossing without database coordinates', () => {
  const svg = buildNotationSvg(trefoil)
  assert.equal((svg.match(/data-strand=/g) ?? []).length, 6)
  for (let i = 1; i <= 3; i++) assert.ok(svg.includes(`C${i}</text>`))
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
  assert.equal(buildNotationSvg([...trefoil].reverse()), svg)
})

test('a one-crossing twist and repeated twists have finite layouts', () => {
  for (const cids of [[1, 1], [1, 2, 2, 1], [1, 1, 2, 2]]) {
    const fn = cids.map((cid, i) => ({
      knotId: 1, crossingId: cid, sign: 'pos',
      placement: cids.indexOf(cid) === i ? 'over' : 'under',
      strandBefore: (i + cids.length - 1) % cids.length, strandAfter: i,
      cidBefore: cids[(i + cids.length - 1) % cids.length], cidAfter: cids[(i + 1) % cids.length],
    }))
    const svg = buildNotationSvg(fn)
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
    assert.equal((svg.match(/data-strand=/g) ?? []).length, cids.length)
  }
})

test('invalid notation is rejected instead of displaying a partial knot', () => {
  assert.throws(() => buildNotationSvg(trefoil.slice(1)))
  assert.throws(() => buildNotationSvg(trefoil.map((v, i) => i ? v : { ...v, strandAfter: 99 })))
})

test('unknot renders a closed circle', () => {
  assert.match(buildNotationSvg([]), /<circle/)
})

test('a split diagram draws each piece in its own frame', () => {
  // Two trefoils that never cross each other: crossings and strands of the second are offset.
  const second = trefoil.map(v => ({ ...v, crossingId: v.crossingId + 10, cidBefore: v.cidBefore + 10, cidAfter: v.cidAfter + 10, strandBefore: v.strandBefore + 10, strandAfter: v.strandAfter + 10 }))
  const svg = buildNotationSvg([...trefoil, ...second])
  assert.equal((svg.match(/data-strand=/g) ?? []).length, 12)
  assert.equal((svg.match(/<svg x=/g) ?? []).length, 2)
  for (const cid of [1, 2, 3, 11, 12, 13]) assert.ok(svg.includes(`data-crossing="${cid}"`))
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
})
