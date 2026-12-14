import type { Board, Playbook } from '../shared/model'
import {
  adjacent,
  displayName,
  roomKind,
  uniqueCardTypes,
  withoutCard,
} from '../shared/rooms'
import { isSupportedVersion } from '../shared/version'
import { foyerHops, planHand, powerCaps, tierAt, type HandPlan } from './engine'
import {
  adjacentOffsets,
  hasSingleNeighbor,
  offsetCell,
  placementIsAvailable,
  type Candidate,
} from './placements'

/**
 * Snake from the 1.0 slide deck (see strategies/research/deck-snake-1.0.md). Only its explicit,
 * checkable advice is used: fodder leaves, the four reward-to-Path rooms and the Spymaster
 * blacklist. Collapse counts and the Architect's target cell are left to the player.
 */

const notRooms = new Set(['path', 'entrance', 'architect', "atziri's chamber"])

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

/** The round plan without the blacklisted cards; those are listed as not to place. */
export function snakePlan(board: Board, pack: Playbook | undefined): HandPlan {
  const blocked = blockedSnakeCards(board)
  if (!blocked.length) return planHand(board, pack)
  const cards = blocked.reduce(withoutCard, board.cards)
  const plan = planHand({ ...board, cards }, pack)
  return { ...plan, kept: [...plan.kept, ...blocked] }
}

/**
 * Fodder leaves beside the selected Path: an empty cell whose only neighbour is that Path,
 * filled with a card that stays tier 1 there. Cards the round plan leaves unused come first.
 */
export function snake(
  board: Board,
  pack: Playbook | undefined,
  tip: string,
  spare: string[] = [],
): Candidate[] {
  const guide = pack?.snake
  if (
    !guide ||
    !isSupportedVersion(board.version) ||
    (board.snakeStage !== 'fodder' && board.snakeStage !== 'expand')
  )
    return []
  const tipRoom = board.rooms.find(({ id }) => id === tip)
  if (!tipRoom || roomKind(tipRoom.type) !== 'path') return []
  if (!foyerHops(board).has(tip)) return []
  const valid = fodderLeaves(board).filter(({ tier }) => tier === 1)
  if (valid.length >= guide.fodder.max) return []

  const blocked = new Set(blockedSnakeCards(board).map(roomKind))
  const spareKinds = new Set(spare.map(roomKind))
  const result: Candidate[] = []
  for (const card of uniqueCardTypes(board.cards)) {
    const kind = roomKind(card)
    if (notFodder.has(kind) || blocked.has(kind)) continue
    for (const offset of adjacentOffsets) {
      const candidate: Candidate = {
        anchor: tip,
        cell: offsetCell(tip, offset),
        card,
        source: guide.source,
        timestamp: guide.fodder.timestamp,
        evidence: 'candidate',
        stage: 'fodder',
        ruleId: guide.fodder.id,
        reason: guide.fodder.explanation,
        score: guide.fodder.priority + (spareKinds.has(kind) ? 5 : 0),
      }
      if (
        placementIsAvailable(board, candidate) &&
        hasSingleNeighbor(board, candidate)
      )
        result.push(candidate)
    }
  }
  return result.sort((a, b) => b.score - a.score).slice(0, 8)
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

  const leaves = fodderLeaves(board)
  const upgraded = leaves.filter(({ tier }) => tier > 1)
  if (upgraded.length)
    warnings.push(
      `消耗房 ${upgraded.map(({ id, tier }) => `${id}（${tier} 階）`).join('、')} 不是 1 階。攻略要求消耗房保持 1 階。`,
    )
  const valid = leaves.length - upgraded.length
  if (board.snakeStage === 'fodder' && valid < guide.fodder.min)
    warnings.push(
      `合链前先挂满消耗房：目前 ${valid} 间 1 階单格消耗房，攻略要 ${guide.fodder.min}~${guide.fodder.max} 间。挂满后下一轮再放合链的那张牌。`,
    )
  return warnings
}
