import type { Board, Playbook, Round } from '../shared/model'
import { roomKind, uniqueCardTypes } from '../shared/rooms'
import {
  includesVersion,
  isSupportedVersion,
  normalizeVersion,
} from '../shared/version'
import {
  adjacentOffsets,
  hasSingleNeighbor,
  offsetCell,
  placementIsAvailable,
  type Candidate,
} from './placements'

export function snake(
  board: Board,
  pack: Playbook | undefined,
  tip: string,
  lastRound?: Round,
): Candidate[] {
  const guide = pack?.snake
  if (
    !guide ||
    !isSupportedVersion(board.version, pack.candidateVersions) ||
    !includesVersion(board.version, pack.candidateVersions)
  )
    return []

  const result: Candidate[] = []
  const outer = board.snakeStage === 'outer'
  const [row, col] = tip.split(',').map(Number)
  const tipRoom = board.rooms.find(({ id }) => id === tip)
  const rings = guide.outer.rings ?? 1
  const inOuterRings = (r: number, c: number) =>
    Math.min(r, c, board.size - 1 - r, board.size - 1 - c) < rings
  const steps = [
    {
      id: guide.outer.id,
      source: guide.source,
      timestamp: guide.outer.timestamp,
      explanation: guide.outer.explanation,
      card: guide.outer.card,
      anchors: guide.outer.anchors,
    },
    ...(guide.outer.alternates ?? []),
  ]
  if (
    outer &&
    tipRoom &&
    inOuterRings(row, col) &&
    board.edges.filter((edge) => edge.includes(tip)).length === 1
  ) {
    for (const step of steps) {
      if (
        !step.anchors.some((kind) => roomKind(kind) === roomKind(tipRoom.type))
      )
        continue
      for (const offset of adjacentOffsets) {
        const cell = offsetCell(tip, offset)
        const [r, c] = cell.split(',').map(Number)
        if (!inOuterRings(r, c)) continue
        result.push({
          anchor: tip,
          cell,
          card: step.card,
          source: step.source,
          timestamp: step.timestamp,
          evidence: 'candidate',
          stage: 'outer',
          ruleId: step.id,
          reason: step.explanation,
          score: guide.outer.priority,
        })
      }
    }
  }

  if (
    lastRound?.afterPlacement &&
    lastRound.afterCollapse &&
    lastRound.gameVersion === normalizeVersion(board.version) &&
    lastRound.afterCollapse.strategy === board.strategy &&
    lastRound.afterPlacement.strategy === board.strategy &&
    lastRound.afterCollapse.size === board.size &&
    lastRound.afterPlacement.size === board.size
  ) {
    const { afterPlacement, afterCollapse, roomRemovals } = lastRound
    for (const { room, kind } of roomRemovals) {
      if (
        kind !== 'collapse' ||
        afterCollapse.rooms.some(({ id }) => id === room.id)
      )
        continue
      const former = afterPlacement.rooms.find(({ id }) => id === room.id)
      if (!former || roomKind(former.type) !== roomKind(room.type)) continue
      if (
        [
          'architect',
          'entrance',
          "atziri's chamber",
          'royal access chamber',
        ].includes(roomKind(former.type))
      )
        continue
      const edges = afterPlacement.edges.filter((edge) =>
        edge.includes(room.id),
      )
      if (edges.length !== 1) continue
      const anchor = edges[0].find((id) => id !== room.id)!
      const pastAnchor = afterPlacement.rooms.find(({ id }) => id === anchor)
      const survivingAnchor = afterCollapse.rooms.find(
        ({ id }) => id === anchor,
      )
      const currentAnchor = board.rooms.find(({ id }) => id === anchor)
      if (
        !pastAnchor ||
        !survivingAnchor ||
        !currentAnchor ||
        roomKind(survivingAnchor.type) !== roomKind(pastAnchor.type) ||
        roomKind(currentAnchor.type) !== roomKind(pastAnchor.type)
      )
        continue
      result.push({
        anchor,
        cell: room.id,
        card: former.type,
        source: guide.source,
        timestamp: guide.repair.timestamp,
        evidence: 'candidate',
        stage: 'repair',
        ruleId: guide.repair.id,
        reason: guide.repair.explanation,
        score: guide.repair.priority,
      })
    }
  }

  const cards = new Map(
    uniqueCardTypes(board.cards).map((card) => [roomKind(card), card]),
  )
  const unique = new Map<string, Candidate>()
  for (const item of result.sort((a, b) => b.score - a.score)) {
    const card = cards.get(roomKind(item.card))
    const key = `${item.cell}:${item.anchor}:${roomKind(item.card)}`
    if (
      !card ||
      unique.has(key) ||
      !placementIsAvailable(board, item) ||
      !hasSingleNeighbor(board, item)
    )
      continue
    unique.set(key, { ...item, card })
  }
  return [...unique.values()].slice(0, 8)
}
