import type { Board, Playbook, Room } from '../shared/model'
import { isCellInBounds, uniqueCardTypes, roomKind } from '../shared/rooms'
import { includesVersion, isSupportedVersion } from '../shared/version'
import {
  adjacentOffsets,
  hasSingleNeighbor,
  offsetCell,
  placementIsAvailable,
  type Candidate,
} from './placements'

export function hydra(
  board: Board,
  packs: Playbook[],
  canPlace = true,
): Candidate[] {
  const pack = packs.find(({ id }) => id === board.strategy)
  const guide = pack?.hydra
  if (
    !canPlace ||
    board.strategy !== 'smithy-hydra' ||
    !guide ||
    !isSupportedVersion(board.version, pack.candidateVersions) ||
    !includesVersion(board.version, pack.candidateVersions)
  )
    return []

  const rooms = new Map(
    board.rooms
      .filter(({ id }) => isCellInBounds(id, board.size))
      .map((room) => [room.id, room]),
  )
  const cards = new Map(
    uniqueCardTypes(board.cards).map((card) => [roomKind(card), card]),
  )
  const chain = guide.chain.map(roomKind)
  const neighbors = (id: string) =>
    board.edges
      .filter((edge) => edge.includes(id))
      .map(([a, b]) => rooms.get(a === id ? b : a))
      .filter((room): room is Room => room !== undefined)

  const candidates: Candidate[] = []
  for (const anchor of rooms.values()) {
    if (neighbors(anchor.id).length > 1) continue
    // Read the unbranched production chain from its open end back toward its base.
    const tail = [roomKind(anchor.type)]
    const visited = new Set([anchor.id])
    let current = anchor
    while (tail.length < chain.length) {
      const previous = neighbors(current.id).filter(
        ({ id }) => !visited.has(id),
      )
      if (previous.length !== 1 || !chain.includes(roomKind(previous[0].type)))
        break
      current = previous[0]
      visited.add(current.id)
      tail.unshift(roomKind(current.type))
    }
    if (
      tail.length >= chain.length ||
      !tail.every((kind, index) => kind === chain[index])
    )
      continue
    const card = cards.get(chain[tail.length])
    if (!card) continue
    for (const direction of adjacentOffsets) {
      const cell = offsetCell(anchor.id, direction)
      if (!placementIsAvailable(board, { anchor: anchor.id, card, cell }))
        continue
      if (!hasSingleNeighbor(board, { cell, anchor: anchor.id, card })) continue
      candidates.push({
        anchor: anchor.id,
        card,
        cell,
        score: tail.length,
        reason: `Hydra 第 ${tail.length + 1}/${chain.length} 步。请以游戏内的可放置高亮为准。`,
        evidence: 'candidate',
        source: guide.source,
        timestamp: guide.timestamp,
        ruleId: `hydra-chain-${tail.length + 1}`,
        stage: 'extend',
      })
    }
  }
  return candidates
    .sort((a, b) => b.score - a.score || a.cell.localeCompare(b.cell))
    .slice(0, 8)
}
