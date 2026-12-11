import type {
  Board,
  MatchPattern,
  PatternRoom,
  Playbook,
  Room,
  Snapshot,
} from '../shared/model'
import { roomKind } from '../shared/rooms'
import { isSupportedVersion, normalizeVersion } from '../shared/version'

function canonical(board: Snapshot): string {
  return JSON.stringify({
    rooms: [...board.rooms]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(({ id, type, tier, locked }) => [id, roomKind(type), tier, locked]),
    edges: board.edges.map((edge) => [...edge].sort().join(':')).sort(),
    cards: [...new Set(board.cards.map(roomKind).filter(Boolean))].sort(),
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

function matchesPattern(board: Board, pattern: MatchPattern): boolean {
  if (pattern.size !== undefined && board.size !== pattern.size) return false
  if (pattern.badges !== undefined && board.badges !== pattern.badges)
    return false
  const cards = new Set(board.cards.map(roomKind))
  if (pattern.cards?.some((card) => !cards.has(roomKind(card)))) return false

  return board.rooms.some((anchor) => {
    if (!matchesRoom(anchor, pattern.anchor)) return false
    const [row, col] = anchor.id.split(',').map(Number)
    const absolute = (offset: string) => {
      const [relativeRow, relativeCol] = offset.split(',').map(Number)
      return `${row + relativeRow},${col + relativeCol}`
    }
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

export function advise(board: Board, packs: Playbook[]): string[] {
  const pack = packs.find((item) => item.id === board.strategy)
  if (!pack || !isSupportedVersion(board.version, pack.supportedVersions))
    return []

  return pack.rules
    .filter(
      (rule) =>
        rule.enabled &&
        rule.evidence === 'verified' &&
        rule.source.trim() &&
        rule.timestamp.trim() &&
        normalizeVersion(rule.version) === normalizeVersion(board.version) &&
        ('mode' in rule.match
          ? matchesPattern(board, rule.match)
          : canonical(rule.match) === canonical(board)),
    )
    .map(
      (rule) =>
        `${rule.advice} [${pack.version} / ${rule.id} / ${rule.source} @ ${rule.timestamp}]`,
    )
}
