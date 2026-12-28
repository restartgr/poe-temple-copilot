import type { Board } from '../shared/model'
import { displayName, isCellInBounds, roomKind } from '../shared/rooms'
import { growthTiers } from './growth'
import { adjacentOffsets, offsetCell } from './placements'

/** Reward rooms the game puts on the board. A Treasure Vault is an ordinary room card. */
const rewardKinds =
  /^(currency|lineage gems|augments|tablets|uniques) vault$|^royal access chamber$/

/**
 * How to clear each reward room in the way. PoE2DB: "Restricted Rooms that are accessible will
 * always destabilise upon exiting the Temple", and killing Atziri or the Architect "causes
 * greater Destabilisation". In the player's log both reward rooms that got a linked neighbour
 * were gone after that round; the others stood for 27 rounds and more.
 */
export function vaultNotes(board: Board): string[] {
  const linked = growthTiers(board)
  const taken = new Set(board.rooms.map(({ id }) => id))
  return board.rooms.flatMap(({ id, type }) => {
    if (!rewardKinds.test(roomKind(type))) return []
    const near = adjacentOffsets
      .map((delta) => offsetCell(id, delta))
      .filter((cell) => isCellInBounds(cell, board.size))
    const name = `${id} ${displayName(type)}`
    const queen =
      roomKind(type) === 'royal access chamber'
        ? '它通向女王，打倒女王会多塌很多房。'
        : ''
    const door = near.find((cell) => linked.has(cell))
    if (door)
      return [`${name}已接上 ${door}，这轮打完就会消失，空出格子。${queen}`]
    const free = near.filter((cell) => !taken.has(cell))
    return free.length
      ? [
          `${name}不用绕：把连着門廳的房间接到 ${free.join('、')}${free.length > 1 ? ' 任一格' : ''}，打完一次就会消失。${queen}`,
        ]
      : []
  })
}
