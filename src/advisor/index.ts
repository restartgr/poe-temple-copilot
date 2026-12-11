import type {
  Board,
  MatchPattern,
  PatternRoom,
  Playbook,
  Room,
  RecordedPlacement,
  Snapshot,
} from '../shared/model'
import { roomKind } from '../shared/rooms'
import { isSupportedVersion, normalizeVersion } from '../shared/version'
import { offsetCell, placementIsAvailable } from './placements'

export type Recommendation = { text: string; placement?: RecordedPlacement }

function canonical(board: Snapshot): string {
  return JSON.stringify({
    rooms: [...board.rooms]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(({ id, type, tier, locked }) => [id, roomKind(type), tier, locked]),
    edges: board.edges.map((edge) => [...edge].sort().join(':')).sort(),
    cards: board.cards.map(roomKind).filter(Boolean).sort(),
    badges: board.badges,
    size: board.size,
  })
}

function matchesRoom(room: Room, condition: Omit<PatternRoom, 'id'>): boolean {
  return (
    (condition.type === undefined ||
      roomKind(room.type) === roomKind(condition.type)) &&
    (condition.tier === undefined || room.tier === condition.tier) &&
    (condition.locked === undefined || room.locked === condition.locked)
  )
}

function matchingAnchors(board: Board, pattern: MatchPattern): Room[] {
  if (pattern.size !== undefined && board.size !== pattern.size) return []
  if (pattern.badges !== undefined && board.badges !== pattern.badges) return []
  const available = board.cards.map(roomKind)
  for (const required of pattern.cards ?? []) {
    const index = available.indexOf(roomKind(required))
    if (index < 0) return []
    available.splice(index, 1)
  }

  return board.rooms.filter((anchor) => {
    if (!matchesRoom(anchor, pattern.anchor)) return false
    const absolute = (offset: string) => offsetCell(anchor.id, offset)
    return (
      (pattern.rooms ?? []).every(({ id, ...condition }) =>
        board.rooms.some(
          (room) => room.id === absolute(id) && matchesRoom(room, condition),
        ),
      ) &&
      (pattern.edges ?? []).every(([a, b]) =>
        board.edges.some(
          (edge) => edge.includes(absolute(a)) && edge.includes(absolute(b)),
        ),
      )
    )
  })
}

export function advise(
  board: Board,
  packs: Playbook[],
  canPlace = true,
): Recommendation[] {
  const pack = packs.find(({ id }) => id === board.strategy)
  if (
    !canPlace ||
    !pack ||
    !isSupportedVersion(board.version, pack.supportedVersions)
  )
    return []

  const result: Recommendation[] = []
  for (const rule of pack.rules) {
    if (
      !rule.enabled ||
      rule.evidence !== 'verified' ||
      !rule.source.trim() ||
      !rule.timestamp.trim() ||
      normalizeVersion(rule.version) !== normalizeVersion(board.version)
    )
      continue
    const text = `${rule.advice} [${pack.version} / ${rule.id} / ${rule.source} @ ${rule.timestamp}]`
    if (!('mode' in rule.match)) {
      if (canonical(rule.match) === canonical(board)) result.push({ text })
      continue
    }
    if (!rule.placement) continue
    const { card, offset } = rule.placement
    for (const anchor of matchingAnchors(board, rule.match)) {
      const placement: RecordedPlacement = {
        cell: offsetCell(anchor.id, offset),
        card,
        anchor: anchor.id,
        evidence: rule.evidence,
        source: rule.source,
        timestamp: rule.timestamp,
        ruleId: rule.id,
        stage: 'extend',
      }
      if (placementIsAvailable(board, placement))
        result.push({ text, placement })
    }
  }
  return result
}
