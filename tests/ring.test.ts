import { describe, expect, it } from 'vitest'
import { anchorFor } from '../src/advisor/engine'
import { settleBarracks } from '../src/advisor/growth'
import { emptyHoles } from '../src/advisor/hole'
import { ringPlan, ringRoad, ringTarget, ringWall } from '../src/advisor/ring'
import { snakePlan } from '../src/advisor/snake'
import { loadPlaybooks } from '../src/main/storage'
import type { Board } from '../src/shared/model'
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
const start = (architect: string, cards: string[] = []): Board => ({
  rooms: [room('8,4', open), room(architect, "Architect's Chamber")],
  edges: [],
  cards,
  badges: '',
  version: '1.0',
  strategy: 'road-snake',
  size: 9,
})
/** Lays a round's steps, checking that the game would light every cell. */
const lay = (board: Board, cards: string[]) => {
  const plan = ringPlan({ ...board, cards }, pack)
  let next = board
  for (const { card, cell } of plan.steps) {
    expect(anchorFor(next, card, cell), `${card} at ${cell}`).toBeDefined()
    next = { ...next, rooms: [...next.rooms, room(cell, card)] }
    next = { ...next, rooms: settleBarracks(next) }
  }
  return { board: next, plan }
}
const wanted = [
  'Golem Works',
  'Smithy',
  'Armoury',
  'Alchemy Lab',
  'Thaumaturge',
  'Garrison',
  'Spymaster',
  'Sacrificial Chamber',
  'Corruption Chamber',
]

describe('road snake', () => {
  it('lays the road, then the wall from the far end back to the Foyer', () => {
    let { board, plan } = lay(start(ringTarget), Array(16).fill(open))
    expect(plan.steps.map(({ cell }) => cell)).toEqual(ringRoad)
    const order: string[] = []
    for (let i = 0; i < 40; i++) {
      ;({ board, plan } = lay(board, wanted))
      order.push(
        ...plan.steps
          .map(({ cell }) => cell)
          .filter((cell) => ringWall.includes(cell)),
      )
      // The used road collapses: drop its last cell once the wall has passed it.
      const tip = ringRoad.filter((cell) =>
        board.rooms.some(({ id }) => id === cell),
      )
      if (i && tip.length > 1 && ringWall.indexOf(order.at(-1)!) < tip.length)
        board = {
          ...board,
          rooms: board.rooms.filter(({ id }) => id !== tip.at(-1)),
        }
    }
    expect(order.filter((cell) => cell !== '0,0')).toEqual(
      ringWall.slice(0, -1).reverse(),
    )
    expect([...order].sort()).toEqual([...ringWall].sort())
  })

  it('lengthens the far end with any room that links', () => {
    let board = start(ringTarget)
    // The road past 1,3 has done its work and collapsed.
    board.rooms.push(
      ...ringRoad.slice(0, -2).map((cell) => room(cell, open)),
      room('0,3', 'Golem Works'),
      room('0,2', 'Smithy'),
      room('0,1', 'Golem Works'),
      room('0,0', 'Smithy'),
    )
    const far: string[] = []
    let status = ''
    for (let i = 0; i < 6; i++) {
      const next = lay(board, ['Armoury', 'Garrison', 'Alchemy Lab'])
      board = next.board
      status = next.plan.status.join()
      far.push(
        ...next.plan.steps
          .filter(({ reason }) => reason.includes('另一头'))
          .map(({ cell }) => cell),
      )
    }
    expect(['1,0', '1,1', '1,2']).toContain(far[0])
    // The rest hangs elsewhere on purpose: loose ends take the hits for the Smithies.
    expect(far.length).toBeGreaterThan(1)
    expect(status).toContain('外圈 4 / 20 间，整条长链')
  })

  it('says when the wall is full', () => {
    const board = start(ringTarget)
    board.rooms.push(
      ...ringWall.map((cell, i) =>
        room(
          cell,
          ['Thaumaturge', 'Alchemy Lab', 'Armoury'][i] ??
            (i % 2 ? 'Smithy' : 'Golem Works'),
        ),
      ),
    )
    expect(ringPlan(board, pack).status.join()).toContain('外圈搭满了')
  })

  const isPath = (card: string) => roomKind(card) === 'path'
  const middle = ['2,4', '3,4', '4,4', '5,4', '6,4', '5,3', '5,5', '4,5']

  it('reaches the Architect round the outside, never up the middle', () => {
    const { board, plan } = lay(start('2,5'), Array(22).fill(open))
    const placed = plan.steps.map(({ cell }) => cell)
    for (const cell of middle) expect(placed).not.toContain(cell)
    expect(plan.status[0]).toContain('去打他')
    expect(emptyHoles(board)).toContain(ringTarget)
    expect(ringRoad.filter((cell) => !placed.includes(cell))).toEqual([])
  })

  it('lays the rest of the ring from the other side when he stands on it', () => {
    const { plan } = lay(start('1,5'), Array(24).fill(open))
    const placed = plan.steps.map(({ cell }) => cell)
    for (const cell of ['1,7', '1,6', '1,1', '1,3'])
      expect(placed).toContain(cell)
    for (const cell of middle) expect(placed).not.toContain(cell)
    expect(plan.status.join()).toContain('要把他引到 3,5')
  })

  it('goes along the wall, not the middle, when the first road cells are taken', () => {
    const board = start('1,5')
    board.rooms.push(
      ...['7,4', '6,4'].map((cell) => room(cell, open)),
      ...['7,3', '7,5'].map((cell) => room(cell, 'Garrison')),
      ...['8,3', '8,2', '8,1', '8,0', '7,0'].map((cell) =>
        room(cell, 'Treasure Vault'),
      ),
    )
    const { plan } = lay(board, [open, 'Garrison', 'Garrison', 'Alchemy Lab'])
    expect(plan.steps[0].cell).toBe('8,5')
    // The next Path goes there, so no room does.
    expect(plan.steps.map(({ cell }) => cell)).not.toContain('8,6')
  })

  it('adds nothing to an old road through the target, so that it can fall', () => {
    const board = start('1,5')
    board.rooms.push(
      ...['7,4', '6,4', '5,4', '4,4', '3,4', '3,5', '4,3'].map((cell) =>
        room(cell, open),
      ),
      room('3,6', 'Alchemy Lab'),
      room('7,5', 'Garrison'),
      room('1,8', 'Currency Vault'),
    )
    const { plan } = lay(board, [
      open,
      open,
      'Armoury',
      'Garrison',
      'Smithy',
      'Commander',
    ])
    expect(plan.steps.length).toBeGreaterThan(3)
    for (const { anchor } of plan.steps)
      expect(['4,4', '3,4', '3,5', '3,6', '4,3']).not.toContain(anchor)
    expect(plan.status.join()).toContain('3,4、3,5、3,6 挡着')
    expect(plan.status.join()).toContain('1,8 通貨密庫占着外圈')
  })

  it('names rooms that stand on the road', () => {
    const board = start(ringTarget)
    board.rooms.push(room('7,4', open), room('7,5', 'Garrison'))
    expect(ringPlan(board, pack).status.join()).toContain('7,5 已经有房间')
  })

  it('grows like the usual snake while rooms stand on the road', () => {
    const board = start(ringTarget)
    board.rooms.push(room('7,4', open), room('7,5', 'Garrison'))
    board.cards = ['Smithy', 'Garrison', 'Alchemy Lab']
    const plan = ringPlan(board, pack)
    expect(plan.steps.length).toBeGreaterThan(1)
    for (const { cell } of plan.steps) expect(ringRoad).not.toContain(cell)
    expect(plan.status.join()).toContain('不空等')
  })

  it('hangs fodder on the snake without a loop, and left of the Foyer', () => {
    const board = start(ringTarget)
    board.rooms.push(
      ...ringRoad.slice(0, 5).map((cell) => room(cell, open)),
      ...ringWall
        .slice(5)
        .map((cell, i) => room(cell, i % 2 ? 'Golem Works' : 'Smithy')),
    )
    const sides: string[] = []
    let next = board
    for (let i = 0; i < 8; i++) {
      const { board: after, plan } = lay(next, ['Armoury', 'Armoury', open])
      next = after
      for (const step of plan.steps)
        if (step.reason.includes('不成环')) {
          sides.push(step.cell)
          expect(ringWall).toContain(step.anchor)
        }
      if (!i) expect(plan.status.join()).toContain('門廳左边本轮放')
    }
    expect(sides.length).toBeGreaterThan(0)
  })

  it('keeps spare rooms off the road and the empty square', () => {
    const { plan } = lay(start('2,5'), [
      open,
      open,
      'Commander',
      'Garrison',
      'Smithy',
      'Armoury',
    ])
    const spare = plan.steps.filter(({ card }) => !isPath(card))
    expect(spare.length).toBeGreaterThan(1)
    for (const { cell } of spare)
      for (const list of [ringRoad, ['2,4', '3,5', '4,6']])
        expect(list).not.toContain(cell)
  })

  it('keeps room medallions the snake cannot use yet', () => {
    const board = {
      ...start(ringTarget),
      uromotiRooms: ['golem works'],
      medallions: { "Uromoti's Medallion": 1 },
    }
    const plan = ringPlan(board, pack)
    expect(plan.steps).toEqual([])
    expect(plan.medallions?.[0].text).toContain('留给长链')
  })

  it('is only used when chosen', () => {
    const board = start(ringTarget, [open, 'Garrison'])
    const other = packs.find(({ id }) => id === 'monster-snake')!
    expect(snakePlan(board, pack).steps[0].source).toBe(pack.snake!.source)
    expect(
      snakePlan({ ...board, strategy: 'monster-snake' }, other).steps[0]
        ?.source,
    ).not.toBe(pack.snake!.source)
  })
})
