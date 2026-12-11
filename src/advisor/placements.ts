import type { Board, Placement, RecordedPlacement } from '../shared/model'
import {
  adjacent,
  displayName,
  isCellInBounds,
  roomKind,
} from '../shared/rooms'

export function foyerCell(size: number): string {
  return `${size - 1},${Math.floor(size / 2)}`
}

export function offsetCell(anchor: string, offset: string): string {
  const [row, col] = anchor.split(',').map(Number)
  const [rowOffset, colOffset] = offset.split(',').map(Number)
  return `${row + rowOffset},${col + colOffset}`
}

export function placementIsAvailable(
  board: Board,
  { cell, card, anchor }: Placement,
): boolean {
  const kind = roomKind(card)
  const special = board.strategy === 'queen-rush' && board.size === 9
  const anchored =
    anchor === 'foyer'
      ? cell === foyerCell(board.size) && (!special || kind === 'path')
      : anchor === 'unlinked'
        ? special && kind === 'royal access chamber'
        : isCellInBounds(anchor, board.size) &&
          adjacent(cell, anchor) &&
          board.rooms.some(({ id }) => id === anchor)
  return (
    anchored &&
    isCellInBounds(cell, board.size) &&
    !board.reservedCells?.includes(cell) &&
    !board.rooms.some(({ id }) => id === cell) &&
    board.cards.some((value) => roomKind(value) === kind)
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

export function placementLabel({ cell, card, anchor }: Placement): string {
  const connection =
    anchor === 'unlinked'
      ? '摆放后核对连线'
      : `接 ${anchor === 'foyer' ? '門廳' : anchor}`
  return `${displayName(card)} → ${cell}（${connection}）`
}
