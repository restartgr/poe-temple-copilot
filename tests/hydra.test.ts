import { describe, it, expect } from 'vitest'
import { hydra } from '../src/advisor/hydra'
import { initial } from '../src/shared/model'
describe('candidate guide', () => {
  const b = {
    ...initial.board,
    version: '0.5.5',
    rooms: [{ id: '4,4', type: 'Smithy', tier: 1, locked: false }],
    cards: ['Golem Works'],
  }
  it('suggests neighboring empty cells', () => expect(hydra(b)).toHaveLength(4))
  it('excludes old versions', () =>
    expect(hydra({ ...b, version: '0.4' })).toEqual([]))
  it('avoids architect adjacency', () =>
    expect(
      hydra({
        ...b,
        rooms: [
          ...b.rooms,
          { id: '4,6', type: 'Architect', tier: 1, locked: false },
        ],
      }).some((c) => c.cell === '4,5'),
    ).toBe(false))
})

describe('candidate versions and board edges', () => {
  const board = {
    ...initial.board,
    version: ' v0.6 ',
    rooms: [
      { id: '0,0', type: 'Smithy', tier: 1, locked: false },
      { id: '8,8', type: '铁匠', tier: 1, locked: false },
      { id: '9,8', type: 'Smithy', tier: 1, locked: false },
    ],
    cards: ['Golem Works\r', 'golemworks', ' GOLEM WORKS ', ' '],
  }

  it('suggests distinct cells from both in-bounds anchors and deduplicates cards', () => {
    const candidates = hydra(board)
    expect(candidates).toHaveLength(4)
    expect(new Set(candidates.map(({ anchor }) => anchor))).toEqual(
      new Set(['0,0', '8,8']),
    )
    expect(new Set(candidates.map(({ cell }) => cell))).toEqual(
      new Set(['0,1', '1,0', '7,8', '8,7']),
    )
  })

  it('requires explicit candidate support for 1.0', () => {
    const next = { ...board, version: '1.0' }
    const pack = {
      id: next.strategy,
      version: 'synthetic',
      supportedVersions: ['1.0'],
      rules: [],
    }
    expect(hydra(next, [pack])).toEqual([])
    expect(hydra(next, [{ ...pack, candidateVersions: ['1.0'] }])).toHaveLength(
      4,
    )
  })

  it('offers Depot at the Smithy end of an existing Golem Works chain', () => {
    const chain = {
      ...board,
      rooms: [
        { id: '4,4', type: 'Golem Works', tier: 1, locked: false },
        { id: '4,5', type: 'Smithy', tier: 1, locked: false },
      ],
      edges: [['4,4', '4,5']] as [string, string][],
      cards: ['Depot', 'Golem Works'],
    }
    const candidates = hydra(chain)
    expect(candidates).toHaveLength(3)
    expect(
      candidates.every(
        ({ anchor, card }) => anchor === '4,5' && card === 'Depot',
      ),
    ).toBe(true)
  })
})
