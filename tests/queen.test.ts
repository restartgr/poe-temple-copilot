import { describe, expect, it } from 'vitest'
import { queenEntrance, queenGate, queenRoute } from '../src/advisor/queen'
import {
  initial,
  schemaVersion,
  type Board,
  type Playbook,
  type Room,
  type Round,
} from '../src/shared/model'
import { parseSession } from '../src/shared/schema'
import { sessionReducer } from '../src/renderer/src/session'

const pack: Playbook = {
  id: 'queen-rush',
  version: 'synthetic',
  rules: [],
  candidateVersions: ['1.0', '0.5.5'],
  queen: {
    sourceVersion: '0.5.5',
    source: 'synthetic',
    chapters: { architect: '00:01', access: '00:02', atziri: '00:03' },
  },
}
const room = (id: string, type = '路徑'): Room => ({
  id,
  type,
  tier: 1,
  locked: false,
})
const base: Board = {
  ...initial.board,
  strategy: pack.id,
  version: '1.0.0',
  cards: ['路徑'],
  rooms: [room('5,4', '建築師之室')],
}
const plan = (board: Board, accessCells: string[] = [], canPlace = true) =>
  queenRoute(board, pack, { accessCells, canPlace })

describe('queen short route', () => {
  it('starts from the lower-left foyer and only with a path card', () => {
    expect(plan(base).candidates).toMatchObject([
      { cell: queenEntrance, anchor: 'foyer', stage: 'architect' },
    ])
    expect(plan({ ...base, cards: ['Smithy'] }).candidates).toEqual([])
    expect(plan({ ...base, size: 11 }).candidates).toEqual([])
    expect(plan({ ...base, version: '0.4' }).candidates).toEqual([])
    expect(plan({ ...base, rooms: [] }).message).toContain('标记建築師之室')
  })

  it('hangs a new Path only on a Path, never on a room', () => {
    // Synthetic: 8,4 Path from the Foyer, then a Smithy at 7,4 linked to it.
    const board: Board = {
      ...base,
      rooms: [...base.rooms, room(queenEntrance), room('7,4', 'Smithy')],
      edges: [[queenEntrance, '7,4']],
      queen: { goal: 'architect', foyerLinked: true },
    }
    const { candidates } = plan(board)
    expect(candidates.length).toBeGreaterThan(0)
    expect(candidates.every(({ anchor }) => anchor === queenEntrance)).toBe(
      true,
    )
  })

  it('does not treat recorded but unconnected rooms as a new branch', () => {
    const board: Board = {
      ...base,
      rooms: [...base.rooms, room(queenEntrance), room('6,4')],
      queen: { goal: 'architect' },
    }
    expect(plan(board).candidates).toEqual([])
    const linked = {
      ...board,
      queen: { goal: 'architect' as const, foyerLinked: true },
    }
    expect(
      plan(linked).candidates.every(({ anchor }) => anchor === queenEntrance),
    ).toBe(true)
    expect(
      plan({ ...linked, reservedCells: ['7,4'] }).candidates.some(
        ({ cell }) => cell === '7,4',
      ),
    ).toBe(false)
  })

  it('allows only marked access locations from the special console, without making up edges', () => {
    const board = { ...base, cards: ['皇家通道室'] }
    expect(plan(board).candidates).toEqual([])
    expect(
      plan({ ...board, reservedCells: ['0,3'] }, ['0,3', '1,4', '5,4'], false)
        .candidates,
    ).toMatchObject([{ cell: '1,4', anchor: 'unlinked', stage: 'access' }])
  })

  it('requires both connections and then actual access room completion before suggesting the boss', () => {
    const path = Array.from({ length: 9 }, (_, index) => room(`${index},4`))
    const rooms = [...path, room('1,3', '皇家通道室')]
    const edges: Board['edges'] = path
      .slice(1)
      .map(({ id }, index) => [path[index].id, id])
    const board: Board = {
      ...base,
      rooms,
      edges,
      queen: { goal: 'atziri', foyerLinked: true },
    }
    expect(plan(board).canConfirmAccess).toBeUndefined()
    const accessLinked: Board = { ...board, edges: [...edges, ['1,4', '1,3']] }
    expect(plan(accessLinked).message).toContain('真的接到阿茲里的密室')
    const both: Board = {
      ...accessLinked,
      queen: { ...board.queen!, queenLinked: true },
    }
    expect(plan(both).canConfirmAccess).toBe('1,3')
    expect(
      plan({ ...both, queen: { ...both.queen!, accessDone: '1,3' } }).message,
    ).toContain('阿茲里的聖徽带到检查点')
    const broken: Board = {
      ...both,
      edges: both.edges.filter((edge) => !edge.includes(queenGate)),
    }
    expect(plan(broken).canConfirmAccess).toBeUndefined()
  })

  it('only confirms guide placements inside an active round', () => {
    const current = { ...initial, board: base }
    const starting = plan(base).candidates[0]
    expect(
      sessionReducer(current, {
        type: 'place',
        placement: starting,
        room: room(queenEntrance),
      }),
    ).toBe(current)
  })

  it('persists foyer and console placements without storing fictional coordinates as board edges', () => {
    const round: Round = {
      id: 'synthetic',
      schemaVersion,
      createdAt: null,
      gameVersion: '1.0',
      before: base,
      availableCards: [],
      recommendations: [],
      actualActions: [],
      actionDraft: '',
      placements: [],
      roomRemovals: [],
      strategyVersion: pack.version,
      userFeedback: '',
    }
    const current = {
      ...initial,
      board: base,
      history: [round],
      activeRoundId: round.id,
    }
    const starting = plan(base).candidates[0]
    const rooted = sessionReducer(current, {
      type: 'place',
      placement: starting,
      room: room(queenEntrance),
    })
    expect(rooted.board.queen?.foyerLinked).toBe(true)
    expect(rooted.board.edges).toEqual([])
    expect(rooted.history[0].placements).toMatchObject([{ anchor: 'foyer' }])
    const consoleBoard = { ...rooted.board, cards: ['Royal Access Chamber'] }
    const candidate = plan(consoleBoard, ['1,4'], false).candidates[0]
    const placed = sessionReducer(
      {
        ...rooted,
        board: consoleBoard,
        history: [{ ...rooted.history[0], afterPlacement: rooted.board }],
      },
      {
        type: 'place',
        placement: candidate,
        room: room('1,4', 'Royal Access Chamber'),
      },
    )
    const persisted = parseSession(JSON.parse(JSON.stringify(placed)))
    expect(persisted.board.edges).toEqual([])
    expect(persisted.board.rooms).toContainEqual(
      room('1,4', 'Royal Access Chamber'),
    )
    expect(persisted.history[0].placements.at(-1)).toMatchObject({
      cell: '1,4',
      anchor: 'unlinked',
    })
    expect(persisted.history[0].afterPlacement?.rooms).not.toContainEqual(
      room('1,4', 'Royal Access Chamber'),
    )
  })

  describe('short-route heuristics', () => {
    const linked = (
      rooms: Room[],
      edges: Board['edges'],
      cards: string[],
      goal: 'architect' | 'atziri' = 'architect',
    ): Board => ({
      ...base,
      rooms,
      edges,
      cards,
      queen: { goal, foyerLinked: true },
    })

    it('prefers the central column only between equally short cells (STRAT-BR-1)', () => {
      const { candidates } = plan(
        linked([room('8,4'), room('6,2', '建築師之室')], [], ['路徑']),
      )
      expect(candidates.map(({ cell }) => cell)).toEqual(['7,4', '8,3', '8,5'])
      expect(candidates[0].reason).toContain('STRAT-BR-1')
      expect(candidates[1].reason).not.toContain('STRAT-BR-1')
    })

    it('warns about and ranks down a Path that closes a loop (STRAT-BR-2)', () => {
      const { candidates } = plan(
        linked(
          [room('8,4'), room('7,4'), room('7,3'), room('3,1', '建築師之室')],
          [
            ['8,4', '7,4'],
            ['7,4', '7,3'],
          ],
          ['路徑'],
        ),
      )
      const loop = candidates.find(({ cell }) => cell === '8,3')!
      expect(loop.reason).toContain('闭环')
      expect(candidates.indexOf(loop)).toBeGreaterThan(
        candidates.findIndex(({ cell }) => cell === '6,4'),
      )
    })

    it('keeps the Royal Access Chamber unlinked outside the Atziri run (PROG-4)', () => {
      const result = plan(
        linked(
          [
            room('8,4'),
            room('7,4'),
            room('6,3', '皇家通道室'),
            room('4,4', '建築師之室'),
          ],
          [['8,4', '7,4']],
          ['路徑', 'Commander'],
        ),
      )
      const early = result.candidates.filter(({ reason }) =>
        reason.includes('PROG-4'),
      )
      expect(early.map(({ cell }) => cell).sort()).toEqual(['6,4', '7,3'])
      expect(result.candidates.slice(-2)).toEqual(expect.arrayContaining(early))
      expect(result.message).toContain('PROG-7')
      expect(result.message).toContain('不要放在主路上')
    })

    it('says when the Royal Access Chamber is offered and when to link it (CARD-6, PROG-4)', () => {
      expect(
        plan(
          linked(
            [room('8,4'), room('7,4', '建築師之室')],
            [['8,4', '7,4']],
            ['路徑'],
          ),
        ).message,
      ).toContain('区域等级达到 75')
      expect(
        plan(
          linked(
            [
              room('8,4'),
              room('7,4'),
              room('3,3', '皇家通道室'),
              room('4,4', '建築師之室'),
            ],
            [['8,4', '7,4']],
            ['路徑'],
            'atziri',
          ),
        ).message,
      ).toContain('同一轮')
    })
  })
})
