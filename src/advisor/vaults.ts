import type { Board } from '../shared/model'
import { displayName, isCellInBounds, roomKind } from '../shared/rooms'
import { growthTiers } from './growth'
import { adjacentOffsets, offsetCell } from './placements'

/** Reward rooms the game puts on the board. A Treasure Vault is an ordinary room card. */
const rewardKinds = /^(currency|lineage gems|augments|tablets|uniques) vault$/
const accessKind = 'royal access chamber'

const around = (board: Board, id: string) =>
  adjacentOffsets
    .map((delta) => offsetCell(id, delta))
    .filter((cell) => isCellInBounds(cell, board.size))

/**
 * The board with every cell beside a Royal Access Chamber reserved. The player reports that
 * linking one makes far more rooms fall, without fighting the Queen (2026-12-29). Their log has
 * one such round, 16 rooms lost, and 4 to 7 in the four rounds when it stood unlinked.
 */
export function awayFromAccess(board: Board): Board {
  const cells = board.rooms
    .filter(({ type }) => roomKind(type) === accessKind)
    .flatMap(({ id }) => around(board, id))
  return cells.length
    ? {
        ...board,
        reservedCells: [...new Set([...(board.reservedCells ?? []), ...cells])],
      }
    : board
}

/** Says that a Royal Access Chamber is linked, so the next run may cost many rooms. */
export function accessWarnings(board: Board): string[] {
  const linked = growthTiers(board)
  return board.rooms.flatMap(({ id, type }) => {
    if (roomKind(type) !== accessKind) return []
    const door = around(board, id).find((cell) => linked.has(cell))
    return door
      ? [
          `${door} 接上了 ${id} ${displayName(type)}，这样开神廟会多塌很多房（你的日志里有一次塌了 16 间）。`,
        ]
      : []
  })
}

/**
 * How to clear each reward vault in the way, and what to keep away from. PoE2DB: "Restricted
 * Rooms that are accessible will always destabilise upon exiting the Temple". In the player's log
 * the one vault that got a linked neighbour was gone after that round, which lost 4 rooms, no more
 * than usual; the others stood for 27 rounds and more.
 */
export function vaultNotes(board: Board): string[] {
  const linked = growthTiers(board)
  const taken = new Set(board.rooms.map(({ id }) => id))
  return board.rooms.flatMap(({ id, type }) => {
    const kind = roomKind(type)
    if (kind !== accessKind && !rewardKinds.test(kind)) return []
    const near = around(board, id)
    const name = `${id} ${displayName(type)}`
    const door = near.find((cell) => linked.has(cell))
    const free = near.filter((cell) => !taken.has(cell))
    if (kind === accessKind)
      return door || !free.length
        ? []
        : [`${name}别去接：${free.join('、')} 空着，接上会多塌很多房。`]
    if (door) return [`${name}已接上 ${door}，这轮打完就会消失，空出格子。`]
    return free.length
      ? [
          `${name}不用绕：把连着門廳的房间接到 ${free.join('、')}${free.length > 1 ? ' 任一格' : ''}，打完一次就会消失。`,
        ]
      : []
  })
}
