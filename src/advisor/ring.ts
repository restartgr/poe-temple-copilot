import type { Board, Playbook } from '../shared/model'
import {
  cardExits,
  displayName,
  exitTarget,
  roomKind,
  withoutCard,
} from '../shared/rooms'
import { anchorFor } from './engine'
import {
  growthRound,
  forgeKinds,
  forgeWeights,
  settleBarracks,
  type GrowthRound,
} from './growth'
import { forgeReasons, forgeStatus, infuserForges } from './forge'
import { medallionNotes } from './medallions'
import { adjacentOffsets, offsetCell } from './placements'
import type { SnakeTemplatePlan } from './snake'
import { wrapRound, type WrapRole } from './wrap'

/**
 * Fearless's long snake, in the order Fubgun's guide builds it (2026-12): a temporary road one cell
 * inside the wall, then rooms along the wall from the far end back to the Foyer. A Smithy takes one
 * Golem Works only, so every further Golem Works is placed thanks to the road beside it. The used
 * road collapses. The far end meanwhile grows inwards with any room that links. Cells follow the
 * guide's pictures; the layout is not mirrored.
 */
const cells = (text: string) => text.split(' ')
export const ringTarget = '3,5'
/** From the Foyer to the far corner. */
export const ringRoad = cells(
  '7,4 7,5 7,6 7,7 6,7 5,7 4,7 3,7 2,7 1,7 1,6 1,5 1,4 1,3 1,2 1,1',
)
/** Extra road that leaves the target as the only cell with eight empty neighbours. */
export const herding = cells('2,1 3,1 4,1 2,3 3,3 4,3')
/** The wall from the Foyer to the far corner: three rooms, then Smithies and Golem Works in turn. */
export const ringWall = [
  ...cells('8,5 8,6 8,7 8,8 7,8 6,8 5,8 4,8 3,8 2,8 1,8 0,8'),
  ...cells('0,7 0,6 0,5 0,4 0,3 0,2 0,1 0,0'),
]
const wallKind = (index: number) =>
  ['thaumaturge', 'alchemy lab', 'armoury'][index] ??
  (index % 2 ? 'smithy' : 'golem works')
const vault = /vault|access|extraction/
const around = (id: string) =>
  adjacentOffsets.map((delta) => offsetCell(id, delta))

type Role = WrapRole | 'road' | 'wall' | 'inner' | 'side' | 'usual'
type Placed = {
  card: string
  cell: string
  anchor: string
  role: Role
  bonus: boolean
}
const reasons: Record<Role, string> = {
  road: '铺临时路徑：以后外圈的魔像工坊靠它才放得下，用过的一段会自己塌掉',
  reach: '接到建築師：打他一次，他才会换位置',
  wrap: `绕圈铺路，不走中间：把别处占住，建築師才会刷到 ${ringTarget}`,
  press: `占住这附近的空地，建築師就不容易刷到这里，更可能去 ${ringTarget}`,
  wall: '外圈长链：从最远那头往門廳倒着接',
  inner: '接长长链的另一头，往里走',
  usual: '长链还开不了头，先按原来的「蛇链」摆',
  side: '挂在长链旁边挡刀：只连这一间，不成环',
  fodder: '挡刀房：不连长链，替它挡塌房',
}

/** What the rooms already on the board are for, when an older temple turns into this one. */
export function ringRoles(board: Board) {
  const keep: string[] = []
  const blocking: string[] = []
  const fodder: string[] = []
  for (const { id, type } of board.rooms) {
    const kind = roomKind(type)
    if (kind === 'architect' || id === '8,4') continue
    const name = `${id} ${displayName(type)}`
    const wall = ringWall.indexOf(id)
    const onRoad = ringRoad.includes(id)
    if (wall >= 0 ? kind === wallKind(wall) : onRoad && kind === 'path')
      keep.push(name)
    else if (
      wall >= 0 ||
      onRoad ||
      id === ringTarget ||
      around(ringTarget).includes(id)
    )
      blocking.push(name)
    else fodder.push(name)
  }
  return { keep, blocking, fodder }
}
const roleNotes = (board: Board) => {
  const { keep, blocking, fodder } = ringRoles(board)
  const line = (label: string, names: string[]) =>
    names.length ? [`${label}（${names.length}）：${names.join('、')}。`] : []
  return [
    ...line('留着', keep),
    ...line('挡路，等它们塌或用獻祭室拆', blocking),
    ...line('当饲料', fodder),
  ]
}

/** Vaults on the wall stay until they are opened and finished once (Fubgun's guide, step 1). */
const vaultNote = (board: Board) => {
  const cells = board.rooms
    .filter(
      ({ id, type }) => ringWall.includes(id) && vault.test(roomKind(type)),
    )
    .map(({ id, type }) => `${id} ${displayName(type)}`)
  return cells.length
    ? [`${cells.join('、')}占着外圈的位置，要接通并打完一次才会消失。`]
    : []
}
const skipNote =
  '在房间里按住 Alt 看掉不掉聖徽，不掉的可以跳过。攒满 6 个就走。'

/** The guide wants fodder left of the Foyer every round. */
const leftNote = (steps: readonly Placed[]) => {
  const left = steps.filter(({ cell, role }) => {
    const [r, c] = cell.split(',').map(Number)
    return r >= 4 && c < 4 && role !== 'inner'
  }).length
  return left
    ? `門廳左边本轮放 ${left} 张挡刀，不和长链相连。`
    : '門廳左边每轮都要放挡刀的，这轮手里没有放得下的牌。'
}

const planOf = (
  board: Board,
  pack: Playbook,
  steps: readonly Placed[],
  after: Board,
  round: GrowthRound,
  rest: Pick<SnakeTemplatePlan, 'stage' | 'status' | 'roads'>,
): SnakeTemplatePlan => {
  const raises = forgeReasons(board, steps)
  return {
    steps: steps.map(({ card, cell, anchor, role, bonus }, index) => ({
      card,
      cell,
      anchor,
      reason: reasons[role] + raises[index],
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
    problems: [],
    medallions: medallionNotes(board, after, round, pack),
    ...rest,
    notes: [...forgeStatus(after), ...roleNotes(board)],
    infuserForges: infuserForges(after),
  }
}

/** Step 1: go round the target and fight the Architect until he stands on it. */
function openingPlan(
  board: Board,
  pack: Playbook,
  architect: string,
): SnakeTemplatePlan {
  const ring = [...ringRoad, ...herding]
  const opening = wrapRound(
    board,
    ringTarget,
    ring,
    new Map(ringWall.map((cell, i) => [cell, wallKind(i)])),
  )
  const { steps, hand, held, blockers, met, landing } = opening
  const laid = ring.filter((id) =>
    opening.board.rooms.some(
      (room) => room.id === id && roomKind(room.type) === 'path',
    ),
  ).length
  const chance = landing.includes(ringTarget)
    ? landing.length === 1
      ? `现在只有 ${ringTarget} 最空，他大概率刷到那里。`
      : `他会刷到 ${landing.length} 个最空的格之一，${ringTarget} 是其中一个。没刷到就接着绕圈，再打。`
    : `${ringTarget} 现在还不是最空的格，但打他能让他让开，也能多塌一些旧路。`
  return planOf(
    board,
    pack,
    steps,
    opening.board,
    {
      steps: [],
      kept: hand,
      reasons: hand.map((card) =>
        roomKind(card) === 'path'
          ? '开口接不上绕圈的路，不往中间铺'
          : `没有合适的空格放${displayName(card)}：${ringTarget} 周围和绕圈的路要留空`,
      ),
      chains: { left: 0, right: 0 },
      ends: {},
      held,
    },
    {
      stage: 'architect',
      roads: { keep: ring, used: [] },
      status: [
        met
          ? `建築師在 ${architect}，已经接通：放完开庙去打他。${chance}`
          : `建築師在 ${architect}，还没接通。先绕外圈接到他，不走中间。`,
        `要把他引到 ${ringTarget}。绕圈的路 ${laid} / ${ring.length} 格。`,
        ...(blockers.length
          ? [
              `${blockers.join('、')} 挡着 ${ringTarget} 那一圈，要等它们塌掉，所以不再往那边接东西。`,
            ]
          : []),
        leftNote(steps),
        ...vaultNote(board),
        skipNote,
      ],
    },
  )
}

export function ringPlan(board: Board, pack: Playbook): SnakeTemplatePlan {
  let now = board
  let hand = [...board.cards]
  let extras = (board.uromotiRooms ?? []).filter(Boolean)
  const steps: Placed[] = []
  const architect = board.rooms.find(
    ({ type }) => roomKind(type) === 'architect',
  )?.id
  if (architect && architect !== ringTarget)
    return openingPlan(board, pack, architect)
  const ready = architect === ringTarget
  const at = (id: string) => now.rooms.find((room) => room.id === id)
  const kindAt = (id: string) => {
    const room = at(id)
    const kind = room && roomKind(room.type)
    return kind === 'entrance' ? 'path' : kind
  }
  const is = (id: string, wanted: string) => kindAt(id) === wanted
  const opens = (type: string, from: string, to: string) =>
    cardExits(type)?.some((exit) => exitTarget(from, exit) === to) ?? true
  const joined = (a: string, b: string) =>
    kindAt(a) === 'path' &&
    kindAt(b) === 'path' &&
    opens(at(a)!.type, a, b) &&
    opens(at(b)!.type, b, a)
  // He links to whatever stands beside him, so those cells stay free.
  const besideHim = new Set(ready ? around(ringTarget) : [])
  const blocked = (id: string) =>
    besideHim.has(id) || vault.test(kindAt(id) ?? '')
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
  const growWall = () => {
    const done = run()
    if (!done) {
      const length = roadLength()
      if (length < road.length) return false
      const reached = road.slice(0, length)
      for (let i = ringWall.length - 1; i > 3; i--)
        if (
          wallKind(i) === 'golem works' &&
          around(ringWall[i]).some((cell) => reached.includes(cell)) &&
          putKind('golem works', ringWall[i], 'wall')
        )
          return true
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
  const inWay = () =>
    road.slice(0, roadGoal()).filter((cell) => {
      const kind = kindAt(cell)
      return kind && kind !== 'path'
    })
  // The wall cannot start while a room stands on the road. Until then the board grows as usual and
  // only the road stays free, so that those rooms can fall.
  const waiting = stop >= 0 || (!run() && inWay().length > 0)
  if (waiting) while (layRoad());
  else {
    const grow = () => {
      while (growWall() || layRoad());
    }
    grow()
    // A Smithy or Golem Works that cannot join the run yet still goes to its own wall cell where
    // the road already passes, so the run only has to close the gap.
    const reached = road.slice(0, roadLength())
    for (let i = ringWall.length - 1; i > 2; i--)
      if (
        around(ringWall[i]).some((cell) => reached.includes(cell)) &&
        putKind(wallKind(i), ringWall[i], 'wall')
      )
        grow()
  }

  // Everything else lengthens the far end, or takes the hits left of the Foyer or loose inside the
  // snake. The cells the wall still needs and the target's empty square stay free.
  const finished = run()
  const chain = finished ? ringWall.slice(finished.near, finished.far + 1) : []
  const kept = waiting
    ? road
    : [
        ...ringWall.slice(0, finished && finished.far + 1),
        ...road.slice(0, roadGoal()),
        ...besideHim,
      ]
  // Smithy and Golem Works medallions wait for the wall.
  const loose = extras.filter(
    (card) => waiting || !forgeKinds.has(roomKind(card)),
  )
  const spare = growthRound(
    {
      ...now,
      cards: hand,
      uromotiRooms: loose,
      reservedCells: [...(board.reservedCells ?? []), ...kept],
    },
    forgeWeights,
    chain,
  )
  for (const { card, cell, bonus, role } of spare.steps)
    put(
      card,
      cell,
      waiting
        ? 'usual'
        : role === 'right'
          ? 'inner'
          : chain.includes(anchorFor(now, card, cell)?.id ?? '')
            ? 'side'
            : 'fodder',
      bonus,
    )

  const done = run()
  const wallRooms = done ? done.far - done.near + 1 : 0
  const total = done ? Math.max(wallRooms, spare.chains.right) : 0
  const status = [
    ready
      ? `建築師已在 ${ringTarget}，别再打他。`
      : '先在棋盘上标出建築師的位置。',
    `临时路徑 ${roadLength()} / ${ringRoad.length} 格，外圈 ${wallRooms} / ${ringWall.length} 间，整条长链 ${total} 间。`,
    ...(waiting
      ? ['长链现在还开不了头。在那之前按原来的「蛇链」摆，不空等。']
      : []),
    leftNote(steps),
    ...vaultNote(board),
    `${skipNote}${waiting ? '' : '鑄造師、魔像工坊的聖徽留给长链。'}`,
  ]
  const standing = inWay()
  if (standing.length)
    status.push(
      `${standing.join('、')} 已经有房间，占着临时路徑的位置，要等它们塌掉才能接着铺。`,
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
  if (ready && wallRooms === ringWall.length)
    status.push(
      '外圈搭满了。和建築師接上那几步容易弄坏整条链，文档只说照视频做，App 不推荐这几步。',
    )

  const why = (card: string) => {
    const kind = roomKind(card)
    if (kind === 'path') return '开口接不上临时路徑，左边也没有合适的格'
    return `长链现在接不了${displayName(card)}，挡刀的格也没有合适的`
  }
  const round: GrowthRound = {
    steps: [],
    kept: hand,
    reasons: waiting ? spare.reasons : hand.map(why),
    chains: { left: 0, right: total },
    ends: {},
    held: waiting
      ? spare.held
      : extras.map((card) => ({ card, reason: '留给长链，轮到这种房再用' })),
  }
  return planOf(board, pack, steps, now, round, {
    stage: ready ? 'chains' : 'architect',
    status,
    roads: { keep: ringRoad.filter((cell) => !used.includes(cell)), used },
  })
}
