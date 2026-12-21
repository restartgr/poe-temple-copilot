import type { Board, SnakeLayout } from '../shared/model'
import {
  cardExits,
  exitTarget,
  isCellInBounds,
  roomKind,
} from '../shared/rooms'
import { adjacentOffsets, offsetCell, foyerCell } from './placements'
import { interacts } from './engine'

// Hole plan. Player's rule, checked in game (2026-12-22): a killed Architect lands only on the
// centre of a fully empty 3×3. So keep the 3×3 around the target empty, put hand cards into every
// other empty 3×3, and kill only when the target is the last hole.

const around = (id: string) =>
  adjacentOffsets.map((delta) => offsetCell(id, delta))
const opens = (type: string, id: string, next: string) =>
  cardExits(type)?.some((exit) => exitTarget(id, exit) === next) ?? true
const fixed = new Set([
  'architect',
  'currency vault',
  'uniques vault',
  'royal access chamber',
  'treasure vault',
])

export function square(id: string): string[] {
  const [r, c] = id.split(',').map(Number)
  const out: string[] = []
  for (let a = r - 1; a <= r + 1; a++)
    for (let b = c - 1; b <= c + 1; b++) out.push(`${a},${b}`)
  return out
}

/** Centres of fully empty 3×3 squares; the Architect's own cell counts as empty (it moves). */
export function emptyHoles(board: Board): string[] {
  const taken = new Set(
    board.rooms
      .filter((r) => roomKind(r.type) !== 'architect')
      .map((r) => r.id),
  )
  const out: string[] = []
  for (let r = 1; r < board.size - 1; r++)
    for (let c = 1; c < board.size - 1; c++)
      if (square(`${r},${c}`).every((id) => !taken.has(id)))
        out.push(`${r},${c}`)
  return out
}

// Paths link only to Paths, rooms only to rooms they interact with (player's rule); the
// Architect's chamber takes either.
function links(board: Board, a: string, b: string): boolean {
  if (board.edges.some((e) => e.includes(a) && e.includes(b))) return true
  const ta = board.rooms.find((r) => r.id === a)?.type
  const tb = board.rooms.find((r) => r.id === b)?.type
  if (!ta || !tb || !opens(ta, a, b) || !opens(tb, b, a)) return false
  const x = roomKind(ta),
    y = roomKind(tb)
  if (x === 'architect' || y === 'architect') return true
  if (x === 'path' || y === 'path') return x === y
  return interacts(x, y)
}

export function reached(board: Board): Set<string> {
  const start = foyerCell(board.size)
  const seen = new Set<string>()
  if (!board.rooms.some((r) => r.id === start)) return seen
  seen.add(start)
  for (const id of seen) {
    if (roomKind(board.rooms.find((r) => r.id === id)!.type) === 'architect')
      continue
    for (const n of around(id))
      if (
        !seen.has(n) &&
        board.rooms.some((r) => r.id === n) &&
        links(board, id, n)
      )
        seen.add(n)
  }
  return seen
}

export type HoleStep = {
  card: string
  cell: string
  anchor: string
  fills: string[]
}
export type HoleState = {
  target: string
  /** The target's 3×3 holds nothing but (maybe) the Architect. */
  clear: boolean
  others: string[]
  connected: boolean
  ready: boolean
}

export function holeState(board: Board, layout: SnakeLayout): HoleState {
  const target = layout.architect
  const all = emptyHoles(board)
  const architect = board.rooms.find((r) => roomKind(r.type) === 'architect')
  const others = all.filter((id) => id !== target)
  const clear = all.includes(target)
  const connected = !!architect && reached(board).has(architect.id)
  return {
    target,
    clear,
    others,
    connected,
    ready: clear && connected && !others.length,
  }
}

/** One step: the hand card that breaks the most other holes, else one toward them or the Architect. */
export function holeStep(
  board: Board,
  layout: SnakeLayout,
  cards: readonly string[],
): HoleStep | undefined {
  const keep = new Set([
    ...square(layout.architect),
    ...(board.reservedCells ?? []),
  ])
  const taken = new Set(board.rooms.map((r) => r.id))
  const free = (id: string) =>
    isCellInBounds(id, board.size) && !taken.has(id) && !keep.has(id)
  const state = holeState(board, layout)
  const architect = board.rooms.find((r) => roomKind(r.type) === 'architect')
  const spread = (from: string[]) => {
    const dist = new Map(from.map((id) => [id, 0]))
    for (const [id, d] of dist)
      for (const n of around(id))
        if (!dist.has(n) && free(n)) dist.set(n, d + 1)
    return dist
  }
  const toHole = spread(
    state.others.flatMap((c) => square(c)).filter((id) => free(id)),
  )
  const toArchitect =
    architect && !state.connected ? spread([architect.id]) : new Map()
  const start = foyerCell(board.size)
  if (!taken.has(start)) {
    // Nothing recorded yet: the Foyer's Path comes first.
    const card = cards.find((c) => roomKind(c) === 'path')
    return card ? { card, cell: start, anchor: 'foyer', fills: [] } : undefined
  }
  const live = reached(board)
  let best: (HoleStep & { score: number }) | undefined
  for (const card of new Set(cards)) {
    const ck = roomKind(card)
    if (fixed.has(ck)) continue
    for (const anchor of live) {
      const at = board.rooms.find((r) => r.id === anchor)!.type
      const ak = roomKind(at)
      if (ak === 'architect' || (fixed.has(ak) && ak !== 'path')) continue
      if (
        anchor !== foyerCell(board.size) &&
        (ck === 'path') !== (ak === 'path')
      )
        continue
      if (ck !== 'path' && ak !== 'path' && !interacts(ck, ak)) continue
      for (const cell of around(anchor)) {
        if (!free(cell)) continue
        if (!opens(at, anchor, cell) || !opens(card, cell, anchor)) continue
        const fills = state.others.filter((c) => square(c).includes(cell))
        let score = fills.length * 10
        if (!fills.length && toHole.has(cell))
          score += Math.max(0, 5 - toHole.get(cell)!)
        const d = toArchitect.get(cell)
        if (d !== undefined) score += Math.max(0, 9 - d) + (d === 1 ? 20 : 0)
        if (layout.rooms[cell] && roomKind(layout.rooms[cell]) === ck)
          score += 3
        if (ck === 'path') score -= 1
        if (score > 0 && (!best || score > best.score))
          best = { card, cell, anchor, fills, score }
      }
    }
  }
  if (!best) return undefined
  const { score: _score, ...step } = best
  void _score
  return step
}
