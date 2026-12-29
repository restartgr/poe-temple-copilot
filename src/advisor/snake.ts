import { refreshRoute } from './refresh'
import { forgeKinds, forgeWeights, growthRound, settleBarracks } from './growth'
import { forgeReasons, forgeStatus, infuserForges } from './forge'
import { accessWarnings, awayFromAccess, vaultNotes } from './vaults'
import { ringPlan } from './ring'
import { medallionNotes, type MedallionNote } from './medallions'
import { holeState, holeStep, square as squareOf } from './hole'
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
  exitTarget,
  freeMedallionSlots,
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

/** The left outer chain: from the Foyer along the bottom-left edge, then up column 0. */
export function leftChain(size: number): string[] {
  const [fr, fc] = foyerCell(size).split(',').map(Number)
  const out: string[] = []
  for (let c = fc - 1; c >= 0; c--) out.push(`${fr},${c}`)
  for (let r = fr - 1; r >= 2; r--) out.push(`${r},0`)
  return out
}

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
 * sacrifices one dead-end room or Path (Sulozor's room note, and seen in game on 2026-12-28; see
 * sacrifice.ts). So clearing is waiting: hang nothing on
 * the cell, keep it a dead end, and record it once the game removed it.
 */
const howToClear =
  '游戏里不能手动拆房间或路徑：只能等关闭神廟时的不穩定把它删掉，或者用「獻祭室」牌献掉一格分支末端的房间或路徑。所以不要在它上面再接任何东西，让它保持死胡同；'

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

export type SnakeTemplatePlan = HandPlan &
  SnakeReport & {
    /** Every held medallion the steps do not use: what to do with it. */
    medallions?: MedallionNote[]
    /** The Smithies after this round, and what the rooms already there are for. */
    notes?: string[]
    /** Smithies that give an Infuser once this round's cards are down. */
    infuserForges?: number
    /** Long snake: road cells a Sacrifice Room card must leave, and those it may take first. */
    roads?: { keep: readonly string[]; used: readonly string[] }
  }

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
  // Landing counts all eight neighbours (NGA rule), diagonals included.
  const targetSquare = squareOf(layout.architect)
  const blockers =
    architect && architect.id !== layout.architect
      ? board.rooms
          .filter(
            (r) =>
              targetSquare.includes(r.id) && roomKind(r.type) !== 'architect',
          )
          .map((r) => r.id)
      : []
  // Anything in the target's square keeps him from landing there: while it stands, grow the
  // outer chains and hang nothing on it, so the collapse can take it.
  const split = loose.some((id) => targetSquare.includes(id)) ? loose : blockers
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

  // Landing plan (see hole.ts): with the target's eight neighbours empty, give every other empty
  // cell of the 3×7 zone a taken neighbour, then kill.
  const hole =
    architect && architect.id !== layout.architect && !split.length
      ? holeState(board, layout)
      : undefined
  if (architect && hole?.clear) {
    const steps: Move[] = []
    let sim: Board = { ...board, cards }
    for (let i = 0; i < 6; i++) {
      const step = holeStep(sim, layout, sim.cards)
      if (!step || (step.filler && steps.length)) break
      steps.push({
        cell: step.cell,
        anchor: step.anchor,
        card: step.card,
        reason: step.filler
          ? '游戏每轮至少要摆一张：这张放在下半区当垫底，不碰 ' +
            layout.architect +
            ' 那一圈。'
          : step.fills.length
            ? '压住 ' +
              step.fills.join('、') +
              '（周围和目标一样空，建築師可能落在这里）。'
            : '加固上半区的空格，或往建築師方向接。',
        ruleId: 'snake-hole',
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
      sim = {
        ...sim,
        rooms: [
          ...sim.rooms,
          { id: step.cell, type: step.card, tier: 1, locked: false },
        ],
        edges:
          step.anchor === 'foyer'
            ? sim.edges
            : [...sim.edges, [step.anchor, step.cell] as [string, string]],
        cards: withoutCard(sim.cards, step.card),
      }
    }
    const after = holeState(sim, layout)
    const landing = (state: typeof after) =>
      '他会落到 ' +
      [layout.architect, ...state.others].join('、') +
      (state.others.length ? ' 之一（并列的格随机选一个）' : '') +
      '。'
    const headline = steps.length
      ? '本轮放：' +
        steps.map((s) => displayName(s.card) + ' ' + s.cell).join('，') +
        (after.ready ? '。放完开庙去打建築師，' + landing(after) : '。')
      : hole.ready
        ? '建築師已接上：开庙去打建築師，' + landing(hole)
        : '手里没有能用的牌，本轮别打建築師，开庙只刷牌。'
    return {
      steps,
      kept: steps.reduce((hand, m) => withoutCard(hand, m.card), cards),
      gain: 0,
      stage,
      fodder,
      status: [
        headline,
        '规则（NGA 帖，已用你的 6 次记录核对）：打建築師那轮先塌房，然后他移到上半区（第 1–3 行、第 1–7 列）周围被占格最少的空格。' +
          layout.architect +
          ' 周围 8 格一格都不放，上半区其他空格都要挨着房间再打。',
        (after.others.length
          ? '还有 ' +
            after.others.length +
            ' 个空格和 ' +
            layout.architect +
            ' 一样空：' +
            after.others.join('、') +
            '。'
          : '上半区其他空格都已挨着房间。') +
          (after.connected ? '' : '建築師还没接上入口，先别打。'),
      ],
      problems: [],
    }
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
    // Player's plan (2026-12-21): run the queen first along the old road, the outer chain beside
    // it. Goals in turn: the Architect (its kill gives the Royal Access Chamber), the Royal
    // Access Chamber, then the queen gate 0,4 opening onto Atziri's chamber beyond row 0.
    // Player's goal (2026-12-22): let the middle road collapse and grow the outer chains on both
    // sides; nothing toward the Architect along the road (it only keeps the road alive), and never
    // anything on the target or its eight neighbours (where the Architect must land later).
    const placed = new Set(rooms.map((r) => r.id))
    const reserved: string[] = []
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
    const ring = reserved
    const keep = ring.filter((id) => !placed.has(id))
    const landing = new Set(squareOf(layout.architect))
    // Left outer chain: from the Foyer along the bottom-left edge, then up column 0 to the
    // template's Garrison/Commander column, soldier rooms only (they link to each other in turn).
    const left = leftChain(board.size)
    const soldiers = ['garrison', 'commander', 'armoury']
    let after = cellsOf({ ...board, rooms }, layout)
    let prevLeft = foyer
    for (const id of left) {
      const kind = after.get(id)
      if (kind) {
        // A room the player already put there (a Spymaster, say) carries the chain on as long
        // as it links both ways.
        if (kind === 'path' || !links(kind, after.get(prevLeft)!)) break
        prevLeft = id
        continue
      }
      if (landing.has(id) || board.reservedCells?.includes(id)) break
      const prevKind = after.get(prevLeft)!
      const want = roomKind(layout.rooms[id] ?? '')
      const options = cards.filter((c) => {
        const k = roomKind(c)
        return (
          soldiers.includes(k) &&
          (prevKind === 'path' || (k !== prevKind && links(k, prevKind)))
        )
      })
      const card =
        options.find((c) => roomKind(c) === want) ??
        options.find((c) => roomKind(c) === 'garrison') ??
        options[0]
      if (!card) break
      steps.push({
        cell: id,
        anchor: prevLeft,
        card,
        reason:
          '左边外链：从门厅沿左下边往外铺士兵房（卫兵和指挥官或军械库交替），不碰中路。',
        ruleId: 'snake-left-room',
        tier: 1,
        score: 0,
        gain: 0,
        changes: [],
        possible: [],
        stage: 'plan',
        evidence: 'candidate',
        source: pack.snake!.source,
        timestamp: '11:10',
      })
      rooms = [...rooms, { id, type: card, tier: 1, locked: false }]
      cards = withoutCard(cards, card)
      after = cellsOf({ ...board, rooms }, layout)
      prevLeft = id
    }
    // The Architect can be killed only if a chain already reaches it; that kill's big collapse
    // eats the road's far end first, which is what this phase waits for.
    const reach = linkedFrom(after, foyer)
    const done = reach.has(architect.id)

    const outerChain = chainFrom(after, foyer, layout, targetLinks)
    const built: string[] = []
    for (const id of ring)
      if (
        outerChain.has(id) &&
        after.get(id) === roomKind(layout.rooms[id] ?? '')
      )
        built.push(id)
      else break
    const head = built.at(-1)
    // The game wants at least one card down a round: with no chain step, one card hangs beside a
    // chain near the Foyer, never on the road, the target's 3×3, or a chain cell still to come.
    const chainSteps = steps.filter(
      (m) => m.ruleId === 'snake-layout-room' || m.ruleId === 'snake-left-room',
    )
    const anchors = [...built, ...left.filter((id) => after.has(id))].reverse()
    const fillerStep = (
      card: string,
      spot: { cell: string; anchor: string },
    ): Move => ({
      card,
      cell: spot.cell,
      anchor: spot.anchor,
      reason:
        '游戏每轮至少要摆一张：外链这轮接不上，挂在 ' +
        spot.anchor +
        ' 旁边，离门厅近，不碰中路上半截，也不碰 3,3 那一圈。',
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
    for (const card of chainSteps.length ? [] : [...cards]) {
      const kind = roomKind(card)
      if (notFodder.has(kind) || gamePlaced.has(kind) || kind === 'path')
        continue
      let spot: { cell: string; anchor: string } | undefined
      for (const anchor of anchors) {
        const cell = neighbours(anchor).find(
          (id) =>
            isCellInBounds(id, board.size) &&
            !after.has(id) &&
            !board.reservedCells?.includes(id) &&
            !keep.includes(id) &&
            !left.includes(id) &&
            !landing.has(id) &&
            !split.some((r) => adjacent(r, id)) &&
            ![...after].some(
              ([r, k]) =>
                k === 'path' && Number(r.split(',')[0]) <= 6 && adjacent(r, id),
            ) &&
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
      if (!spot) continue
      steps.push(fillerStep(card, spot))
      rooms = [...rooms, { id: spot.cell, type: card, tier: 1, locked: false }]
      cards = withoutCard(cards, card)
      break
    }
    // Still nothing down: the game wants a card a round. A room may follow a Path, so one room
    // goes on the lower half (rows 5–8) after a reached Path or a room it links with, off every
    // chain cell, away from the road's upper half and the target's square. Never a Path: that
    // would only lengthen the road.
    if (!steps.length) {
      const fodder = layout.fodder ?? []
      const row = (id: string) => Number(id.split(',')[0])
      const upper = split.filter((id) => row(id) <= 5)
      // Keep the road's sides in rows 4–6 free too: only a Path extends a Path, and the later
      // way to the Architect has to leave the road there.
      const lanes = [...after]
        .filter(([id, k]) => k === 'path' && row(id) >= 4 && row(id) <= 6)
        .map(([id]) => id)
      const typeAt = new Map(rooms.map((r) => [r.id, r.type]))
      let best:
        | { card: string; cell: string; anchor: string; score: number }
        | undefined
      for (const card of new Set(cards)) {
        const kind = roomKind(card)
        if (
          kind === 'path' ||
          kind === 'sacrificial chamber' ||
          kind === 'spymaster' ||
          gamePlaced.has(kind)
        )
          continue
        for (const anchor of reach) {
          const ak = after.get(anchor)
          if (
            !ak ||
            ak === 'architect' ||
            (gamePlaced.has(ak) && ak !== 'entrance')
          )
            continue
          if (ak !== 'path' && ak !== 'entrance' && !interacts(kind, ak))
            continue
          for (const cell of neighbours(anchor)) {
            if (
              !isCellInBounds(cell, board.size) ||
              row(cell) < 5 ||
              after.has(cell) ||
              board.reservedCells?.includes(cell) ||
              ring.includes(cell) ||
              left.includes(cell) ||
              landing.has(cell) ||
              [...upper, ...lanes].some((r) => adjacent(r, cell))
            )
              continue
            const exits = cardExits(typeAt.get(anchor) ?? '')
            if (exits && !exits.some((e) => exitTarget(anchor, e) === cell))
              continue
            const score = row(cell) * 2 + (fodder.includes(cell) ? 3 : 0)
            if (!best || score > best.score)
              best = { card, cell, anchor, score }
          }
        }
      }
      if (best) {
        steps.push(fillerStep(best.card, best))
        rooms = [
          ...rooms,
          { id: best.cell, type: best.card, tier: 1, locked: false },
        ]
        cards = withoutCard(cards, best.card)
      }
    }

    const nextRing = ring.find((id) => !after.has(id))
    const stuck =
      nextRing &&
      !cards.some(
        (c) =>
          cardFor(roomKind(c)) === cardFor(roomKind(layout.rooms[nextRing])),
      )
        ? nextRing
        : undefined
    const waitNote = stuck
      ? `右边外链卡在 ${stuck}，等${displayName(layout.rooms[stuck])}（只有它能接上，模板格不放别的房）。`
      : ''
    status.push(
      done
        ? '建築師已经接上：可以开庙打它。打建築師那轮塌得最多，先塌中路最远的那截；打完皇家通道室按高亮放，先别进去点。'
        : '建築師没接上：本轮不打，也不往它那边接路（接路只会让中路更长、更难塌）。',
    )
    if (waitNote) status.push(waitNote)
    const shown = (ids: string[]) =>
      steps
        .filter((m) => ids.includes(m.ruleId ?? ''))
        .map((m) => `${displayName(m.card)} → ${m.cell}`)
        .join('，')
    const right = shown(['snake-layout-room'])
    const leftText = shown(['snake-left-room'])
    const filler = shown(['snake-outer-blocker'])
    const head1 = [
      right
        ? `右边外链：${right}`
        : stuck
          ? `右边外链卡在 ${stuck}，等${displayName(layout.rooms[stuck])}`
          : '',
      leftText ? `左边外链：${leftText}` : '',
      filler ? `至少摆一张：${filler}` : '',
    ]
      .filter(Boolean)
      .join('；')
    const head2 = done
      ? '建築師已接上，开庙打它（塌中路）'
      : '中路什么都不放，本轮不打建築師'
    void head
    headline = [head1, head2].filter(Boolean).join('；') + '。'
  }

  if (waitingMerge) status.push(waitingMerge)
  if (split.length)
    status.push(
      `中路还挨着 ${layout.architect}：先让中路塌掉，两边铺外链（外链里不放路徑），${layout.architect} 和周围 8 格不放东西。中路塌到不挨 ${layout.architect} 后，再按落点规则挪建築師。`,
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

const spymasterStands = '已有 3 階情報師，再放会刺杀别的房间'

const roleReason = {
  left: '接长左链',
  right: '接长右链',
  path: '补路，给后面的房留位置',
  bait: '挂在旁边当诱饵，替两条链挡塌房',
}

/**
 * The Architect stays where he is: grow both outer chains from the Foyer around him (see
 * growth.ts). The author's finished board only takes over when he already stands on its cell.
 */
export function snakeGrowthPlan(
  board: Board,
  pack: Playbook | undefined,
): SnakeTemplatePlan | undefined {
  const layout = pack?.snake?.layout
  if (!pack?.snake || !layout || !isSupportedVersion(board.version))
    return undefined
  const architect = board.rooms.find(
    ({ type }) => roomKind(type) === 'architect',
  )
  const foyer = foyerCell(board.size)
  if (
    !architect ||
    architect.id === layout.architect ||
    !board.rooms.some(({ id }) => id === foyer)
  )
    return undefined
  const { source } = pack.snake
  const blocked = blockedSnakeCards(board)
  const cards = blocked.reduce(withoutCard, board.cards)
  // A new Spymaster kills others, so a medallion for one waits while a tier 3 one stands.
  const noSpymaster = blockedSnakeCards({ ...board, cards: ['Spymaster'] })
  const usable = (kind: string) =>
    !noSpymaster.length || roomKind(kind) !== 'spymaster'
  const extras = (board.uromotiRooms ?? []).filter(Boolean)
  const grown = growthRound(
    { ...board, cards, uromotiRooms: extras.filter(usable) },
    forgeWeights,
  )
  const spies = extras.filter((kind) => !usable(kind))
  const round = {
    ...grown,
    held: [
      ...grown.held,
      ...spies.map((card) => ({ card, reason: spymasterStands })),
    ],
  }
  const { steps, kept, reasons, chains } = round
  const placed = [
    ...board.rooms,
    ...steps.map(({ card, cell }) => ({
      id: cell,
      type: card,
      tier: 1,
      locked: false,
    })),
  ]
  const settled = settleBarracks({ ...board, rooms: placed })
  /** The barracks among a step's two rooms that turns, and what it becomes. */
  const turned = (cells: string[]) =>
    cells.flatMap((cell) => {
      const from = placed.find(({ id }) => id === cell)
      const to = settled.find(({ id }) => id === cell)
      return from && to && from.type !== to.type
        ? [`${displayName(from.type)}会转成${displayName(to.type)}，仍然连着`]
        : []
    })
  const after: Board = {
    ...board,
    rooms: settled,
    edges: [
      ...board.edges,
      ...steps.flatMap(({ cell, anchor }): Board['edges'] =>
        anchor === foyer ? [] : [[anchor, cell]],
      ),
    ],
  }
  const uses = steps.filter(({ bonus }) => bonus).length
  const raises = forgeReasons(board, steps)
  return {
    steps: steps.map(({ card, cell, anchor, role, bonus }, index) => ({
      card,
      cell,
      anchor,
      reason:
        bonus && role === 'bait' && raises[index]
          ? `聖徽现在就用${raises[index]}`
          : bonus && role === 'bait'
            ? `聖徽栏要空出 ${freeMedallionSlots} 格，不然新掉的捡不了。先用掉最难接链的这个，${forgeKinds.has(roomKind(card)) ? '先放在旁边' : '挂在旁边当诱饵'}`
            : (role === 'bait' && forgeKinds.has(roomKind(card))
                ? '不当诱饵，先放在旁边，等相邻的房把鑄造師升階'
                : roleReason[role]) +
              turned([cell, anchor])
                .map((note) => `；${note}`)
                .join('') +
              raises[index],
      ruleId: bonus ? 'snake-refresh-medallion' : 'snake-growth',
      tier: 1,
      score: 0,
      gain: 0,
      changes: [],
      possible: [],
      stage: 'plan',
      evidence: 'candidate',
      source,
      timestamp: '15:10',
    })),
    kept: [...kept, ...blocked],
    reasons: [...reasons, ...blocked.map(() => spymasterStands)],
    gain: 0,
    stage: 'chains',
    fodder: fodderLeaves(board).length,
    status: [
      `建築師留在 ${architect.id}，不打他，也不打阿茲里。`,
      `本轮摆 ${steps.length} 张${uses ? `（其中聖徽 ${uses} 个）` : ''}，摆完左链 ${chains.left} 间，右链 ${chains.right} 间。`,
      `建築師四边的空格不摆。每间新房只和一间相连，避免接出闭环。`,
    ],
    notes: [...forgeStatus(after), ...vaultNotes(after)],
    infuserForges: infuserForges(after),
    problems: [],
    medallions: medallionNotes(board, after, round, pack),
  }
}

/** The round plan: grow around the Architect, else the author's layout, else the rule engine. */
export function snakePlan(
  board: Board,
  pack: Playbook | undefined,
  before: Board = board,
): HandPlan {
  if (
    pack?.id === 'road-snake' &&
    board.size === 9 &&
    isSupportedVersion(board.version)
  )
    return ringPlan(awayFromAccess(board), pack)
  const grown = snakeGrowthPlan(awayFromAccess(board), pack)
  if (grown) return grown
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
  const warnings = accessWarnings(board)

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

  const spies = board.rooms.filter(({ type }) => roomKind(type) === 'spymaster')
  const exposed = spies.filter(
    ({ id, locked }) =>
      !locked &&
      board.rooms.filter(
        (room) =>
          adjacent(room.id, id) &&
          links(roomKind(room.type), 'spymaster') &&
          // A Path that does not open towards it holds nothing.
          (cardExits(room.type)?.some(
            (exit) => exitTarget(room.id, exit) === id,
          ) ??
            true),
      ).length < 2,
  )
  if (spies.length > 1 && exposed.length)
    warnings.push(
      `有 ${spies.length} 间情報師，进神廟后会互相刺杀。${exposed.map(({ id }) => id).join('、')} 只连一边，可能被吃掉；想留住就先用瓦爾羅特聖徽保护。`,
    )

  const upgraded = fodderLeaves(board).filter(({ tier }) => tier > 1)
  if (upgraded.length)
    warnings.push(
      `消耗房 ${upgraded.map(({ id, tier }) => `${id}（${tier} 階）`).join('、')} 不是 1 階。攻略要求消耗房保持 1 階。`,
    )
  return warnings
}
