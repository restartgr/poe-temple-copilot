import type { Board, SnakeLayout } from '../shared/model'
import {
  cardExits,
  exitTarget,
  isCellInBounds,
  roomKind,
} from '../shared/rooms'
import { adjacentOffsets, offsetCell, foyerCell } from './placements'
import { interacts } from './engine'

// Architect landing (NGA tid 46052071 rules, checked against the player's 6 logged kills,
// 2026-12-22): the rooms collapse first, then the Architect moves to an empty cell of the 3×7
// zone on the queen side (rows 1–3, columns 1–7) with the fewest taken cells among its eight
// neighbours, never staying put. A fully empty 3×3 is the best case of that rule. So keep the
// target's eight neighbours empty and give every other empty zone cell at least one taken
// neighbour (two to survive the kill's collapse), then kill.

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

export function inZone(id: string, size: number): boolean {
  const [r, c] = id.split(',').map(Number)
  return r >= 1 && r <= 3 && c >= 1 && c <= size - 2
}

/** Taken neighbours of each empty zone cell (the Architect's own cell is skipped: it moves). */
export function landingScores(
  board: Board,
  // NGA: he stays put when his own cell wins ("二链不够长会移位").
  stay = false,
): Map<string, number> {
  const architect = board.rooms.find((r) => roomKind(r.type) === 'architect')
  const taken = new Set(
    board.rooms.filter((r) => r !== architect).map((r) => r.id),
  )
  const out = new Map<string, number>()
  for (let r = 1; r <= 3; r++)
    for (let c = 1; c <= board.size - 2; c++) {
      const id = `${r},${c}`
      if (taken.has(id) || (!stay && id === architect?.id)) continue
      out.set(id, square(id).filter((n) => n !== id && taken.has(n)).length)
    }
  return out
}

/** Cells the Architect could land on now: the lowest landing score. */
export function emptyHoles(board: Board): string[] {
  const scores = landingScores(board, true)
  const low = Math.min(...scores.values())
  return [...scores].filter(([, v]) => v === low).map(([id]) => id)
}

// Rooms link to rooms they interact with; a room may sit after a Path, but a new Path only goes
// on a Path (player's rule); the Architect's chamber takes either.
function links(board: Board, a: string, b: string): boolean {
  if (board.edges.some((e) => e.includes(a) && e.includes(b))) return true
  const ta = board.rooms.find((r) => r.id === a)?.type
  const tb = board.rooms.find((r) => r.id === b)?.type
  if (!ta || !tb || !opens(ta, a, b) || !opens(tb, b, a)) return false
  const x = roomKind(ta),
    y = roomKind(tb)
  if (x === 'architect' || y === 'architect') return true
  // A room may follow a Path; a Path never hangs off a room (player, 2026-12-22).
  if (x === 'path' || y === 'path') return true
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
  /** Only there because the game wants a card down each round. */
  filler?: boolean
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
  const scores = landingScores(board, true)
  const architect = board.rooms.find((r) => roomKind(r.type) === 'architect')
  const mine = scores.get(target)
  // Rivals: empty zone cells that tie with or beat the target.
  const others =
    mine === undefined
      ? []
      : [...scores]
          .filter(([id, v]) => id !== target && v <= mine)
          .map(([id]) => id)
  const clear = mine !== undefined
  const connected = !!architect && reached(board).has(architect.id)
  return {
    target,
    clear,
    others,
    connected,
    // Kill as soon as he is connected: he then picks among the tied cells, and waiting to fill
    // them costs more rounds than it saves (sim, 150 runs from the player's post-Atziri board:
    // median 11 rounds against 14 when waiting for two rivals or fewer).
    ready: clear && connected,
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
  const scores = landingScores(board, true)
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
  // Rivals and near-rivals (one taken neighbour: the kill's collapse may free it).
  const weak = [...scores]
    .filter(([id, v]) => id !== layout.architect && v <= 1)
    .map(([id]) => id)
  const toHole = spread(weak.flatMap((c) => square(c)).filter((id) => free(id)))
  const toArchitect =
    architect && !state.connected ? spread([architect.id]) : new Map()
  const start = foyerCell(board.size)
  if (!taken.has(start)) {
    // Nothing recorded yet: the Foyer's Path comes first.
    const card = cards.find((c) => roomKind(c) === 'path')
    return card ? { card, cell: start, anchor: 'foyer', fills: [] } : undefined
  }
  const live = reached(board)
  // Only a Path extends a Path, so the way to an unconnected Architect is a corridor of empty
  // cells from a reached Path. Keep its cells free of rooms and pay Paths that lay it.
  const corridor = new Set<string>()
  if (architect && !state.connected) {
    const prev = new Map<string, string>()
    const queue: string[] = []
    for (const id of live) {
      if (roomKind(board.rooms.find((r) => r.id === id)!.type) !== 'path')
        continue
      for (const n of around(id))
        if (free(n) && !prev.has(n)) {
          prev.set(n, id)
          queue.push(n)
        }
    }
    for (const id of queue) {
      if (around(id).includes(architect.id)) {
        for (let at: string | undefined = id; at && !live.has(at);) {
          corridor.add(at)
          at = prev.get(at)
        }
        break
      }
      for (const n of around(id))
        if (free(n) && !prev.has(n)) {
          prev.set(n, id)
          queue.push(n)
        }
    }
  }
  let best: (HoleStep & { score: number }) | undefined
  // The game wants at least one card a round: with nothing useful, a room low on the board
  // (far from the landing zone), never a Path, still never in the target's square.
  let spare: (HoleStep & { score: number }) | undefined
  for (const card of new Set(cards)) {
    const ck = roomKind(card)
    if (fixed.has(ck)) continue
    for (const anchor of live) {
      const at = board.rooms.find((r) => r.id === anchor)!.type
      const ak = roomKind(at)
      if (ak === 'architect' || (fixed.has(ak) && ak !== 'path')) continue
      if (anchor !== foyerCell(board.size) && ck === 'path' && ak !== 'path')
        continue
      if (ck !== 'path' && ak !== 'path' && !interacts(ck, ak)) continue
      for (const cell of around(anchor)) {
        if (!free(cell)) continue
        if (!opens(at, anchor, cell) || !opens(card, cell, anchor)) continue
        const blocks = ck !== 'path' && corridor.has(cell)
        const fills = state.others.filter((c) => square(c).includes(cell))
        const firms = weak.filter(
          (c) => !fills.includes(c) && square(c).includes(cell),
        )
        let score = fills.length * 10 + firms.length * 4
        if (!fills.length && !firms.length && toHole.has(cell))
          score += Math.max(0, 5 - toHole.get(cell)!)
        const d = toArchitect.get(cell)
        if (d !== undefined) score += Math.max(0, 9 - d) + (d === 1 ? 20 : 0)
        if (layout.rooms[cell] && roomKind(layout.rooms[cell]) === ck)
          score += 3
        if (ck === 'path') score += corridor.has(cell) ? 30 : -1
        if (!blocks && score > 0 && (!best || score > best.score))
          best = { card, cell, anchor, fills, score }
        // Blocking the corridor only when nothing else fits; never a Path.
        const low =
          Number(cell.split(',')[0]) +
          (ck === 'path' ? -1000 : 0) +
          (blocks ? -100 : 0)
        if (!spare || low > spare.score)
          spare = { card, cell, anchor, fills: [], filler: true, score: low }
      }
    }
  }
  const pick = best ?? (spare && spare.score > -1000 + 8 ? spare : undefined)
  if (!pick) return undefined
  const { score: _score, ...step } = pick
  void _score
  return step
}
