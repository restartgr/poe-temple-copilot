import { describe, it, expect } from 'vitest'
import { advise } from '../src/advisor'
import { initial, type Playbook } from '../src/shared/model'
describe('evidence gate', () => {
  it('abstains with no verified rule', () =>
    expect(advise(initial.board, [])).toEqual([]))
  it('rejects old version', () => {
    const b = initial.board
    const p: Playbook = {
      id: b.strategy,
      version: 'test',
      rules: [
        {
          id: 'synthetic',
          enabled: true,
          version: '0.4',
          source: 'synthetic',
          timestamp: '00:01',
          evidence: 'verified',
          match: b,
          advice: 'test',
        },
      ],
    }
    expect(advise(b, [p])).toEqual([])
  })
})
