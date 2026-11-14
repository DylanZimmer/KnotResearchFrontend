import type { KnotNotation, NumPair } from './types'

const UNKNOT_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500"><circle cx="250" cy="250" r="160" fill="none" stroke="#f7f7f5" stroke-width="8"/></svg>'

/**
 * Split a diagram into its connected pieces: crossings joined by strands. A saddle can leave
 * two pieces that never cross each other (a split link).
 */
function connectedPieces(fn: KnotNotation): KnotNotation[] {
  const parent = new Map<number, number>()
  const find = (cid: number): number => {
    let root = cid
    while (parent.get(root) !== undefined && parent.get(root) !== root) root = parent.get(root)!
    parent.set(cid, root)
    return root
  }
  for (const visit of fn) {
    if (!parent.has(visit.crossingId)) parent.set(visit.crossingId, visit.crossingId)
    if (!parent.has(visit.cidAfter)) parent.set(visit.cidAfter, visit.cidAfter)
    parent.set(find(visit.crossingId), find(visit.cidAfter))
  }
  const pieces = new Map<number, KnotNotation>()
  for (const visit of fn) {
    const root = find(visit.crossingId)
    pieces.set(root, [...(pieces.get(root) ?? []), visit])
  }
  return [...pieces.values()].sort((a, b) => Math.min(...a.map(v => v.crossingId)) - Math.min(...b.map(v => v.crossingId)))
}

/** Draw the rotation system encoded by crossing signs, without inventing crossings. */
export function buildNotationSvg(fn: KnotNotation): string {
  if (!fn.length) return UNKNOT_SVG
  const pieces = connectedPieces(fn)
  if (pieces.length === 1) return drawPiece(fn)
  // Lay the pieces out in a grid, each drawn in its own 500 x 500 frame.
  const columns = Math.ceil(Math.sqrt(pieces.length))
  const rows = Math.ceil(pieces.length / columns)
  const cell = 500 / Math.max(columns, rows)
  const offsetX = (500 - cell * columns) / 2
  const offsetY = (500 - cell * rows) / 2
  const frames = pieces.map((piece, index) => {
    const body = drawPiece(piece).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
    const x = offsetX + (index % columns) * cell
    const y = offsetY + Math.floor(index / columns) * cell
    return `<svg x="${x}" y="${y}" width="${cell}" height="${cell}" viewBox="0 0 500 500">${body}</svg>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" role="img" aria-label="Knot diagram">${frames.join('')}</svg>`
}

/** Draw one connected piece of a diagram. */
function drawPiece(fn: KnotNotation): string {
  const groups = new Map<number, KnotNotation>()
  for (const visit of [...fn].sort((a, b) => a.crossingId - b.crossingId || a.placement.localeCompare(b.placement))) groups.set(visit.crossingId, [...(groups.get(visit.crossingId) ?? []), visit])
  const neighbors: number[][] = []
  const point = () => { neighbors.push([]); return neighbors.length - 1 }
  const connect = (a: number, b: number) => { neighbors[a].push(b); neighbors[b].push(a) }
  const ports = new Map<number, number[]>()
  const ends = new Map<number, { incoming?: number; outgoing?: number }>()
  const register = (strand: number, direction: 'incoming' | 'outgoing', port: number) => {
    const entry = ends.get(strand) ?? {}
    if (entry[direction] !== undefined) throw new Error(`Strand ${strand} has duplicate ${direction} ends`)
    entry[direction] = port
    ends.set(strand, entry)
  }
  for (const [cid, visits] of groups) {
    const under = visits.find(v => v.placement === 'under')
    const over = visits.find(v => v.placement === 'over')
    if (visits.length !== 2 || !under || !over || under.sign !== over.sign) throw new Error(`Invalid crossing C${cid}`)
    const ring = [point(), point(), point(), point()]
    ports.set(cid, ring)
    ring.forEach((p, i) => connect(p, ring[(i + 1) % 4]))
    register(under.strandBefore, 'incoming', ring[0])
    register(under.strandAfter, 'outgoing', ring[2])
    register(over.strandBefore, 'incoming', ring[over.sign === 'pos' ? 3 : 1])
    register(over.strandAfter, 'outgoing', ring[over.sign === 'pos' ? 1 : 3])
  }
  const across = new Map<number, number>()
  const edgePaths = new Map<number, number[]>()
  for (const [strand, { incoming, outgoing }] of ends) {
    if (incoming === undefined || outgoing === undefined) throw new Error(`Strand ${strand} is not connected`)
    const path = [outgoing, point(), point(), incoming]
    path.slice(1).forEach((p, i) => connect(path[i], p))
    across.set(outgoing, incoming); across.set(incoming, outgoing)
    edgePaths.set(strand, path)
  }
  const ringNext = new Map<number, number>()
  for (const ring of ports.values()) ring.forEach((p, i) => ringNext.set(p, ring[(i + 1) % 4]))
  const pathsFrom = new Map<number, number[]>()
  for (const path of edgePaths.values()) {
    pathsFrom.set(path[0], path)
    pathsFrom.set(path[3], [...path].reverse())
  }
  const seen = new Set<number>(), faces: number[][] = []
  for (const start of across.keys()) {
    if (seen.has(start)) continue
    const face: number[] = []
    let cursor = start
    do {
      if (seen.has(cursor)) throw new Error('Invalid FullNotation face traversal')
      seen.add(cursor)
      face.push(...pathsFrom.get(cursor)!)
      cursor = ringNext.get(across.get(cursor)!)!
    } while (cursor !== start)
    faces.push(face)
  }
  if (faces.length !== groups.size + 2) throw new Error('FullNotation does not describe a connected planar knot')
  const outer = faces.reduce((a, b) => a.length >= b.length ? a : b)
  for (const face of faces) {
    if (face === outer) continue
    const center = point()
    for (const p of face) connect(center, p)
  }
  const positions: NumPair[] = neighbors.map(() => [250, 250])
  const fixed = new Set(outer)
  outer.forEach((p, i) => { const angle = 2 * Math.PI * i / outer.length; positions[p] = [250 + 200 * Math.cos(angle), 250 + 200 * Math.sin(angle)] })
  for (let iteration = 0; iteration < 6000; iteration++) {
    let change = 0
    neighbors.forEach((adjacent, p) => {
      if (fixed.has(p)) return
      const x = adjacent.reduce((sum, q) => sum + positions[q][0], 0) / adjacent.length
      const y = adjacent.reduce((sum, q) => sum + positions[q][1], 0) / adjacent.length
      change = Math.max(change, Math.abs(x - positions[p][0]), Math.abs(y - positions[p][1]))
      positions[p] = [x, y]
    })
    if (change < 0.0001) break
  }
  const xy = (p: NumPair) => p.map(n => n.toFixed(3)).join(',')
  const pathSvg = (points: NumPair[], extra = '') => `<path d="M ${points.map(xy).join(' L ')}" fill="none" stroke="#f7f7f5" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`
  const centers = new Map<number, NumPair>()
  for (const [cid, ring] of ports) centers.set(cid, [ring.reduce((s, p) => s + positions[p][0], 0) / 4, ring.reduce((s, p) => s + positions[p][1], 0) / 4])
  const svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" role="img" aria-label="Knot diagram">']
  for (const [strand, path] of edgePaths) {
    const points = path.map(p => positions[p])
    svg.push(pathSvg(points, `data-strand="${strand}"`))
    const [a, b] = [points[1], points[2]]
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as NumPair
    svg.push(`<path d="M -4,-3 L 4,0 L -4,3" fill="none" stroke="#71d6c5" stroke-width="2" transform="translate(${xy(mid)}) rotate(${angle})"/><text x="${mid[0] + 5}" y="${mid[1] - 7}" fill="#71d6c5" font-size="10">S${strand}</text>`)
  }
  // Each crossing: the under strand, a gap where it passes under, then the over strand on top.
  for (const [cid, ring] of ports) {
    const center = centers.get(cid)!
    svg.push(`<g data-crossing="${cid}">`)
    svg.push(pathSvg([positions[ring[0]], center, positions[ring[2]]]))
    svg.push(`<circle cx="${center[0]}" cy="${center[1]}" r="6" fill="#202124"/>`)
    svg.push(pathSvg([positions[ring[1]], center, positions[ring[3]]]))
    svg.push(`<text x="${center[0] + 8}" y="${center[1] - 8}" fill="#71d6c5" font-size="12">C${cid}</text>`)
    svg.push('</g>')
  }
  return svg.join('') + '</svg>'
}
