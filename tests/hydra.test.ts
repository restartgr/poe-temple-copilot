import { describe, expect, it } from 'vitest'
import { hydra } from '../src/advisor/hydra'
import { initial, type Board, type Playbook } from '../src/shared/model'

const pack: Playbook = {
  id: initial.board.strategy,
  version: 'synthetic',
  candidateVersions: ['0.5.5'],
  hydra: {
    sourceVersion: '0.5.5',
    chain: ['Smithy', 'Golem Works', 'Smithy', 'Depot'],
    source: 'synthetic',
    timestamp: '00:01',
  },
  rules: [],
}
const board: Board = {
  ...initial.board,
  version: '0.5.5',
  rooms: [{ id: '4,4', type: 'Bronzeworks', tier: 1, locked: false }],
  cards: ['Workshop', ' Golem Works\r ', ''],
}

describe('source-backed candidate guide', () => {
  it('deduplicates cards and suggests adjacent available cells with sources', () => {
    const candidates = hydra(board, [pack])
    expect(candidates).toHaveLength(4)
    expect(candidates[0]).toMatchObject({
      anchor: '4,4',
      card: 'Workshop',
      evidence: 'candidate',
      source: 'synthetic',
    })
  })

  it('abstains after placement and on undeclared patches', () => {
    expect(hydra(board, [pack], false)).toEqual([])
    for (const version of ['0.4', '0.5.4', '0.6', '1.0', '1.0.1']) {
      expect(hydra({ ...board, version }, [pack])).toEqual([])
    }
    expect(hydra({ ...board, version: '0.5.5h' }, [pack])).toHaveLength(4)
    expect(
      hydra({ ...board, version: '1.0.0b' }, [
        { ...pack, candidateVersions: ['1.0'] },
      ]),
    ).toHaveLength(4)
    expect(
      hydra({ ...board, version: '0.4' }, [
        { ...pack, candidateVersions: ['0.4'] },
      ]),
    ).toEqual([])
  })

  it('avoids occupied cells, edges of the grid and potential cross-links', () => {
    const corners = {
      ...board,
      rooms: [
        { id: '0,0', type: 'Smithy', tier: 1, locked: false },
        { id: '8,8', type: '鑄造師', tier: 1, locked: false },
        { id: '0,2', type: "Architect's Chamber", tier: 1, locked: false },
        { id: '9,8', type: 'Smithy', tier: 1, locked: false },
      ],
    }
    expect(new Set(hydra(corners, [pack]).map(({ cell }) => cell))).toEqual(
      new Set(['1,0', '7,8', '8,7']),
    )
  })

  it('offers Depot at the open end of an existing three-room chain', () => {
    const chain: Board = {
      ...board,
      rooms: [
        { id: '4,3', type: 'Smithy', tier: 1, locked: false },
        { id: '4,4', type: 'Workshop', tier: 1, locked: false },
        { id: '4,5', type: 'Bronzeworks', tier: 1, locked: false },
      ],
      edges: [
        ['4,3', '4,4'],
        ['4,4', '4,5'],
      ],
      cards: ['Depot'],
    }
    const candidates = hydra(chain, [pack])
    expect(candidates).toHaveLength(6)
    expect(
      candidates.every(
        ({ anchor, card }) =>
          ['4,3', '4,5'].includes(anchor) && card === 'Depot',
      ),
    ).toBe(true)
    const finished: Board = {
      ...chain,
      rooms: [
        ...chain.rooms,
        { id: '4,6', type: 'Depot', tier: 1, locked: false },
      ],
      edges: [...chain.edges, ['4,5', '4,6']],
    }
    expect(hydra(finished, [pack])).toEqual([])
  })
})
