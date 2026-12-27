import { expect, it } from 'vitest'
import { tierAt } from '../src/advisor/engine'
import { forgeReasons, forges, forgeStatus } from '../src/advisor/forge'
import { forgeWeights, growthPlan, growthRound } from '../src/advisor/growth'
import { ringRoles } from '../src/advisor/ring'
import { initial, type Board, type Room } from '../src/shared/model'

const open = 'Path ↗↘↙↖'
const room = (id: string, type: string, more: Partial<Room> = {}): Room => ({
  id,
  type,
  tier: 1,
  locked: false,
  ...more,
})
const make = (rooms: Room[], cards: string[] = []): Board => ({
  ...initial.board,
  rooms: [room('8,4', open), ...rooms],
  cards,
  edges: [],
  version: '1.0',
})

it('says what each Smithy lacks for tier 3', () => {
  const board = make([room('7,4', open), room('7,3', 'Smithy')])
  const [forge] = forges(board)
  expect(forge).toMatchObject({ cell: '7,3', tier: 1 })
  expect(forge.missing.join()).toContain('放魔像工坊')
  expect(forge.missing.join()).toContain('放發電機供电')
  expect(forge.missing.join()).toContain('克特帕托聖徽')
  expect(forgeStatus(board)[0]).toContain('0 / 1 间')
})

it('counts tier 3 Smithies and leaves unlinked ones out', () => {
  const board = make([
    room('7,4', open),
    room('7,3', 'Smithy', { upgraded: true }),
    room('7,2', 'Golem Works'),
    room('1,1', 'Smithy'),
  ])
  expect(forges(board)).toEqual([{ cell: '7,3', tier: 3, missing: [] }])
  expect(forgeStatus(board)).toHaveLength(1)
})

it('names the Smithy a step raises', () => {
  const board = make([room('7,4', open), room('7,3', 'Smithy')])
  expect(
    forgeReasons(board, [
      { card: 'Golem Works', cell: '7,2' },
      { card: 'Garrison', cell: '6,4' },
    ]),
  ).toEqual(['；7,3 鑄造師升到 2 階', ''])
})

it('puts a Golem Works on the Smithy rather than elsewhere', () => {
  const board = make(
    [room('7,4', open), room('6,4', open), room('7,3', 'Smithy')],
    ['Golem Works'],
  )
  const [step] = growthPlan(board, forgeWeights).steps
  const after = {
    ...board,
    rooms: [...board.rooms, room(step.cell, step.card)],
  }
  expect(tierAt(after, '7,3')).toBe(2)
})

it('uses a Golem Works medallion at once when it raises a Smithy', () => {
  const board = make([room('7,4', open), room('7,5', 'Smithy')])
  const round = growthRound(
    {
      ...board,
      medallions: { "Uromoti's Medallion": 1 },
      uromotiRooms: ['golem works'],
    },
    forgeWeights,
  )
  expect(round.steps).toHaveLength(1)
  expect(round.steps[0]).toMatchObject({ card: 'golem works', bonus: true })
})

it('sorts the rooms of an older temple for the smithy chain', () => {
  const board = make([
    room('7,4', open),
    room('8,8', 'Smithy'),
    room('6,8', 'Garrison'),
    room('6,2', 'Commander'),
  ])
  expect(ringRoles(board)).toEqual({
    keep: ['7,4 路徑 ↗↘↙↖', '8,8 鑄造師'],
    blocking: ['6,8 衛兵'],
    fodder: ['6,2 指揮官'],
  })
})
