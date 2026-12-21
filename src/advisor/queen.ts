import type { Board, Playbook, QueenProgress } from '../shared/model'
import { isCellInBounds, roomKind } from '../shared/rooms'
import { isSupportedVersion, normalizeVersion } from '../shared/version'
import {
  adjacentOffsets,
  offsetCell,
  placementIsAvailable,
  type Candidate,
} from './placements'

export const queenEntrance = '8,4'
export const queenGate = '0,4'
const accessKind = 'royal access chamber'

/**
 * Short-route heuristics from ex3ma1's knowledge audit (STRAT-BR-*, level C: community guides,
 * not game rules) and the 0.5.0 rule that accessible restricted rooms always destabilise on
 * leaving (PROG-4, official). Level C may only order candidates or warn, never add value.
 */
export const queenHeuristics = {
  audit:
    'https://github.com/ex3ma1/atziri-temple-assistant/blob/a111269/docs/knowledge-audit.md',
  destabilise: 'https://www.pathofexile.com/forum/view-thread/3931686',
} as const
/** The Foyer and Atziri's Chamber sit on this column (STRAT-BR-1: the central road). */
const centralColumn = Number(queenEntrance.split(',')[1])
/** STRAT-BR-4: these strengthen monsters and should stay off the main road. */
const offRoad = new Set([
  'commander',
  'garrison',
  'legion barracks',
  'transcendent barracks',
])
const accessRule =
  '皇家通道室只在神廟区域等级达到 75、且棋盘上还没有它时才会由希波卡多的控制台给出（CARD-6）。'
const neighbors = (id: string) =>
  adjacentOffsets.map((offset) => offsetCell(id, offset))

export function queenProgress(board: Board): QueenProgress {
  return board.queen ?? { goal: 'architect' }
}

function connectedRooms(board: Board): Set<string> {
  if (
    !queenProgress(board).foyerLinked ||
    !board.rooms.some(({ id }) => id === queenEntrance)
  )
    return new Set()
  const connected = new Set([queenEntrance])
  for (const cell of connected) {
    for (const [a, b] of board.edges) {
      if (a === cell) connected.add(b)
      if (b === cell) connected.add(a)
    }
  }
  return connected
}

function distancesTo(board: Board, targets: string[]) {
  const blocked = new Set([
    ...board.rooms.map(({ id }) => id),
    ...(board.reservedCells ?? []),
  ])
  const distances = new Map<string, number>()
  for (const id of targets) {
    if (isCellInBounds(id, board.size) && !blocked.has(id)) distances.set(id, 0)
  }
  for (const [id, distance] of distances) {
    for (const next of neighbors(id)) {
      if (
        isCellInBounds(next, board.size) &&
        !blocked.has(next) &&
        !distances.has(next)
      ) {
        distances.set(next, distance + 1)
      }
    }
  }
  return distances
}

/** STRAT-BR-2/4 notes for the room cards in hand; the short route itself only places Paths. */
function roomNotes(board: Board): string {
  const kinds = board.cards.map(roomKind).filter((kind) => kind !== 'path')
  if (!kinds.length) return ''
  const strong = kinds.some((kind) => offRoad.has(kind))
  return (
    '手上的房间牌放在主路两侧、只接一条路，不要形成闭环（社区经验，C 级）。' +
    (strong
      ? '指揮官、衛兵类房间会强化怪物，不要放在主路上（社区经验，C 级）。'
      : '')
  )
}

export type QueenPlan = {
  message: string
  candidates: Candidate[]
  canConfirmAccess?: string
  connected: Set<string>
}

export function queenRoute(
  board: Board,
  pack: Playbook | undefined,
  options: { canPlace: boolean; accessCells: string[] },
): QueenPlan {
  const connected = connectedRooms(board)
  const progress = queenProgress(board)
  const guide = pack?.queen
  const status = (message: string, extra?: Partial<QueenPlan>): QueenPlan => ({
    message,
    candidates: [],
    connected,
    ...extra,
  })
  if (!guide || !isSupportedVersion(board.version)) {
    return status(
      `阿茲里短线只适用于 0.5 及以后的版本，当前记录为 ${normalizeVersion(board.version) || '未填写'}。`,
    )
  }
  if (board.size !== 9) return status('阿茲里短线需要实机的 9×9 棋盘。')

  const access = board.rooms.filter(({ type }) => roomKind(type) === accessKind)
  const accessCard = board.cards.find((card) => roomKind(card) === accessKind)
  const architect = board.rooms.find(
    ({ type }) => roomKind(type) === 'architect',
  )
  if (!access.length && accessCard) {
    const distances = distancesTo(board, [queenGate, ...neighbors(queenGate)])
    const candidates = options.accessCells
      .map((cell): Candidate => ({
        cell,
        card: accessCard,
        anchor: 'unlinked',
        evidence: 'candidate',
        ruleId: 'queen-place-access',
        stage: 'access',
        source: guide.source,
        timestamp: guide.chapters.access,
        score:
          (neighbors(cell).some((id) => connected.has(id)) ? 1000 : 0) -
          (distances.get(cell) ?? 100),
        reason:
          '仅比较你从希波卡多的控制台录入的高亮格。靠近阿茲里的密室且便于接入已连路线的格优先。',
      }))
      .filter((item) => placementIsAvailable(board, item))
      .sort((a, b) => b.score - a.score || a.cell.localeCompare(b.cell))
      .slice(0, 6)
    return status(
      candidates.length
        ? '摆好皇家通道室后，按实机补记它的连边。'
        : '在希波卡多的控制台选中皇家通道室，再在 Copilot 录入游戏高亮的可放格。',
      { candidates },
    )
  }

  type RouteStage = 'architect' | 'access' | 'atziri'
  const notes: string[] = []
  let stage: RouteStage
  let goals: string[]
  if (progress.goal === 'architect') {
    if (!architect) return status('先按当前实机地图标记建築師之室。')
    if (connected.has(architect.id)) {
      return status(
        access.length
          ? '建築師之室已连通，棋盘也已有皇家通道室。准备挑战阿茲里时切换本轮目标。已有皇家通道室时再击败建築師，会多一次 Boss 后的不穩定（社区说法，C 级，PROG-7）。'
          : `建築師之室已连通。击败建築師后，若希波卡多的控制台给了皇家通道室，在房间牌录入或按「控制台给了皇家通道室」。${accessRule}`,
      )
    }
    stage = 'architect'
    goals = neighbors(architect.id)
    if (access.length)
      notes.push(
        '已有皇家通道室时再击败建築師，会多一次 Boss 后的不穩定（社区说法，C 级，PROG-7）。',
      )
  } else {
    if (!access.length)
      return status(
        '棋盘没有皇家通道室。先走建築師轮，用希波卡多的控制台放置皇家通道室。',
      )
    const reachableAccess = access.find(({ id }) => connected.has(id))
    if (!reachableAccess) {
      stage = 'access'
      goals = access.flatMap(({ id }) => neighbors(id))
      notes.push(
        '皇家通道室接通后，离开神廟时它一定会不穩定（0.5.0 官方规则，PROG-4）。接通、完成它和挑战阿茲里放在同一轮。',
      )
    } else if (!connected.has(queenGate)) {
      stage = 'atziri'
      goals = [queenGate]
    } else if (!progress.queenLinked) {
      return status(
        '已走到阿茲里的密室边内格 0,4。请按实机确认这格是否真的接到阿茲里的密室。',
      )
    } else if (progress.accessDone !== reachableAccess.id) {
      return status(
        '皇家通道室和阿茲里的密室都已接通。先在游戏内与皇家通道室互动，通往阿茲里竞技场的门才会解锁。',
        {
          canConfirmAccess: reachableAccess.id,
        },
      )
    } else {
      return status(
        '皇家通道室已完成。请在游戏内确认通往阿茲里的门已开启；击败阿茲里后，把阿茲里的聖徽带到检查点的阿茲里的密室入口，解锁阿茲里的寶庫。',
      )
    }
  }

  if (!options.canPlace)
    return status('本轮已记录摆放完成。记录房间不穩定后再按新牌面修路。')
  const target = {
    architect: '建築師之室',
    access: '皇家通道室',
    atziri: '阿茲里的密室边内格 0,4',
  }[stage]
  const occupied = new Set(board.rooms.map(({ id }) => id))
  if (!connected.size && occupied.has(queenEntrance)) {
    return status('入口边内格 8,4 已有房。请确认实机有没有连上左下的入口。')
  }
  if (stage === 'atziri' && occupied.has(queenGate)) {
    return status(
      `${target}或其邻格已有房。请先核对实际连边；相邻格不会自动算已连通。`,
    )
  }
  const hasMissingLink = goals.some((id) => connected.has(id))
  const checkLink = hasMissingLink
    ? `实机若已连上${target}，请先补记连边。`
    : ''
  const pathCard = board.cards.find((card) => roomKind(card) === 'path')
  if (!pathCard)
    return status(
      `${checkLink}本轮没有路徑（Path）房间牌。先留出通往${target}的路。`,
    )
  const distances = distancesTo(board, goals)
  const unlinkedAccess = new Set(
    access.filter(({ id }) => !connected.has(id)).map(({ id }) => id),
  )
  const kinds = new Map(board.rooms.map((r) => [r.id, roomKind(r.type)]))
  const front = connected.size
    ? [...connected]
        // A new Path only attaches to a Path (or the Foyer), never off a room.
        .filter((anchor) => kinds.get(anchor) === 'path')
        .flatMap((anchor) =>
          neighbors(anchor).map((cell) => ({ cell, anchor })),
        )
    : [{ cell: queenEntrance, anchor: 'foyer' }]
  const candidates = front
    .flatMap(({ cell, anchor }): Candidate[] => {
      const remaining = distances.get(cell)
      if (
        remaining === undefined ||
        !placementIsAvailable(board, { cell, anchor, card: pathCard })
      )
        return []
      // A Path links to every neighbour (CONN-1), so touching two linked cells closes a loop.
      const loop =
        neighbors(cell).filter((id) => connected.has(id) || id === anchor)
          .length >= 2
      const central = Number(cell.split(',')[1]) === centralColumn
      // PROG-4: outside the Atziri run, do not link the Royal Access Chamber early.
      const early =
        stage === 'architect' &&
        neighbors(cell).some((id) => unlinkedAccess.has(id))
      const warnings = [
        early
          ? '会提前接通皇家通道室。0.5.0 起可通行的限制房间离开神廟时一定不穩定，留到打阿茲里那轮再接（PROG-4）。'
          : '',
        loop
          ? '会形成闭环，主路两侧的房间就不再是单连接的缓冲房；社区攻略建议避免（C 级，STRAT-BR-2）。'
          : '',
        central
          ? '在中轴上，与入口、阿茲里的密室同一列（社区常见走法，C 级，STRAT-BR-1）。'
          : '',
      ].filter(Boolean)
      return [
        {
          cell,
          anchor,
          card: pathCard,
          evidence: 'candidate',
          stage,
          ruleId: `queen-path-${stage}`,
          source: guide.source,
          timestamp: guide.chapters[stage],
          // Distance to the goal leads. The heuristics only order equal-distance cells and
          // push an early Royal Access link to the back.
          score:
            -remaining * 10 -
            (loop ? 5 : 0) +
            (central ? 1 : 0) -
            (early ? 1000 : 0),
          reason: `朝${target}走，按空格估算这步之后还差 ${remaining} 格。放牌前核对游戏的高亮与开口。${warnings.join('')}`,
        },
      ]
    })
    .sort((a, b) => b.score - a.score || a.cell.localeCompare(b.cell))
    .slice(0, 6)
  return status(
    (candidates.length
      ? `${checkLink}下一步朝${target}补路。只沿已记录的连边计算，再用游戏高亮核对候选。`
      : `${checkLink}没有通往${target}的可用空格。先核对断边、保留格或路径开口。`) +
      notes.join('') +
      roomNotes(board),
    { candidates },
  )
}
