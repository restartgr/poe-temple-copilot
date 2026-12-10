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
