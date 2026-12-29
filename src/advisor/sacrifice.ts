import type { Board } from '../shared/model'
import { cardExits, exitTarget, roomKind } from '../shared/rooms'
import { boardValue, interacts, tierAt } from './engine'
import { growthPlan } from './growth'
import { adjacentOffsets, foyerCell, offsetCell } from './placements'

/**
 * The Sacrifice Room card removes one cell and raises the Sacrificial Chamber (PoE2DB: "Sacrifice a
 * Room to Upgrade Sacrificial Chamber"). Seen in game (1.0, 2026-12-28): only the end of a branch
 * can be chosen, a Path too. A Path with another Path behind it was refused, even though the one
 * behind it also touched a linked room; that last Path was accepted. So a cell counts as an end when
 * no linked neighbour is further from the Foyer. This is the narrowest rule that fits both; the game
 * may offer more cells.
 */
export const sacrificeCard = 'Sacrifice Room'
export const isSacrificeCard = (card: string) =>
  roomKind(card) === 'sacrifice room'
export const altarKind = 'sacrificial chamber'
/** Tier 4 takes the temple talent, and how the altar gets there is not known. */
const altarTop = 3

/** Fixed rooms and the Architect's rewards. A Sacrifice Room card is not known to take them. */
export const fixed =
  /^(architect|entrance|atziri's chamber|royal access chamber|extraction chamber|terraforming research|(currency|lineage gems|augments|tablets|uniques) vault)$/

/** Road cells of the long snake: those it still needs, and those it is done with. */
export type Roads = { keep: readonly string[]; used: readonly string[] }
export type SacrificeChoice = { cell: string; gain: number }

const around = (id: string) =>
  adjacentOffsets.map((offset) => offsetCell(id, offset))

/** Whether two neighbouring cells of this board are linked. */
export function linksOf(board: Board): (a: string, b: string) => boolean {
  const rooms = new Map(board.rooms.map((room) => [room.id, room.type]))
  const kindAt = (id: string) => {
    const kind = roomKind(rooms.get(id)!)
    return kind === 'entrance' ? 'path' : kind
  }
  const opens = (from: string, to: string) =>
    kindAt(from) !== 'path' ||
    (cardExits(rooms.get(from)!)?.some(
      (exit) => exitTarget(from, exit) === to,
    ) ??
      true)
  return (a: string, b: string) => {
    if (board.edges.some((edge) => edge.includes(a) && edge.includes(b)))
      return true
    const pair = [kindAt(a), kindAt(b)]
    return (
      opens(a, b) &&
      opens(b, a) &&
      (pair.some((kind) => kind === 'path' || fixed.test(kind)) ||
        interacts(pair[0], pair[1]))
    )
  }
}

/** Linked cells with nothing further from the Foyer hanging on them. */
function outermost(board: Board): Set<string> {
  const rooms = new Map(board.rooms.map((room) => [room.id, room.type]))
  const linked = linksOf(board)
  const foyer = foyerCell(board.size)
  const seen = new Map<string, number>(rooms.has(foyer) ? [[foyer, 0]] : [])
  for (const [id, steps] of seen) {
    if (id !== foyer && fixed.test(roomKind(rooms.get(id)!))) continue
    for (const next of around(id))
      if (rooms.has(next) && !seen.has(next) && linked(id, next))
        seen.set(next, steps + 1)
  }
  return new Set(
    [...seen.keys()].filter(
      (id) =>
        id !== foyer &&
        !around(id).some(
          (next) => (seen.get(next) ?? 0) > seen.get(id)! && linked(id, next),
        ),
    ),
  )
}

/** The cells the card can take. The altar itself and protected rooms stay. */
export function branchEnds(board: Board): string[] {
  const ends = outermost(board)
  return board.rooms.flatMap(({ id, type, locked }) => {
    const kind = roomKind(type)
    return ends.has(id) && !locked && kind !== altarKind && !fixed.test(kind)
      ? [id]
      : []
  })
}

export const altarOf = (board: Board) =>
  board.rooms.find(({ type }) => roomKind(type) === altarKind)

/** The board after the card took this cell. */
export function sacrificed(board: Board, cell: string): Board {
  return {
    ...board,
    rooms: board.rooms
      .filter(({ id }) => id !== cell)
      .map((room) =>
        roomKind(room.type) === altarKind
          ? {
              ...room,
              tier: Math.min(altarTop, (tierAt(board, room.id) ?? 1) + 1),
            }
          : room,
      ),
    edges: board.edges.filter((edge) => !edge.includes(cell)),
  }
}

/**
 * Every cell the card can take, the best one first. `gain` weighs the altar's tier against what is
 * lost: tiers, room for later cards, and the length of the chains. In simulation a spare Path costs
 * nothing over the next rounds, while a room leaves the temple about one room behind.
 */
export function sacrificeChoices(
  board: Board,
  roads: Roads = { keep: [], used: [] },
): SacrificeChoice[] {
  const altar = altarOf(board)
  if (!altar || (tierAt(board, altar.id) ?? 1) >= altarTop) return []
  const worth = (after: Board) => {
    const { left, right } = growthPlan({ ...after, cards: [] }).chains
    return boardValue(after) + left + right
  }
  const before = worth(board)
  return branchEnds(board)
    .filter((cell) => !roads.keep.includes(cell))
    .map((cell) => ({
      cell,
      gain:
        worth(sacrificed(board, cell)) -
        before +
        (roads.used.includes(cell) ? 1 : 0),
    }))
    .sort((a, b) => b.gain - a.gain || a.cell.localeCompare(b.cell))
}

/** One tier for the altar is worth a spare Path, not a room that gives a tier itself. */
export const worthSacrificing = (choice: SacrificeChoice | undefined) =>
  !!choice && choice.gain > 0
