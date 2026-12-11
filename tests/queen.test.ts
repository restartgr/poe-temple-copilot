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
const room = (id: string, type = '通道'): Room => ({
  id,
  type,
  tier: 1,
  locked: false,
})
const base: Board = {
  ...initial.board,
  strategy: pack.id,
  version: '1.0.0',
  cards: ['通道'],
  rooms: [room('5,4', 'Architect')],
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
    expect(plan({ ...base, rooms: [] }).message).toContain('标记建筑师')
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
    const board = { ...base, cards: ['觐见厅'] }
    expect(plan(board).candidates).toEqual([])
    expect(
      plan({ ...board, reservedCells: ['0,3'] }, ['0,3', '1,4', '5,4'], false)
        .candidates,
    ).toMatchObject([{ cell: '1,4', anchor: 'unlinked', stage: 'access' }])
  })

  it('requires both connections and then actual access room completion before suggesting the boss', () => {
    const path = Array.from({ length: 9 }, (_, index) => room(`${index},4`))
    const rooms = [...path, room('1,3', '觐见厅')]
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
    const onlyQueen: Board = {
      ...board,
      queen: { ...board.queen!, queenLinked: true },
    }
    expect(plan(onlyQueen).canConfirmAccess).toBeUndefined()
    expect(plan(onlyQueen).candidates[0]).toMatchObject({ stage: 'access' })
    expect(plan(onlyQueen).message).toContain('觐见厅')
    const withoutAccess: Board = { ...onlyQueen, rooms: path }
    expect(plan(withoutAccess).message).toContain('棋盘没有觐见厅')
    expect(plan(withoutAccess).candidates).toEqual([])
    const accessLinked: Board = { ...board, edges: [...edges, ['1,4', '1,3']] }
    expect(plan(accessLinked).message).toContain('真的接到女王房')
    const both: Board = {
      ...accessLinked,
      queen: { ...board.queen!, queenLinked: true },
    }
    expect(plan(both).canConfirmAccess).toBe('1,3')
    expect(
      plan({ ...both, queen: { ...both.queen!, accessDone: '1,3' } }).message,
    ).toContain('女王门已开启')
    const broken: Board = {
      ...both,
      edges: both.edges.filter((edge) => !edge.includes(queenGate)),
    }
    expect(plan(broken).canConfirmAccess).toBeUndefined()
  })

  it('persists foyer and console placements without storing fictional coordinates as board edges', () => {
    const current = { ...initial, board: base }
    const starting = plan(base).candidates[0]
    const rooted = sessionReducer(current, {
      type: 'place',
      placement: starting,
      room: room(queenEntrance),
    })
    expect(rooted.board.queen?.foyerLinked).toBe(true)
    expect(rooted.board.edges).toEqual([])
    const consoleBoard = { ...rooted.board, cards: ['Royal Access Chamber'] }
    const candidate = plan(consoleBoard, ['1,4'], false).candidates[0]
    const round: Round = {
      id: 'synthetic',
      schemaVersion,
      createdAt: null,
      gameVersion: '1.0',
      before: base,
      afterPlacement: rooted.board,
      availableCards: [],
      recommendations: [],
      actualActions: [],
      actionDraft: '',
      placements: [],
      roomRemovals: [],
      strategyVersion: pack.version,
      userFeedback: '',
    }
    const placed = sessionReducer(
      {
        ...rooted,
        board: consoleBoard,
        history: [round],
        activeRoundId: round.id,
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
    expect(persisted.history[0].placements[0]).toMatchObject({
      cell: '1,4',
      anchor: 'unlinked',
    })
    expect(persisted.history[0].afterPlacement?.rooms).not.toContainEqual(
      room('1,4', 'Royal Access Chamber'),
    )
  })
})
