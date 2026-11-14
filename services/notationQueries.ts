import type { KnotNotation, OrientedStrand, Placement } from './types'

/** A strand of the diagram: it leaves one crossing passage and arrives at the next. */
export type StrandInfo = {
  id: number
  from: { crossingId: number; placement: Placement }
  to: { crossingId: number; placement: Placement }
}

export function crossingIds(fn: KnotNotation): number[] {
  return [...new Set(fn.map(visit => visit.crossingId))].sort((a, b) => a - b)
}

export function strandInfo(fn: KnotNotation): StrandInfo[] {
  return fn
    .map((start): StrandInfo | null => {
      const end = fn.find(visit => visit.strandBefore === start.strandAfter)
      return end ? {
        id: start.strandAfter,
        from: { crossingId: start.crossingId, placement: start.placement },
        to: { crossingId: end.crossingId, placement: end.placement },
      } : null
    })
    .filter((strand): strand is StrandInfo => strand !== null)
    .sort((a, b) => a.id - b.id)
}

export function describeStrand(strand: StrandInfo): string {
  return `S${strand.id}: C${strand.from.crossingId} ${strand.from.placement} → C${strand.to.crossingId} ${strand.to.placement}`
}

export type Pair = { first: OrientedStrand; second: OrientedStrand }

/** Every ordered pair of different strands on a boundary (first goes under second for a poke). */
export function pokeChoices(boundary: OrientedStrand[]): Pair[] {
  const pairs: Pair[] = []
  const seen = new Set<string>()
  for (const first of boundary) {
    for (const second of boundary) {
      const key = `${first.x},${first.y}|${second.x},${second.y}`
      if (first.x !== second.x && !seen.has(key)) {
        seen.add(key)
        pairs.push({ first, second })
      }
    }
  }
  return pairs
}

/**
 * Saddles join two strands that run the same way around the region (both with it or both
 * against it): those point opposite ways across the plane, so joining them stays planar.
 * Same rule as LocationSpecifyingService.identifyAllPossibleSaddles.
 */
export function saddleChoices(boundary: OrientedStrand[]): Pair[] {
  const pairs: Pair[] = []
  const seen = new Set<string>()
  for (const direction of [0, 1]) {
    const strands = boundary.filter(s => s.y === direction)
    for (const first of strands) {
      for (const second of strands) {
        const key = [first.x, second.x].sort((a, b) => a - b).join(',')
        if (first.x !== second.x && !seen.has(key)) {
          seen.add(key)
          pairs.push({ first, second })
        }
      }
    }
  }
  return pairs
}

/** CSS that recolours the chosen strands and crossings in a buildNotationSvg drawing. */
export function highlightCss(scope: string, strands: number[], crossings: number[]): string {
  const rules: string[] = []
  if (strands.length) {
    rules.push(`${strands.map(s => `${scope} [data-strand="${s}"]`).join(', ')} { stroke: #f5b342; }`)
  }
  if (crossings.length) {
    rules.push(`${crossings.map(c => `${scope} [data-crossing="${c}"] path`).join(', ')} { stroke: #f5b342; }`)
    rules.push(`${crossings.map(c => `${scope} [data-crossing="${c}"] text`).join(', ')} { fill: #f5b342; }`)
  }
  return rules.join('\n')
}
