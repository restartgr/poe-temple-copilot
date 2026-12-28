import { expect, it } from 'vitest'
import { templeBonuses } from '../src/advisor/bonuses'
import { initial, type Board, type Room } from '../src/shared/model'

const room = (id: string, type: string, more: Partial<Room> = {}): Room => ({
  id,
  type,
  tier: 1,
  locked: false,
  ...more,
})
const make = (rooms: Room[], edges: Board['edges'] = []): Board => ({
  ...initial.board,
  rooms,
  edges,
})

it('counts the temple talents as all taken', () => {
  const board = make([room('8,4', 'Path ↗↘↙↖'), room('8,3', 'Commander')])
  const { talents, totals } = templeBonuses({
    ...board,
    rooms: [...board.rooms, room('8,2', 'Garrison'), room('8,1', 'Commander')],
  })
  expect(talents).toBe(13)
  // Garrison raised to tier 2 by its Commanders: 12% × 1.13.
  expect(totals.packs).toEqual([14, 14])
})

// The same three rooms in sulozor's planner: rare chests 18%, rare modifiers 43%, Thaumaturge 8%,
// Power Relays 10%, Xipocado's Machinations 4%, Efficient Arteries on no room.
it('agrees with a planner players use on three rooms', () => {
  const result = templeBonuses(
    make([
      room('8,4', 'Path ↗↘↙↖'),
      room('7,4', 'Corruption Chamber'),
      room('6,4', 'Thaumaturge'),
      room('7,5', 'Sacrificial Chamber'),
    ]),
  )
  expect(result.totals.rareChests).toEqual([18, 18])
  expect(result.totals.rareMods).toEqual([43, 43])
  expect(result.boosts).toEqual([{ kind: 'thaumaturge', value: [8, 8] }])
  expect(result.talents).toBe(14)
})

it('leaves out rooms with no link to the Foyer', () => {
  const board = make([room('8,4', 'Path ↗↘↙↖'), room('1,1', 'Garrison')])
  expect(templeBonuses(board).totals).toEqual({})
})

it('gives a range once a kind has four copies', () => {
  const vaults = ['8,3', '8,5', '7,3', '7,5'].map((id) =>
    room(id, 'Treasure Vault'),
  )
  const board = make([
    room('8,4', 'Path ↗↘↙↖'),
    room('7,4', 'Path ↗↘↙↖'),
    ...vaults,
  ])
  const three = templeBonuses({ ...board, rooms: board.rooms.slice(0, 5) })
  expect(three.totals.rarity).toEqual([84, 84])
  expect(three.repeated).toBe(false)
  const four = templeBonuses(board)
  expect(four.totals.rarity).toEqual([98, 109])
  expect(four.repeated).toBe(true)
})
