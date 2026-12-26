import type { Board } from '../shared/model'
import {
  cardExits,
  exitTarget,
  isCellInBounds,
  roomKind,
  withoutCard,
} from '../shared/rooms'
import { anchorFor } from './engine'
import { growthRound, growthWeights, settleBarracks } from './growth'
import { landingScores, reached, square } from './hole'
import { adjacentOffsets, foyerCell, offsetCell } from './placements'

export type WrapRole = 'reach' | 'wrap' | 'press' | 'fodder'
export type WrapStep = {
  card: string
  cell: string
  anchor: string
  role: WrapRole
  bonus: boolean
}
export type WrapRound = {
  steps: WrapStep[]
  board: Board
  hand: string[]
  /** Room medallions that stay on the tray, each with the reason. */
  held: { card: string; reason: string }[]
  /** Rooms and Paths in the target's 3×3. They must fall before he can land there. */
  blockers: string[]
  /** He is linked to the Foyer once the round is laid, so he can be fought. */
  met: boolean
  /** Cells he could land on now, the target among them when it is one. */
  landing: string[]
}

/**
 * The opening of the long snake: move the Architect to `target` (Fubgun's guide, step 1). He lands
 * on the empty cell with the fewest taken neighbours, so the road goes round the target instead of
 * up the middle, and the target's own 3×3 stays empty. `ring` is that road in building order. When
 * he stands on it, the rest of the ring is laid from the other side. `wall` names the room each
 * outer cell needs in the end.
 *
 * Reaching him comes first and he is fought whenever he is linked: each fight moves him, and
 * waiting for fewer landing cells took longer in the simulation.
 */
export function wrapRound(
  start: Board,
  target: string,
  ring: readonly string[],
  wall: ReadonlyMap<string, string>,
): WrapRound {
  let board = start
  let hand = [...start.cards]
  let extras = (start.uromotiRooms ?? []).filter(Boolean)
  const steps: WrapStep[] = []
  const { size } = start
  const foyer = foyerCell(size)
  const architect = start.rooms.find(
    ({ type }) => roomKind(type) === 'architect',
  )?.id
  const around = (id: string) =>
    adjacentOffsets
      .map((delta) => offsetCell(id, delta))
      .filter((cell) => isCellInBounds(cell, size))
  const typeAt = (id: string) =>
    board.rooms.find((room) => room.id === id)?.type
  const isPath = (id: string) => {
    const type = typeAt(id)
    return id === foyer || (!!type && roomKind(type) === 'path')
  }
  const opens = (type: string, from: string, to: string) =>
    cardExits(type)?.some((exit) => exitTarget(from, exit) === to) ?? true

  const targetSquare = square(target)
  const closed = new Set([...targetSquare, ...(start.reservedCells ?? [])])
  const blockers = start.rooms
    .filter(({ id }) => targetSquare.includes(id) && id !== architect)
    .map(({ id }) => id)
  // Whatever hangs on or beyond a blocker keeps it from falling, so nothing more is added there.
  const firm = reached({
    ...start,
    rooms: start.rooms.filter(
      ({ id }) => !blockers.includes(id) && id !== architect,
    ),
  })
  const doomed = new Set(
    [...reached(start)].filter((id) => !firm.has(id) && id !== architect),
  )

  const put = (card: string, cell: string, role: WrapRole, bonus = false) => {
    const anchor = anchorFor(board, card, cell)
    if (!anchor) return false
    steps.push({ card, cell, anchor: anchor.id, role, bonus })
    board = {
      ...board,
      rooms: [...board.rooms, { id: cell, type: card, tier: 1, locked: false }],
    }
    board = { ...board, rooms: settleBarracks(board) }
    if (bonus) extras = withoutCard(extras, card)
    else hand = withoutCard(hand, card)
    return true
  }

  /** The middle of the board: a road there is the long way to get rid of (player, 2026-12-27). */
  const inside = (id: string) =>
    id.split(',').every((n) => +n >= 2 && +n <= size - 3)

  /** Cheapest ways from the standing road through free cells, along the ring where possible. */
  const routes = () => {
    const taken = new Set(board.rooms.map(({ id }) => id))
    const cost = new Map<string, number>()
    const from = new Map<string, string>()
    for (const id of reached(board))
      if (isPath(id) && !doomed.has(id)) cost.set(id, 0)
    const done = new Set<string>()
    for (;;) {
      let at: string | undefined
      for (const [id, d] of cost)
        if (!done.has(id) && (!at || d < cost.get(at)!)) at = id
      if (!at) return { cost, from, taken }
      done.add(at)
      for (const next of around(at)) {
        if (taken.has(next) || closed.has(next)) continue
        const type = typeAt(at)
        if (type && !opens(type, at, next)) continue
        const price = ring.includes(next)
          ? 1
          : inside(next)
            ? 12
            : wall.has(next)
              ? 4
              : 1.5
        const total = cost.get(at)! + price
        if (total >= (cost.get(next) ?? Infinity)) continue
        cost.set(next, total)
        from.set(next, at)
      }
    }
  }
  /** Road cells the hand could not lay yet. No room goes there. */
  let ahead: string[] = []
  const layRoad = () => {
    ahead = []
    const { cost, from, taken } = routes()
    const open = (id: string) => !taken.has(id) && cost.has(id)
    const nearest = (cells: readonly string[]) =>
      cells.filter(open).sort((a, b) => cost.get(a)! - cost.get(b)!)[0]
    const toHim =
      architect && !reached(board).has(architect)
        ? nearest(around(architect))
        : undefined
    // In building order up to where he stands, then whatever else can be reached.
    const stop = ring.indexOf(architect ?? '')
    const goal =
      toHim ??
      ring.slice(0, stop < 0 ? undefined : stop).find(open) ??
      nearest(ring)
    if (!goal) return false
    const way = [goal]
    while (!taken.has(from.get(way[0])!)) way.unshift(from.get(way[0])!)
    ahead = way
    const cell = way[0]
    const before = from.get(cell)!
    const onward =
      way[1] ??
      (toHim
        ? architect
        : [ring[ring.indexOf(cell) + 1], ...around(cell)].find(
            (next) =>
              ring.includes(next) &&
              around(cell).includes(next) &&
              !taken.has(next) &&
              !closed.has(next),
          ))
    const card = hand
      .filter(
        (name) =>
          roomKind(name) === 'path' &&
          opens(name, cell, before) &&
          (!onward || opens(name, cell, onward)),
      )
      .sort(
        (a, b) => (cardExits(a)?.length ?? 4) - (cardExits(b)?.length ?? 4),
      )[0]
    return !!card && put(card, cell, toHim ? 'reach' : 'wrap')
  }
  while (layRoad());

  /** A room beside the emptiest cells, so that he does not land there. */
  const press = () => {
    const scores = landingScores(board, true)
    const loose = [...scores].filter(([id, n]) => id !== target && n <= 1)
    if (!loose.length) return false
    const taken = new Set(board.rooms.map(({ id }) => id))
    const cells = new Set(
      [...reached(board)]
        .filter((id) => !doomed.has(id) && id !== architect)
        .flatMap(around)
        .filter(
          (id) =>
            !taken.has(id) &&
            !closed.has(id) &&
            !ring.includes(id) &&
            !ahead.includes(id) &&
            !around(id).some((next) => doomed.has(next)),
        ),
    )
    const options = [
      ...[...new Set(hand)].map((card) => ({ card, bonus: false })),
      ...[...new Set(extras)].map((card) => ({ card, bonus: true })),
    ].filter(({ card }) => roomKind(card) !== 'path')
    let best: { card: string; cell: string; bonus: boolean } | undefined
    let most = 0
    for (const cell of cells) {
      const gain = loose.reduce(
        (sum, [id, n]) =>
          sum + (square(id).includes(cell) ? (n === 0 ? 10 : 3) : 0),
        0,
      )
      if (!gain) continue
      for (const { card, bonus } of options) {
        const planned = wall.get(cell)
        // A wall cell takes the room it needs in the end sooner than one that has to fall again.
        const fit = !planned ? 0 : planned === roomKind(card) ? 6 : -5
        const value = gain + fit - (bonus ? 2 : 0)
        if (value <= most || !anchorFor(board, card, cell)) continue
        best = { card, cell, bonus }
        most = value
      }
    }
    return !!best && put(best.card, best.cell, 'press', best.bonus)
  }
  while (press());

  const taken = new Set(board.rooms.map(({ id }) => id))
  const spare = growthRound(
    {
      ...board,
      cards: hand,
      uromotiRooms: extras,
      reservedCells: [
        ...closed,
        ...ring,
        ...ahead,
        ...[...doomed].flatMap(around).filter((id) => !taken.has(id)),
      ],
    },
    growthWeights,
  )
  for (const { card, cell, bonus } of spare.steps)
    put(card, cell, 'fodder', bonus)

  const scores = landingScores(board, true)
  const low = Math.min(...scores.values())
  return {
    steps,
    board,
    hand,
    held: spare.held.filter(({ card }) => extras.includes(card)),
    blockers,
    met: !!architect && reached(board).has(architect),
    landing: [...scores].filter(([, n]) => n === low).map(([id]) => id),
  }
}
