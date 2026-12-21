import { refreshRoute } from './refresh'
import type {
  Board,
  Playbook,
  Room,
  SnakeLayout,
  SnakeStage,
} from '../shared/model'
import {
  adjacent,
  cardExits,
  displayName,
  exitArrows,
  exitOffsets,
  isCellInBounds,
  roomKind,
  withoutCard,
  type Exit,
} from '../shared/rooms'
import { isSupportedVersion } from '../shared/version'
import {
  interacts,
  planHand,
  powerCaps,
  tierAt,
  type HandPlan,
  type Move,
} from './engine'
import { adjacentOffsets, foyerCell, offsetCell } from './placements'

/**
 * Snake toward an author's finished board: the target layout comes from the strategy pack
 * (SnooBAE85's 0.5.5 board, see strategies/research/snoobae85-snake.md), and a hand is only ever
 * placed onto it. The safety rules (fodder before the merge, dead ends per round, tier 3 rewards,
 * Spymasters) come from the 1.0 slide deck (strategies/research/deck-snake-1.0.md).
 */

const notRooms = new Set(['path', 'entrance', 'architect', "atziri's chamber"])

/** Rooms the game itself puts on the board (vaults from the console, fixed rooms). */
const gamePlaced = new Set([
  'entrance',
  "atziri's chamber",
  'treasure vault',
  'currency vault',
  'lineage gems vault',
  'augments vault',
  'tablets vault',
  'uniques vault',
  'royal access chamber',
  'extraction chamber',
])

/** Deck P.07: these become a Path once their tier 3 reward is taken. */
export const rewardToPath = [
  'corruption chamber',
  'alchemy lab',
  'thaumaturge',
  'sacrificial chamber',
]

/**
 * Cards never offered as fodder. Path is not a room; a Generator must face a Path and powers
 * others; the Sacrificial Chamber is unique and the deck keeps it to remove misplaced rooms;
 * a Spymaster assassinates across the board (deck P.07); powered kinds could leave tier 1.
 */
const notFodder = new Set([
  'path',
  'generator',
  'sacrificial chamber',
  'spymaster',
  ...powerCaps.keys(),
])

/** A Legion Barracks is a Garrison the Spymaster turned: its cell takes a Garrison card. */
const cardFor = (kind: string) =>
  kind === 'legion barracks' ? 'garrison' : kind

const tierOf = (board: Board, id: string, recorded: number) =>
  tierAt(board, id) ?? recorded

/** Rooms whose only neighbour on the board is one Path: the deck's single-cell leaves. */
export function fodderLeaves(board: Board): { id: string; tier: number }[] {
  return board.rooms.flatMap((room) => {
    if (notRooms.has(roomKind(room.type))) return []
    const neighbours = board.rooms.filter(({ id }) => adjacent(id, room.id))
    return neighbours.length === 1 && roomKind(neighbours[0].type) === 'path'
      ? [{ id: room.id, tier: tierOf(board, room.id, room.tier) }]
      : []
  })
}

/** Cards the deck says not to place now: every Spymaster once a tier 3 Spymaster stands. */
export function blockedSnakeCards(board: Board): string[] {
  const spymaster = board.rooms.some(
    (room) =>
      roomKind(room.type) === 'spymaster' &&
      tierOf(board, room.id, room.tier) >= 3,
  )
  return spymaster
    ? board.cards.filter((card) => roomKind(card) === 'spymaster')
    : []
}

const pairKey = (a: string, b: string) => [a, b].sort().join('|')
const neighbours = (id: string) =>
  adjacentOffsets.map((offset) => offsetCell(id, offset))

/** Whether two room kinds side by side link: Paths and the Architect link to anything. */
function links(a: string, b: string): boolean {
  if (a === 'path' || b === 'path') return true
  if (a === 'architect' || b === 'architect') return true
  return interacts(a, b)
}

type Cells = Map<string, string>

function cellsOf(board: Board, layout: SnakeLayout): Cells {
  const cells: Cells = new Map()
  for (const room of board.rooms) {
    let kind = roomKind(room.type)
    // A Garrison on a Legion Barracks cell counts as the Legion Barracks it turns into.
    if (
      kind === 'garrison' &&
      roomKind(layout.rooms[room.id] ?? '') === 'legion barracks'
    )
      kind = 'legion barracks'
    cells.set(room.id, kind)
  }
  return cells
}

/** Cells linked to the start, following the link rules between occupied neighbours. */
function linkedFrom(cells: Cells, start: string): Set<string> {
  if (!cells.has(start)) return new Set()
  const seen = new Set([start])
  const queue = [start]
  while (queue.length) {
    const id = queue.shift()!
    for (const next of neighbours(id)) {
      const kind = cells.get(next)
      if (!kind || seen.has(next) || !links(cells.get(id)!, kind)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return seen
}

// A shortcut through the old queen road is not a completed snake.
function chainFrom(
  cells: Cells,
  start: string,
  layout: SnakeLayout,
  edges: Set<string>,
) {
  const valid = (id: string) =>
    cells.has(id) &&
    cells.get(id) ===
      (id === layout.architect
        ? 'architect'
        : layout.spine.includes(id)
          ? 'path'
          : targetKind(layout, id))
  const seen = new Set<string>()
  if (valid(start)) seen.add(start)
  for (const id of seen)
    for (const next of neighbours(id)) {
      if (
        !seen.has(next) &&
        valid(next) &&
        (edges.has(pairKey(id, next)) ||
          (layout.spine.includes(id) && layout.spine.includes(next))) &&
        links(cells.get(id)!, cells.get(next)!)
      )
        seen.add(next)
    }
  return seen
}

/**
 * The game has no tool to remove a room or Path by hand. One goes only when a round's
 * destabilisation takes it, or through the Sacrifice tool of a Sacrificial Chamber, which
 * sacrifices one dead-end room or Path (Sulozor's room note: "Upgrades by sacrificing a dead-end
 * room or path. Use the Sacrifice tool when it appears."). So clearing is waiting: hang nothing on
 * the cell, keep it a dead end, and record it once the game removed it.
 */
const howToClear =
  '游戏里不能手动拆房间或路徑：只能等关闭神廟时的不穩定把它删掉，或者用獻祭之室给的獻祭工具献掉一格死胡同房间或路徑（Sulozor 獻祭之室说明）。所以不要在它上面再接任何东西，让它保持死胡同；'

export type RoadStep = {
  cell: string
  title: string
  detail: string
  blocked: boolean
}

/** The old queen road's Paths that the snake template does not keep, from the queen end. */
function queenRoadCells(board: Board, layout: SnakeLayout, cells: Cells) {
  if (board.size !== 9 || layout.spine[0] !== foyerCell(board.size)) return []
  return Array.from({ length: board.size }, (_, i) => i + ',4').filter(
    (id) =>
      cells.get(id) === 'path' &&
      !layout.spine.includes(id) &&
      !board.refreshPaths?.includes(id),
  )
}

function queenRoad(
  board: Board,
  layout: SnakeLayout,
  cells: Cells,
): RoadStep | undefined {
  const road = queenRoadCells(board, layout, cells)
  if (!road.length) return
  const cell = road[0]
  const row = Number(cell.split(',')[0])
  const side = neighbours(cell).filter(
    (id) =>
      cells.has(id) &&
      id !== row + 1 + ',4' &&
      cells.get(id) !== "atziri's chamber",
  )
  const locked = board.rooms.some((r) => r.id === cell && r.locked)
  const blocked = locked || side.some((id) => cells.get(id) !== 'architect')
  const target = layout.rooms[cell]
  return {
    cell,
    blocked,
    title: blocked
      ? '先检查中路 ' + cell + '，暂不让它被删'
      : '等中路 ' + cell + ' 从女王端被删掉',
    detail:
      (locked ? '此格已锁定。' : '') +
      (side.length && !blocked
        ? '此处邻接建築師，只等道路消失。'
        : side.length
          ? '相邻 ' + side.join('、') + '，先核对分支，避免断开要保留的房间。'
          : '') +
      (target
        ? '此格将改建为' + displayName(target) + '。'
        : '此格需要留空。') +
      '剩余 ' +
      road.length +
      ' 格，保留蛇链主干 ' +
      layout.spine.join('、') +
      '。' +
      howToClear +
      '本轮计划同时铺不挨着旧中路的目标格。游戏内消失后再记录。',
  }
}

/**
 * With the Architect off its layout cell: the old queen road (column 4 Paths outside the spine)
 * and every off-layout room or Path linked onto it, refresh rooms included.
 *
 * Player's log (candidate, not a game rule): with the road standing, seven kills in a row only
 * moved the Architect back and forth between the two halves the road cuts the board into, and
 * never onto the layout cell. So the road goes first and the outer chain grows meanwhile.
 */
function splitRoad(board: Board, layout: SnakeLayout, cells: Cells) {
  if (board.size !== 9 || layout.spine[0] !== foyerCell(board.size)) return []
  const loose = (id: string) => {
    const kind = cells.get(id)
    return (
      !!kind &&
      !layout.spine.includes(id) &&
      !layout.fodder.includes(id) &&
      kind !== targetKind(layout, id) &&
      (kind === 'path' || isFunctional(kind))
    )
  }
  const found = new Set(
    [
      ...Array.from({ length: board.size }, (_, i) => i + ',4'),
      ...(board.refreshPaths ?? []),
    ].filter(
      (id) =>
        loose(id) && (id.endsWith(',4') ? cells.get(id) === 'path' : true),
    ),
  )
  for (const id of found)
    for (const next of neighbours(id))
      if (
        !found.has(next) &&
        loose(next) &&
        links(cells.get(id)!, cells.get(next)!)
      )
        found.add(next)
  return [...found]
}

/**
 * Background note on the split road: nothing the player does by hand. It goes through
 * destabilisation from its far dead end, or the Sacrifice tool; the round itself places the
 * outer chain with the hand.
 */
function splitNote(
  board: Board,
  layout: SnakeLayout,
  cells: Cells,
  split: string[],
  architect: string,
): string {
  const foyer = foyerCell(board.size)
  const distance = new Map<string, number>()
  if (cells.has(foyer)) distance.set(foyer, 0)
  for (const [id, d] of distance)
    for (const next of neighbours(id)) {
      const kind = cells.get(next)
      if (kind && !distance.has(next) && links(cells.get(id)!, kind))
        distance.set(next, d + 1)
    }
  const far = (id: string) => distance.get(id) ?? Infinity
  const end = [...split].sort(
    (a, b) => far(b) - far(a) || a.localeCompare(b),
  )[0]
  return (
    '背景：建築師在 ' +
    architect +
    '，旧中路（' +
    split.length +
    ' 格）还挨着目标格 ' +
    layout.architect +
    '，它刷不过去（玩家记录：中路在时连打 7 轮只在两边来回，候选）。中路不用你处理，也没法手动拆：不在它上面接任何东西，它会被不穩定从最远的死胡同 ' +
    end +
    ' 开始吃掉；有獻祭之室时也可用獻祭工具献掉一格死胡同（Sulozor 说明，未实测）。游戏里消失了再在棋盘上删掉。'
  )
}

/**
 * SnooBAE85 11:40: leave exactly one empty cell whose neighbours are all empty; the Architect,
 * once killed, most likely respawns there. Empty cells on the board with no occupied in-bounds
 * neighbour, and the target's occupied neighbours (bowbowbowpoe's video: block the Architect's
 * other spots with rooms so it jumps to the wanted one; candidates, not game rules).
 */
export function openCells(board: Board, layout: SnakeLayout) {
  const taken = new Set([
    ...board.rooms.map((r) => r.id),
    ...(board.reservedCells ?? []),
  ])
  const inside = (id: string) => isCellInBounds(id, board.size)
  const open: string[] = []
  for (let r = 0; r < board.size; r++)
    for (let c = 0; c < board.size; c++) {
      const id = r + ',' + c
      if (
        !taken.has(id) &&
        neighbours(id).every((n) => !inside(n) || !taken.has(n))
      )
        open.push(id)
    }
  const blockers = neighbours(layout.architect).filter(
    (n) => inside(n) && taken.has(n),
  )
  return { open, blockers }
}

function openNote(board: Board, layout: SnakeLayout, architect: string) {
  const { open, blockers } = openCells(board, layout)
  const others = open.filter(
    (id) => id !== layout.architect && id !== architect,
  )
  const list = (ids: string[]) =>
    ids.slice(0, 8).join('、') + (ids.length > 8 ? ' 等' : '')
  return blockers.length
    ? `目标格 ${layout.architect} 旁边 ${blockers.join('、')} 有东西，四面不空，建築師刷不过去，这几格没了它才可能刷过去（SnooBAE85 11:40：只留一个四面全空的格子，建築師被打后大概率刷到那里，候选）。`
    : others.length
      ? `目标格 ${layout.architect} 四面已空，但还有 ${others.length} 个四面全空的格子：${list(others)}。用外圈、消耗房把它们挡上，只剩 ${layout.architect} 再打建築師（SnooBAE85 11:40 与挡房视频，候选）。`
      : `目标格 ${layout.architect} 是唯一四面全空的格子，可以去打建築師（SnooBAE85 11:40，候选）。`
}

export type SnakeReport = {
  road?: RoadStep
  fodder: number
  stage: SnakeStage
  /** Progress and what the guide waits for. */
  status: string[]
  /** Things on the board that break the target or risk a closed loop. */
  problems: string[]
}

export type SnakeTemplatePlan = HandPlan & SnakeReport

function targetKind(layout: SnakeLayout, id: string): string | undefined {
  const type = layout.rooms[id]
  return type === undefined ? undefined : roomKind(type)
}

/**
 * Destabilisation safety (deck P.04 formula, 0.5.0 rule). Unverified, to check against real rounds:
 * a round removes max(1, floor(functional rooms × 10%)) rooms, +1 when the Architect is killed and
 * +1 for Atziri; the author never kills either once the snake stands. 0.5.0: a room that must go
 * but still has other connections turns into a Path. The deck's fodder only works if the removal
 * takes dead ends first, so dead ends are what absorbs a round; when there are fewer dead ends than
 * removals, the rest fall on rooms inside the chain and turn them into Paths.
 */
export const collapseRate = 0.1

const isFunctional = (kind: string) =>
  !notRooms.has(kind) && !gamePlaced.has(kind)

/** Rooms one link or none away from the rest: what a round can remove without cutting the temple. */
function deadEnds(cells: Cells, foyer: string): string[] {
  return [...cells].flatMap(([id, kind]) => {
    if (!isFunctional(kind)) return []
    const degree =
      neighbours(id).filter((next) => {
        const other = cells.get(next)
        return other && !gamePlaced.has(other) && links(kind, other)
      }).length + (id === foyer ? 1 : 0)
    return degree <= 1 ? [id] : []
  })
}

/** Removals in a round, by the deck's formula, without killing the Architect or Atziri. */
function collapseCount(cells: Cells): number {
  const functional = [...cells.values()].filter(isFunctional).length
  return functional && Math.max(1, Math.floor(functional * collapseRate))
}

// Only count leaves recorded before this plan. Newly placed fodder needs a round of confirmation.
function confirmedFodder(
  board: Board,
  layout: SnakeLayout,
  cells: Cells,
  before: Board,
) {
  const leaves = new Set(deadEnds(cells, foyerCell(board.size)))
  const connected = linkedFrom(cells, foyerCell(board.size))
  return layout.fodder.filter((id) => {
    const room = board.rooms.find((r) => r.id === id)
    return (
      room &&
      before.rooms.some(
        (prev) =>
          prev.id === id &&
          roomKind(prev.type) === roomKind(room.type) &&
          prev.tier === 1,
      ) &&
      room.tier === 1 &&
      tierOf(board, id, room.tier) === 1 &&
      leaves.has(id) &&
      connected.has(id) &&
      neighbours(id).some(
        (n) => layout.spine.includes(n) && cells.get(n) === 'path',
      )
    )
  }).length
}

function report(board: Board, layout: SnakeLayout, before: Board): SnakeReport {
  const cells = cellsOf(board, layout)
  const status: string[] = []
  const problems: string[] = []
  const targetLinks = new Set(layout.links.map(([a, b]) => pairKey(a, b)))
  const spine = new Set(layout.spine)
  const fodderCells = new Set(layout.fodder)

  const architect = board.rooms.find(
    ({ type }) => roomKind(type) === 'architect',
  )
  if (!architect)
    status.push(
      `第 1 步：在棋盘上标出建築師之室。作者的布局要求建築師在 ${layout.architect}，未到位就反复走最短路打建築師，每次刷新后重新标记，直到到位。`,
    )
  else if (architect.id !== layout.architect)
    status.push(
      `第 1 步：建築師在 ${architect.id}，作者的布局要求在 ${layout.architect}。继续用最短路徑去打建築師，直到它刷在 ${layout.architect} 再停手。每次刷新后重新标记，次数不限，到位前不铺链。`,
    )

  const targets = Object.keys(layout.rooms)
  const done = targets.filter(
    (id) => cells.get(id) === targetKind(layout, id),
  ).length
  const fromFoyer = chainFrom(cells, foyerCell(board.size), layout, targetLinks)
  const fromArchitect = chainFrom(cells, layout.architect, layout, targetLinks)
  const ready = architect?.id === layout.architect
  const merged = ready && fromFoyer.has(layout.architect)
  const gap =
    ready &&
    !merged &&
    targets.find((cell) => {
      if (cells.has(cell)) return false
      const anchors = neighbours(cell).filter((id) =>
        targetLinks.has(pairKey(cell, id)),
      )
      return (
        anchors.some((id) => fromFoyer.has(id)) &&
        anchors.some((id) => fromArchitect.has(id))
      )
    })
  const stage = !ready
    ? 'architect'
    : merged
      ? 'expand'
      : gap
        ? 'fodder'
        : 'chains'
  if (gap)
    status.push(
      gap +
        ' 是潜在合链位（' +
        displayName(layout.rooms[gap]) +
        '）。先检查消耗房和额外连线。',
    )
  if (ready)
    status.push(
      '建築師已在目标格 ' +
        layout.architect +
        '，按模板保留，暂停击杀建築師和阿茲里。',
    )
  const fodder = confirmedFodder(board, layout, cells, before)
  status.push(
    `目标格完成 ${done}/${targets.length}；${merged ? '两段链已经接上' : `入口一侧 ${targets.filter((id) => fromFoyer.has(id)).length} 格，建築師一侧 ${targets.filter((id) => fromArchitect.has(id)).length} 格，尚未合链`}；有效消耗房 ${fodder}/${layout.fodder.length}。`,
  )
  for (const [id, kind] of cells) {
    const want = targetKind(layout, id)
    if (want !== undefined) {
      if (kind !== want)
        problems.push(
          kind === 'path'
            ? `${id} 应为${displayName(layout.rooms[id])}，现在是路徑：它会连上所有相邻房间。`
            : `${id} 应为${displayName(layout.rooms[id])}，现在是${displayName(kind)}。`,
        )
      continue
    }
    if (id === layout.architect && kind === 'architect') continue
    if (spine.has(id) && kind === 'path') continue
    if (fodderCells.has(id)) continue
    if (gamePlaced.has(kind)) continue
    problems.push(`${id} 的${displayName(kind)}不在作者的布局里。`)
  }

  const seen = new Set<string>()
  let edges = 0
  for (const [id, kind] of cells)
    for (const next of neighbours(id)) {
      const other = cells.get(next)
      const key = pairKey(id, next)
      if (!other || seen.has(key) || !links(kind, other)) continue
      if (gamePlaced.has(kind) || gamePlaced.has(other)) continue
      seen.add(key)
      edges++
      const fodderToSpine =
        (fodderCells.has(id) && spine.has(next)) ||
        (fodderCells.has(next) && spine.has(id)) ||
        (spine.has(id) && spine.has(next))
      if (!targetLinks.has(key) && !fodderToSpine)
        problems.push(`${id} 和 ${next} 连上了，作者的布局里这里是墙。`)
    }
  // A forest has edges = cells - components; any more means a closed loop.
  const visited = new Set<string>()
  let components = 0
  for (const id of cells.keys()) {
    if (visited.has(id)) continue
    components++
    for (const cell of linkedFrom(cells, id)) visited.add(cell)
  }
  if (edges > cells.size - components)
    problems.push(
      '盘面上已经有闭环（地雷一、四）。先拆掉多出来的连接，再继续摆。',
    )
  const ends = deadEnds(cells, foyerCell(board.size))
  const removals = collapseCount(cells)
  status.push(
    `能安全挡刀的死胡同 ${ends.length} 间${ends.length ? `（${ends.join('、')}）` : ''}；按作者公式每轮约塌 ${removals} 间（P.04，不打建築師和阿茲里，未实测）。`,
  )
  const misplaced = problems.length > 0
  if (ends.length < removals)
    problems.push(
      `死胡同只有 ${ends.length} 间，少于每轮约塌的 ${removals} 间：多出来的 ${removals - ends.length} 次会落到链中间，那格还连着两边，会变成路徑（0.5.0 规则），可能连成闭环。关闭神庙前先补消耗房。`,
    )
  if (misplaced)
    problems.push(
      '补救（P.07）：用全图唯一的獻祭之室拆掉放错的房间，不要拆连着两段的那格；或把放错的腐化之室、鍊金實驗室、奇術師升到 3 階后进场领奖励，让它变成路徑，等下一轮被删。',
    )
  return { stage, status, problems, fodder }
}

/** Position of each cell along the target's links, walking from the Foyer cell. */
function chainOrder(layout: SnakeLayout): Map<string, number> {
  const order = new Map<string, number>()
  const start = layout.spine[0]
  const queue = [start]
  order.set(start, 0)
  while (queue.length) {
    const id = queue.shift()!
    for (const [a, b] of layout.links) {
      const next = a === id ? b : b === id ? a : undefined
      if (next === undefined || order.has(next)) continue
      order.set(next, order.get(id)! + 1)
      queue.push(next)
    }
  }
  return order
}

/** The exit of a cell that faces its neighbour. */
function exitTo(from: string, to: string): Exit | undefined {
  const [r, c] = from.split(',').map(Number)
  const [tr, tc] = to.split(',').map(Number)
  return exitArrows.find(
    (exit) =>
      r + exitOffsets[exit][0] === tr && c + exitOffsets[exit][1] === tc,
  )
}

/** A Path card with an exit back to its anchor, and as many of the wanted exits as possible. */
function spineCard(
  cards: string[],
  need: Exit,
  want: Exit[],
): string | undefined {
  const fits = (card: string, exit: Exit) =>
    !cardExits(card) || cardExits(card)!.includes(exit)
  return cards
    .filter((card) => roomKind(card) === 'path' && fits(card, need))
    .map((card) => ({
      card,
      score: want.filter((exit) => fits(card, exit)).length,
    }))
    .sort((a, b) => b.score - a.score)[0]?.card
}

/**
 * The round's plan, built only toward the author's finished board:
 * Paths only for the spine; rooms only on their target cell, linked to an already linked target
 * neighbour and to nothing the target walls off; the move that joins the Foyer side to the
 * Architect side waits until the fodder slots are full (P.07 rule three); leftover cards hang as
 * fodder once the merge is near or done.
 */
export function snakeTemplatePlan(
  board: Board,
  pack: Playbook | undefined,
  before: Board = board,
): SnakeTemplatePlan | undefined {
  const layout = pack?.snake?.layout
  if (!pack || !layout || !isSupportedVersion(board.version)) return undefined
  const { stage, status, problems, fodder } = report(board, layout, before)
  const architect = board.rooms.find(
    ({ type }) => roomKind(type) === 'architect',
  )
  const blocked = blockedSnakeCards(board)
  let cards = blocked.reduce(withoutCard, board.cards)
  const current = cellsOf(board, layout)
  let road = queenRoad(board, layout, current)
  const temporary =
    board.refreshPaths?.filter(
      (id) =>
        current.has(id) &&
        !layout.spine.includes(id) &&
        current.get(id) !== targetKind(layout, id) &&
        current.get(id) !== 'architect',
    ) ?? []
  if (!road && architect?.id === layout.architect && temporary.length) {
    const cell = temporary[temporary.length - 1]
    const branches = neighbours(cell).filter(
      (id) => current.has(id) && current.get(id) !== 'architect',
    )
    const locked = board.rooms.some((r) => r.id === cell && r.locked)
    const blocked = locked || branches.length > 1
    road = {
      cell,
      blocked,
      title: blocked
        ? '核对临时路 ' + cell + ' 的锁定和分支'
        : '建築師已到位，等临时接路格 ' + cell + ' 被删掉',
      detail:
        '停止击杀，保留建築師和入口主干。临时接路格剩 ' +
        temporary.length +
        ' 格。' +
        howToClear +
        '本轮计划同时在其他目标格铺双链。',
    }
  }
  if (!road && architect?.id === layout.architect) {
    const damaged = Object.keys(layout.rooms).find(
      (id) => current.get(id) === 'path',
    )
    if (damaged) {
      const attached = neighbours(damaged).filter((n) => current.has(n))
      const blocked =
        attached.length > 1 ||
        !!board.rooms.find((r) => r.id === damaged)?.locked
      road = {
        cell: damaged,
        blocked,
        title: blocked
          ? '蛇身 ' + damaged + ' 变成道路，先核对连线'
          : '蛇身 ' + damaged + ' 变成了道路，等它被删后补回',
        detail:
          '目标房为' +
          displayName(layout.rooms[damaged]) +
          '。' +
          (blocked
            ? '仍有分支或锁定，它被删会断开蛇身。'
            : howToClear + '空出来后按手牌重算补链顺序。'),
      }
    }
  }
  // Architect off its cell with the old road still standing: clear the road first and grow the
  // outer chain from the Foyer meanwhile (player's log, candidate).
  // Only when that road touches the target's neighbours: they must be empty for it to land there.
  const loose =
    architect && architect.id !== layout.architect
      ? splitRoad(board, layout, current)
      : []
  const split = loose.some((id) => adjacent(id, layout.architect)) ? loose : []
  // The old road is background here, never a step: the round's step is the outer chain.
  if (split.length) {
    road = undefined
    status.splice(
      0,
      status.length,
      // The round's own dead-end count comes after the route below.
      ...status.filter(
        (line) =>
          !line.startsWith('第 1 步') && !line.startsWith('能安全挡刀的死胡同'),
      ),
    )
  }

  if (architect && architect.id !== layout.architect && !split.length) {
    const route = refreshRoute(board, layout, architect.id)
    const steps: Move[] = route.steps.map((m, i) => ({
      cell: m.cell,
      anchor: m.anchor,
      card: m.card,
      reason: i === 0 ? route.message : '确认上一步后重新核对。',
      ruleId: m.bonus ? 'snake-refresh-medallion' : 'snake-refresh',
      tier: 1,
      score: 0,
      gain: 0,
      changes: [],
      possible: [],
      stage: 'plan',
      evidence: 'candidate',
      source: pack.snake!.source,
      timestamp: 'P.08',
    }))
    const kept = route.steps.reduce(
      (hand, m) => (m.bonus ? hand : withoutCard(hand, m.card)),
      board.cards,
    )
    return {
      steps,
      kept,
      gain: 0,
      stage,
      fodder,
      status: [
        route.message,
        openNote(board, layout, architect.id),
        '刷新目标 ' +
          layout.architect +
          '。到位后停止击杀，清理临时路，再铺双链。',
      ],
      problems: [],
    }
  }
  if (road) status.splice(0, status.length, road.title, road.detail)
  // Clearing the old queen road or the temporary refresh paths does not use a card, so the
  // template keeps growing around them in the same round. A broken snake body is repaired first.
  const clearing = new Set([
    ...queenRoadCells(board, layout, current),
    ...temporary,
    ...split,
  ])
  const repairing = !!road && !clearing.has(road.cell)
  if (repairing || (architect?.id !== layout.architect && !split.length))
    return {
      road,
      steps: [],
      kept: board.cards,
      gain: 0,
      stage,
      fodder,
      status,
      problems,
    }

  const targetLinks = new Set(layout.links.map(([a, b]) => pairKey(a, b)))
  const spine = layout.spine
  const fodderCells = new Set(layout.fodder)
  const foyer = foyerCell(board.size)
  const order = chainOrder(layout)
  const mergeSide = (cell: string): 'foyer' | 'architect' | 'both' => {
    const at = layout.merge ? order.get(layout.merge) : undefined
    const index = order.get(cell)
    if (at === undefined || index === undefined || index === at) return 'both'
    return index < at ? 'foyer' : 'architect'
  }
  let rooms: Room[] = [...board.rooms]
  const steps: Move[] = []
  let waitingMerge: string | undefined
  let waitingCard: string | undefined

  const step = (
    card: string,
    cell: string,
    anchor: string,
    reason: string,
    ruleId: string,
  ) => {
    const after: Board = {
      ...board,
      rooms: [...rooms, { id: cell, type: card, tier: 1, locked: false }],
    }
    steps.push({
      card,
      cell,
      anchor,
      reason,
      ruleId,
      score: 0,
      gain: 0,
      changes: [],
      possible: [],
      tier: tierAt(after, cell) ?? 1,
      evidence: 'candidate',
      source: pack.snake!.source,
      timestamp: pack.snake!.timestamp,
      stage: 'plan',
    })
    rooms = after.rooms
    cards = withoutCard(cards, card)
  }

  for (;;) {
    const cells = cellsOf({ ...board, rooms }, layout)
    const fromFoyer = chainFrom(cells, foyer, layout, targetLinks)
    const fromArchitect = chainFrom(
      cells,
      layout.architect,
      layout,
      targetLinks,
    )
    const merged = fromFoyer.has(layout.architect)
    const ends = deadEnds(cells, foyer).length
    const removals = collapseCount(cells)
    // After a placement: enough dead ends for a round, or at least no fewer than before.
    const safety = (cell: string, kind: string) => {
      const after = new Map(cells).set(cell, kind)
      const left = deadEnds(after, foyer).length
      const need = collapseCount(after)
      return { ok: left >= need || left >= ends, left, need }
    }
    const fodderRoom = () => {
      const open = layout.fodder.filter(
        (cell) =>
          !cells.has(cell) &&
          neighbours(cell).some(
            (next) => spine.includes(next) && cells.get(next) === 'path',
          ),
      )
      if (!open.length) return undefined
      const usefulLater = new Set(
        Object.entries(layout.rooms)
          .filter(([cell]) => !cells.has(cell))
          .map(([, type]) => cardFor(roomKind(type))),
      )
      // The card that waits to merge stays in hand for next round.
      const spare = waitingCard ? withoutCard(cards, waitingCard) : cards
      const candidates = spare
        .filter((value) => !notFodder.has(roomKind(value)))
        .sort(
          (a, b) =>
            Number(usefulLater.has(roomKind(a))) -
            Number(usefulLater.has(roomKind(b))),
        )

      for (const card of candidates) {
        const cell = open.find(
          (id) =>
            clean(id, roomKind(card)) &&
            neighbours(id).every((next) => {
              const future = targetKind(layout, next)
              return !future || !links(roomKind(card), future)
            }),
        )
        if (cell) return { card, cell }
      }
      return undefined
    }
    const hangFodder = (found: { card: string; cell: string }) => {
      const anchor = neighbours(found.cell).find((next) =>
        spine.includes(next),
      )!
      step(
        found.card,
        found.cell,
        anchor,
        `消耗房：1 階单格死胡同，只连主干路徑，尝试分担不穩定风险（P.07 地雷三、四，提前挂房为试验策略，不能保证先删）。现有死胡同 ${ends} 间，每轮约塌 ${removals} 间`,
        'snake-layout-fodder',
      )
    }
    // A new room links to these neighbours; every link must be one the target has.
    // Cells still waiting to be cleared take no new links: a link there could close a loop
    // through the old road.
    // While the Architect waits for the old road to go, the spine may touch it: that is the
    // only way the outer chain can start (7,3 sits beside the road's 7,4). The road's far end
    // stays a dead end, so it can still go; the author's board keeps a Path lane at 7,4 too.
    const clean = (cell: string, kind: string, lane = false) =>
      !clearing.has(cell) &&
      neighbours(cell).every((next) => {
        const other = cells.get(next)
        if (other && clearing.has(next))
          return (lane && split.includes(next)) || !links(kind, other)
        return (
          !other ||
          gamePlaced.has(other) ||
          !links(kind, other) ||
          targetLinks.has(pairKey(cell, next)) ||
          (fodderCells.has(cell) && spine.includes(next)) ||
          (spine.includes(cell) && fodderCells.has(next)) ||
          (spine.includes(cell) && spine.includes(next))
        )
      })

    // 1. The Foyer's own cell first. The rest of the spine is the consumption lane: deck P.07 rule
    // four and SnooBAE85 15:10 lay it late: once the outer chain is done and the chains near the
    // merge, or when the board is short of dead ends for a round; never while the Architect waits
    // beside the old road.
    const index = spine.findIndex((id) => !cells.has(id))
    const outerDone = !layout.innerAfter || fromFoyer.has(layout.innerAfter)
    const lane =
      !split.length &&
      (ends < removals ||
        !!waitingMerge ||
        stage === 'fodder' ||
        merged ||
        outerDone)
    if (index >= 0 && (index === 0 || lane)) {
      const cell = spine[index]
      const anchor =
        index === 0
          ? 'foyer'
          : (spine
              .slice(0, index)
              .find((id) => adjacent(id, cell) && cells.get(id) === 'path') ??
            spine[index - 1])
      const want = [
        ...spine.filter((id) => id !== anchor && adjacent(id, cell)),
        ...[...targetLinks]
          .map((key) => key.split('|'))
          .filter((pair) => pair.includes(cell))
          .map((pair) => pair.find((id) => id !== cell)!),
      ].flatMap((id) => exitTo(cell, id) ?? [])
      const card = spineCard(
        cards,
        index === 0 ? '↙' : exitTo(cell, anchor)!,
        want,
      )
      // A Path links every neighbour: it must not join the Architect side before the fodder.
      const safe = safety(cell, 'path')
      if (!safe.ok || (waitingMerge && safe.left < ends))
        waitingMerge = safe.ok
          ? `路徑 → ${cell} 会少掉死胡同：本轮刚挂上消耗房，下一轮确认后再放（地雷三）。`
          : `路徑 → ${cell} 放下后死胡同只剩 ${safe.left} 间，少于每轮约塌的 ${safe.need} 间（地雷三）。先挂消耗房，下一轮再放。`
      else if (
        card &&
        (index === 0 ? cell === foyer : cells.get(anchor) === 'path') &&
        clean(cell, 'path', true)
      ) {
        step(
          card,
          cell,
          anchor,
          index === 0
            ? '入口第一格路徑：链从这里起步，以后也是消耗区的主干'
            : '消耗区主干：从入口拉出的独立直路徑（P.07）',
          'snake-layout-spine',
        )
        continue
      }
    }

    // 2. Short of dead ends for a round: fodder before anything else grows the chain.
    // While the old road waits to be eaten, no fodder: a dead end there would shield the road.
    if (ends < removals && !split.length) {
      const found = fodderRoom()
      if (found) {
        hangFodder(found)
        continue
      }
    }

    // 3. Rooms on their target cells, the Foyer side first.
    let best:
      | {
          card: string
          cell: string
          anchor: string
          merge: boolean
          score: number
        }
      | undefined
    // SnooBAE85 15:10: one chain at a time; the Architect side waits for the outer chain.
    const innerOpen = !layout.innerAfter || fromFoyer.has(layout.innerAfter)
    for (const [cell, type] of Object.entries(layout.rooms)) {
      if (cells.has(cell)) continue
      const kind = roomKind(type)
      const card = cards.find((value) => roomKind(value) === cardFor(kind))
      if (!card || !clean(cell, kind)) continue
      // With a fixed merge cell, each side only lays the cells on its own side of it.
      const side = mergeSide(cell)
      const anchors = neighbours(cell).filter(
        (next) =>
          cells.has(next) &&
          targetLinks.has(pairKey(cell, next)) &&
          ((side !== 'architect' && fromFoyer.has(next)) ||
            (side !== 'foyer' && innerOpen && fromArchitect.has(next))),
      )
      if (!anchors.length) continue
      const merge =
        !merged &&
        anchors.some((id) => fromFoyer.has(id)) &&
        anchors.some((id) => fromArchitect.has(id))
      // The author's merge cell goes in only as the merge itself, never as one side's next room.
      if (cell === layout.merge && !merged && !merge) continue
      const score =
        anchors.length + (anchors.some((id) => fromFoyer.has(id)) ? 0.5 : 0)
      const safe = safety(cell, kind)
      // P.07 rule three: fodder hung this round is confirmed before the merge goes in next round.
      if (merge && fodder < layout.fodder.length) {
        waitingCard = card
        waitingMerge =
          displayName(card) +
          ' → ' +
          cell +
          ' 会合链。有效消耗房 ' +
          fodder +
          '/' +
          layout.fodder.length +
          '，先补齐主干旁的 1 階单格死胡同，下一轮确认后再合链（P.07 地雷三）。'
        continue
      }
      if (!safe.ok || (waitingMerge && (merge || safe.left < ends))) {
        waitingCard = card
        waitingMerge = safe.ok
          ? `${displayName(card)} → ${cell} ${merge ? '会合链' : '会少掉死胡同'}：本轮刚挂上消耗房，先关一轮神庙确认没有闭环，下一轮再放这张（地雷三）。`
          : `${displayName(card)} → ${cell} ${merge ? '会合链，' : ''}放下后死胡同只剩 ${safe.left} 间，少于每轮约塌的 ${safe.need} 间（地雷三）。先挂消耗房，下一轮确认后再放这张。`
        continue
      }
      if (!best || score > best.score)
        best = { card, cell, anchor: anchors[0], merge, score }
    }
    if (best) {
      const kind = targetKind(layout, best.cell)!
      step(
        best.card,
        best.cell,
        best.anchor,
        best.merge
          ? `合链：入口一侧与建築師一侧在这里接上（P.08 第 3 步），按作者布局放${displayName(layout.rooms[best.cell])}`
          : `按作者布局放${displayName(layout.rooms[best.cell])}${kind === 'legion barracks' ? '（放衛兵，旁边的情報師会把它转成軍團營房）' : ''}，接 ${best.anchor}`,
        'snake-layout-room',
      )
      continue
    }

    // Experimental fallback: use spare cards only after both ends have grown and no target fits.
    const bothGrowing = fromFoyer.size > spine.length && fromArchitect.size > 1
    if (
      !split.length &&
      (merged || waitingMerge || stage === 'fodder' || bothGrowing)
    ) {
      const found = fodderRoom()
      if (found) {
        hangFodder(found)
        continue
      }
    }
    break
  }

  // Player's idea, weighed against the logs (candidate): rounds eat the dead end farthest from the
  // Foyer first. The outer chain's head is a dead end too and would compete with the old road;
  // tied to the Architect it is not, so the round's removals fall on the road's tip instead.
  // Leftover cards therefore go from the outer chain to the Architect, never through the road.
  let headline = ''
  if (split.length && architect) {
    // Two ways to the Architect each round; take the shorter. From the outer chain's head,
    // around the road; or a branch off the road low near the Foyer (refreshRoute already prices
    // a high branch, which would keep the road's tip alive), never off the rooms hung on its tip.
    const goal = architect.id
    // The outer chain's own cells still to come, and the lane's, stay for their template rooms:
    // a route room there would sit in the chain's way for good (nothing can be torn down).
    const placed = new Set(rooms.map((r) => r.id))
    const reserved: string[] = [...layout.spine]
    for (
      let id: string | undefined = foyer, prev = '';
      id && id !== layout.innerAfter;
    ) {
      const next = layout.links
        .map(([a, b]) => (a === id ? b : b === id ? a : ''))
        .find((n) => n && n !== prev && !layout.spine.includes(n))
      prev = id
      id = next
      if (id) reserved.push(id)
    }
    const keep = reserved.filter((id) => !placed.has(id))
    const via = (avoid: string[]) =>
      refreshRoute(
        { ...board, rooms, cards },
        layout,
        goal,
        new Set([...avoid, ...keep]),
      )
    // The middle may only be branched low, beside the Foyer: rows 6 and below of column 4, and
    // the branch already grown from there in earlier rounds (it hangs on the low part, not the
    // tip). Everything else on the old road is off limits.
    const upper = (id: string) =>
      id.endsWith(',4') && Number(id.split(',')[0]) < 6
    const low = split.filter(
      (id) => id.endsWith(',4') && !upper(id) && current.get(id) === 'path',
    )
    for (const id of low)
      for (const next of neighbours(id))
        if (
          current.has(next) &&
          !upper(next) &&
          !layout.spine.includes(next) &&
          !low.includes(next) &&
          board.edges.some((e) => e.includes(id) && e.includes(next))
        )
          low.push(next)
    const hung = split.filter((id) => !low.includes(id))
    const routes = [
      { side: 'outer' as 'outer' | 'middle', route: via(split) },
      { side: 'middle' as 'outer' | 'middle', route: via(hung) },
    ]
    const linkedNow = (r: (typeof routes)[number]) =>
      !r.route.steps.length && r.route.message.startsWith('停手')
    const reaches = (r: (typeof routes)[number]) =>
      r.route.steps.length > 0 &&
      adjacent(r.route.steps[r.route.steps.length - 1].cell, goal)
    // Name the side by where the route really starts: the road, or the outer chain's end.
    const sideOf = (r: (typeof routes)[number]) =>
      r.route.steps.length && split.includes(r.route.steps[0].anchor)
        ? ('middle' as const)
        : ('outer' as const)
    for (const r of routes) r.side = sideOf(r)
    const done = routes.find(linkedNow)
    const full = routes
      .filter(reaches)
      .sort(
        (a, b) =>
          a.route.steps.length - b.route.steps.length ||
          (a.side === 'middle' ? -1 : 1),
      )[0]
    // A partial step toward the Architect is one card a round: the panel re-plans after every placement, and a card laid this
    // round off the outer ring means the step was already taken (14:37 log: five went down).
    const before0 = new Set(before.rooms.map((r) => r.id))
    const laidOff = board.rooms.some(
      (r) => !before0.has(r.id) && !reserved.includes(r.id),
    )
    const pick =
      done ??
      full ??
      (laidOff ? undefined : routes.find((r) => r.route.steps.length))
    for (const [i, m] of (done ? [] : (pick?.route.steps ?? [])).entries()) {
      steps.push({
        cell: m.cell,
        anchor: m.anchor,
        card: m.card,
        reason:
          i === 0
            ? pick!.side === 'outer'
              ? '外圈摆完后，用剩下的牌从外圈链头往建築師 ' +
                goal +
                ' 接，不经过中路。接上后打建築師，塌的房会落在中路和它的尖上。'
              : '从中路靠入口的低处分出去接建築師 ' +
                goal +
                '，不接在中路的尖上：尖保持死胡同才会被吃。打建築師那轮，这串房和中路的尖替外圈挡刀。'
            : '确认上一步后重新核对。',
        ruleId:
          (pick!.side === 'outer'
            ? 'snake-outer-architect'
            : 'snake-middle-architect') + (m.bonus ? '-medallion' : ''),
        tier: 1,
        score: 0,
        gain: 0,
        changes: [],
        possible: [],
        stage: 'plan',
        evidence: 'candidate',
        source: pack.snake!.source,
        timestamp: 'P.08',
      })
      rooms = [...rooms, { id: m.cell, type: m.card, tier: 1, locked: false }]
      if (!m.bonus) cards = withoutCard(cards, m.card)
    }

    // No route this round: one card a step toward the Architect, so a later hand can finish it
    // (player-confirmed rule sheet, 2026-12-21). It hangs only on the road's low part, the branch
    // grown from there, or the outer chain, and links to nothing but its anchor.
    let toward: Move | undefined
    if (!done && !pick?.route.steps.length && !laidOff) {
      const now = cellsOf({ ...board, rooms }, layout)
      const typeAt = new Map(rooms.map((r) => [r.id, r.type]))
      const opens = (type: string, id: string, next: string) =>
        cardExits(type)?.includes(exitTo(id, next)!) ?? true
      const joins = (a: string, id: string, b: string, next: string) =>
        opens(a, id, next) &&
        opens(b, next, id) &&
        links(roomKind(a), roomKind(b))
      const open = (id: string) =>
        isCellInBounds(id, board.size) &&
        !now.has(id) &&
        !keep.includes(id) &&
        !board.reservedCells?.includes(id) &&
        id !== layout.architect &&
        !adjacent(id, layout.architect)
      const distance = new Map<string, number>()
      for (const id of neighbours(goal)) if (open(id)) distance.set(id, 1)
      for (const [id, d] of distance)
        for (const next of neighbours(id))
          if (open(next) && !distance.has(next)) distance.set(next, d + 1)
      const anchors = [
        ...low,
        ...[...chainFrom(now, foyer, layout, targetLinks)].filter(
          (id) => !split.includes(id),
        ),
      ]
      let best: { d: number; move: Move } | undefined
      for (const card of new Set(cards)) {
        const kind = roomKind(card)
        if (gamePlaced.has(kind) || kind === 'treasure vault') continue
        for (const anchor of anchors) {
          const anchorType = typeAt.get(anchor)
          if (!anchorType) continue
          if (kind === 'path' && roomKind(anchorType) !== 'path') continue
          for (const cell of neighbours(anchor)) {
            const d = distance.get(cell)
            if (d === undefined || (best && d >= best.d)) continue
            if (!joins(anchorType, anchor, card, cell)) continue
            if (
              neighbours(cell).some(
                (n) =>
                  n !== anchor &&
                  typeAt.has(n) &&
                  joins(typeAt.get(n)!, n, card, cell),
              )
            )
              continue
            best = {
              d,
              move: {
                card,
                cell,
                anchor,
                reason:
                  '这手牌接不到建築師 ' +
                  goal +
                  '，往它那边多铺一格（离它还差 ' +
                  d +
                  ' 格），下轮更容易接上。它是死胡同，不碰外链和中路上半段。',
                ruleId: 'snake-toward-architect',
                tier: 1,
                score: 0,
                gain: 0,
                changes: [],
                possible: [],
                stage: 'plan',
                evidence: 'candidate',
                source: pack.snake!.source,
                timestamp: 'P.08',
              },
            }
          }
        }
      }
      if (best) {
        toward = best.move
        steps.push(toward)
        rooms = [
          ...rooms,
          { id: toward.cell, type: toward.card, tier: 1, locked: false },
        ]
        cards = withoutCard(cards, toward.card)
      }
    }

    // Cards left over vanish when the temple opens: hang them past the outer chain's head as
    // blockers (SnooBAE85 18:10), never on the road, never on a target cell or the target's
    // neighbours, each linking only to the head.
    const after = cellsOf({ ...board, rooms }, layout)
    const outerChain = chainFrom(after, foyer, layout, targetLinks)
    // The head: the farthest outer-ring cell built in a row from the Foyer.
    const ring = reserved.filter((id) => !layout.spine.includes(id))
    const built: string[] = []
    for (const id of ring)
      if (
        outerChain.has(id) &&
        after.get(id) === roomKind(layout.rooms[id] ?? '')
      )
        built.push(id)
      else break
    const head = built.at(-1)
    // Blockers hang off the chain as near its head as they fit, each linking only to its anchor.
    for (const card of head ? [...cards] : []) {
      const kind = roomKind(card)
      if (notFodder.has(kind) || gamePlaced.has(kind)) continue
      let spot: { cell: string; anchor: string } | undefined
      for (const anchor of [...built].reverse()) {
        const cell = neighbours(anchor).find(
          (id) =>
            isCellInBounds(id, board.size) &&
            !after.has(id) &&
            !board.reservedCells?.includes(id) &&
            !keep.includes(id) &&
            id !== layout.architect &&
            !adjacent(id, layout.architect) &&
            links(kind, after.get(anchor)!) &&
            neighbours(id).every(
              (n) =>
                n === anchor || !after.has(n) || !links(kind, after.get(n)!),
            ),
        )
        if (cell) {
          spot = { cell, anchor }
          break
        }
      }
      if (spot) {
        const { cell, anchor } = spot
        steps.push({
          card,
          cell,
          anchor,
          reason:
            '这张牌外圈和接建築師都用不上，开庙时会消失。挂在外圈 ' +
            anchor +
            ' 旁当挡刀房（SnooBAE85 18:10），塌的时候先吃它，外圈保住。',
          ruleId: 'snake-outer-blocker',
          tier: 1,
          score: 0,
          gain: 0,
          changes: [],
          possible: [],
          stage: 'plan',
          evidence: 'candidate',
          source: pack.snake!.source,
          timestamp: '18:10',
        })
        rooms = [...rooms, { id: cell, type: card, tier: 1, locked: false }]
        after.set(cell, kind)
        cards = withoutCard(cards, card)
      }
    }

    // Paths count here: the logs show road tips eaten like rooms (8,3 at 10:55).
    const shields = [...after]
      .filter(
        ([id, kind]) =>
          !gamePlaced.has(kind) &&
          id !== foyer &&
          id !== goal &&
          !outerChain.has(id) &&
          neighbours(id).filter((next) => {
            const other = after.get(next)
            return other && !gamePlaced.has(other) && links(kind, other)
          }).length <= 1,
      )
      .map(([id]) => id)
    // A kill round removes about 3–4 rooms in the player's logs (1 without a kill).
    const guard =
      `外圈以外能挡刀的死胡同 ${shields.length} 间（${shields.join('、') || '无'}）` +
      (shields.length < 3
        ? head
          ? `，打建築師那轮约塌 3~4 间（玩家日志），外圈链头 ${head} 可能被吃。`
          : '，打建築師那轮约塌 3~4 间（玩家日志），不够的会吃到这串新房。'
        : '，打建築師那轮约塌 3~4 间（玩家日志），够挡。')
    // The outer chain's next cell, when this hand has no card for it.
    const nextRing = ring.find((id) => !after.has(id))
    const stuck =
      nextRing &&
      !cards.some(
        (c) =>
          cardFor(roomKind(c)) === cardFor(roomKind(layout.rooms[nextRing])),
      )
        ? nextRing
        : undefined
    const later = stuck
      ? [
          ...new Set(
            cards.filter((c) =>
              ring
                .slice(ring.indexOf(stuck) + 1, ring.indexOf(stuck) + 5)
                .some(
                  (id) =>
                    cardFor(roomKind(layout.rooms[id])) ===
                    cardFor(roomKind(c)),
                ),
            ),
          ),
        ]
      : []
    const waitNote = stuck
      ? `外链卡在 ${stuck}，等${displayName(layout.rooms[stuck])}（只有它能接上，模板格不放别的房，放错拆不掉）。` +
        (later.length
          ? `手里的${later.map(displayName).join('、')}是后面几格要的，它一来能连着放。`
          : '')
      : ''
    status.push(
      done
        ? `已经接上建築師 ${goal}，可以开庙去打。${guard}`
        : full
          ? `本轮${pick!.side === 'outer' ? '从外圈链头' : '从中路低处'}接上建築師 ${goal}，摆完开庙去打。${guard}`
          : pick || toward
            ? `这手牌接不到建築師 ${goal}，先往它那边铺一步；本轮不打，只关庙（约塌 1 间）。`
            : `这手牌接不到建築師 ${goal}；本轮不打，只关庙（约塌 1 间）。`,
    )
    if (waitNote) status.push(waitNote)
    // The headline says what to do this round; the progress line moves down.
    const outerSteps = steps.filter((m) => m.ruleId === 'snake-layout-room')
    const head1 = outerSteps.length
      ? `外链：${outerSteps.map((m) => `${displayName(m.card)} → ${m.cell}`).join('，')}` +
        (stuck
          ? `，然后卡在 ${stuck} 等${displayName(layout.rooms[stuck])}`
          : '')
      : stuck
        ? `外链卡在 ${stuck}，等${displayName(layout.rooms[stuck])}`
        : ''
    const head2 = done
      ? `已接上建築師 ${goal}，开庙去打`
      : full
        ? `接建築師 ${goal}（${full.route.steps.length} 张），摆完开庙去打`
        : toward
          ? `接不到建築師，${displayName(toward.card)} → ${toward.cell} 往它那边多铺一格，本轮不打`
          : pick
            ? `接不到建築師，往它那边铺一步，本轮不打`
            : '接不到建築師，本轮不打'
    headline = [head1, head2].filter(Boolean).join('；') + '。'
  }

  if (waitingMerge) status.push(waitingMerge)
  if (split.length)
    status.push(
      `建築師未到位（不在目标格 ${layout.architect}）：三件事一起做。手牌先按模板接外圈；再从外圈链头或中路低处接建築師去打，让它挪位；中路上半段不挂东西，让它的尖每轮被吃。`,
      splitNote(board, layout, current, split, architect!.id),
      openNote(board, layout, architect!.id),
    )
  if (
    layout.innerAfter &&
    stage === 'chains' &&
    !chainFrom(
      cellsOf({ ...board, rooms }, layout),
      foyer,
      layout,
      targetLinks,
    ).has(layout.innerAfter)
  )
    status.push(
      `先只做外链：入口一侧铺到 ${layout.innerAfter} 之前，建築師一侧不铺（SnooBAE85 15:10，不要同时做多条链）。`,
    )
  if (blocked.length)
    status.push('已有 3 階情報師：情報師牌不放（P.07 地雷二）。')
  if (headline) status.unshift(headline)
  return {
    road,
    steps,
    kept: [...cards, ...blocked],
    gain: steps.length,
    stage,
    fodder,
    status,
    problems,
  }
}

/** The round plan: the author's layout when the pack has one, otherwise the rule engine. */
export function snakePlan(
  board: Board,
  pack: Playbook | undefined,
  before: Board = board,
): HandPlan {
  const template = snakeTemplatePlan(board, pack, before)
  if (template) return template
  const blocked = blockedSnakeCards(board)
  if (!blocked.length) return planHand(board, pack)
  const cards = blocked.reduce(withoutCard, board.cards)
  const plan = planHand({ ...board, cards }, pack)
  return { ...plan, kept: [...plan.kept, ...blocked] }
}

/** The deck's pitfalls that the recorded board shows. */
export function snakeWarnings(
  board: Board,
  pack: Playbook | undefined,
): string[] {
  const guide = pack?.snake
  if (!guide || !isSupportedVersion(board.version)) return []
  const warnings: string[] = []

  const reward = board.rooms.filter(
    (room) =>
      rewardToPath.includes(roomKind(room.type)) &&
      tierOf(board, room.id, room.tier) >= 3,
  )
  if (reward.length)
    warnings.push(
      `${reward.map((room) => `${room.id} ${displayName(room.type)}`).join('、')} 已到 3 階：主链里的这几间不要进场领奖励。领后会变成路徑，可能把两条链连成闭环。`,
    )

  if (blockedSnakeCards(board).length)
    warnings.push(
      '已有 3 階情報師：本轮的情報師牌不要放，连消耗区也不要放。新放的情報師可能刺杀別的房间，吃掉消耗房或炸掉 3 階情報師。',
    )

  const upgraded = fodderLeaves(board).filter(({ tier }) => tier > 1)
  if (upgraded.length)
    warnings.push(
      `消耗房 ${upgraded.map(({ id, tier }) => `${id}（${tier} 階）`).join('、')} 不是 1 階。攻略要求消耗房保持 1 階。`,
    )
  return warnings
}
