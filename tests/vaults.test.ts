import { expect, it } from 'vitest'
import { quipolatlTarget } from '../src/advisor/engine'
import { snakeGrowthPlan, snakePlan, snakeWarnings } from '../src/advisor/snake'
import { vaultNotes } from '../src/advisor/vaults'
import { loadPlaybooks } from '../src/main/storage'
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

it('keeps the snake off a Royal Access Chamber and warns once it is linked', async () => {
  const pack = (await loadPlaybooks('strategies')).packs.find(
    ({ id }) => id === 'monster-snake',
  )
  const rooms = {
    '7,7': 'Royal Access Chamber',
    '1,5': 'Architect',
    '8,3': 'Garrison',
  }
  const cards = ['Commander', 'Armoury', 'Commander', 'Garrison', path, path]
  const cellsOf = (kinds: Record<string, string>, strategy: string) =>
    snakePlan({ ...board(kinds), cards, strategy }, pack).steps.map(
      ({ cell }) => cell,
    )
  for (const strategy of ['monster-snake', 'road-snake']) {
    const cells = cellsOf(rooms, strategy)
    expect(cells.length).toBeGreaterThan(0)
    for (const cell of ['6,7', '7,6', '7,8', '8,7'])
      expect(cells).not.toContain(cell)
  }
  expect(vaultNotes(board(rooms))[0]).toContain(
    '别去接：6,7、7,6、7,8、8,7 空着',
  )
  expect(snakeWarnings(board(rooms), pack)).toEqual([])
  expect(
    snakeWarnings(
      board({
        ...rooms,
        '8,5': 'Garrison',
        '8,6': 'Commander',
        '8,7': 'Garrison',
      }),
      pack,
    )[0],
  ).toContain('8,7 接上了 7,7 皇家通道室')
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

it('keeps one tier medallion for the next Smithy and says when a card raises one', async () => {
  const pack = (await loadPlaybooks('strategies')).packs.find(
    ({ id }) => id === 'monster-snake',
  )
  const made = board({
    '1,5': 'Architect',
    '8,3': 'Garrison',
    '8,2': 'Armoury',
    '8,1': 'Smithy',
  })
  const rooms = made.rooms.map((room) =>
    room.id === '8,1' ? { ...room, tier: 2, upgraded: true } : room,
  )
  const quip = "Quipolatl's Medallion"
  const plan = (held: number, added: string[] = []) =>
    snakeGrowthPlan(
      {
        ...made,
        rooms,
        medallions: { [quip]: held, "Uromoti's Medallion": added.length },
        uromotiRooms: added,
      },
      pack,
    )!
  const note = (held: number) =>
    plan(held).medallions!.find(({ name }) => name === quip)!
  expect(note(1).use).toBeUndefined()
  expect(note(1).text).toContain('留给下一间鑄造師')
  expect(note(2).use).toBeDefined()
  expect(note(2).text).toContain('留 1 个给下一间鑄造師')
  // A full tray needs the slot more.
  expect(note(6).text).not.toContain('留 1 个')
  const [step] = plan(1, ['golem works']).steps
  expect(step.card).toBe('golem works')
  expect(step.reason).toContain('8,1 鑄造師升到 3 階')
})

it('puts a Smithy on the end of a chain, not beside the road as bait', async () => {
  const pack = (await loadPlaybooks('strategies')).packs.find(
    ({ id }) => id === 'monster-snake',
  )
  // The left side of a real board, whose right chain could take the Smithy at 8,6.
  const rooms = {
    '1,5': 'Architect',
    '4,4': path,
    '5,4': 'Path ↗↘↙',
    '6,4': path,
    '7,4': path,
    '7,3': 'Alchemy Lab',
    '7,5': 'Flesh Surgeon',
    '6,3': 'Spymaster',
    '8,3': 'Garrison',
    '8,2': 'Armoury',
    '8,1': 'Alchemy Lab',
    '8,0': 'Armoury',
    '7,0': 'Smithy',
    '7,1': 'Golem Works',
    '6,0': 'Armoury',
    '6,1': 'Garrison',
    '6,2': 'Commander',
    '8,5': 'Armoury',
  }
  const { steps } = snakePlan(
    { ...board(rooms), cards: [path, 'Smithy'] },
    pack,
  )
  const smithy = steps.find(({ card }) => card === 'Smithy')!
  expect(smithy.cell).toBe('8,6')
  expect(smithy.reason).not.toContain('诱饵')
})
