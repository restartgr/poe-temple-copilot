import { describe, expect, it } from 'vitest'
import { anchorFor, foyerHops } from '../src/advisor/engine'
import { settleBarracks } from '../src/advisor/growth'
import {
  queenCell,
  queenCellLost,
  queenRoad,
  queenWall,
} from '../src/advisor/queenChain'
import { snakePlan } from '../src/advisor/snake'
import { loadPlaybooks } from '../src/main/storage'
import { initial, type Board, type Round } from '../src/shared/model'
import { roomKind } from '../src/shared/rooms'

const { packs } = await loadPlaybooks('strategies')
const pack = packs.find(({ id }) => id === 'road-snake')!
const open = 'Path ↗↘↙↖'
const room = (id: string, type: string) => ({
  id,
  type,
  tier: 1,
  locked: false,
})
const make = (kinds: Record<string, string>, more: Partial<Board> = {}) => ({
  ...initial.board,
  strategy: 'road-snake',
  rooms: [
    room('8,4', open),
    room('1,6', "Architect's Chamber"),
    ...Object.entries(kinds).map(([id, type]) => room(id, type)),
  ],
  ...more,
})
/** Lays a round's steps, checking that the game would light every cell. */
const lay = (board: Board) => {
  const plan = snakePlan(board, pack)
  let next = board
  for (const { card, cell } of plan.steps) {
    expect(anchorFor(next, card, cell), `${card} at ${cell}`).toBeDefined()
    next = { ...next, rooms: [...next.rooms, room(cell, card)] }
    next = { ...next, rooms: settleBarracks(next) }
  }
  return {
    plan,
    next,
    cells: Object.fromEntries(
      plan.steps.map(({ cell, card }) => [cell, roomKind(card)]),
    ),
  }
}
const road = (cells = queenRoad) =>
  Object.fromEntries(cells.map((id) => [id, open]))
const wall = (count: number) =>
  Object.fromEntries(
    queenWall
      .slice(0, count)
      .map((id, i) => [id, i % 2 ? 'Golem Works' : 'Smithy']),
  )

describe('Smithy chain tied to the chamber of Atziri', () => {
  it('lays the road up the left side first', () => {
    const { cells } = lay(make({}, { cards: [open, open, open] }))
    expect(Object.keys(cells)).toEqual(queenRoad.slice(0, 3))
  })

  it('skips a Path whose exits would not close the loop later', () => {
    const board = make(road(queenRoad.slice(0, 9)))
    // 1,1 needs ↗ for the room at 0,1.
    expect(lay({ ...board, cards: ['Path ↘↙'] }).cells['1,1']).toBeUndefined()
    expect(lay({ ...board, cards: ['Path ↗↘↙'] }).cells['1,1']).toBe('path')
  })

  it('starts the chain at the chamber, then closes one loop at a time', () => {
    const first = lay(
      make(road(), {
        cards: ['Smithy', 'Golem Works', 'Smithy', 'Golem Works'],
      }),
    )
    expect(first.cells).toMatchObject({
      '0,2': 'smithy',
      '0,3': 'golem works',
      '0,4': 'smithy',
      '0,1': 'golem works',
    })
    expect(first.plan.status.join()).toContain('连成环')
    expect(first.plan.roads?.used).toEqual(['1,2'])
    // The loop is still open to fall, so the corner waits.
    const second = lay({
      ...first.next,
      cards: ['Smithy', 'Golem Works', 'Smithy'],
    })
    expect(second.cells['0,0']).toBeUndefined()
  })

  it('puts the three corner rooms down together or not at all', () => {
    const board = make({
      ...road(queenRoad.slice(0, 10)),
      ...wall(4),
    })
    const all = lay({
      ...board,
      cards: ['Smithy', 'Golem Works'],
      uromotiRooms: ['Smithy'],
    })
    expect(all.cells).toMatchObject({
      '0,0': 'smithy',
      '1,0': 'golem works',
      '2,0': 'smithy',
    })
    const two = lay({ ...board, cards: ['Smithy', 'Golem Works'] })
    for (const cell of ['0,0', '1,0', '2,0'])
      expect(two.cells[cell]).toBeUndefined()
    const held = snakePlan({ ...board, uromotiRooms: ['Smithy'] }, pack)
    expect(held.steps).toEqual([])
  })

  it('grows down the wall one room at a time', () => {
    const board = make({ ...road(queenRoad.slice(0, 9)), ...wall(7) })
    const { cells } = lay({ ...board, cards: ['Golem Works', 'Smithy'] })
    expect(cells['3,0']).toBe('golem works')
    expect(cells['4,0']).toBeUndefined()
  })

  it('links a chain that already stands to the chamber', () => {
    const board = make({
      '8,3': 'Garrison',
      '8,2': 'Commander',
      '8,1': 'Garrison',
      '8,0': 'Armoury',
      '7,0': 'Smithy',
      '7,4': open,
      '6,4': open,
      '5,4': open,
      '4,4': open,
      '3,4': open,
      '7,3': 'Garrison',
    })
    const { next, plan } = lay({
      ...board,
      cards: ['Golem Works', 'Smithy', open, open],
    })
    expect(foyerHops(next).has(queenCell)).toBe(true)
    expect(plan.status.join()).toContain('接上了阿茲里之廳')
  })

  it('swaps a Smithy into a locked chain', () => {
    // Every way from the Foyer to the chamber runs through these rooms.
    const board = make({
      '7,4': open,
      '6,4': open,
      '5,4': open,
      '4,4': open,
      '4,3': open,
      '3,3': 'Golem Works',
      '2,3': 'Smithy',
      '1,3': 'Armoury',
      '0,3': 'Smithy',
      '0,4': 'Armoury',
    })
    expect(foyerHops(board).has(queenCell)).toBe(true)
    const plan = snakePlan({ ...board, cards: ['Smithy'] }, pack)
    // 3,4 joins 4,4 and 3,3: it or 4,3 falls, and the chain holds either way.
    expect(plan.steps[0]).toMatchObject({ card: 'Smithy', cell: '3,4' })
    expect(plan.steps[0].reason).toContain('连成环')
  })

  it('keeps clear of the Royal Access Chamber', () => {
    const board = make({ ...road(), '1,3': 'Royal Access Chamber' })
    const { cells } = lay({
      ...board,
      cards: ['Smithy', 'Golem Works', 'Smithy'],
    })
    for (const cell of ['0,3', '1,4', '2,3'])
      expect(cells[cell]).toBeUndefined()
  })
})

it('tells when the cell at the chamber fell all the same', () => {
  const before = make({ ...road(), ...wall(3) })
  const round = (over: Partial<Board>, start: Board = before) =>
    ({
      afterPlacement: start,
      afterCollapse: { ...start, ...over },
    }) as Round
  const without = before.rooms.filter(({ id }) => id !== queenCell)
  expect(queenCellLost([round({ rooms: without })])[0]).toContain('0,4')
  expect(queenCellLost([round({})])).toEqual([])
  // The Architect moved, so he was beaten that round.
  const moved = without.map((item) =>
    item.id === '1,6' ? { ...item, id: '4,6' } : item,
  )
  expect(queenCellLost([round({ rooms: moved })])).toEqual([])
})
