import { describe, expect, it } from 'vitest'
import { hydra } from '../src/advisor/hydra'
import { planTurn } from '../src/advisor/turn'
import { initial, type Board, type Playbook } from '../src/shared/model'

const pack: Playbook = {
  id: 'smithy-hydra',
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
  strategy: 'smithy-hydra',
  version: '0.5.5',
  rooms: [{ id: '4,4', type: 'Smithy', tier: 1, locked: false }],
  cards: ['Depot', 'Smithy', 'Golem Works', 'Garrison'],
}

describe('turn plan', () => {
  it('orders the hand along the chain and lists unused cards', () => {
    const plan = planTurn(board, (next) => hydra(next, [pack]))
    expect(plan.steps.map(({ card }) => card)).toEqual([
      'Golem Works',
      'Smithy',
      'Depot',
    ])
    const [first, second, third] = plan.steps
    expect(second.anchor).toBe(first.cell)
    expect(third.anchor).toBe(second.cell)
    expect(plan.unused).toEqual(['Garrison'])
  })

  it('plans nothing when the strategy has no candidate', () => {
    const plan = planTurn({ ...board, cards: ['Garrison'] }, (next) =>
      hydra(next, [pack]),
    )
    expect(plan).toEqual({ steps: [], unused: ['Garrison'] })
  })
})
