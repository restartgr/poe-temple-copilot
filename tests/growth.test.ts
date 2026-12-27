import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import {
  growthPlan,
  growthRound,
  growthTiers,
  settleBarracks,
} from '../src/advisor/growth'
import {
  anchorFor,
  interacts,
  mirrorTier,
  missingExit,
  powerCaps,
  tierAt,
  upgrades,
} from '../src/advisor/engine'
import { placementIsAvailable } from '../src/advisor/placements'
import { spendMedallion } from '../src/advisor/medallions'
import {
  snakePlan,
  snakeWarnings,
  type SnakeTemplatePlan,
} from '../src/advisor/snake'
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
  'grows without loops on the chains and leaves the Architect alone at %s',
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
        const hung = links(board, added).map(({ id }) => id)
        expect(hung).toContain(step.anchor)
        // Only a side room that raises a tier may close a loop.
        if (hung.length > 1) expect(step.role).toBe('bait')
        board = { ...board, rooms: [...board.rooms, added] }
        board = { ...board, rooms: settleBarracks(board) }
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

it('frees two tray slots with the rooms least useful to a chain', () => {
  const rooms = ['smithy', 'treasure vault', 'golem works', 'smithy']
  const bait = (cards: string[]) =>
    growthRound(trayBoard(cards, {})).steps.map(({ card, role }) => [
      card,
      role,
    ])
  const five = bait([...rooms, 'smithy'])
  expect(five).toEqual([['treasure vault', 'bait']])
  const six = bait([...rooms, 'smithy', 'golem works'])
  expect(six).toHaveLength(2)
  expect(six[0]).toEqual(['treasure vault', 'bait'])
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

/** Every cell but one is reserved, so the plan either takes that link or refuses it. */
const takes = (rooms: Room[], card: string, cell: string) => {
  const reservedCells = Array.from({ length: 81 }, (_, i) =>
    [Math.floor(i / 9), i % 9].join(),
  ).filter((id) => id !== cell)
  return growthPlan({
    ...make([room('8,4', open), ...rooms], [card]),
    reservedCells,
  }).steps[0]?.anchor
}

// The deck's outer ring alternates Golem Works and Smithies for 16 rooms. Placed outwards from the
// Foyer, each Golem Works after the first Smithy meets one that already has its Golem Works.
it.each([
  [
    'strategies/research/deck-snake-1.0-layout.json',
    [
      '8,2 > 8,1',
      '8,0 > 7,0',
      '6,0 > 5,0',
      '4,0 > 3,0',
      '2,0 > 1,0',
      '0,0 > 0,1',
      '0,2 > 0,3',
    ].map((at) => `${at} Golem Works`),
  ],
  ['strategies/monster-snake.json', []],
])('lays the finished board in %s from the Foyer', async (file, stops) => {
  const { layout } = JSON.parse(await readFile(file, 'utf8')).snake
  const from = (id: string): string[] =>
    layout.links.flatMap(([a, b]: string[]) =>
      a === id ? [b] : b === id ? [a] : [],
    )
  const rooms: Room[] = []
  const seen = new Set(['8,4'])
  const refused: string[] = []
  for (const anchor of seen)
    for (const cell of from(anchor)) {
      const type = layout.rooms[cell]
      if (!type || seen.has(cell)) continue
      seen.add(cell)
      const card = type === 'Legion Barracks' ? 'Garrison' : type
      if (takes(rooms, card, cell) !== anchor)
        refused.push(`${anchor} > ${cell} ${type}`)
      rooms.push(room(cell, type))
    }
  expect(refused).toEqual(stops)
  expect(rooms).toHaveLength(Object.keys(layout.rooms).length)
})

it('links a Corruption Chamber to two Thaumaturges for tier 3', () => {
  const rooms = [room('8,3', 'Thaumaturge'), room('8,2', 'Corruption Chamber')]
  // Only by placing the chamber last: it takes no second Thaumaturge itself.
  expect(takes(rooms, 'Thaumaturge', '8,1')).toBeUndefined()
  const board = make(
    [room('8,4', open), ...rooms, room('8,1', 'Thaumaturge')],
    [],
  )
  expect(tierAt(board, '8,2')).toBe(3)
})

it('counts a Thaumaturge beside a tier 1 Sacrificial Chamber as tier 2', () => {
  const board = make(
    [
      room('8,4', open),
      room('8,3', 'Thaumaturge'),
      room('8,2', 'Sacrificial Chamber'),
    ],
    [],
  )
  expect(tierAt(board, '8,3')).toBe(2)
})

it('runs a chain through Transcendent Barracks', () => {
  const rooms = [room('8,3', 'Synthflesh Lab')]
  expect(takes(rooms, 'Garrison', '8,2')).toBe('8,3')
  const board = make([...rooms, room('8,2', 'Garrison')], [])
  expect(settleBarracks(board)[1].type).toBe('Transcendent Barracks')
  expect(takes(settleBarracks(board), 'Commander', '8,1')).toBe('8,2')
  // The other way round a Commander already stands behind the Garrison.
  const held = [room('8,3', 'Commander'), room('8,2', 'Garrison')]
  expect(takes(held, 'Synthflesh Lab', '8,1')).toBeUndefined()
  // It would not link to the Armoury, so the chain would break there.
  expect(
    takes(
      [room('8,3', 'Armoury'), room('8,2', 'Garrison')],
      'Synthflesh Lab',
      '8,1',
    ),
  ).toBeUndefined()
})

it('names both rooms when a card cannot join a chain', () => {
  const reason = (rooms: Room[], card: string) =>
    growthPlan(
      make(
        [room('8,4', 'Path ↖'), room('1,6', "Architect's Chamber"), ...rooms],
        [card],
      ),
    ).reasons[0]
  const garrison = [room('8,3', 'Commander'), room('8,2', 'Garrison')]
  expect(reason(garrison, 'Smithy')).toContain(
    '8,2 衛兵不连鑄造師，只连指揮官、軍械庫、情報師、合膚實驗室',
  )
  expect(reason(garrison, 'Spymaster')).toContain('衛兵已经挨着指揮官')
  expect(
    reason([room('8,3', 'Armoury'), room('8,2', 'Garrison')], 'Armoury'),
  ).toContain('8,2 衛兵已经接了 1 间軍械庫')
  expect(reason(garrison, 'Generator')).toContain('路徑')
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

it('throws an idle medallion away before it spends a room on a full tray', async () => {
  const pack = (await loadPlaybooks('strategies')).packs.find(
    ({ id }) => id === 'monster-snake',
  )!
  const rooms = ['smithy', 'golem works', 'smithy', 'smithy']
  const board = trayBoard(rooms, { "Hayoxi's Medallion": 1 })
  const { steps, medallions = [] } = snakePlan(board, pack) as SnakeTemplatePlan
  expect(steps).toEqual([])
  const thrown = medallions.filter(({ discard }) => discard)
  expect(thrown.map(({ name }) => name)).toEqual(["Hayoxi's Medallion"])
  expect(spendMedallion(board, thrown[0]).medallions).not.toHaveProperty(
    "Hayoxi's Medallion",
  )
})

it('warns about an exposed Spymaster only when another one stands', async () => {
  const pack = (await loadPlaybooks('strategies')).packs.find(
    ({ id }) => id === 'monster-snake',
  )
  const one = [room('8,4', open), room('8,5', 'Garrison')]
  const spy = room('8,6', 'Spymaster')
  const said = (rooms: Room[]) =>
    snakeWarnings(make(rooms, []), pack).filter((text) => text.includes('刺杀'))
  expect(said([...one, spy])).toEqual([])
  expect(said([...one, spy, room('7,4', 'Spymaster')])[0]).toContain('8,6')
})

/** The player's board of 2026-12-23, when the game showed no green cell at 1,2 for a Golem Works. */
const refusedBoard = make(
  [
    room('1,0', 'Uniques Vault'),
    room('1,6', "Architect's Chamber"),
    room('1,8', 'Currency Vault'),
    room('2,2', 'Smithy'),
    room('3,2', 'Golem Works'),
    room('3,4', open),
    room('3,5', 'Path ↘↙↖'),
    room('3,6', 'Alchemy Lab'),
    room('4,2', 'Path ↗↘↙'),
    room('4,3', open),
    room('4,4', open),
    room('4,6', 'Flesh Surgeon'),
    room('5,3', 'Spymaster'),
    room('5,4', 'Path ↗↘↙'),
    room('5,5', 'Flesh Surgeon'),
    room('5,6', 'Synthflesh Lab'),
    room('6,3', 'Synthflesh Lab'),
    room('6,4', open),
    room('6,5', 'Generator'),
    room('7,2', 'Golem Works'),
    room('7,3', 'Smithy'),
    room('7,4', open),
    room('7,5', 'Garrison'),
    room('7,6', 'Commander'),
    room('8,1', 'Alchemy Lab'),
    room('8,2', 'Armoury'),
    room('8,3', 'Garrison'),
    room('8,4', open),
    { ...room('8,5', 'Generator'), tier: 3 },
    room('8,6', 'Thaumaturge'),
  ],
  [
    'Path ↘↙↖',
    'Path ↘↖',
    'Synthflesh Lab',
    'Golem Works',
    'Commander',
    'Garrison',
  ],
)

it('offers a Golem Works exactly the cells the game showed green', () => {
  const cells = Array.from({ length: 81 }, (_, i) =>
    [Math.floor(i / 9), i % 9].join(),
  )
  expect(
    cells.filter((id) => anchorFor(refusedBoard, 'Golem Works', id)),
  ).toEqual(['2,4', '2,5', '3,3', '4,1', '4,5', '5,2'])
  const { steps } = growthPlan(refusedBoard)
  expect(steps.some(({ cell }) => cell === '1,2')).toBe(false)
})

it.each([
  ['Golem Works', 'Smithy', 'Golem Works'],
  ['Smithy', 'Armoury', 'Smithy'],
  ['Alchemy Lab', 'Armoury', 'Alchemy Lab'],
  ['Armoury', 'Garrison', 'Armoury'],
  ['Synthflesh Lab', 'Transcendent Barracks', 'Synthflesh Lab'],
  ['Spymaster', 'Legion Barracks', 'Spymaster'],
  ['Garrison', 'Synthflesh Lab', 'Garrison'],
  ['Thaumaturge', 'Corruption Chamber', 'Thaumaturge'],
  ['Commander', 'Garrison', 'Spymaster'],
])('does not place %s, %s, %s in a row', (first, second, third) => {
  const rooms = [room('8,3', first), room('8,2', second)]
  expect(takes(rooms, third, '8,1')).toBeUndefined()
  const board = make([room('8,4', open), ...rooms], [third])
  expect(anchorFor(board, third, '8,1')).toBeUndefined()
})

it.each([
  ['Smithy', 'Golem Works', 'Smithy'],
  ['Commander', 'Garrison', 'Commander'],
  ['Thaumaturge', 'Alchemy Lab', 'Thaumaturge'],
  ['Corruption Chamber', 'Thaumaturge', 'Corruption Chamber'],
  ['Garrison', 'Armoury', 'Garrison'],
])('places %s, %s, %s in a row', (first, second, third) => {
  const rooms = [room('8,3', first), room('8,2', second)]
  expect(takes(rooms, third, '8,1')).toBe('8,2')
})

it('works out the tiers the game showed, whatever was entered', () => {
  const tiers = Object.fromEntries(
    refusedBoard.rooms.map(({ id }) => [id, tierAt(refusedBoard, id)]),
  )
  expect(tiers).toMatchObject({
    '2,2': 2,
    '3,2': 1,
    '4,6': 2,
    '5,6': 2,
    '6,3': 2,
    '7,2': 1,
    '7,3': 3,
    '7,5': 2,
    '7,6': 1,
    '8,2': 2,
    '8,3': 2,
    '8,5': 3,
  })
})

// Seen in game on 2026-12-28: a Generator beside the Sacrificial Chamber reached one Path further
// and raised a Smithy, while the App put it on the next cell, where it raised nothing.
const altarRoad = (cards: string[], shape = open) =>
  make(
    [
      room('8,4', open),
      room('7,4', open),
      room('7,3', 'Smithy'),
      room('6,4', open),
      room('6,3', 'Sacrificial Chamber'),
      room('5,4', shape),
      room('4,4', open),
    ],
    cards,
  )

it('puts a Generator where its power raises a room', () => {
  const board = altarRoad(['Generator'])
  const [step] = growthPlan(board).steps
  const after = {
    ...board,
    rooms: [...board.rooms, room(step.cell, step.card)],
  }
  expect(tierAt(board, '7,3')).toBe(1)
  expect(tierAt(after, '7,3')).toBe(2)
})

it('never hangs a Generator on the Sacrificial Chamber alone', () => {
  for (const { cell } of growthPlan(altarRoad(['Generator'], 'Path ↗↘↙')).steps)
    expect(['5,3', '6,2']).not.toContain(cell)
})

it('names the Path whose exit is missing when the game took a room', () => {
  expect(missingExit(altarRoad([], 'Path ↗↘↙'), 'Generator', '5,3')).toEqual({
    path: '5,4',
    shape: open,
  })
  expect(missingExit(altarRoad([]), 'Generator', '5,3')).toBeUndefined()
  expect(missingExit(altarRoad([]), 'Generator', '1,1')).toBeUndefined()
})

// The search keeps its own fast tier rules. They once lacked power and the rooms that copy a
// neighbour's tier, so every room the engine can raise is compared here, one source at a time first.
it('gives every room the tier the engine gives it', () => {
  const kinds = [
    ...upgrades.flatMap(({ target, source }) => [target, source]),
    ...powerCaps.keys(),
    ...Object.entries(mirrorTier).flat(),
    'commander',
    'treasure vault',
  ]
  const all = [...new Set(kinds)]
  const compare = (board: Board) => {
    const settled = { ...board, rooms: settleBarracks(board) }
    const own = growthTiers(settled)
    for (const [id, tier] of own) {
      const at = settled.rooms.find((r) => r.id === id)!
      expect([id, at.type, tier]).toEqual([id, at.type, tierAt(settled, id)])
    }
    return own
  }
  const road = [room('8,4', open), room('7,4', open), room('6,4', open)]
  for (const target of all)
    for (const source of all)
      for (const tier of [1, 2, 3])
        compare(
          make(
            [
              ...road,
              room('7,3', target),
              { ...room('6,3', source), tier },
              room('7,5', 'Generator'),
            ],
            [],
          ),
        )
  let seed = 11
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  let raised = 0
  for (let n = 0; n < 300; n++) {
    const rooms = [room('8,4', open)]
    for (let r = 0; r < 9; r++)
      for (let c = 0; c < 9; c++) {
        if ((r === 8 && c === 4) || next() < 0.3) continue
        const path = next() < 0.35
        rooms.push({
          ...room(
            `${r},${c}`,
            path
              ? next() < 0.6
                ? open
                : 'Path ↗↘↙'
              : all[Math.floor(next() * all.length)],
          ),
          tier: path || next() < 0.8 ? 1 : 1 + Math.floor(next() * 3),
          ...(!path && next() < 0.05 && { upgraded: true }),
        })
      }
    for (const tier of compare(make(rooms, [])).values()) if (tier > 1) raised++
  }
  expect(raised).toBeGreaterThan(500)
})

it('lets a room raised by a medallion drop when it loses a neighbour', () => {
  const raised = { ...room('7,3', 'Smithy'), tier: 3, upgraded: true }
  const beside = make(
    [room('8,4', open), room('7,4', open), raised, room('7,2', 'Golem Works')],
    [],
  )
  expect(tierAt(beside, '7,3')).toBe(3)
  const alone = { ...beside, rooms: beside.rooms.slice(0, 3) }
  expect(tierAt(alone, '7,3')).toBe(2)
})
