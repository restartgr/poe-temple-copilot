import { expect, it } from 'vitest'
import { growthPlan, growthRound, settleBarracks } from '../src/advisor/growth'
import { interacts } from '../src/advisor/engine'
import { placementIsAvailable } from '../src/advisor/placements'
import { spendMedallion } from '../src/advisor/medallions'
import { snakePlan, type SnakeTemplatePlan } from '../src/advisor/snake'
import { loadPlaybooks } from '../src/main/storage'
import { sessionReducer } from '../src/renderer/src/session'
import { initial, type Board, type Room } from '../src/shared/model'
import { cardExits, exitTarget, roomKind } from '../src/shared/rooms'

const room = (id: string, type: string): Room => ({
  id,
  type,
  tier: 1,
  locked: false,
})
const open = 'Path ↗↘↙↖'
const make = (rooms: Room[], cards: string[]): Board => ({
  ...initial.board,
  rooms,
  cards,
  edges: [],
  medallions: {},
  uromotiRooms: [],
  version: '1.0',
  strategy: 'monster-snake',
})
const near = (id: string) => {
  const [r, c] = id.split(',').map(Number)
  return [`${r - 1},${c}`, `${r + 1},${c}`, `${r},${c - 1}`, `${r},${c + 1}`]
}
const faces = (from: Room, to: string) =>
  cardExits(from.type)?.some((exit) => exitTarget(from.id, exit) === to) ?? true
const linked = (a: Room, b: Room) => {
  const [x, y] = [roomKind(a.type), roomKind(b.type)]
  if (x === 'path' || y === 'path')
    return (x !== 'path' || faces(a, b.id)) && (y !== 'path' || faces(b, a.id))
  return interacts(x, y)
}
const links = (board: Board, at: Room) =>
  board.rooms.filter((r) => near(at.id).includes(r.id) && linked(at, r))

const deck = [
  'Garrison',
  'Commander',
  'Armoury',
  'Smithy',
  'Golem Works',
  'Alchemy Lab',
  'Thaumaturge',
  'Corruption Chamber',
  'Sacrificial Chamber',
  'Generator',
  'Spymaster',
  'Flesh Surgeon',
  'Treasure Vault',
  open,
  'Path ↗↙',
  'Path ↘↖',
  'Path ↗↘↙',
]

it.each(['1,6', '3,3', '2,2', '1,4', '3,5'])(
  'grows without loops and leaves the Architect alone at %s',
  (at) => {
    let seed = 7
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    const fixed = [
      room(at, "Architect's Chamber"),
      ...(at === '1,6'
        ? [room('1,0', 'Uniques Vault'), room('1,8', 'Currency Vault')]
        : []),
    ]
    let board = make([room('8,4', open), ...fixed], [])
    for (let round = 0; round < 12; round++) {
      board = {
        ...board,
        cards: Array.from(
          { length: 6 },
          () => deck[Math.floor(next() * deck.length)],
        ),
      }
      for (const step of growthPlan(board).steps) {
        expect(placementIsAvailable(board, step)).toBe(true)
        const added = room(step.cell, step.card)
        expect(near(at)).not.toContain(step.cell)
        expect(links(board, added).map(({ id }) => id)).toEqual([step.anchor])
        board = { ...board, rooms: [...board.rooms, added] }
      }
    }
    expect(board.rooms.length).toBeGreaterThan(30)
  },
)

it('starts one outer chain on each side of the Foyer', () => {
  const plan = growthPlan(
    make(
      [
        room('8,4', open),
        room('7,4', open),
        room('2,6', "Architect's Chamber"),
      ],
      ['Garrison', 'Smithy'],
    ),
  )
  expect(plan.kept).toEqual([])
  expect(plan.steps.some(({ role }) => role === 'left')).toBe(true)
  expect(plan.steps.some(({ role }) => role === 'right')).toBe(true)
})

it('spends a medallion only on a longer chain', () => {
  const board = {
    ...make(
      [
        room('8,4', open),
        room('8,3', 'Alchemy Lab'),
        room('8,5', 'Commander'),
        room('2,6', "Architect's Chamber"),
      ],
      [],
    ),
    medallions: { "Uromoti's Medallion": 2 },
    uromotiRooms: ['thaumaturge', 'flesh surgeon'],
  }
  expect(growthRound(board).steps).toEqual([
    expect.objectContaining({ card: 'thaumaturge', role: 'left', bonus: true }),
  ])
})

it('never asks to move the Architect while he stands off the template cell', async () => {
  const pack = (await loadPlaybooks('strategies')).packs.find(
    ({ id }) => id === 'monster-snake',
  )!
  const plan = snakePlan(
    make(
      [
        room('8,4', open),
        room('7,4', open),
        room('1,6', "Architect's Chamber"),
      ],
      ['Garrison', 'Commander', 'Alchemy Lab'],
    ),
    pack,
  )
  expect(plan.steps).toHaveLength(3)
  expect(plan.steps.every(({ ruleId }) => ruleId === 'snake-growth')).toBe(true)
  expect('status' in plan && plan.status).toContainEqual(
    expect.stringContaining('建築師留在 1,6'),
  )
})

it('keeps the chain starts and the upper road clear', () => {
  const plan = growthPlan(
    make(
      [
        ...['8,4', '7,4', '6,4', '5,4', '4,4', '3,4'].map((id) =>
          room(id, open),
        ),
        room('2,4', 'Garrison'),
        room('1,6', "Architect's Chamber"),
      ],
      ['Treasure Vault', 'Flesh Surgeon', 'Commander', 'Armoury'],
    ),
  )
  const at = new Map(plan.steps.map(({ card, cell }) => [cell, card]))
  for (const cell of ['8,3', '8,5'])
    expect(['Treasure Vault', 'Flesh Surgeon']).not.toContain(at.get(cell))
  for (const cell of ['1,4', '2,3', '2,5', '3,3', '3,5'])
    expect(at.has(cell)).toBe(false)
})

it('places every room that still fits and explains each kept card', () => {
  let seed = 11
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  let board = make(
    [room('8,4', open), room('7,4', open), room('1,6', "Architect's Chamber")],
    [],
  )
  let kept = 0
  for (let round = 0; round < 12; round++) {
    board = {
      ...board,
      cards: Array.from(
        { length: 6 },
        () => deck[Math.floor(next() * deck.length)],
      ),
    }
    const plan = growthPlan(board)
    expect(plan.steps.length + plan.kept.length).toBe(6)
    expect(plan.reasons).toHaveLength(plan.kept.length)
    expect(plan.reasons.every(Boolean)).toBe(true)
    board = {
      ...board,
      rooms: [
        ...board.rooms,
        ...plan.steps.map(({ cell, card }) => room(cell, card)),
      ],
    }
    for (const card of plan.kept.filter((c) => roomKind(c) !== 'path'))
      expect(growthPlan({ ...board, cards: [card] }).steps).toEqual([])
    kept += plan.kept.length
  }
  expect(kept).toBeGreaterThan(0)
})

it('records every step of a round when the player confirms it', async () => {
  const pack = (await loadPlaybooks('strategies')).packs.find(
    ({ id }) => id === 'monster-snake',
  )!
  let seed = 23
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const beside = new Set<string>()
  for (let game = 0; game < 5; game++) {
    const board = {
      ...make(
        [
          room('8,4', open),
          room('7,4', open),
          room('1,6', "Architect's Chamber"),
        ],
        Array.from({ length: 6 }, () => deck[Math.floor(next() * deck.length)]),
      ),
      medallions: { "Uromoti's Medallion": 2 },
      uromotiRooms: ['garrison', 'commander'],
    }
    let session = sessionReducer(
      { ...initial, board },
      {
        type: 'start',
        round: {
          id: `r${game}`,
          schemaVersion: initial.schemaVersion,
          createdAt: '2026-01-01T00:00:00.000Z',
          gameVersion: '1.0',
          before: board,
          availableCards: board.cards,
          recommendations: [],
          actualActions: [],
          actionDraft: '',
          placements: [],
          roomRemovals: [],
          strategyVersion: 'test',
          userFeedback: '',
        },
      },
    )
    for (;;) {
      const step = snakePlan(session.board, pack).steps[0]
      if (!step) break
      if (step.anchor === '8,4') beside.add(step.cell)
      const before = session.board.rooms.length
      session = sessionReducer(session, {
        type: 'place',
        placement: step,
        room: room(step.cell, step.card),
      })
      expect(session.board.rooms, step.cell).toHaveLength(before + 1)
      expect(session.board.edges).toContainEqual([step.anchor, step.cell])
    }
  }
  expect([...beside].sort()).toEqual(['8,3', '8,5'])
})

it('keeps bait and Paths off the wall route of the chains', () => {
  const rooms = [
    ...['8,4', '7,4', '6,4', '5,4', '5,3', '5,2'].map((id) => room(id, open)),
    room('1,6', "Architect's Chamber"),
  ]
  const plan = growthPlan(
    make(rooms, [open, open, 'Treasure Vault', 'Flesh Surgeon']),
  )
  const cells = plan.steps
    .filter(({ role }) => role === 'path' || role === 'bait')
    .map(({ cell }) => cell)
  expect(cells.length).toBeGreaterThan(0)
  // 5,1 is free and next to a Path exit, but 5,0 beside it belongs to the left chain.
  expect(cells).not.toContain('5,1')
  for (const cell of cells) {
    const [row, column] = cell.split(',').map(Number)
    expect(row).toBeLessThan(7)
    expect(column).toBeGreaterThan(1)
    expect(column).toBeLessThan(7)
  }
})

const trayBoard = (uromotiRooms: string[], others: Record<string, number>) => ({
  ...make(
    [
      room('8,4', open),
      room('7,4', open),
      room('8,3', 'Alchemy Lab'),
      room('8,5', 'Commander'),
      room('1,6', "Architect's Chamber"),
    ],
    [],
  ),
  medallions: { "Uromoti's Medallion": uromotiRooms.length, ...others },
  uromotiRooms,
})

it('frees one slot of a full tray with the room least useful to a chain', () => {
  const rooms = ['smithy', 'treasure vault', 'golem works', 'smithy', 'smithy']
  const full = growthRound(trayBoard([...rooms, 'golem works'], {}))
  expect(full.steps).toEqual([
    expect.objectContaining({ card: 'treasure vault', role: 'bait' }),
  ])
  const spare = growthRound(trayBoard(rooms, {}))
  expect(spare.steps).toEqual([])
  expect(spare.held.map(({ card }) => card)).toEqual(rooms)
  expect(spare.held.every(({ reason }) => reason)).toBe(true)
})

it('says what to do with every held medallion', async () => {
  const pack = (await loadPlaybooks('strategies')).packs.find(
    ({ id }) => id === 'monster-snake',
  )!
  const board = trayBoard(['treasure vault', ''], {
    "Juatalotli's Medallion": 1,
    "Quipolatl's Medallion": 1,
    "Estazunti's Medallion": 1,
  })
  const { steps, medallions = [] } = snakePlan(board, pack) as SnakeTemplatePlan
  expect(steps).toEqual([])
  expect(medallions.map(({ name }) => name).sort()).toEqual([
    "Estazunti's Medallion",
    "Juatalotli's Medallion",
    "Quipolatl's Medallion",
    "Uromoti's Medallion",
    "Uromoti's Medallion",
  ])
  const lock = medallions.find(({ name }) => name.startsWith('Juatalotli'))!
  expect(['8,3', '8,5']).toContain(lock.use?.cell)
  const spent = { ...board, ...spendMedallion(board, lock) }
  expect(spent.medallions).not.toHaveProperty("Juatalotli's Medallion")
  expect(spent.rooms.find(({ id }) => id === lock.use?.cell)?.locked).toBe(true)
  const tier = medallions.find(({ name }) => name.startsWith('Quipolatl'))!
  const raised = { ...board, ...spendMedallion(board, tier) }
  expect(raised.rooms.find(({ id }) => id === tier.use?.cell)?.tier).toBe(2)
})

it('rerolls only the cards left after the steps', async () => {
  const pack = (await loadPlaybooks('strategies')).packs.find(
    ({ id }) => id === 'monster-snake',
  )!
  const notes = (cards: string[]) =>
    (
      snakePlan(
        { ...trayBoard([], { "Puhuarte's Medallion": 1 }), cards },
        pack,
      ) as SnakeTemplatePlan
    ).medallions!
  expect(notes([])[0].use).toBeUndefined()
  expect(notes(['Unknown room', 'Unknown room'])[0].use).toEqual({})
})

const plans = (rooms: Room[], cards: string[]) =>
  growthPlan(
    make(
      [room('8,4', open), room('1,6', "Architect's Chamber"), ...rooms],
      cards,
    ),
  ).steps

it('links one Garrison to two Commanders, as both finished boards do', () => {
  expect(
    plans([room('8,3', 'Commander'), room('8,2', 'Garrison')], ['Commander']),
  ).toEqual([expect.objectContaining({ anchor: '8,2', role: 'left' })])
})

it('stops a row of Smithies and Golem Works at three', () => {
  const row = [room('8,3', 'Golem Works'), room('8,2', 'Smithy')]
  expect(plans(row, ['Golem Works'])).toEqual([
    expect.objectContaining({ anchor: '8,2', role: 'left' }),
  ])
  expect(
    plans([...row, room('8,1', 'Golem Works')], ['Smithy']).some(
      ({ anchor }) => anchor === '8,1',
    ),
  ).toBe(false)
})

it('runs a chain through Legion Barracks and a Spymaster', () => {
  const chain = [room('8,5', 'Armoury'), room('8,6', 'Garrison')]
  const steps = plans(chain, ['Spymaster', 'Garrison'])
  expect(steps.map(({ card }) => card)).toEqual(['Spymaster', 'Garrison'])
  expect(steps.every(({ role }) => role === 'right')).toBe(true)
  const board = make(
    [...chain, ...steps.map(({ cell, card }) => room(cell, card))],
    [],
  )
  expect(
    settleBarracks(board).filter(({ type }) => type === 'Legion Barracks'),
  ).toHaveLength(2)
})

it('keeps a Spymaster off a Garrison that holds a Commander', () => {
  const rooms = [room('8,5', 'Commander'), room('8,6', 'Garrison')]
  expect(
    plans(rooms, ['Spymaster']).some(({ anchor }) => anchor === '8,6'),
  ).toBe(false)
  const beside = make([...rooms, room('7,6', 'Spymaster')], [])
  expect(settleBarracks(beside)).toEqual(beside.rooms)
})
