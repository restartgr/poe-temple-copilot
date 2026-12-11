import { describe, expect, it } from 'vitest'
import {
  exportRounds,
  sessionReducer,
  validGridSize,
} from '../src/renderer/src/session'
import {
  initial,
  schemaVersion,
  type Round,
  type Session,
} from '../src/shared/model'
import { parseHistory, parseSession } from '../src/shared/schema'

const syntheticRoom = { id: '10,10', type: 'Test Room', tier: 3, locked: false }
const board = {
  ...initial.board,
  size: 11,
  version: '0.5.5',
  rooms: [syntheticRoom],
}
const round: Round = {
  id: 'synthetic',
  schemaVersion,
  createdAt: '2026-01-01T00:00:00.000Z',
  gameVersion: '0.5.5',
  before: board,
  recommendations: [],
  actualActions: [],
  roomRemovals: [],
  strategyVersion: 'test',
  note: '',
}

describe('round snapshots', () => {
  it('records three snapshots and distinguishes room collapse from manual removal', () => {
    const second = { ...syntheticRoom, id: '10,9' }
    let session: Session = {
      ...initial,
      board: { ...board, rooms: [syntheticRoom, second] },
    }
    session = sessionReducer(session, {
      type: 'start',
      round: { ...round, before: session.board },
    })
    expect(
      sessionReducer(session, {
        type: 'removeRoom',
        id: second.id,
        kind: 'collapse',
      }),
    ).toBe(session)
    session = sessionReducer(session, {
      type: 'removeRoom',
      id: second.id,
      kind: 'manual',
    })
    session = sessionReducer(session, {
      type: 'mark',
      stage: 'afterPlacement',
      note: 'placed',
    })
    session = sessionReducer(session, {
      type: 'removeRoom',
      id: syntheticRoom.id,
      kind: 'collapse',
    })
    session = sessionReducer(session, {
      type: 'mark',
      stage: 'afterCollapse',
      note: 'collapsed',
    })
    expect(session.activeRoundId).toBeNull()
    expect(session.history[0]).toMatchObject({
      before: { rooms: [syntheticRoom, second] },
      afterPlacement: { rooms: [syntheticRoom] },
      afterCollapse: { rooms: [] },
      roomRemovals: [
        { kind: 'manual', room: second },
        { kind: 'collapse', room: syntheticRoom },
      ],
    })
    expect(parseSession(session)).toEqual(session)
  })

  it('round-trips one or all records without replacing the board or restarting imported rounds', () => {
    const rounds = parseHistory(
      JSON.parse(exportRounds([round, { ...round, id: 'second' }])),
    )
    const imported = sessionReducer(initial, { type: 'import', rounds })
    expect(imported).toMatchObject({
      board: initial.board,
      activeRoundId: null,
      history: rounds,
    })
    expect(sessionReducer(imported, { type: 'import', rounds: [round] })).toBe(
      imported,
    )
  })

  it('can undo an accidental round start without rolling back the working board', () => {
    const working = { ...initial, board }
    const started = sessionReducer(working, { type: 'start', round })
    expect(sessionReducer(started, { type: 'delete', id: round.id })).toEqual(
      working,
    )
  })

  it('rejects fractional sizes and prevents shrinking past existing rooms', () => {
    expect(validGridSize('9.5', board)).toBeUndefined()
    expect(validGridSize('9', board)).toBeUndefined()
    expect(validGridSize('11', board)).toBe(11)
  })
})
