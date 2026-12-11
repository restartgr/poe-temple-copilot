import type { Board, Placement, RecordedPlacement } from '../shared/model'
import { adjacent, isCellInBounds, roomKind } from '../shared/rooms'

export function offsetCell(anchor: string, offset: string): string {
  const [row, col] = anchor.split(',').map(Number)
  const [rowOffset, colOffset] = offset.split(',').map(Number)
  return `${row + rowOffset},${col + colOffset}`
}

export function placementIsAvailable(
  board: Board,
  { cell, card, anchor }: Placement,
): boolean {
  return (
    isCellInBounds(cell, board.size) &&
    isCellInBounds(anchor, board.size) &&
    adjacent(cell, anchor) &&
    !board.reservedCells?.includes(cell) &&
    board.rooms.some(({ id }) => id === anchor) &&
    !board.rooms.some(({ id }) => id === cell) &&
    board.cards.some((value) => roomKind(value) === roomKind(card))
  )
}

export const adjacentOffsets = ['-1,0', '0,-1', '0,1', '1,0']
export type Candidate = RecordedPlacement & { reason: string; score: number }

export function hasSingleNeighbor(
  board: Board,
  { cell, anchor }: Placement,
): boolean {
  return !board.rooms.some(
    (room) => room.id !== anchor && adjacent(cell, room.id),
  )
}
