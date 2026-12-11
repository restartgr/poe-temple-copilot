import { describe, expect, it } from 'vitest'
import { hydra } from '../src/advisor/hydra'
import { sessionReducer } from '../src/renderer/src/session'
import {
  initial,
  schemaVersion,
  type Board,
  type Playbook,
  type Round,
  type Session,
} from '../src/shared/model'
import { parseSession } from '../src/shared/schema'
import { hasMedallion, withoutSkippedCards } from '../src/shared/rooms'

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
  cards: ['Workshop', '路徑'],
}

describe('skipped room cards', () => {
  it('are left out of candidates but stay in the hand', () => {
    expect(hydra(withoutSkippedCards(board), [pack])).toHaveLength(4)
    const skipping = { ...board, skippedCards: ['魔像工坊'] }
    expect(withoutSkippedCards(skipping).cards).toEqual(['路徑'])
    expect(hydra(withoutSkippedCards(skipping), [pack])).toEqual([])
    expect(skipping.cards).toEqual(['Workshop', '路徑'])
  })

  it('are kept in snapshots and cleared when the round ends', () => {
    const round: Round = {
      id: 'synthetic',
      schemaVersion,
      createdAt: null,
      gameVersion: '0.5.5',
      before: board,
      availableCards: board.cards,
      recommendations: [],
      actualActions: [],
      actionDraft: '',
      placements: [],
      roomRemovals: [],
      strategyVersion: 'synthetic',
      userFeedback: '',
    }
    let session: Session = {
      ...initial,
      board: { ...board, skippedCards: ['Workshop'] },
      history: [round],
      activeRoundId: round.id,
    }
    session = sessionReducer(session, { type: 'mark', stage: 'afterPlacement' })
    expect(session.history[0].afterPlacement?.skippedCards).toEqual([
      'Workshop',
    ])
    session = sessionReducer(session, { type: 'mark', stage: 'afterCollapse' })
    expect(session.board.skippedCards).toBeUndefined()
    expect(session.board.cards).toEqual([])
    const saved = parseSession(JSON.parse(JSON.stringify(session)))
    expect(saved.history[0].afterPlacement?.skippedCards).toEqual(['Workshop'])
  })
})

describe('medallion counts', () => {
  it('persist by PoE2DB English name and reject unknown names', () => {
    const counted = {
      ...initial,
      board: { ...board, medallions: { "Puhuarte's Medallion": 2 } },
    }
    expect(parseSession(counted).board.medallions).toEqual({
      "Puhuarte's Medallion": 2,
    })
    expect(() =>
      parseSession({ ...initial, board: { ...board, medallions: { Foo: 1 } } }),
    ).toThrow()
    expect(() =>
      parseSession({
        ...initial,
        board: { ...board, medallions: { "Puhuarte's Medallion": -1 } },
      }),
    ).toThrow()
  })

  it('count either a recorded number or a note', () => {
    expect(hasMedallion(board, "Puhuarte's Medallion")).toBe(false)
    expect(
      hasMedallion(
        { ...board, medallions: { "Puhuarte's Medallion": 1 } },
        "Puhuarte's Medallion",
      ),
    ).toBe(true)
    expect(
      hasMedallion(
        { ...board, medallions: { "Puhuarte's Medallion": 0 } },
        "Puhuarte's Medallion",
      ),
    ).toBe(false)
    expect(
      hasMedallion(
        { ...board, badges: '普希瓦爾聖徽' },
        "Puhuarte's Medallion",
      ),
    ).toBe(true)
  })
})
