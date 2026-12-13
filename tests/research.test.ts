import { describe, expect, it } from 'vitest'
import { sessionReducer } from '../src/renderer/src/session'
import {
  initial,
  schemaVersion,
  type Round,
  type Session,
} from '../src/shared/model'
import { parseHistory, parseSession } from '../src/shared/schema'
import { diffBoards, withStepLog } from '../src/research/steps'
import {
  collapseSummary,
  researchSamples,
  samplesCsv,
} from '../src/research/collapse'

// Synthetic boards only. Room names are real kinds so the Foyer link rules apply.
const foyerPath = { id: '8,4', type: 'Path', tier: 1, locked: false }
const midPath = { id: '7,4', type: 'Path', tier: 1, locked: false }
const garrison = { id: '6,4', type: 'Garrison', tier: 1, locked: false }
const board = {
  ...initial.board,
  version: '0.5.5',
  rooms: [foyerPath, midPath],
}

function clock() {
  let tick = 0
  return () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++ * 20)).toISOString()
}

const round = (before: Session['board']): Round => ({
  id: 'synthetic-research',
  schemaVersion,
  createdAt: '2026-01-01T00:00:00.000Z',
  gameVersion: '0.5.5',
  before,
  availableCards: [],
  recommendations: [],
  actualActions: [],
  actionDraft: '',
  placements: [],
  roomRemovals: [],
  strategyVersion: 'test',
  userFeedback: '',
})

function playRound() {
  const reduce = withStepLog(sessionReducer, clock())
  let session: Session = { ...initial, board }
  session = reduce(session, { type: 'start', round: round(session.board) })
  session = reduce(session, {
    type: 'board',
    patch: { rooms: [...session.board.rooms, garrison] },
    advice: ['计划1：Garrison → 6,4'],
  })
  session = reduce(session, { type: 'stepNote', note: '徽章用在 6,4' })
  session = reduce(session, { type: 'mark', stage: 'afterPlacement' })
  session = reduce(session, {
    type: 'removeRoom',
    id: '7,4',
    kind: 'collapse',
    becamePath: false,
  })
  session = reduce(session, { type: 'mark', stage: 'afterCollapse' })
  return session
}

describe('round step log', () => {
  it('logs every round action in order with phase, diff and advice', () => {
    const session = playRound()
    const steps = session.history[0].steps ?? []
    expect(steps.map(({ action, phase }) => [action, phase])).toEqual([
      ['start', 'placing'],
      ['board', 'placing'],
      ['stepNote', 'placing'],
      ['mark', 'placing'],
      ['removeRoom', 'collapsing'],
      ['mark', 'collapsing'],
    ])
    expect(steps.map(({ seq }) => seq)).toEqual([1, 2, 3, 4, 5, 6])
    expect(steps[1].diff?.roomsAdded).toEqual([garrison])
    expect(steps[1].advice).toEqual(['计划1：Garrison → 6,4'])
    expect(steps[2].note).toBe('徽章用在 6,4')
    expect(steps[4].diff?.roomsRemoved).toEqual([midPath])
  })

  it('merges quick text edits and ignores edits outside a round', () => {
    const reduce = withStepLog(sessionReducer, () => '2026-01-01T00:00:00.000Z')
    let session: Session = { ...initial, board }
    session = reduce(session, { type: 'board', patch: { badges: 'x' } })
    expect(session.history).toEqual([])
    session = reduce(session, { type: 'start', round: round(session.board) })
    session = reduce(session, { type: 'board', patch: { badges: 'a' } })
    session = reduce(session, { type: 'board', patch: { badges: 'ab' } })
    const steps = session.history[0].steps ?? []
    expect(steps).toHaveLength(2)
    expect(steps[1].diff?.fields).toEqual({ badges: 'ab' })
  })

  it('survives a save and reload', () => {
    const session = playRound()
    const loaded = parseSession(JSON.parse(JSON.stringify(session)))
    expect(loaded.history[0].steps).toEqual(session.history[0].steps)
    expect(
      parseHistory({ schemaVersion: 3, rounds: [round(board)] })[0].steps,
    ).toBeUndefined()
  })

  it('diffs cards by copies', () => {
    expect(
      diffBoards(
        { ...board, cards: ['Path', 'Path', 'Garrison'] },
        { ...board, cards: ['Path', 'Smithy'] },
      ),
    ).toEqual({ cardsAdded: ['Smithy'], cardsRemoved: ['Path', 'Garrison'] })
  })
})

describe('collapse samples', () => {
  it('describes each room on the opened board and its outcome', () => {
    const session = playRound()
    const samples = researchSamples(session.history)
    const byCell = new Map(samples.map((sample) => [sample.cell, sample]))
    expect(samples).toHaveLength(3)
    expect(byCell.get('7,4')).toMatchObject({
      outcome: 'removed',
      foyerHops: 1,
      dependents: 1,
      chainEnd: false,
      placedThisRound: false,
    })
    expect(byCell.get('6,4')).toMatchObject({
      outcome: 'kept',
      foyerHops: 2,
      dependents: 0,
      chainEnd: true,
      placedThisRound: true,
    })
    expect(
      collapseSummary(session.history[0], session.history).affected,
    ).toHaveLength(1)
    const csv = samplesCsv(samples).trim().split('\n')
    expect(csv).toHaveLength(4)
    expect(csv[0]).toContain('outcome')
  })

  it('tells a room that became a Path apart from one that vanished', () => {
    const reduce = withStepLog(sessionReducer, clock())
    let session: Session = {
      ...initial,
      board: { ...board, rooms: [foyerPath, midPath, garrison] },
    }
    session = reduce(session, { type: 'start', round: round(session.board) })
    session = reduce(session, { type: 'mark', stage: 'afterPlacement' })
    session = reduce(session, {
      type: 'board',
      patch: {
        rooms: session.board.rooms.map((room) =>
          room.id === '7,4'
            ? room
            : room.id === '6,4'
              ? { ...room, type: 'Path' }
              : room,
        ),
      },
    })
    session = reduce(session, { type: 'mark', stage: 'afterCollapse' })
    const [sample] = researchSamples(session.history).filter(
      ({ cell }) => cell === '6,4',
    )
    expect(sample.outcome).toBe('becamePath')
  })
})
