import type { Board, Playbook, Round } from '../shared/model'
import {
  cardExits,
  displayName,
  exitTarget,
  roomKind,
  withoutCard,
} from '../shared/rooms'
import { anchorFor, foyerHops, planStep, tierAt } from './engine'
import { forgeReasons, forgeStatus, infuserForges } from './forge'
import { forgeKinds, forgeWeights, growthRound, settleBarracks } from './growth'
import { medallionNotes } from './medallions'
import { adjacentOffsets, offsetCell } from './placements'
import { fixed, isSacrificeCard, linksOf } from './sacrifice'
import type { SnakePlan } from './snake'
import { accessWarnings, vaultNotes } from './vaults'

/**
 * A Smithy/Golem Works chain built from an empty temple and tied to Atziri's Chamber, after three
 * planner pictures the player sent (2026-12-29). A road runs up the left side to the top, the chain
 * starts at the cell under Atziri's Chamber, then replaces the road one room at a time. A room falls
 * only when nothing is cut off, so with the Foyer at one end and her chamber at the other, only
 * cells in a loop can fall: the new room, or the road cell it replaces. The player says 0,4 does not
 * fall while the Royal Access Chamber is unlinked, because her door stays shut; no recorded round
 * shows it yet, so `queenCellLost` watches for it. See strategies/research/queen-chain.md.
 */
const cells = (text: string) => text.split(' ')
export const queenCell = '0,4'
/** From Atziri's Chamber along the wall to the Foyer: Smithy, Golem Works, Smithy and so on. */
export const queenWall = cells(
  '0,4 0,3 0,2 0,1 0,0 1,0 2,0 3,0 4,0 5,0 6,0 7,0 8,0 8,1 8,2 8,3',
)
export const queenRoad = cells('7,4 7,3 7,2 7,1 6,1 5,1 4,1 3,1 2,1 1,1 1,2')
/** The exits each road cell needs, so that a wall room beside it closes the loop. */
const roadExits: Record<string, string> = {
  '7,4': '↙↖',
  '7,3': '↘↖',
  '7,2': '↘↖↙',
  '7,1': '↘↗↖',
  '1,1': '↙↘↗',
  '1,2': '↖↗',
}
const exitsOf = (cell: string) => roadExits[cell] ?? '↙↗↖'
/** The wall leaves the road at its corners, so three rooms go down together there. */
const corners = [4, 12]
/** Nothing else hangs there: a second way up beside the chain would let the road fall. */
const besideTop = cells('0,5 1,3 1,4 2,2')
/** Only once the chain is locked; until then the loose rooms there take hits for the road. */
const besideRoad = cells('3,2 4,2 5,2 6,2')
const notForChain = new Set(['path', 'sacrifice room', 'treasure vault'])
/** Room medallions kept for the corners. */
const savedMax: Record<string, number> = { smithy: 2, 'golem works': 2 }
const wallKind = (index: number) => (index % 2 ? 'golem works' : 'smithy')
const around = (id: string) =>
  adjacentOffsets.map((delta) => offsetCell(id, delta))

type Role = 'swap' | 'road' | 'start' | 'wall' | 'corner' | 'link' | 'usual'
type Placed = {
  card: string
  cell: string
  anchor: string
  role: Role
  bonus: boolean
}
const reasons: Record<Role, string> = {
  road: '铺临时路徑：长链靠它一间一间往回接，用过的会自己塌掉',
  start: '长链开头：从阿茲里之廳旁边往回接',
  wall: '接长长链：和旧路徑连成环，这轮塌新房或塌旧路，长链不会断',
  corner: '拐角三间一起放，绕过没有路徑的角',
  swap: '和长链连成环：塌掉旧房就换成这间，塌掉这间也不断链',
  link: '把现有的链接到阿茲里之廳',
  usual: '长链用不上的牌：接长别的链，或者在旁边挡刀',
}

/** The links between the cells of a board, by cell. */
type Net = ReadonlyMap<string, readonly string[]>
const netOf = (board: Board): Net => {
  const linked = linksOf(board)
  const ids = new Set(board.rooms.map(({ id }) => id))
  return new Map(
    [...ids].map((id) => [
      id,
      around(id).filter((next) => ids.has(next) && linked(id, next)),
    ]),
  )
}
const reachOf = (net: Net, ...without: (string | undefined)[]) => {
  const seen = new Set(['8,4'])
  for (const id of seen)
    for (const next of net.get(id) ?? [])
      if (!without.includes(next)) seen.add(next)
  return seen
}

/**
 * The cells that cannot fall while Atziri's Chamber holds the far end (every way from the Foyer to
 * it runs through them), and the loop cells: one of those falls without cutting anything off.
 */
function hold(net: Net, gone?: string): { locked: string[]; loop: string[] } {
  const all = reachOf(net, gone)
  const locked: string[] = []
  const loop: string[] = []
  for (const id of all) {
    if (id === '8,4') continue
    const links = net.get(id)!.filter((next) => next !== gone)
    if (id !== queenCell && links.length < 2) continue
    const rest = reachOf(net, gone, id)
    if (all.has(queenCell) && !rest.has(queenCell)) locked.push(id)
    else if (rest.size === all.size - 1) loop.push(id)
  }
  return { locked, loop }
}
const loopsOf = (board: Board) =>
  hold(netOf(board)).loop.filter(
    (id) =>
      !fixed.test(roomKind(board.rooms.find((room) => room.id === id)!.type)),
  )

/** Smithies count by tier; one that can still fall counts for little. */
const looseShare = 0.1
const golemWorth = 0.12
const swapGain = 0.15
const maxSwaps = 2
function lockedWorth(board: Board, net: Net, gone?: string): number {
  const locked = new Set(hold(net, gone).locked)
  return board.rooms.reduce((sum, { id, type }) => {
    if (id === gone) return sum
    const kind = roomKind(type)
    if (kind === 'golem works') return sum + (locked.has(id) ? golemWorth : 0)
    if (kind !== 'smithy') return sum
    const tier = tierAt(board, id) ?? 1
    return (
      sum +
      (locked.has(id) ? 1 : looseShare) *
        (tier >= 3 ? 1 : tier === 2 ? 0.6 : 0.35)
    )
  }, 0)
}

/** The worth after one loop cell fell, on average; without a loop, as it stands. */
const expectedWorth = (board: Board, net: Net, loop: readonly string[]) =>
  loop.length
    ? loop.reduce((sum, gone) => sum + lockedWorth(board, net, gone), 0) /
      loop.length
    : lockedWorth(board, net)

type Extra = { card: string; cell: string; bonus: boolean }

/**
 * The room that closes a loop with the locked chain and leaves it better on average, whichever loop
 * cell falls. This is how Smithies get into a chain that already reaches Atziri's Chamber.
 */
function bestSwap(
  board: Board,
  hand: string[],
  extras: string[],
  closed: (id: string) => boolean,
): Extra | undefined {
  const taken = new Set(board.rooms.map(({ id }) => id))
  if (!foyerHops(board).has(queenCell)) return undefined
  const net = netOf(board)
  const base = expectedWorth(board, net, hold(net).loop)
  const corners: string[] = []
  for (let row = 0; row < 9; row++)
    for (let column = 0; column < 9; column++) {
      const id = `${row},${column}`
      if (
        !taken.has(id) &&
        !closed(id) &&
        around(id).filter((next) => taken.has(next)).length > 1
      )
        corners.push(id)
    }
  let best: (Extra & { gain: number }) | undefined
  const tried = new Set<string>()
  for (const { card, bonus } of [
    ...hand.map((card) => ({ card, bonus: false })),
    ...extras.map((card) => ({ card, bonus: true })),
  ]) {
    const kind = roomKind(card)
    if (tried.has(kind) || notForChain.has(kind)) continue
    tried.add(kind)
    for (const cell of corners) {
      if (!anchorFor(board, card, cell)) continue
      const next = {
        ...board,
        rooms: [
          ...board.rooms,
          { id: cell, type: card, tier: 1, locked: false },
        ],
      }
      const linked = linksOf(next)
      const links = around(cell).filter(
        (other) => taken.has(other) && linked(cell, other),
      )
      if (links.length < 2) continue
      const wider = new Map(net).set(cell, links)
      for (const other of links) wider.set(other, [...net.get(other)!, cell])
      const { loop } = hold(wider)
      if (loop.length < 2 || !loop.includes(cell)) continue
      const gain = expectedWorth(next, wider, loop) - base
      if (gain > (best?.gain ?? swapGain)) best = { card, cell, bonus, gain }
    }
  }
  return best
}

/** The fewest rooms from this hand that link the standing chain to Atziri's Chamber. */
function linkQueen(
  board: Board,
  hand: string[],
  extras: string[],
  closed: (id: string) => boolean,
): Extra[] {
  const linked = foyerHops(board)
  const taken = new Set(board.rooms.map(({ id }) => id))
  const inside = (id: string) => id.split(',').every((n) => +n >= 0 && +n < 9)
  const routes: string[][] = []
  const queue = taken.has(queenCell) || closed(queenCell) ? [] : [[queenCell]]
  for (const route of queue) {
    const near = around(route[0]).filter(inside)
    if (near.some((id) => linked.has(id))) routes.push(route)
    if (route.length < 4)
      for (const id of near)
        if (!taken.has(id) && !route.includes(id) && !closed(id))
          queue.push([id, ...route])
  }
  const pool = [
    ...hand.map((card) => ({ card, bonus: false })),
    ...extras.map((card) => ({ card, bonus: true })),
  ].filter(
    ({ card }) => !notForChain.has(roomKind(card)) || roomKind(card) === 'path',
  )
  const fill = (
    now: Board,
    route: string[],
    left: typeof pool,
  ): Extra[] | undefined => {
    if (!route.length) return []
    const tried = new Set<string>()
    for (const item of left) {
      if (tried.has(item.card) || !anchorFor(now, item.card, route[0])) continue
      if (
        route[0] === queenCell &&
        !(cardExits(item.card)?.includes('↗') ?? true)
      )
        continue
      tried.add(item.card)
      const next = {
        ...now,
        rooms: [
          ...now.rooms,
          { id: route[0], type: item.card, tier: 1, locked: false },
        ],
      }
      // Every room must hang on the one before it, not on something else beside the route.
      if (!foyerHops(next).has(route[0])) continue
      const rest = fill(
        next,
        route.slice(1),
        left.filter((other) => other !== item),
      )
      if (rest) return [{ ...item, cell: route[0] }, ...rest]
    }
    return undefined
  }
  for (const route of routes.slice(0, 40)) {
    const found = fill(board, route, pool)
    if (found) return found
  }
  return []
}

export function queenChainPlan(board: Board, pack: Playbook): SnakePlan {
  let now = board
  let hand = [...board.cards]
  let extras = (board.uromotiRooms ?? []).filter(Boolean)
  const steps: Placed[] = []
  const architect = board.rooms.find(
    ({ type }) => roomKind(type) === 'architect',
  )?.id
  const at = (id: string) => now.rooms.find((room) => room.id === id)
  const kindAt = (id: string) => {
    const room = at(id)
    const kind = room && roomKind(room.type)
    return kind === 'entrance' ? 'path' : kind
  }
  const opens = (type: string, from: string, to: string) =>
    cardExits(type)?.some((exit) => exitTarget(from, exit) === to) ?? true
  // He links to whatever stands beside him, so those cells stay free.
  const besideHim = new Set(architect ? around(architect) : [])
  const closed = (id: string) =>
    besideHim.has(id) || !!board.reservedCells?.includes(id)

  const put = (card: string, cell: string, role: Role, bonus = false) => {
    const anchor = !at(cell) && anchorFor(now, card, cell)
    if (!anchor) return false
    steps.push({ card, cell, anchor: anchor.id, role, bonus })
    now = {
      ...now,
      rooms: [...now.rooms, { id: cell, type: card, tier: 1, locked: false }],
    }
    now = { ...now, rooms: settleBarracks(now) }
    if (bonus) extras = withoutCard(extras, card)
    else hand = withoutCard(hand, card)
    return true
  }
  const count = (kind: string) =>
    [...hand, ...extras].filter((card) => roomKind(card) === kind).length

  const isWall = (index: number) => kindAt(queenWall[index]) === wallKind(index)
  /** Rooms in a row from Atziri's Chamber back towards the Foyer. */
  const run = () => {
    let length = 0
    while (length < queenWall.length && isWall(length)) length++
    return length
  }
  const putWall = (index: number, role: Role) => {
    const kind = wallKind(index)
    const card = hand.find((name) => roomKind(name) === kind)
    if (card) return put(card, queenWall[index], role)
    const extra = extras.find((name) => roomKind(name) === kind)
    return !!extra && put(extra, queenWall[index], role, true)
  }
  const roadLength = () => {
    let from = '8,4'
    let length = 0
    while (length < queenRoad.length) {
      const next = queenRoad[length]
      if (
        kindAt(next) !== 'path' ||
        !opens(at(from)!.type, from, next) ||
        !opens(at(next)!.type, next, from)
      )
        break
      from = next
      length++
    }
    return length
  }
  /** How far the road must reach: to the cell beside the last room of the chain. */
  const roadGoal = () => {
    const length = run()
    if (length < 4) return queenRoad.length
    const last = queenWall[length - 1]
    return (
      queenRoad.findIndex(
        (cell) => cell !== '1,2' && around(last).includes(cell),
      ) + 1 || queenRoad.length
    )
  }
  /** Rooms where the road or the chain must go. */
  const inWay = () => {
    const length = run()
    return [
      ...(foyerHops(now).has(queenCell) && length >= 3
        ? queenRoad.slice(0, roadGoal())
        : queenRoad
      ).filter((id) => {
        const kind = kindAt(id)
        return closed(id) || (!!kind && kind !== 'path')
      }),
      ...queenWall
        .slice(length)
        .filter((id, i) => closed(id) || (!!at(id) && !isWall(length + i))),
    ]
  }
  const standing = architect && at('8,4') ? inWay() : []
  const waiting = !architect || !at('8,4') || standing.length > 0

  const step = () => {
    const length = run()
    const goal = roadGoal()
    const laid = roadLength()
    const hung = length >= 3 && foyerHops(now).has(queenWall[length - 1])
    if (laid < goal && !hung) {
      const cell = queenRoad[laid]
      const fits = hand
        .filter((card) => {
          const exits = cardExits(card)
          return (
            roomKind(card) === 'path' &&
            [...exitsOf(cell)].every(
              (exit) => !exits || exits.some((own) => own === exit),
            )
          )
        })
        .sort(
          (a, b) => (cardExits(a)?.length ?? 4) - (cardExits(b)?.length ?? 4),
        )
      return !!fits[0] && put(fits[0], cell, 'road')
    }
    if (length < 3)
      return [2, 1, 0].some(
        (index) => !isWall(index) && putWall(index, 'start'),
      )
    // One coin flip at a time: the next room waits until the old road cell is gone.
    if (length >= queenWall.length || loopsOf(now).some(onRoute)) return false
    if (!corners.includes(length)) return putWall(length, 'wall')
    if (count('smithy') < 2 || count('golem works') < 1) return false
    const before = { now, hand, extras, steps: steps.length }
    if ([length + 2, length + 1, length].every((i) => putWall(i, 'corner')))
      return true
    ;({ now, hand, extras } = before)
    steps.length = before.steps
    return false
  }
  const onRoute = (id: string) =>
    queenRoad.includes(id) || queenWall.includes(id)
  if (!waiting) while (step());
  else if (architect && at('8,4') && !foyerHops(now).has(queenCell))
    for (const { card, cell, bonus } of linkQueen(now, hand, extras, closed))
      put(card, cell, 'link', bonus)

  if (waiting)
    for (let i = 0; i < maxSwaps; i++) {
      const swap = bestSwap(now, hand, extras, closed)
      if (!swap || !put(swap.card, swap.cell, 'swap', swap.bonus)) break
    }

  // Everything else grows as the usual snake does and takes the hits, off the cells the chain needs.
  const saved: string[] = []
  const loose: string[] = []
  for (const card of extras) {
    const kind = roomKind(card)
    const kept = saved.filter((other) => roomKind(other) === kind).length
    if (!waiting && forgeKinds.has(kind) && kept < (savedMax[kind] ?? 0))
      saved.push(card)
    else loose.push(card)
  }
  const spare = growthRound(
    {
      ...now,
      cards: hand,
      uromotiRooms: loose,
      reservedCells: [
        ...(board.reservedCells ?? []),
        ...(waiting
          ? []
          : [
              ...queenWall,
              ...queenRoad,
              ...besideTop,
              ...(foyerHops(now).has(queenCell) ? besideRoad : []),
            ].filter((id) => !at(id))),
      ],
    },
    forgeWeights,
  )
  for (const { card, cell, bonus } of spare.steps)
    put(card, cell, 'usual', bonus)

  const length = run()
  const linked = foyerHops(now).has(queenCell)
  const loop = waiting ? [] : loopsOf(now).filter(onRoute)
  const burn = loop.find((id) => queenRoad.includes(id))
  const name = (id: string) => `${id} ${displayName(at(id)?.type ?? '空格')}`
  const corner = corners.find((index) => index >= Math.max(length, 3))
  const have = (kind: string) =>
    [...hand, ...extras].filter((card) => roomKind(card) === kind).length
  const status = [
    !architect
      ? '先在棋盘上标出建築師的位置。'
      : `建築師留在 ${architect}，不打他，也不打阿茲里。`,
    linked
      ? `${queenCell} 接上了阿茲里之廳。別接皇家通道室，${queenCell} 就不会塌，它和門廳之间的长链也锁住了。`
      : `${queenCell} 还没接上阿茲里之廳。接上之前长链没有保护，会照常塌。`,
    ...(waiting
      ? standing.length
        ? [
            `${standing.map(name).join('、')} 占着长链的位置，现在不用拆。先照「蛇链」摆，手牌够时会把现有的链接到 ${queenCell}。`,
          ]
        : []
      : [
          `临时路徑 ${roadLength()} / ${queenRoad.length} 格，长链 ${length} / ${queenWall.length} 间。`,
        ]),
    ...(loop.length && linked
      ? [
          `${loop.map(name).join('、')} 连成环，长链上只有这几格可能塌。塌了新房就再放一间，塌了旧路徑就接着放下一间。`,
        ]
      : []),
    ...(linked && burn && board.cards.some(isSacrificeCard)
      ? [
          `有獻祭室牌：可以试着献 ${burn}，游戏让选的话就不用赌塌哪间。点不了就照常用。`,
        ]
      : []),
    ...(!waiting && corner !== undefined && length < queenWall.length
      ? [
          `拐角 ${queenWall.slice(corner, corner + 3).join('、')} 要一次放三间：鑄造師 2 间、魔像工坊 1 间。现在留着鑄造師 ${have('smithy')} 间、魔像工坊 ${have('golem works')} 间。`,
        ]
      : []),
    ...(length === queenWall.length ? ['长链搭满了。'] : []),
  ]
  const after = now
  const raises = forgeReasons(board, steps)
  const round = {
    ...spare,
    held: [
      ...spare.held,
      ...saved.map((card) => ({ card, reason: '留给长链，轮到这种房再用' })),
    ],
  }
  return {
    steps: steps.map(({ role, bonus, ...placed }, index) =>
      planStep(
        placed,
        reasons[role] + raises[index],
        bonus ? 'snake-refresh-medallion' : 'snake-growth',
        pack.snake!.source,
        pack.snake!.timestamp,
      ),
    ),
    kept: spare.kept,
    reasons: spare.reasons,
    gain: 0,
    stage: architect ? 'chains' : 'architect',
    status,
    notes: [...forgeStatus(after), ...vaultNotes(after)],
    infuserForges: infuserForges(after),
    medallions: medallionNotes(board, after, round, pack),
    roads: {
      keep: waiting
        ? []
        : [...queenRoad.slice(0, roadGoal()), ...queenWall].filter(
            (id) => !loop.includes(id),
          ),
      used: loop.filter((id) => queenRoad.includes(id)),
    },
  }
}

/** Tells when 0,4 fell although it was linked, which the whole build rests on not happening. */
export function queenCellLost(history: readonly Round[]): string[] {
  const has = (board: Board) => board.rooms.some(({ id }) => id === queenCell)
  const lost = [...history]
    .reverse()
    .find(
      ({ afterPlacement, afterCollapse }) =>
        afterPlacement &&
        afterCollapse &&
        foyerHops(afterPlacement).has(queenCell) &&
        !has(afterCollapse) &&
        !accessWarnings(afterPlacement).length,
    )
  if (!lost || !history.slice(-5).includes(lost)) return []
  const architect = (board: Board) =>
    board.rooms.find(({ type }) => roomKind(type) === 'architect')?.id
  // He moves when he is beaten, and that round takes many more rooms.
  return architect(lost.afterPlacement!) !== architect(lost.afterCollapse!)
    ? []
    : [
        `最近有一轮 ${queenCell} 接着阿茲里之廳却塌了。那轮要是没打建築師和阿茲里，说明长链锁不住，这套不划算，请换回「蛇链」。`,
      ]
}
