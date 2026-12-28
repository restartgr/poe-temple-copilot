import { expect, it } from 'vitest'
import { quipolatlTarget } from '../src/advisor/engine'
import { vaultNotes } from '../src/advisor/vaults'
import { initial, type Board } from '../src/shared/model'

const path = 'Path ↗↘↙↖'
const board = (rooms: Record<string, string>): Board => ({
  ...initial.board,
  rooms: Object.entries({ '8,4': path, ...rooms }).map(([id, type]) => ({
    id,
    type,
    tier: 1,
    locked: false,
  })),
})

it('says where a room opens a reward room, and that Treasure Vaults need nothing', () => {
  expect(
    vaultNotes(board({ '1,8': 'Currency Vault', '8,5': 'Treasure Vault' })),
  ).toEqual([
    '1,8 通貨密庫不用绕：把连着門廳的房间接到 0,8、1,7、2,8 任一格，打完一次就会消失。',
  ])
})

it('counts only a neighbour that is linked to the Foyer', () => {
  const vault = { '6,5': 'Currency Vault' }
  expect(vaultNotes(board({ ...vault, '5,5': 'Garrison' }))[0]).toContain(
    '不用绕',
  )
  expect(
    vaultNotes(board({ ...vault, '7,4': path, '7,5': 'Garrison' }))[0],
  ).toContain('已接上 7,5')
})

it('warns that the Royal Access Chamber leads to the Queen', () => {
  expect(vaultNotes(board({ '0,2': 'Royal Access Chamber' }))[0]).toContain(
    '打倒女王会多塌很多房',
  )
})

it("keeps Quipolatl's Medallion off a side branch", () => {
  const rooms = {
    // A long chain on the left and a short branch on the right.
    '8,3': 'Garrison',
    '8,2': 'Commander',
    '8,1': 'Garrison',
    '8,0': 'Commander',
    '7,0': 'Garrison',
    '8,5': 'Alchemy Lab',
    '8,6': 'Thaumaturge',
    '8,7': 'Alchemy Lab',
    '7,6': 'Alchemy Lab',
  }
  expect(quipolatlTarget(board(rooms), undefined)?.id).toBe('8,3')
  expect(
    quipolatlTarget(
      board({ ...rooms, '8,8': 'Armoury', '7,8': 'Smithy' }),
      undefined,
    )?.id,
  ).not.toBe('8,6')
})
