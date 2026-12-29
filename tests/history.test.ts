import { describe, expect, it } from 'vitest'
import {
  archivableRounds,
  earlyLosses,
  earlyLossRound,
  exportRounds,
  reopenableRound,
  roundNumber,
  sessionReducer,
  type SessionAction,
  validGridSize,
  withCurrentVersion,
} from '../src/renderer/src/session'
import {
  initial,
  schemaVersion,
  type Round,
  type Session,
} from '../src/shared/model'
import { parseHistory, parseSession } from '../src/shared/schema'
import { withStepLog } from '../src/research/steps'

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
  actionDraft: '',
  placements: [],
  roomRemovals: [],
  strategyVersion: 'test',
  userFeedback: '',
  availableCards: [],
}

describe('round snapshots', () => {
  it('records a collapsing room that turns into a Path', () => {
    let session: Session = sessionReducer(
      { ...initial, board },
      { type: 'start', round: { ...round, before: board } },
    )
    session = sessionReducer(session, { type: 'mark', stage: 'afterPlacement' })
    session = sessionReducer(session, {
      type: 'removeRoom',
      id: syntheticRoom.id,
      kind: 'collapse',
      becamePath: true,
    })
    expect(session.board.rooms).toEqual([
      { id: syntheticRoom.id, type: 'Path', tier: 1, locked: false },
    ])
    expect(session.history[0].roomRemovals).toEqual([
      { kind: 'collapse', room: syntheticRoom, becamePath: true },
    ])
    expect(parseSession(session)).toEqual(session)
  })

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
      type: 'draft',
      id: round.id,
      note: 'placed',
    })
    session = sessionReducer(session, { type: 'mark', stage: 'afterPlacement' })
    session = sessionReducer(session, {
      type: 'removeRoom',
      id: syntheticRoom.id,
      kind: 'collapse',
    })
    session = sessionReducer(session, {
      type: 'draft',
      id: round.id,
      note: 'collapsed',
    })
    session = sessionReducer(session, { type: 'mark', stage: 'afterCollapse' })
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

it('persists drafts and prevents a live round from silently changing versions', () => {
  const working = { ...initial, board }
  let session = sessionReducer(working, { type: 'start', round })
  session = sessionReducer(session, {
    type: 'draft',
    id: round.id,
    note: 'in progress',
  })
  session = sessionReducer(session, {
    type: 'board',
    patch: { version: '1.0' },
  })
  expect(session.board.version).toBe('0.5.5')
  expect(
    parseSession(JSON.parse(JSON.stringify(session))).history[0].actionDraft,
  ).toBe('in progress')
  const marked = sessionReducer(session, {
    type: 'mark',
    stage: 'afterPlacement',
  })
  expect(marked.history[0]).toMatchObject({
    actionDraft: '',
    actualActions: ['in progress'],
  })
  const legacyMixed = { ...round, afterPlacement: { ...board, version: '1.0' } }
  expect(
    parseSession({ ...session, history: [legacyMixed] }).history[0].gameVersion,
  ).toBeNull()
})

it('records a confirmed suggested room, edge and source atomically', () => {
  const working = {
    ...initial,
    board: { ...board, cards: ['Workshop', 'Golem Works', 'Depot'] },
  }
  const started = sessionReducer(working, {
    type: 'start',
    round: { ...round, before: working.board },
  })
  const placement = {
    cell: '10,9',
    card: 'Golem Works',
    anchor: '10,10',
    evidence: 'candidate' as const,
    source: 'synthetic',
    timestamp: '00:01',
  }
  const action = {
    type: 'place' as const,
    placement,
    room: { ...syntheticRoom, id: '10,9', type: 'Workshop' },
  }
  const recorded = sessionReducer(started, action)
  expect(recorded.board).toMatchObject({
    rooms: [syntheticRoom, action.room],
    edges: [['10,10', '10,9']],
    cards: ['Golem Works', 'Depot'],
  })
  expect(recorded.history[0].placements).toEqual([placement])
  expect(sessionReducer(recorded, action)).toBe(recorded)
  const placed = sessionReducer(recorded, {
    type: 'mark',
    stage: 'afterPlacement',
  })
  const done = sessionReducer(placed, { type: 'mark', stage: 'afterCollapse' })
  expect(done.board.cards).toEqual([])
  expect(done.history[0].afterCollapse?.cards).toEqual(['Golem Works', 'Depot'])
})

it('reads schema 1 exports and initializes the new draft and placement fields', () => {
  const { actionDraft, placements, ...legacyRound } = round
  const [loaded] = parseHistory({
    schemaVersion: 1,
    rounds: [{ ...legacyRound, schemaVersion: 1 }],
  })
  expect(loaded).toMatchObject({ schemaVersion, actionDraft, placements })
})

describe('fixed game version', () => {
  it('moves an idle working board to the live version but keeps a running round', () => {
    for (const version of ['', '0.5.5']) {
      expect(
        withCurrentVersion({ ...initial, board: { ...board, version } }).board
          .version,
      ).toBe('1.0')
    }
    const running: Session = {
      ...initial,
      board,
      history: [round],
      activeRoundId: round.id,
    }
    expect(withCurrentVersion(running)).toBe(running)
  })
})

it('retains temporary paths across reload and clears the tag on removal', () => {
  const b = { ...initial.board, cards: ['Path'] }
  let session = sessionReducer(
    { ...initial, board: b },
    { type: 'start', round: { ...round, before: b } },
  )
  session = sessionReducer(session, {
    type: 'place',
    room: { id: '8,4', tier: 1, type: 'Path', locked: false },
    placement: {
      cell: '8,4',
      anchor: 'foyer',
      card: 'Path',
      ruleId: 'snake-refresh',
      evidence: 'candidate',
      stage: 'plan',
      source: 'synthetic',
      timestamp: 'P.08',
    },
  })
  session = parseSession(session)
  expect(session.board.refreshPaths).toEqual(['8,4'])
  session = sessionReducer(session, {
    type: 'removeRoom',
    id: '8,4',
    kind: 'manual',
  })
  expect(session.board.refreshPaths).toEqual([])
})

it('spends only the confirmed room medallion, leaving hand cards unchanged', () => {
  const b = {
    ...initial.board,
    cards: ['Garrison', 'Commander'],
    rooms: [{ id: '8,4', type: 'Path', tier: 1, locked: false }],
    medallions: { "Uromoti's Medallion": 2 },
    uromotiRooms: ['smithy', 'garrison'],
  }
  const started = sessionReducer(
    { ...initial, board: b },
    { type: 'start', round: { ...round, before: b } },
  )
  const placed = sessionReducer(started, {
    type: 'place',
    room: { id: '8,5', tier: 1, type: 'garrison', locked: false },
    placement: {
      cell: '8,5',
      anchor: '8,4',
      card: 'garrison',
      ruleId: 'snake-refresh-medallion',
      evidence: 'candidate',
      stage: 'plan',
      source: 'synthetic',
      timestamp: 'P.08',
    },
  })
  expect(placed.board.cards).toEqual(b.cards)
  expect(placed.board.uromotiRooms).toEqual(['smithy'])
  expect(placed.board.medallions).toEqual({ "Uromoti's Medallion": 1 })
  expect(parseSession(placed).board.refreshPaths).toEqual(['8,5'])
})

it('takes back a loss recorded by mistake', () => {
  const rooms = ['8,4', '8,3', '8,2'].map((id) => ({
    id,
    type: id === '8,4' ? 'Path' : 'Garrison',
    tier: 2,
    locked: false,
  }))
  const edges: [string, string][] = [
    ['8,4', '8,3'],
    ['8,3', '8,2'],
  ]
  const board = { ...initial.board, version: '1.0', rooms, edges }
  const start = (['start', 'mark'] as const).reduce(
    (session: Session, type) =>
      sessionReducer(
        session,
        type === 'start'
          ? { type, round: { ...round, before: board } }
          : { type, stage: 'afterPlacement' },
      ),
    { ...initial, board },
  )
  for (const becamePath of [undefined, true]) {
    const lost = sessionReducer(start, {
      type: 'removeRoom',
      id: '8,3',
      kind: 'collapse',
      becamePath,
    })
    expect(lost.history[0].roomRemovals).toHaveLength(1)
    const back = sessionReducer(lost, { type: 'restoreRoom', id: '8,3' })
    expect(back.history[0].roomRemovals).toEqual([])
    expect(back.board.rooms).toHaveLength(3)
    expect(back.board.rooms).toContainEqual(rooms[1])
    expect(back.board.edges).toHaveLength(2)
  }
  expect(sessionReducer(start, { type: 'restoreRoom', id: '8,3' })).toBe(start)
})

describe('going back to a round ended too early', () => {
  const at = (id: string, type = 'Garrison') => ({
    id,
    type,
    tier: 1,
    locked: false,
  })
  const opened = {
    ...initial.board,
    version: '1.0',
    cards: ['Commander'],
    rooms: [
      at('8,4', 'Path'),
      at('8,3'),
      at('8,2'),
      at('8,1'),
      at('1,6', 'Architect'),
    ],
    edges: [
      ['8,4', '8,3'],
      ['8,3', '8,2'],
      ['8,2', '8,1'],
    ] as [string, string][],
  }
  const run = (session: Session, ...actions: SessionAction[]) =>
    actions.reduce(withStepLog(sessionReducer), session)
  const start = (id: string, before = opened): SessionAction => ({
    type: 'start',
    round: { ...round, id, before, gameVersion: '1.0' },
  })
  const lose = (id: string): SessionAction => ({
    type: 'removeRoom',
    id,
    kind: 'collapse',
  })
  const end: SessionAction = { type: 'mark', stage: 'afterCollapse' }
  const ended = run(
    { ...initial, board: opened },
    start('one'),
    { type: 'mark', stage: 'afterPlacement' },
    lose('8,1'),
    end,
  )

  it('adopts hand edits, takes more losses and keeps the next hand', () => {
    const edited = run(
      ended,
      { type: 'board', patch: { cards: ['Commander', 'Smithy'] } },
      { type: 'removeRoom', id: '8,2', kind: 'manual' },
      {
        type: 'board',
        patch: {
          rooms: [
            at('8,4', 'Path'),
            at('8,3', 'Path ↗↙'),
            at('2,5', 'Architect'),
          ],
        },
      },
    )
    const back = parseSession(run(edited, { type: 'reopen' }))
    expect(back.activeRoundId).toBe('one')
    expect(back.history[0].afterCollapse).toBeUndefined()
    expect(
      back.history[0].roomRemovals.map(({ room, becamePath }) => [
        room.id,
        !!becamePath,
      ]),
    ).toEqual([
      ['8,1', false],
      ['8,3', true],
      ['8,2', false],
    ])
    expect(back.history[0].steps?.at(-1)?.label).toContain('回到本轮补填塌房')
    const done = run(back, { type: 'restoreRoom', id: '8,2' }, lose('8,4'), end)
    expect(done.activeRoundId).toBeNull()
    expect(done.board.cards).toEqual(['Commander', 'Smithy'])
    expect(done.history[0].afterCollapse?.cards).toEqual(['Commander'])
    expect(done.history[0].afterCollapse?.rooms.map(({ id }) => id)).toEqual([
      '8,3',
      '2,5',
      '8,2',
    ])
    expect(done.history[0].roomRemovals.map(({ room }) => room.id)).toEqual([
      '8,1',
      '8,3',
      '8,4',
    ])
    expect(reopenableRound(done)?.id).toBe('one')
  })

  it('drops a next round that was only started, and refuses once cards were placed', () => {
    const next = run(
      ended,
      { type: 'board', patch: { cards: ['Smithy'] } },
      start('two', ended.board),
    )
    const back = run(next, { type: 'reopen' })
    expect(back.history.map(({ id }) => id)).toEqual(['one'])
    expect(back.board.cards).toEqual(['Smithy'])
    expect(back.history[0].roomRemovals).toEqual(ended.history[0].roomRemovals)

    const placed = {
      ...next,
      history: next.history.map((item) =>
        item.id === 'two'
          ? { ...item, placements: [{} as Round['placements'][number]] }
          : item,
      ),
    }
    expect(sessionReducer(placed, { type: 'reopen' })).toBe(placed)
  })

  it('is not misled by older rounds imported afterwards', () => {
    const old = {
      ...ended.history[0],
      id: 'old',
      createdAt: '2025-01-01T00:00:00.000Z',
    }
    const imported = run(ended, { type: 'import', rounds: [old] })
    expect(reopenableRound(imported)?.id).toBe('one')
  })
})

it('keeps only cards entered after opening as the next hand', () => {
  const hand = (cards: string[]): SessionAction => ({
    type: 'board',
    patch: { cards },
  })
  const open = [
    {
      type: 'start',
      round: { ...round, before: { ...board, version: '1.0' } },
    },
    { type: 'mark', stage: 'afterPlacement' },
  ] as SessionAction[]
  const end = (edits: SessionAction[]) =>
    [
      ...open,
      ...edits,
      { type: 'mark', stage: 'afterCollapse' } as SessionAction,
    ].reduce(
      (session, action) => parseSession(sessionReducer(session, action)),
      {
        ...initial,
        board: { ...board, version: '1.0', cards: ['Garrison', 'Smithy'] },
      } as Session,
    )

  // Nothing entered: the old cards go, as before.
  expect(end([]).board.cards).toEqual([])
  // Old cards still in hand are cleared, the same type entered again stays.
  const mixed = end([hand(['Garrison', 'Smithy', 'Garrison', 'Commander'])])
  expect(mixed.board.cards).toEqual(['Garrison', 'Commander'])
  expect(mixed.history[0].afterCollapse?.cards).toEqual(['Garrison', 'Smithy'])
  // Old cards deleted first, then the same type entered: nothing is lost.
  const replaced = end([hand(['Smithy']), hand([]), hand(['Garrison'])])
  expect(replaced.board.cards).toEqual(['Garrison'])
  expect(replaced.history[0].leftoverCards).toBeUndefined()
})

it('archives all but the last 12 rounds, keeps their numbers and takes them back', () => {
  const history = Array.from({ length: 32 }, (_, index) => ({
    ...round,
    id: `r${index + 1}`,
    createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    afterPlacement: board,
    afterCollapse: board,
  }))
  const session: Session = { ...initial, board, history }
  const old = archivableRounds(session)
  expect(old).toHaveLength(20)
  const after = sessionReducer(session, {
    type: 'archive',
    ids: old.map(({ id }) => id),
  })
  expect(after.board).toBe(board)
  expect(after.history[0].id).toBe('r21')
  expect(roundNumber(after, after.history[0])).toBe(21)
  expect(archivableRounds(after)).toEqual([])
  expect(parseSession(JSON.parse(JSON.stringify(after))).archivedRounds).toBe(
    20,
  )
  const back = sessionReducer(after, { type: 'import', rounds: old })
  expect(back.history.map(({ id }) => id)).toEqual(history.map(({ id }) => id))
  expect(roundNumber(back, back.history[0])).toBe(1)
})

describe('rooms deleted before the temple was marked open', () => {
  const log = withStepLog(sessionReducer)
  const room = (id: string, type = 'Path') => ({
    id,
    type,
    tier: 1,
    locked: false,
  })
  const from = {
    ...board,
    size: 9,
    rooms: [room('8,4'), room('7,4'), room('6,4')],
    edges: [
      ['8,4', '7,4'],
      ['7,4', '6,4'],
    ] as [string, string][],
    cards: ['Commander', 'Smithy'],
  }
  const place = (cell: string, card: string): SessionAction => ({
    type: 'place',
    room: { ...room(cell, card), tier: 1 },
    placement: {
      cell,
      card,
      anchor: '8,4',
      evidence: 'candidate',
      source: 'test',
      timestamp: '00:00',
    },
  })
  const drop = (id: string): SessionAction => ({
    type: 'removeRoom',
    id,
    kind: 'manual',
  })
  const run = (session: Session, ...actions: SessionAction[]) =>
    actions.reduce<Session>((now, action) => log(now, action), session)
  const placing = run(
    { ...initial, board: from },
    { type: 'start', round: { ...round, id: 'one', before: from } },
    drop('6,4'), // before the last card: a correction, not a loss
    place('8,3', 'Commander'),
    drop('7,4'),
    drop('8,3'),
  )
  const fixed = (session: Session) => {
    const back = parseSession(run(session, { type: 'earlyLosses' }))
    const [item] = back.history
    expect(item.roomRemovals.map((r) => [r.kind, r.room.id])).toEqual([
      ['manual', '6,4'],
      ['collapse', '7,4'],
      ['collapse', '8,3'],
    ])
    expect(item.afterPlacement?.rooms.map(({ id }) => id)).toEqual([
      '8,4',
      '7,4',
      '8,3',
    ])
    expect(item.afterPlacement?.edges).toEqual([
      ['8,4', '7,4'],
      ['8,4', '8,3'],
    ])
    expect(back.board).toEqual(session.board)
    expect(earlyLossRound(back)).toBeUndefined()
    return back
  }

  it('moves the open round on to its losses', () => {
    expect(earlyLosses(placing.history[0]).map((r) => r.room.id)).toEqual([
      '7,4',
      '8,3',
    ])
    const back = run(fixed(placing), { type: 'mark', stage: 'afterCollapse' })
    expect(back.activeRoundId).toBeNull()
    expect(back.board.cards).toEqual([])
  })

  it('also corrects the last ended round', () => {
    const ended = run(
      placing,
      { type: 'mark', stage: 'afterPlacement' },
      { type: 'mark', stage: 'afterCollapse' },
    )
    expect(fixed(ended).activeRoundId).toBeNull()
  })
})
