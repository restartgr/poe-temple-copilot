import type { Board } from '../shared/model'
export const source =
  'https://exile.codex-wiki.com/guides/temple-is-easy-how-to-make-100-divines-per-hour-path-of'
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const pattern = ['smithy', 'golemworks', 'smithy', 'depot']
const adjacent = (a: string, b: string) => {
  const [x, y] = a.split(',').map(Number),
    [u, v] = b.split(',').map(Number)
  return Math.abs(x - u) + Math.abs(y - v) === 1
}
export type Candidate = {
  cell: string
  card: string
  anchor: string
  reason: string
  score: number
}
export function hydra(b: Board): Candidate[] {
  if (
    b.strategy !== 'smithy-hydra' ||
    (!/^0\.5(?:\.|$)/.test(b.version) && b.version !== '1.0')
  )
    return []
  const rooms = b.rooms,
    used = new Set(rooms.map((r) => r.id)),
    result: Candidate[] = []
  const kind = (id: string) => norm(rooms.find((r) => r.id === id)?.type ?? '')
  const neighbors = (id: string) =>
    b.edges
      .filter((e) => e.includes(id))
      .map((e) => (e[0] === id ? e[1] : e[0]))
  for (const anchor of rooms) {
    const a = norm(anchor.type)
    if (a === 'architect' || neighbors(anchor.id).length > 1) continue
    const previous = neighbors(anchor.id).map(kind)
    const next = new Set<string>()
    if (a === 'smithy') {
      if (previous.includes('golemworks')) next.add('depot')
      else if (previous.length) next.add('golemworks')
      else {
        next.add('golemworks')
        next.add('depot')
      }
    }
    if (a === 'golemworks') next.add('smithy')
    if (a === 'depot') next.add('smithy')
    if (a === 'entrance' || a === 'path' || a === 'corridor') {
      next.add('smithy')
      next.add('path')
      next.add('corridor')
    }
    for (const card of b.cards.filter((c) => next.has(norm(c)))) {
      for (let r = 0; r < b.size; r++)
        for (let c = 0; c < b.size; c++) {
          const cell = r + ',' + c
          if (
            used.has(cell) ||
            !adjacent(cell, anchor.id) ||
            rooms.some(
              (q) => norm(q.type) === 'architect' && adjacent(cell, q.id),
            )
          )
            continue
          // Conservative: avoid accidental cross-links. This is a heuristic, not a game legality assertion.
          if (rooms.filter((q) => adjacent(cell, q.id)).length !== 1) continue
          const central =
            Math.abs(r - (b.size - 1) / 2) + Math.abs(c - (b.size - 1) / 2)
          result.push({
            cell,
            card,
            anchor: anchor.id,
            score: 100 - central + (pattern.includes(norm(card)) ? 20 : 0),
            reason: '延伸攻略生产链或中央骨架；需游戏内确认连接合法性',
          })
        }
    }
  }
  return result
    .sort((a, b) => b.score - a.score || a.cell.localeCompare(b.cell))
    .slice(0, 8)
}
