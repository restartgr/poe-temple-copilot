import type { Board, Playbook } from '../shared/model'
import {
  cardExits,
  displayName,
  exitTarget,
  roomKind,
  withoutCard,
} from '../shared/rooms'
import { anchorFor } from './engine'
import { growthRound, settleBarracks, type GrowthRound } from './growth'
import { emptyHoles, square } from './hole'
import { medallionNotes } from './medallions'
import { adjacentOffsets, offsetCell } from './placements'
import type { SnakeTemplatePlan } from './snake'

/**
 * Fearless's long snake, in the order Fubgun's guide builds it (2026-12): a temporary road one cell
 * inside the wall, then rooms along the wall from the far end back to the Foyer. A Smithy takes one
 * Golem Works only, so every further Golem Works is placed thanks to the road beside it. The used
 * road collapses. Cells follow the guide's pictures; the layout is not mirrored.
 */
const cells = (text: string) => text.split(' ')
export const ringTarget = '3,5'
/** From the Foyer to the far corner. */
export const ringRoad = cells(
  '7,4 7,5 7,6 7,7 6,7 5,7 4,7 3,7 2,7 1,7 1,6 1,5 1,4 1,3 1,2 1,1',
)
/** Extra road that leaves the target as the only cell with eight empty neighbours. */
const herding = cells('2,1 3,1 4,1 2,3 3,3 4,3')
/** The wall from the Foyer to the far corner: three rooms, then Smithies and Golem Works in turn. */
export const ringWall = [
  ...cells('8,5 8,6 8,7 8,8 7,8 6,8 5,8 4,8 3,8 2,8 1,8 0,8'),
  ...cells('0,7 0,6 0,5 0,4 0,3 0,2 0,1 0,0'),
]
const wallKind = (index: number) =>
  ['thaumaturge', 'alchemy lab', 'armoury'][index] ??
  (index % 2 ? 'smithy' : 'golem works')
/** The other end, from the Golem Works at 0,1 inwards. The last links to the Architect are left out. */
export const ringInner: readonly (readonly [string, string])[] = [
  ['1,1', 'smithy'],
  ['2,1', 'armoury'],
  ['3,1', 'garrison'],
  ['4,1', 'spymaster'],
  ['4,2', 'garrison'],
  ['5,2', 'armoury'],
  ['5,3', 'alchemy lab'],
  ['4,3', 'thaumaturge'],
  ['4,4', 'sacrificial chamber'],
  ['5,4', 'corruption chamber'],
  ['5,5', 'thaumaturge'],
  ['5,6', 'alchemy lab'],
  ['4,6', 'armoury'],
  ['4,7', 'garrison'],
]
const vault = /vault|access|extraction/
const around = (id: string) =>
  adjacentOffsets.map((delta) => offsetCell(id, delta))

type Role = 'road' | 'herd' | 'wall' | 'inner' | 'fodder'
type Placed = {
  card: string
  cell: string
  anchor: string
  role: Role
  bonus: boolean
}
const reasons: Record<Role, string> = {
  road: '铺临时路徑：以后外圈的魔像工坊靠它才放得下，用过的一段会自己塌掉',
  herd: `占住空地，让 ${ringTarget} 成为唯一四周全空的格，建築師才会刷过去`,
  wall: '外圈长链：从最远那头往門廳倒着接',
  inner: '长链的另一头，往里接',
  fodder: '挡刀房：不连长链，替它挡塌房',
}

export function ringPlan(board: Board, pack: Playbook): SnakeTemplatePlan {
  let now = board
  let hand = [...board.cards]
  let extras = (board.uromotiRooms ?? []).filter(Boolean)
  const steps: Placed[] = []
  const architect = board.rooms.find(
    ({ type }) => roomKind(type) === 'architect',
  )?.id
  const ready = architect === ringTarget
  const at = (id: string) => now.rooms.find((room) => room.id === id)
  const kindAt = (id: string) => {
    const room = at(id)
    const kind = room && roomKind(room.type)
    return kind === 'entrance' ? 'path' : kind
  }
  const is = (id: string, wanted: string) => {
    const kind = kindAt(id)
    return (
      kind === wanted ||
      (wanted === 'garrison' &&
        (kind === 'legion barracks' || kind === 'transcendent barracks'))
    )
  }
  const opens = (type: string, from: string, to: string) =>
    cardExits(type)?.some((exit) => exitTarget(from, exit) === to) ?? true
  const joined = (a: string, b: string) =>
    kindAt(a) === 'path' &&
    kindAt(b) === 'path' &&
    opens(at(a)!.type, a, b) &&
    opens(at(b)!.type, b, a)
  // He links to whatever stands beside him, so those cells stay free once he is in place. Until
  // then the road may touch him: he has to be fought to move.
  const besideHim = new Set(ready ? around(ringTarget) : [])
  const blocked = (id: string) =>
    id === architect || besideHim.has(id) || vault.test(kindAt(id) ?? '')
  const stop = ringRoad.findIndex(blocked)
  const road = stop < 0 ? ringRoad : ringRoad.slice(0, stop)
  const roadLength = () => {
    let from = '8,4'
    let length = 0
    while (length < road.length && joined(from, road[length]))
      from = road[length++]
    return length
  }

  const put = (card: string, cell: string, role: Role, bonus = false) => {
    const anchor = anchorFor(now, card, cell)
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
  /** A room of this kind from the hand, or else from a room medallion. */
  const putKind = (kind: string, cell: string, role: Role) => {
    if (blocked(cell) || at(cell)) return false
    const card = hand.find((name) => roomKind(name) === kind)
    if (card) return put(card, cell, role)
    const extra = extras.find((name) => roomKind(name) === kind)
    return !!extra && put(extra, cell, role, true)
  }
  /** The Path with the fewest spare exits that joins all these cells. */
  const putPath = (cell: string, joins: string[], role: Role) => {
    if (blocked(cell) || at(cell)) return false
    const fits = hand
      .filter(
        (card) =>
          roomKind(card) === 'path' &&
          joins.every((other) => opens(card, cell, other)),
      )
      .sort((a, b) => (cardExits(a)?.length ?? 4) - (cardExits(b)?.length ?? 4))
    return !!fits[0] && put(fits[0], cell, role)
  }

  /** The finished run at the far end of the wall, as indexes into `ringWall`. */
  const run = () => {
    let far = ringWall.length - 1
    while (far >= 0 && !is(ringWall[far], wallKind(far))) far--
    if (far < 0) return undefined
    let near = far
    while (near > 0 && is(ringWall[near - 1], wallKind(near - 1))) near--
    return { near, far }
  }
  /** How many road cells the next wall room still needs. */
  const roadGoal = () => {
    const done = run()
    if (!done) return road.length
    const next = ringWall[Math.max(0, done.near - 1)]
    const beside = ringWall[done.near]
    const needed = (id: string) =>
      road.findIndex((cell) => around(id).includes(cell)) + 1
    return needed(next) || needed(beside) || road.length
  }

  const layRoad = () => {
    const length = roadLength()
    if (length >= roadGoal()) return false
    const cell = road[length]
    const before = length ? road[length - 1] : '8,4'
    if (kindAt(before) === 'path' && !opens(at(before)!.type, before, cell))
      return false
    const after = road[length + 1]
    return putPath(cell, after ? [before, after] : [before], 'road')
  }
  const herd = () => {
    if (ready || roadLength() < ringRoad.length) return false
    const from: Record<string, string> = {
      '2,1': '1,1',
      '3,1': '2,1',
      '4,1': '3,1',
      '2,3': '1,3',
      '3,3': '2,3',
      '4,3': '3,3',
    }
    return herding.some((cell) => putPath(cell, [from[cell]], 'herd'))
  }
  const growWall = () => {
    const done = run()
    if (!done) {
      const length = roadLength()
      if (length < road.length) return false
      const reached = road.slice(0, length)
      for (let i = ringWall.length - 1; i > 3; i--)
        if (
          wallKind(i) === 'golem works' &&
          around(ringWall[i]).some((cell) => reached.includes(cell))
        )
          return putKind('golem works', ringWall[i], 'wall')
      return false
    }
    const near = done.near - 1
    if (near >= 0 && putKind(wallKind(near), ringWall[near], 'wall'))
      return true
    const far = done.far + 1
    return (
      far < ringWall.length && putKind(wallKind(far), ringWall[far], 'wall')
    )
  }
  const growInner = () => {
    if (!ready || !is('0,1', 'golem works')) return false
    const next = ringInner.findIndex(([cell, kind]) => !is(cell, kind))
    return next >= 0 && putKind(ringInner[next][1], ringInner[next][0], 'inner')
  }

  while (growWall() || growInner() || layRoad() || herd());

  // Once the far end stands, a Spymaster outside the snake could kill the one in it, and the one
  // Sacrificial Chamber is for the snake or for the used road.
  const begun = is('0,1', 'golem works')
  const saved = (card: string) =>
    begun && ['spymaster', 'sacrificial chamber'].includes(roomKind(card))

  // Everything else takes the hits, left of the Foyer or loose inside the snake. The cells the
  // snake still needs and the target's empty square stay free.
  const kept = [
    ...ringWall,
    ...road.slice(0, roadGoal()),
    // Further cells fill with rooms that only take hits; most are gone by the time the snake comes.
    ...(begun
      ? ringInner
          .filter(([cell, kind]) => !is(cell, kind))
          .slice(0, 4)
          .map(([cell]) => cell)
      : []),
    ...(ready ? around(ringTarget) : [...square(ringTarget), ...herding]),
  ]
  // Smithy and Golem Works medallions wait for the wall.
  const loose = extras.filter(
    (card) =>
      !saved(card) && !['smithy', 'golem works'].includes(roomKind(card)),
  )
  const spare = growthRound({
    ...now,
    cards: hand.filter((card) => !saved(card)),
    uromotiRooms: loose,
    reservedCells: [...(board.reservedCells ?? []), ...kept],
  })
  for (const { card, cell, bonus } of spare.steps)
    put(card, cell, 'fodder', bonus)

  const done = run()
  const wallRooms = done ? done.far - done.near + 1 : 0
  const missing = ringInner.findIndex(([cell, kind]) => !is(cell, kind))
  const innerRooms = missing < 0 ? ringInner.length : missing
  const landing = emptyHoles(now)
  const only = landing.length === 1 && landing[0] === ringTarget
  const status = [
    !architect
      ? '先在棋盘上标出建築師的位置。'
      : ready
        ? `建築師已在 ${ringTarget}，别再打他。`
        : only
          ? `现在只有 ${ringTarget} 四周全空：放完开庙去打建築師，他大概率刷到那里。`
          : stop >= 0
            ? `建築師在 ${architect}，挡着临时路徑。先接到他打一次，让他换位置。`
            : `建築師在 ${architect}，要让他到 ${ringTarget}。先把临时路徑铺完，再占住别的空地。`,
    `临时路徑 ${roadLength()} / ${ringRoad.length} 格，外圈长链 ${wallRooms} / ${ringWall.length} 间，往里 ${innerRooms} / ${ringInner.length} 间。`,
    '没掉聖徽的房间可以跳过，攒满 6 个就走。鑄造師、魔像工坊的聖徽留给长链。',
  ]
  const inWay = road.slice(0, roadGoal()).filter((cell) => {
    const kind = kindAt(cell)
    return kind && kind !== 'path'
  })
  if (inWay.length)
    status.push(
      `${inWay.join('、')} 已经有房间，占着临时路徑的位置，要等它们塌掉才能接着铺。`,
    )
  const used = done
    ? ringRoad.filter(
        (cell, i) =>
          kindAt(cell) === 'path' &&
          i >= roadGoal() &&
          !around(cell).some(
            (other) => ringRoad.indexOf(other) > i && kindAt(other) === 'path',
          ),
      )
    : []
  if (used.length && hand.some((c) => roomKind(c) === 'sacrificial chamber'))
    status.push(
      `手里有獻祭之室：可以用它拆掉用过的路徑 ${used.at(-1)}。只能从末端开始拆。`,
    )
  if (ready && wallRooms === ringWall.length && missing < 0)
    status.push(
      '两头都搭好了。和建築師接上那几步容易弄坏整条链，文档只说照视频做，App 不推荐这几步。',
    )

  const why = (card: string) => {
    const kind = roomKind(card)
    if (kind === 'path') return '开口接不上临时路徑，左边也没有合适的格'
    if (kind === 'sacrificial chamber')
      return '留着拆用过的路徑，或放到长链的 4,4'
    if (kind === 'spymaster') return '情報師会互相刺杀，只给长链的 4,1 用'
    return `长链现在接不了${displayName(card)}，挡刀的格也没有合适的`
  }
  const round: GrowthRound = {
    steps: [],
    kept: hand,
    reasons: hand.map(why),
    chains: { left: 0, right: wallRooms },
    ends: {},
    held: extras.map((card) => ({ card, reason: '留给长链，轮到这种房再用' })),
  }
  return {
    steps: steps.map(({ card, cell, anchor, role, bonus }) => ({
      card,
      cell,
      anchor,
      reason: reasons[role],
      ruleId: bonus ? 'snake-refresh-medallion' : 'snake-growth',
      tier: 1,
      score: 0,
      gain: 0,
      changes: [],
      possible: [],
      stage: 'plan',
      evidence: 'candidate',
      source: pack.snake!.source,
      timestamp: pack.snake!.timestamp,
    })),
    kept: round.kept,
    reasons: round.reasons,
    gain: 0,
    fodder: steps.filter(({ role }) => role === 'fodder').length,
    stage: ready ? 'chains' : 'architect',
    status,
    problems: [],
    medallions: medallionNotes(board, now, round, pack),
  }
}
