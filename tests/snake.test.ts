import { describe, expect, it } from 'vitest'
import { initial, type Board, type Playbook } from '../src/shared/model'
import {
  blockedSnakeCards,
  fodderLeaves,
  snake,
  snakePlan,
  snakeWarnings,
} from '../src/advisor/snake'
import { focusOf } from '../src/advisor/engine'
import { parseSession } from '../src/shared/schema'

// Synthetic boards only. The Foyer is 8,4 on the default 9×9 grid.
const pack: Playbook = {
  id: 'monster-snake',
  version: 'test',
  candidateVersions: ['0.5.5', '1.0'],
  rules: [],
  snake: {
    source: 'synthetic',
    sourceVersion: '1.0',
    timestamp: 'P.01',
    chains: [
      ['Golem Works', 'Smithy', 'Armoury'],
      ['Armoury', 'Garrison', 'Commander', 'Spymaster'],
      ['Armoury', 'Alchemy Lab', 'Thaumaturge', 'Corruption Chamber'],
    ],
    fodder: {
      id: 'synthetic-fodder',
      timestamp: 'P.02',
      priority: 20,
      min: 2,
      max: 3,
      explanation: 'test',
    },
  },
}
const path = (id: string) => ({ id, type: 'Path', tier: 1, locked: false })
const room = (id: string, type: string, tier = 1) => ({
  id,
  type,
  tier,
  locked: false,
})
// A straight Path up from the Foyer: 8,4 → 7,4 → 6,4 → 5,4.
const board: Board = {
  ...initial.board,
  strategy: pack.id,
  version: '1.0',
  snakeStage: 'fodder',
  cards: ['Garrison', 'Smithy', 'Generator', 'Spymaster'],
  rooms: [path('8,4'), path('7,4'), path('6,4'), path('5,4')],
  edges: [
    ['8,4', '7,4'],
    ['7,4', '6,4'],
    ['6,4', '5,4'],
  ],
}

describe('deck snake: fodder leaves', () => {
  it('offers tier-1 dead ends beside the selected linked Path', () => {
    const result = snake(board, pack, '6,4')
    expect(result.map(({ cell }) => cell).sort()).toEqual(['6,3', '6,5'])
    expect(result.every(({ card }) => card === 'Garrison')).toBe(true)
    expect(result[0]).toMatchObject({
      anchor: '6,4',
      stage: 'fodder',
      ruleId: 'synthetic-fodder',
      evidence: 'candidate',
    })
  })

  it('skips powered kinds, Generators and Spymasters as fodder', () => {
    const cards = snake(board, pack, '6,4').map(({ card }) => card)
    expect(cards).not.toContain('Smithy')
    expect(cards).not.toContain('Generator')
    expect(cards).not.toContain('Spymaster')
  })

  it('needs a fodder stage, a Path tip and a cell with no other neighbour', () => {
    expect(snake({ ...board, snakeStage: 'chains' }, pack, '6,4')).toEqual([])
    expect(snake({ ...board, version: '0.4' }, pack, '6,4')).toEqual([])
    expect(snake(board, pack, '9,9')).toEqual([])
    const crowded = {
      ...board,
      rooms: [...board.rooms, room('5,3', 'Armoury')],
    }
    // 6,3 now touches the Armoury at 5,3 as well, so only 6,5 stays a dead end.
    expect(snake(crowded, pack, '6,4').map(({ cell }) => cell)).toEqual(['6,5'])
  })

  it('ranks cards the round plan leaves unused first', () => {
    const both = { ...board, cards: ['Garrison', 'Alchemy Lab'] }
    expect(snake(both, pack, '6,4', ['Alchemy Lab'])[0].card).toBe(
      'Alchemy Lab',
    )
  })

  it('counts single-Path leaves and stops once the fodder is full', () => {
    const two = {
      ...board,
      rooms: [...board.rooms, room('7,3', 'Garrison'), room('7,5', 'Garrison')],
    }
    expect(fodderLeaves(two).map(({ id }) => id)).toEqual(['7,3', '7,5'])
    // Cells beside 6,4 now touch a leaf; beside 5,4 they are still dead ends.
    expect(snake(two, pack, '6,4')).toEqual([])
    expect(snake(two, pack, '5,4')).not.toEqual([])
    // A room touching a leaf makes neither of them a leaf.
    const chained = { ...two, rooms: [...two.rooms, room('6,3', 'Commander')] }
    expect(fodderLeaves(chained).map(({ id }) => id)).toEqual(['7,5'])
    const three = { ...two, rooms: [...two.rooms, room('5,5', 'Garrison')] }
    expect(fodderLeaves(three)).toHaveLength(3)
    expect(snake(three, pack, '5,4')).toEqual([])
  })
})

describe('deck snake: warnings and plan', () => {
  it('warns before merging with too little fodder', () => {
    expect(snakeWarnings(board, pack).join()).toContain('目前 0 间')
    expect(snakeWarnings({ ...board, snakeStage: 'chains' }, pack)).toEqual([])
  })

  it('warns about tier-3 rooms that turn into a Path on their reward', () => {
    const lab = {
      ...board,
      snakeStage: 'chains' as const,
      rooms: [...board.rooms, room('2,2', 'Alchemy Lab', 3)],
    }
    expect(snakeWarnings(lab, pack).join()).toContain('2,2')
  })

  it('blacklists Spymaster cards once a tier-3 Spymaster stands', () => {
    expect(blockedSnakeCards(board)).toEqual([])
    const spy = {
      ...board,
      rooms: [...board.rooms, room('2,2', 'Spymaster', 3)],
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

  it('reads stages from saves made before the deck snake', () => {
    const read = (snakeStage: string) =>
      parseSession({ ...initial, board: { ...board, snakeStage } }).board
        .snakeStage
    expect(read('outer')).toBe('chains')
    expect(read('inner')).toBe('chains')
    expect(read('maintenance')).toBe('expand')
    expect(read('fodder')).toBe('fodder')
  })
})
