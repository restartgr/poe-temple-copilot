import type { Board, Playbook } from '../shared/model'
import {
  adjacent,
  isCellInBounds,
  normalizeCards,
  roomKind,
} from '../shared/rooms'
import { isSupportedVersion } from '../shared/version'

export const source =
  'https://exile.codex-wiki.com/guides/temple-is-easy-how-to-make-100-divines-per-hour-path-of'
const productionRooms = new Set(['smithy', 'golemworks', 'depot'])
export type Candidate = {
  cell: string
  card: string
  anchor: string
  reason: string
  score: number
}
export function hydra(b: Board, packs: Playbook[] = []): Candidate[] {
  const pack = packs.find((item) => item.id === b.strategy)
  if (
    b.strategy !== 'smithy-hydra' ||
    !isSupportedVersion(b.version, pack?.candidateVersions)
  )
    return []
  const rooms = b.rooms.filter((room) => isCellInBounds(room.id, b.size))
  const used = new Set(rooms.map((room) => room.id))
  const cards = normalizeCards(b.cards)
  const result: Candidate[] = []
  const kind = (id: string) =>
    roomKind(rooms.find((r) => r.id === id)?.type ?? '')
  const neighbors = (id: string) =>
    b.edges
      .filter(([a, b]) => used.has(a) && used.has(b) && (a === id || b === id))
      .map((e) => (e[0] === id ? e[1] : e[0]))
  for (const anchor of rooms) {
    const a = roomKind(anchor.type)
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
    for (const card of cards.filter((c) => next.has(roomKind(c)))) {
      for (let r = 0; r < b.size; r++)
        for (let c = 0; c < b.size; c++) {
          const cell = r + ',' + c
          if (
            used.has(cell) ||
            !adjacent(cell, anchor.id) ||
            rooms.some(
              (q) => roomKind(q.type) === 'architect' && adjacent(cell, q.id),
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
            score:
              100 - central + (productionRooms.has(roomKind(card)) ? 20 : 0),
            reason: '延伸攻略生产链或中央骨架；需游戏内确认连接合法性',
          })
        }
    }
  }
  return result
    .sort((a, b) => b.score - a.score || a.cell.localeCompare(b.cell))
    .slice(0, 8)
}
