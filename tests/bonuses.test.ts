import { expect, it } from 'vitest'
import { templeBonuses } from '../src/advisor/bonuses'
import { initial, type Board, type Room } from '../src/shared/model'
import { parseSession } from '../src/shared/schema'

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
const all = ['relays', 'machinations', 'arteries'] as const

it('adds nothing for talents the player has not ticked', () => {
  const board = make([room('8,4', 'Path ↗↘↙↖'), room('8,3', 'Garrison')])
  expect(templeBonuses(board).totals).toEqual({ packs: [8, 8] })
  expect(templeBonuses(board, ['relays']).totals.packs).toEqual([9, 9])
})

// The same three rooms in sulozor's planner: rare chests 18%, rare modifiers 43%, Thaumaturge 8%,
// Xipocado's Machinations 4%, Efficient Arteries on no room.
it('agrees with a planner players use on three rooms', () => {
  const result = templeBonuses(
    make([
      room('8,4', 'Path ↗↘↙↖'),
      room('7,4', 'Corruption Chamber'),
      room('6,4', 'Thaumaturge'),
      room('7,5', 'Sacrificial Chamber'),
    ]),
    all,
  )
  expect(result.totals.rareChests).toEqual([18, 18])
  expect(result.totals.rareMods).toEqual([43, 43])
  expect(result.boosts).toEqual([{ kind: 'thaumaturge', value: [8, 8] }])
  expect(result.different).toBe(4)
  expect(result.surrounded).toBe(0)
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
  expect(three.totals.rarity).toEqual([75, 75])
  expect(three.repeated).toBe(false)
  const four = templeBonuses(board)
  expect(four.totals.rarity).toEqual([88, 98])
  expect(four.repeated).toBe(true)
})

it('keeps the ticked talents in the save', () => {
  const saved = {
    ...initial,
    board: { ...initial.board, templeTalents: ['relays'] },
  }
  expect(parseSession(saved).board.templeTalents).toEqual(['relays'])
  expect(parseSession(initial).board.templeTalents).toBeUndefined()
})
