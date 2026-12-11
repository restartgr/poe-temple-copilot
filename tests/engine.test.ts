import { describe, expect, it } from 'vitest'
import {
  anchorFor,
  bestMoves,
  planHand,
  quipolatlTarget,
} from '../src/advisor/engine'
import {
  initial,
  type Board,
  type Playbook,
  type Room,
} from '../src/shared/model'

// Synthetic boards only. Coordinates are row,col; the Foyer touches 8,4.
const hydraPack: Playbook = {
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
const room = (id: string, type: string, tier = 1): Room => ({
  id,
  type,
  tier,
  locked: false,
})
const board = (rooms: Room[], cards: string[]): Board => ({
  ...initial.board,
  strategy: 'smithy-hydra',
  version: '0.5.5',
  rooms,
  edges: [],
  cards,
})
const spine = [room('8,4', 'Path'), room('7,4', 'Path')]

describe('rule engine', () => {
  it('puts a Golem Works next to a linked Smithy before a weaker room', () => {
    const plan = planHand(
      board([...spine, room('7,3', 'Smithy')], ['Garrison', 'Golem Works']),
      hydraPack,
    )
    expect(plan.steps[0].card).toBe('Golem Works')
    expect(plan.steps[0].reason).toContain('7,3 鑄造師 1→2 階')
    expect(plan.steps.map(({ card }) => card)).toEqual([
      'Golem Works',
      'Garrison',
    ])
    expect(plan.kept).toEqual([])
  })

  it('starts an empty board from the Foyer', () => {
    const plan = planHand(board([], ['Smithy', 'Path']), hydraPack)
    expect(plan.steps[0]).toMatchObject({ cell: '8,4', anchor: 'foyer' })
    expect(plan.steps.length).toBeGreaterThanOrEqual(1)
  })

  it('keeps cards that add nothing', () => {
    const plan = planHand(board(spine, ['Path']), hydraPack)
    expect(plan.steps).toEqual([])
    expect(plan.kept).toEqual(['Path'])
  })

  it('links a stranded room with a Path', () => {
    const [move] = bestMoves(
      board([...spine, room('5,4', 'Smithy')], ['Path']),
      hydraPack,
    )
    expect(move.cell).toBe('6,4')
    expect(move.gain).toBeGreaterThan(3)
  })

  it('converts a Garrison next to a Spymaster', () => {
    const [move] = bestMoves(
      board([...spine, room('7,3', 'Garrison')], ['Spymaster']),
      undefined,
    )
    expect(move.reason).toContain('转为軍團營房')
  })

  it('follows the placement limits', () => {
    const b = board(
      [...spine, room('7,3', 'Garrison'), room('7,2', 'Commander')],
      ['Spymaster', 'Smithy'],
    )
    expect(anchorFor(b, 'Spymaster', '6,3')).toBeUndefined()
    // A Smithy has no link to a Garrison and needs a Path.
    expect(anchorFor(b, 'Smithy', '6,3')).toBeUndefined()
    expect(anchorFor(b, 'Smithy', '6,4')).toEqual({ id: '7,4', label: '7,4' })
    expect(anchorFor(b, 'Royal Access Chamber', '6,4')).toBeUndefined()
    expect(
      anchorFor({ ...b, reservedCells: ['6,4'] }, 'Smithy', '6,4'),
    ).toBeUndefined()
  })

  it('counts Garrisons for a Commander', () => {
    const [move] = bestMoves(
      board(
        [
          ...spine,
          room('6,3', 'Path'),
          room('6,2', 'Garrison'),
          room('7,3', 'Garrison'),
        ],
        ['Commander'],
      ),
      undefined,
    )
    expect(move.cell).toBe('7,2')
    expect(move.reason).toContain('新房间 1→2 階')
  })

  it('points Quipolatl at a focused room below the cap', () => {
    expect(
      quipolatlTarget(
        board([...spine, room('7,3', 'Smithy'), room('7,5', 'Garrison')], []),
        hydraPack,
      ),
    ).toEqual({ id: '7,3', gain: 3 })
  })
})
