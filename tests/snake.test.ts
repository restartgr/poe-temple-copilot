import { describe, expect, it } from 'vitest'
import {
  initial,
  schemaVersion,
  type Board,
  type Playbook,
  type Round,
} from '../src/shared/model'
import { snake } from '../src/advisor/snake'

const pack: Playbook = {
  id: 'monster-snake',
  version: 'test',
  candidateVersions: ['0.5.5', '1.0'],
  rules: [],
  snake: {
    source: 'synthetic',
    sourceVersion: '0.5.5',
    timestamp: '00:01',
    outer: {
      id: 'synthetic-outer',
      timestamp: '00:01',
      priority: 20,
      explanation: 'test',
      anchors: ['Garrison'],
      card: 'Commander',
    },
    repair: {
      id: 'synthetic-repair',
      timestamp: '00:02',
      priority: 30,
      explanation: 'test',
    },
  },
}
const board: Board = {
  ...initial.board,
  strategy: pack.id,
  version: '1.0',
  snakeStage: 'outer',
  cards: ['Commander', 'Commander'],
  rooms: [
    { id: '8,2', type: 'Path', tier: 1, locked: false },
    { id: '8,3', type: 'Garrison', tier: 1, locked: false },
  ],
  edges: [['8,2', '8,3']],
}

describe('snake trial rules', () => {
  it('offers a deduplicated outer extension from a selected connected tip and obeys reserves', () => {
    expect(snake(board, pack, '8,3')).toMatchObject([
      {
        cell: '8,4',
        anchor: '8,3',
        card: 'Commander',
        stage: 'outer',
        evidence: 'candidate',
      },
    ])
    expect(snake({ ...board, reservedCells: ['8,4'] }, pack, '8,3')).toEqual([])
    expect(snake({ ...board, snakeStage: 'inner' }, pack, '8,3')).toEqual([])
    expect(snake({ ...board, version: '0.4' }, pack, '8,3')).toEqual([])
    expect(snake(board, pack, '8,2')).toEqual([])
  })

  it('follows extra rings and alternate tip cards from synthetic data', () => {
    const ringed: Playbook = {
      ...pack,
      snake: {
        ...pack.snake!,
        outer: {
          ...pack.snake!.outer,
          rings: 2,
          alternates: [
            {
              id: 'synthetic-alt',
              source: 'synthetic',
              timestamp: '00:03',
              explanation: 'test',
              card: 'Garrison',
              anchors: ['Commander'],
            },
          ],
        },
      },
    }
    const inner: Board = {
      ...board,
      cards: ['Garrison'],
      rooms: [
        { id: '7,2', type: 'Path', tier: 1, locked: false },
        { id: '7,3', type: 'Commander', tier: 1, locked: false },
      ],
      edges: [['7,2', '7,3']],
    }
    const cells = snake(inner, ringed, '7,3').map(({ cell, card, ruleId }) => [
      cell,
      card,
      ruleId,
    ])
    expect(cells).toContainEqual(['7,4', 'Garrison', 'synthetic-alt'])
    expect(cells.every(([cell]) => cell !== '6,3')).toBe(true)
    expect(snake(inner, pack, '7,3')).toEqual([])
  })

  it('repairs only a confirmed single-edge loss with an unchanged surviving endpoint', () => {
    const lost = { id: '8,4', type: 'Commander', tier: 1, locked: false }
    const prior: Board = {
      ...board,
      rooms: [...board.rooms, lost],
      edges: [...board.edges, ['8,3', '8,4']],
    }
    const round: Round = {
      id: 'test',
      schemaVersion,
      createdAt: null,
      before: prior,
      afterPlacement: prior,
      afterCollapse: board,
      gameVersion: '1.0',
      strategyVersion: pack.version,
      availableCards: [],
      recommendations: [],
      actualActions: [],
      actionDraft: '',
      placements: [],
      roomRemovals: [{ kind: 'collapse', room: lost }],
      userFeedback: '',
    }
    const current = { ...board, snakeStage: 'maintenance' as const }
    expect(snake(current, pack, '', round)).toMatchObject([
      { cell: '8,4', stage: 'repair' },
    ])
    expect(
      snake(current, pack, '', {
        ...round,
        roomRemovals: [{ kind: 'manual', room: lost }],
      }),
    ).toEqual([])
    expect(
      snake(current, pack, '', { ...round, gameVersion: '0.5.5' }),
    ).toEqual([])
    expect(
      snake(
        { ...current, rooms: [...board.rooms, { ...lost, type: 'Path' }] },
        pack,
        '',
        round,
      ),
    ).toEqual([])
    expect(snake({ ...current, cards: [] }, pack, '', round)).toEqual([])
  })
})
