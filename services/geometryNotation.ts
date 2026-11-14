import type { Geometry, KnotNotation, KnotVisit } from './types'

/** Recover oriented crossing visits from an existing database drawing. */
export function geometryToNotation(geometry: Geometry, knotId: number): KnotNotation {
  const { vertex_positions: vertices, arrows, crossing_specs: crossings } = geometry
  const visits: Array<{ line: number; distance: number; visit: KnotVisit }> = []
  const direction = (line: number) => {
    const arrow = arrows[line]
    if (!arrow || !vertices[arrow[0]] || !vertices[arrow[1]]) throw new Error(`Missing geometry for line ${line}`)
    const [a, b] = arrow.map(i => vertices[i])
    return [b[0] - a[0], b[1] - a[1]]
  }
  for (const [cid, under, over, x, y] of crossings) {
    if (under === null || over === null) throw new Error('Loading a stored twist requires its FullNotation representation')
    const u = direction(under), o = direction(over)
    const determinant = u[0] * o[1] - u[1] * o[0]
    if (!determinant) throw new Error(`Crossing C${cid} has parallel strands`)
    const sign = determinant > 0 ? 'pos' : 'neg'
    for (const [line, placement] of [[under, 'under'], [over, 'over']] as const) {
      const start = vertices[arrows[line][0]]
      const d = direction(line)
      visits.push({ line, distance: ((x - start[0]) * d[0] + (y - start[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2),
        visit: { knotId, crossingId: cid, placement, sign, cidBefore: 0, cidAfter: 0, strandBefore: 0, strandAfter: 0 } })
    }
  }
  visits.sort((a, b) => a.line - b.line || a.distance - b.distance)
  if (geometry.handedness === 'L') visits.reverse()
  return visits.map(({ visit }, i) => ({ ...visit,
    cidBefore: visits[(i + visits.length - 1) % visits.length].visit.crossingId,
    cidAfter: visits[(i + 1) % visits.length].visit.crossingId,
    strandBefore: i, strandAfter: (i + 1) % visits.length,
  }))
}
