import type { Board, Playbook, QueenProgress } from '../shared/model'
import { isCellInBounds, roomKind } from '../shared/rooms'
import {
  includesVersion,
  isSupportedVersion,
  normalizeVersion,
} from '../shared/version'
import {
  adjacentOffsets,
  offsetCell,
  placementIsAvailable,
  type Candidate,
} from './placements'

export const queenEntrance = '8,4'
export const queenGate = '0,4'
const accessKind = 'royal access chamber'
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
  if (
    !guide ||
    !isSupportedVersion(board.version, pack.candidateVersions) ||
    !includesVersion(board.version, pack.candidateVersions)
  ) {
    return status(
      `女王短线没有为 ${normalizeVersion(board.version) || '未填写的版本'} 声明候选。已声明：${pack?.candidateVersions?.join('、') || '无'}。`,
    )
  }
  if (board.size !== 9) return status('女王短线需要实机的 9×9 棋盘。')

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
          '仅比较你从建筑师控制台录入的高亮格。靠近女王且便于接入已连路线的格优先。',
      }))
      .filter((item) => placementIsAvailable(board, item))
      .sort((a, b) => b.score - a.score || a.cell.localeCompare(b.cell))
      .slice(0, 6)
    return status(
      candidates.length
        ? '摆好皇家通道室后，按实机补记它的连边。'
        : '选中游戏里的皇家通道室牌，再在 Copilot 录入控制台高亮的可放格。',
      { candidates },
    )
  }

  type RouteStage = 'architect' | 'access' | 'atziri'
  let stage: RouteStage
  let goals: string[]
  if (progress.goal === 'architect') {
    if (!architect) return status('先按当前实机地图标记建筑师房。')
    if (connected.has(architect.id)) {
      return status(
        access.length
          ? '建筑师已连通，棋盘也已有皇家通道室。准备打女王时切换本轮目标。'
          : '建筑师已连通。击败后，若控制台给了皇家通道室，在手牌录入或按「控制台给了皇家通道室」。',
      )
    }
    stage = 'architect'
    goals = neighbors(architect.id)
  } else {
    if (!access.length)
      return status('棋盘没有皇家通道室。先走建筑师轮取得通道室。')
    const reachableAccess = access.find(({ id }) => connected.has(id))
    if (!reachableAccess) {
      stage = 'access'
      goals = access.flatMap(({ id }) => neighbors(id))
    } else if (!connected.has(queenGate)) {
      stage = 'atziri'
      goals = [queenGate]
    } else if (!progress.queenLinked) {
      return status(
        '已走到女王边内格 0,4。请按实机确认这格是否真的接到女王房。',
      )
    } else if (progress.accessDone !== reachableAccess.id) {
      return status('皇家通道室和女王房都已接通。先在游戏内完成皇家通道室。', {
        canConfirmAccess: reachableAccess.id,
      })
    } else {
      return status(
        '皇家通道室已完成。请在游戏内确认女王门已开启；击败后把女王徽章带到宝库入口。',
      )
    }
  }

  if (!options.canPlace)
    return status('本轮已记录摆放完成。结算坍塌后再按新牌面修路。')
  const target = {
    architect: '建筑师',
    access: '皇家通道室',
    atziri: '女王边内格 0,4',
  }[stage]
  const occupied = new Set(board.rooms.map(({ id }) => id))
  if (!connected.size && occupied.has(queenEntrance)) {
    return status('入口边内格 8,4 已有房。请确认实机有没有连上左下入口。')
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
      `${checkLink}本轮没有可录入为 Path（路徑／通路）的牌。先留出通往${target}的路。`,
    )
  const distances = distancesTo(board, goals)
  const front = connected.size
    ? [...connected].flatMap((anchor) =>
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
          score: -remaining,
          reason: `朝${target}走，按空格估算这步之后还差 ${remaining} 格。放牌前核对游戏的高亮与开口。`,
        },
      ]
    })
    .sort((a, b) => b.score - a.score || a.cell.localeCompare(b.cell))
    .slice(0, 6)
  return status(
    candidates.length
      ? `${checkLink}下一步朝${target}补路。只沿已记录的连边计算，再用游戏高亮核对候选。`
      : `${checkLink}没有通往${target}的可用空格。先核对断边、保留格或路径开口。`,
    { candidates },
  )
}
