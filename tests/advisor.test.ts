import { describe, expect, it } from 'vitest'
import { advise } from '../src/advisor'
import {
  initial,
  type Board,
  type Playbook,
  type Rule,
} from '../src/shared/model'
import { parsePlaybook } from '../src/shared/schema'

const board: Board = {
  ...initial.board,
  version: '0.5.5',
  rooms: [
    { id: '4,4', type: 'Smithy', tier: 2, locked: true },
    { id: '4,5', type: 'Automaton Lab', tier: 1, locked: false },
    { id: '1,1', type: 'Unrelated Room', tier: 1, locked: false },
  ],
  edges: [['4,5', '4,4']],
  cards: [' Depot ', ' Smithy\r', ''],
}
const rule: Rule = {
  id: 'synthetic',
  enabled: true,
  evidence: 'verified',
  version: '0.5.5',
  source: 'synthetic',
  timestamp: '00:01',
  match: {
    mode: 'pattern',
    anchor: { type: '铁匠铺', tier: 2, locked: true },
    rooms: [{ id: '0,1', type: 'Golem Works' }],
    edges: [['0,0', '0,1']],
    cards: ['DEPOT'],
  },
  advice: 'synthetic advice',
  placement: { card: 'Depot', offset: '1,0' },
}
const pack: Playbook = { id: board.strategy, version: 'test', rules: [rule] }

describe('evidence and version gates', () => {
  it('abstains with no rule or a candidate-only rule', () => {
    expect(advise(board, [])).toEqual([])
    expect(
      advise(board, [{ ...pack, rules: [{ ...rule, evidence: 'candidate' }] }]),
    ).toEqual([])
    expect(
      advise(board, [{ ...pack, rules: [{ ...rule, timestamp: ' ' }] }]),
    ).toEqual([])
  })

  it.each(['0.4', '0.3.1', ''])(
    'rejects a matching but unsupported %s',
    (version) => {
      expect(
        advise({ ...board, version }, [
          { ...pack, rules: [{ ...rule, version }] },
        ]),
      ).toEqual([])
    },
  )

  it('applies any 0.5+ rule to any 0.5+ board and always blocks 0.4', () => {
    // 1.0 did not change temple rules, so a 0.5.5 rule carries over to 1.0 and later patches.
    for (const version of ['0.5', '1.0', '1.0.0b', '1.0.1']) {
      expect(advise({ ...board, version }, [pack])).toHaveLength(1)
    }
    expect(
      advise({ ...board, version: '0.4' }, [
        { ...pack, rules: [{ ...rule, version: '0.4' }] },
      ]),
    ).toEqual([])
    expect(
      advise({ ...board, version: '1.0' }, [
        { ...pack, rules: [{ ...rule, version: '0.4' }] },
      ]),
    ).toEqual([])
  })

  it('normalizes whitespace and v prefixes and emits a verified matching rule', () => {
    expect(
      advise({ ...board, version: ' v0.5.5 ' }, [parsePlaybook(pack)]),
    ).toEqual([
      {
        text: 'synthetic advice [test / synthetic / synthetic @ 00:01]',
        placement: {
          cell: '5,4',
          card: 'Depot',
          anchor: '4,4',
          evidence: 'verified',
          ruleId: 'synthetic',
          stage: 'extend',
          source: 'synthetic',
          timestamp: '00:01',
        },
      },
    ])
  })

  it('requires both the local connection and the room card', () => {
    expect(advise({ ...board, edges: [] }, [pack])).toEqual([])
    expect(advise({ ...board, cards: ['Smithy'] }, [pack])).toEqual([])
  })

  it('still reads exact snapshot rules with normalized names', () => {
    const exact = {
      ...pack,
      rules: [
        {
          ...rule,
          placement: undefined,
          match: {
            rooms: board.rooms,
            edges: board.edges,
            cards: ['depot', 'Smithy'],
            badges: board.badges,
            size: board.size,
          },
        },
      ],
    }
    expect(advise(board, [parsePlaybook(exact)])).toHaveLength(1)
    expect(
      advise({ ...board, rooms: board.rooms.slice(0, 2) }, [exact]),
    ).toEqual([])
  })
})

it('suppresses out-of-bounds, occupied and stale placement suggestions', () => {
  const occupied = {
    ...board,
    rooms: [
      ...board.rooms,
      { id: '5,4', type: 'Something', tier: 1, locked: false },
    ],
  }
  expect(advise(occupied, [pack])).toEqual([])
  expect(advise(board, [pack], false)).toEqual([])
  expect(
    advise(board, [{ ...pack, rules: [{ ...rule, placement: undefined }] }]),
  ).toEqual([])
  expect(advise({ ...board, size: 5 }, [pack])).toEqual([])
})

it('treats a lettered hotfix as its base version', () => {
  expect(advise({ ...board, version: ' v0.5.5H ' }, [pack])).toEqual(
    advise(board, [pack]),
  )
  const hotfix = { ...pack, rules: [{ ...rule, version: '0.5.5h' }] }
  expect(advise(board, [parsePlaybook(hotfix)])).toHaveLength(1)
})

it('requires each card copy in a pattern and respects a reserved target', () => {
  const match = { ...rule.match, cards: ['Depot', 'Depot'] }
  const double = { ...pack, rules: [{ ...rule, match }] }
  expect(advise(board, [double])).toEqual([])
  expect(
    advise({ ...board, cards: [...board.cards, 'DEPOT'] }, [double]),
  ).toHaveLength(1)
  expect(advise({ ...board, reservedCells: ['5,4'] }, [pack])).toEqual([])
})
