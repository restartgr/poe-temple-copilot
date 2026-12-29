import type { Board } from '../shared/model'
import { cardExits, exitTarget, roomKind } from '../shared/rooms'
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
export function square(id: string): string[] {
  const [r, c] = id.split(',').map(Number)
  const out: string[] = []
  for (let a = r - 1; a <= r + 1; a++)
    for (let b = c - 1; b <= c + 1; b++) out.push(`${a},${b}`)
  return out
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
