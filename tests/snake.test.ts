import { describe, expect, it } from 'vitest'
import { initial, type Board, type Playbook } from '../src/shared/model'
import {
  blockedSnakeCards,
  fodderLeaves,
  snakePlan,
  snakeWarnings,
} from '../src/advisor/snake'
import { focusOf } from '../src/advisor/engine'

const pack: Playbook = {
  id: 'monster-snake',
  version: 'test',
  candidateVersions: ['0.5.5', '1.0'],
  snake: {
    source: 'synthetic',
    sourceVersion: '1.0',
    timestamp: 'P.01',
    chains: [
      ['Golem Works', 'Smithy', 'Armoury'],
      ['Armoury', 'Garrison', 'Commander', 'Spymaster'],
      ['Armoury', 'Alchemy Lab', 'Thaumaturge', 'Corruption Chamber'],
    ],
  },
}
const room = (id: string, type: string, tier = 1) => ({
  id,
  type,
  tier,
  locked: false,
})
const path = (id: string) => room(id, 'Path')
const make = (rooms: Board['rooms'], cards: string[]): Board => ({
  ...initial.board,
  strategy: pack.id,
  version: '1.0',
  cards,
  rooms,
  edges: [],
})

describe('before the chains can grow', () => {
  it('asks for the Architect first and places nothing', () => {
    const plan = snakePlan(make([path('8,4')], ['Path', 'Smithy']), pack)
    expect(plan.stage).toBe('architect')
    expect(plan.steps).toEqual([])
    expect(plan.status[0]).toContain('标出建築師')
  })

  it("lays the Foyer's Path with an exit towards the entrance", () => {
    const start = [room('2,6', 'Architect')]
    const plan = snakePlan(make(start, ['Path ↗↖', 'Path ↗↙', 'Smithy']), pack)
    expect(
      plan.steps.map(({ card, cell, anchor }) => [card, cell, anchor]),
    ).toEqual([['Path ↗↙', '8,4', 'foyer']])
    expect(plan.kept).toEqual(['Path ↗↖', 'Smithy'])
    const none = snakePlan(make(start, ['Path ↗↖', 'Smithy']), pack)
    expect(none.steps).toEqual([])
    expect(none.status[0]).toContain('8,4')
  })

  it('grows the chains wherever the Architect stands', () => {
    for (const cell of ['1,2', '3,3', '3,5'])
      expect(
        snakePlan(
          make([path('8,4'), room(cell, 'Architect')], ['Garrison', 'Smithy']),
          pack,
        ).steps.length,
      ).toBeGreaterThan(0)
  })
})

describe('snake warnings', () => {
  const board = make([path('8,4'), path('7,4'), path('6,4')], ['Spymaster'])

  it('counts single-Path leaves with their tiers', () => {
    const leaves = fodderLeaves({
      ...board,
      rooms: [...board.rooms, room('7,3', 'Smithy'), room('6,5', 'Armoury', 2)],
    })
    expect(leaves).toEqual([
      { id: '7,3', tier: 1 },
      { id: '6,5', tier: 2 },
    ])
    expect(
      snakeWarnings(
        { ...board, rooms: [...board.rooms, room('6,5', 'Armoury', 2)] },
        pack,
      ).join(),
    ).toContain('6,5（2 階）')
  })

  it('warns about tier-3 rooms that turn into a Path on their reward', () => {
    const lab = {
      ...board,
      rooms: [...board.rooms, room('2,2', 'Alchemy Lab', 3)],
    }
    expect(snakeWarnings(lab, pack).join()).toContain('2,2')
  })

  it('keeps Spymaster cards in hand once a tier 3 one stands', () => {
    expect(blockedSnakeCards(board)).toEqual([])
    const spy = {
      ...board,
      rooms: [
        ...board.rooms,
        room('2,6', 'Architect'),
        room('2,2', 'Spymaster', 3),
      ],
    }
    expect(blockedSnakeCards(spy)).toEqual(['Spymaster'])
    expect(snakeWarnings(spy, pack).join()).toContain('情報師')
    const plan = snakePlan(spy, pack)
    expect(plan.steps.some(({ card }) => card === 'Spymaster')).toBe(false)
    expect(plan.kept).toContain('Spymaster')
  })

  it('weights every chain room in the round plan', () => {
    const focus = focusOf(pack)
    for (const kind of ['golem works', 'alchemy lab', 'spymaster'])
      expect(focus.get(kind)).toBe(3)
    expect(focus.get('synthflesh lab')).toBeUndefined()
  })
})
