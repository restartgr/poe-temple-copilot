import { adjacent, roomKind } from '../src/shared/rooms'
import { describe, expect, it } from 'vitest'
import { initial, type Board, type Playbook } from '../src/shared/model'
import {
  blockedSnakeCards,
  fodderLeaves,
  snakePlan,
  snakeTemplatePlan,
  snakeWarnings,
} from '../src/advisor/snake'
import { focusOf } from '../src/advisor/engine'
import { square } from '../src/advisor/hole'
import { parseSession } from '../src/shared/schema'
import { readFileSync } from 'node:fs'

// The 1.0 slide deck's board, kept under strategies/research after the pack moved to SnooBAE85.
// The refresh and queen-road flows below were written against its coordinates.
const deckPack = (): Playbook =>
  JSON.parse(
    readFileSync('strategies/research/deck-snake-1.0-layout.json', 'utf8'),
  )

// Synthetic boards and a synthetic layout only. The Foyer is 8,4 on the default 9×9 grid.
// Target: Foyer 8,4 → Smithy 8,5 → Golem Works 8,6 → Smithy 7,6 → Golem Works 6,6 →
// Smithy 5,6 (the merge) → Architect 5,5 → Spymaster 4,5 → Legion Barracks 4,6.
const layout = {
  architect: '5,5',
  spine: ['8,4', '7,4'],
  fodder: ['8,3', '7,3'],
  rooms: {
    '8,5': 'Smithy',
    '8,6': 'Golem Works',
    '7,6': 'Smithy',
    '6,6': 'Golem Works',
    '5,6': 'Smithy',
    '4,5': 'Spymaster',
    '4,6': 'Legion Barracks',
  },
  links: [
    ['8,4', '8,5'],
    ['8,5', '8,6'],
    ['8,6', '7,6'],
    ['7,6', '6,6'],
    ['6,6', '5,6'],
    ['5,6', '5,5'],
    ['5,5', '4,5'],
    ['4,5', '4,6'],
  ] as [string, string][],
}
const base: Playbook = {
  id: 'monster-snake',
  version: 'test',
  candidateVersions: ['0.5.5', '1.0'],
  rules: [],
  snake: {
    source: 'synthetic',
    sourceVersion: '1.0',
    timestamp: 'P.01',
    chains: [
      ['Golem Works', 'Smithy', 'Armoury'],
      ['Armoury', 'Garrison', 'Commander', 'Spymaster'],
      ['Armoury', 'Alchemy Lab', 'Thaumaturge', 'Corruption Chamber'],
    ],
    fodder: {
      id: 'synthetic-fodder',
      timestamp: 'P.02',
      priority: 20,
      min: 2,
      max: 3,
      explanation: 'test',
    },
  },
}
const pack: Playbook = { ...base, snake: { ...base.snake!, layout } }
const room = (id: string, type: string, tier = 1) => ({
  id,
  type,
  tier,
  locked: false,
})
const path = (id: string) => room(id, 'Path')
const make = (rooms: Board['rooms'], cards: string[]): Board => ({
  ...initial.board,
  strategy: pack.id,
  version: '1.0',
  snakeStage: 'chains',
  cards,
  rooms,
  edges: [],
})
const architect = room('5,5', 'Architect')
const cellsOf = (board: Board) =>
  snakeTemplatePlan(board, pack)!.steps.map(
    ({ card, cell }) => `${card}@${cell}`,
  )

describe('deck snake: author layout plan', () => {
  it('still waits after 50 unsuccessful Architect rolls, then starts immediately', () => {
    for (let i = 0; i < 51; i++) {
      const id = Math.floor(i / 9) + ',' + (i % 9)
      if (id === layout.architect) continue
      const plan = snakeTemplatePlan(
        make([room(id, 'Architect')], ['Path']),
        pack,
      )!
      expect(plan.stage).toBe('architect')
      expect(
        plan.steps.every((s) =>
          ['snake-refresh', 'snake-hole'].includes(s.ruleId!),
        ),
      ).toBe(true)
    }
    expect(cellsOf(make([architect], ['Path']))).toEqual(['Path@8,4'])
  })
  it('waits for the Architect on its layout cell before laying any chain', () => {
    const none = snakeTemplatePlan(make([], ['Path', 'Smithy']), pack)!
    expect(none.stage).toBe('architect')
    expect(none.steps).toEqual([])
    expect(none.status.join()).toContain('第 1 步')
    const elsewhere = snakeTemplatePlan(
      make([room('3,3', 'Architect')], ['Path', 'Smithy']),
      pack,
    )!
    // Target 5,5 lies outside the Architect's landing zone (rows 1–3): no landing plan.
    expect(elsewhere.steps[0].ruleId).toBe('snake-refresh')
    expect(elsewhere.status.join()).toContain('5,5')
  })

  it('lays the spine first, then rooms only on their target cells', () => {
    // Golem Works has no target cell beside a placed room yet, so it waits in hand.
    const first = snakeTemplatePlan(
      make([architect], ['Golem Works', 'Path']),
      pack,
    )!
    expect(first.stage).toBe('chains')
    expect(first.steps.map(({ card, cell }) => `${card}@${cell}`)).toEqual([
      'Path@8,4',
    ])
    expect(first.kept).toEqual(['Golem Works'])
    // The Foyer side comes before the Architect side.
    expect(
      cellsOf(make([architect, path('8,4')], ['Golem Works', 'Smithy'])),
    ).toEqual(['Smithy@8,5', 'Golem Works@8,6'])
    // An Armoury has no cell in the layout.
    expect(
      snakeTemplatePlan(make([architect], ['Armoury']), pack)!.kept,
    ).toEqual(['Armoury'])
  })

  it('refuses a room that would link across a wall of the layout', () => {
    const board = make(
      [architect, path('8,4'), room('7,5', 'Golem Works')],
      ['Smithy'],
    )
    const plan = snakeTemplatePlan(board, pack)!
    // 8,5 would link the stray Golem Works at 7,5: only the Architect side takes it.
    expect(plan.steps.map(({ cell }) => cell)).toEqual(['5,6'])
    expect(plan.problems.join()).toContain('7,5')
  })

  it('uses a spare card after both sides grow and reserves future walls', () => {
    const sides = [
      architect,
      path('8,4'),
      path('7,4'),
      room('8,5', 'Smithy'),
      room('5,6', 'Smithy'),
    ]
    const board = make(sides, ['Garrison'])
    expect(cellsOf(board)).toEqual(['Garrison@8,3'])
    const future = { ...layout, rooms: { ...layout.rooms, '8,2': 'Commander' } }
    expect(
      snakeTemplatePlan(board, {
        ...pack,
        snake: { ...pack.snake!, layout: future },
      })?.steps.map((a) => a.cell),
    ).toEqual(['7,3'])
  })
  it('holds the merge until the fodder slots are full and hangs fodder meanwhile', () => {
    const chain = [
      architect,
      path('8,4'),
      path('7,4'),
      room('8,5', 'Smithy'),
      room('8,6', 'Golem Works'),
      room('7,6', 'Smithy'),
      room('6,6', 'Golem Works'),
    ]
    const waiting = snakeTemplatePlan(
      make(chain, ['Smithy', 'Garrison']),
      pack,
    )!
    expect(snakeTemplatePlan(make(chain, []), pack)?.stage).toBe('fodder')
    expect(
      snakeTemplatePlan(make([...chain, room('5,6', 'Smithy')], []), pack)
        ?.stage,
    ).toBe('expand')
    expect(waiting.steps.map(({ card, cell }) => `${card}@${cell}`)).toEqual([
      'Garrison@8,3',
    ])
    expect(waiting.kept).toContain('Smithy')
    expect(waiting.status.join()).toContain('地雷三')

    // One leaf already covers the estimated removal, but the template still has a gap.
    expect(cellsOf(make([...chain, path('8,2')], ['Garrison']))).toEqual([
      'Garrison@7,3',
    ])
    const partial = [...chain, room('8,3', 'Garrison')]
    expect(cellsOf(make(partial, ['Smithy']))).toEqual([])
    expect(cellsOf(make(chain, ['Garrison']))).toEqual(['Garrison@8,3'])
    expect(
      cellsOf(make([...partial, room('7,3', 'Smithy', 2)], ['Smithy'])),
    ).toEqual([])
    const fed = make(
      [...chain, room('8,3', 'Garrison'), room('7,3', 'Smithy')],
      ['Smithy'],
    )
    expect(snakeTemplatePlan(fed, pack, make(partial, []))!.steps).toEqual([])
    const merge = snakeTemplatePlan(fed, pack)!
    expect(merge.steps.map(({ cell }) => cell)).toEqual(['5,6'])
    expect(merge.steps[0].reason).toContain('合链')
  })

  it('counts dead ends against the round removals and hangs fodder first when short', () => {
    // Ten chain rooms between the Foyer and the Architect: no dead end, one removal a round.
    const filled = make(
      [
        architect,
        path('8,4'),
        path('7,4'),
        room('8,5', 'Smithy'),
        room('8,6', 'Golem Works'),
        room('7,6', 'Smithy'),
        room('6,6', 'Golem Works'),
        room('5,6', 'Smithy'),
        room('4,5', 'Spymaster'),
        room('4,6', 'Garrison'),
        room('2,0', 'Armoury'),
        room('2,1', 'Smithy'),
        room('2,2', 'Golem Works'),
      ],
      ['Armoury', 'Garrison'],
    )
    const plan = snakeTemplatePlan(filled, pack)!
    expect(plan.status.join()).toContain('每轮约塌 1 间')
    expect(plan.problems.join()).not.toContain('死胡同只有')
    // Foyer to Architect with nothing hanging off it: every room is a bridge, no dead end.
    const bare = make(
      filled.rooms.filter(
        ({ id }) => !id.startsWith('2,') && !id.startsWith('4,'),
      ),
      ['Armoury'],
    )
    const short = snakeTemplatePlan(bare, pack)!
    expect(short.problems.join()).toContain('死胡同只有 0 间')
    expect(short.problems.join()).not.toContain('墙')
    expect(short.steps.map(({ card, cell }) => `${card}@${cell}`)).toEqual([
      'Armoury@8,3',
    ])
  })

  it('builds the Architect side and places a Garrison on a Legion Barracks cell', () => {
    const plan = snakeTemplatePlan(
      make([architect, room('4,5', 'Spymaster')], ['Garrison']),
      pack,
    )!
    expect(plan.steps.map(({ cell }) => cell)).toEqual(['4,6'])
    expect(plan.steps[0].reason).toContain('軍團營房')
  })

  it('reports wrong rooms, stray Paths and closed loops', () => {
    const board = make(
      [
        architect,
        path('8,5'),
        path('6,1'),
        path('6,2'),
        path('7,1'),
        path('7,2'),
      ],
      [],
    )
    const problems = snakeTemplatePlan(board, pack)!.problems.join()
    expect(problems).toContain('8,5')
    expect(problems).toContain('路徑')
    expect(problems).toContain('闭环')
    expect(problems).toContain('獻祭之室')
    expect(snakeTemplatePlan(make([architect], []), pack)!.problems).toEqual([])
  })

  it('keeps Spymaster cards in hand once a tier-3 Spymaster stands', () => {
    const plan = snakePlan(
      make(
        [architect, path('8,4'), room('4,5', 'Spymaster', 3)],
        ['Spymaster', 'Smithy'],
      ),
      pack,
    )
    expect(plan.steps.map(({ card }) => card)).toEqual(['Smithy'])
    expect(plan.kept).toEqual(['Spymaster'])
  })
})

describe('deck snake: warnings and fallbacks', () => {
  const board = make([path('8,4'), path('7,4'), path('6,4')], ['Spymaster'])

  it('counts single-Path leaves with their tiers', () => {
    const leaves = fodderLeaves({
      ...board,
      rooms: [...board.rooms, room('7,3', 'Smithy'), room('6,5', 'Armoury', 2)],
    })
    expect(leaves).toEqual([
      { id: '7,3', tier: 1 },
      { id: '6,5', tier: 2 },
    ])
    expect(
      snakeWarnings(
        { ...board, rooms: [...board.rooms, room('6,5', 'Armoury', 2)] },
        pack,
      ).join(),
    ).toContain('6,5（2 階）')
  })

  it('warns about tier-3 rooms that turn into a Path on their reward', () => {
    const lab = {
      ...board,
      rooms: [...board.rooms, room('2,2', 'Alchemy Lab', 3)],
    }
    expect(snakeWarnings(lab, pack).join()).toContain('2,2')
  })

  it('blacklists Spymasters without a layout too', () => {
    expect(blockedSnakeCards(board)).toEqual([])
    const spy = {
      ...board,
      rooms: [...board.rooms, room('2,2', 'Spymaster', 3)],
    }
    expect(blockedSnakeCards(spy)).toEqual(['Spymaster'])
    expect(snakeWarnings(spy, base).join()).toContain('情報師')
    const plan = snakePlan(spy, base)
    expect(plan.steps.some(({ card }) => card === 'Spymaster')).toBe(false)
    expect(plan.kept).toContain('Spymaster')
  })

  it('weights every chain room in the round plan', () => {
    const focus = focusOf(pack)
    for (const kind of ['golem works', 'alchemy lab', 'spymaster'])
      expect(focus.get(kind)).toBe(3)
    expect(focus.get('synthflesh lab')).toBeUndefined()
  })

  it('reads stages from saves made before the deck snake', () => {
    const read = (snakeStage: string) =>
      parseSession({ ...initial, board: { ...board, snakeStage } }).board
        .snakeStage
    expect(read('outer')).toBe('chains')
    expect(read('inner')).toBe('chains')
    expect(read('maintenance')).toBe('expand')
    expect(read('fodder')).toBe('fodder')
  })
})

describe('queen road conversion', () => {
  it('peels the rush road from the queen end without treating a shortcut as a merge', async () => {
    const snake = deckPack()
    const board = make(
      [
        room('3,5', 'Architect'),
        ...Array.from({ length: 9 }, (_, i) => path(i + ',4')),
      ],
      ['Golem Works', 'Corruption Chamber'],
    )
    expect(
      snakeTemplatePlan(
        { ...board, rooms: [...board.rooms, room('0,3', 'Smithy')] },
        snake,
      )?.road?.blocked,
    ).toBe(true)
    for (let i = 0; i < 6; i++) {
      const p = snakeTemplatePlan(board, snake)!
      expect(p.stage).not.toBe('expand')
      // Clearing uses no card: the Foyer side keeps growing in the same round,
      // never on or next to a road cell that is still waiting to be removed.
      expect(p.steps.map((s) => s.cell)).toContain('8,3')
      const left = board.rooms
        .filter((r) => r.id.endsWith(',4') && Number(r.id[0]) < 6)
        .map((r) => r.id)
      for (const s of p.steps)
        for (const id of left)
          expect(
            Math.abs(Number(s.cell[0]) - Number(id[0])) +
              Math.abs(Number(s.cell[2]) - Number(id[2])),
          ).toBeGreaterThan(1)
      expect(p.road?.cell).toBe(i + ',4')
      expect(p.road?.blocked).toBe(false)
      if (i === 3) expect(p.road?.detail).toContain('只等道路消失')
      board.rooms = board.rooms.filter((r) => r.id !== p.road?.cell)
    }
    const resumed = snakeTemplatePlan(board, snake)!
    expect(resumed.road).toBeUndefined()
    expect(resumed.steps.map((s) => s.cell)).toContain('8,3')
  })
})

it('keeps refresh paths through save/load, follows rerolls and resumes the snake after cleanup', async () => {
  const snake = deckPack()
  const b = make(
    [
      room('4,4', 'Architect'),
      path('8,4'),
      path('7,4'),
      path('6,4'),
      path('0,4'),
    ],
    ['Path ↖↘', 'Path ↗↙'],
  )
  const plan = () => snakeTemplatePlan(b, snake)!
  expect(plan().road).toBeUndefined()
  // The target's 3×3 is clear: hole plan, never inside that 3×3.
  for (const st of plan().steps) {
    expect(st.ruleId).toBe('snake-hole')
    expect(square(snake.snake!.layout!.architect)).not.toContain(st.cell)
  }
  b.rooms.pop()
  b.refreshPaths = ['5,4']
  b.rooms.push(room('5,4', 'Path ↗↙'))
  expect(parseSession({ ...initial, board: b }).board.refreshPaths).toEqual([
    '5,4',
  ])
  expect(plan().road).toBeUndefined()
  b.rooms[0] = room('3,5', 'Architect')
  expect(plan().road?.cell).toBe('5,4')
  b.rooms.pop()
  b.cards = ['Golem Works']
  expect(plan().steps[0].cell).toBe('8,3')
})

it('restores a broken merge and distinguishes a converted path from a missing room', () => {
  const b = make(
    [
      architect,
      path('8,4'),
      path('7,4'),
      room('8,5', 'Smithy'),
      room('8,6', 'Golem Works'),
      room('7,6', 'Smithy'),
      room('6,6', 'Golem Works'),
      room('8,3', 'Garrison'),
      room('7,3', 'Smithy'),
      room('5,6', 'Smithy'),
    ],
    ['Smithy'],
  )
  const plan = () => snakeTemplatePlan(b, pack)!
  expect(plan().stage).toBe('expand')
  b.rooms.pop()
  expect(plan().stage).toBe('fodder')
  expect(plan().steps[0].cell).toBe('5,6')
  b.rooms.push(path('5,6'))
  expect(plan().road).toMatchObject({ cell: '5,6', blocked: true })
  expect(plan().steps).toEqual([])
})

it('grows both outer chains while the old road waits to collapse, nothing toward the Architect', async () => {
  const { loadPlaybooks } = await import('../src/main/storage')
  const shipped = (await loadPlaybooks('strategies')).packs.find(
    (p) => p.id === 'monster-snake',
  )!
  // Synthetic: road 8,4 → 3,4 beside the target 3,3, outer chain to 8,7, Architect at 3,1.
  const board = make(
    [
      room('3,1', 'Architect'),
      ...['8,4', '7,4', '6,4', '5,4', '4,4', '3,4'].map(path),
      room('8,5', 'Generator'),
      room('8,6', 'Thaumaturge'),
      room('8,7', 'Alchemy Lab'),
    ],
    ['Path ↗↘↙↖', 'Armoury', 'Smithy', 'Garrison', 'Commander'],
  )
  board.edges = [
    ['8,4', '8,5'],
    ['8,5', '8,6'],
    ['8,6', '8,7'],
  ]
  board.strategy = shipped.id
  const p = snakeTemplatePlan(board, shipped)!
  expect(p.road).toBeUndefined()
  const right = p.steps.filter((s) => s.ruleId === 'snake-layout-room')
  expect(right.map((s) => [s.card, s.cell])).toEqual([
    ['Armoury', '8,8'],
    ['Smithy', '7,8'],
  ])
  const left = p.steps.filter((s) => s.ruleId === 'snake-left-room')
  expect(left.map((s) => [s.card, s.cell])).toEqual([
    ['Garrison', '8,3'],
    ['Commander', '8,2'],
  ])
  const road = ['7,4', '6,4', '5,4', '4,4', '3,4']
  for (const s of p.steps) {
    expect(roomKind(s.card)).not.toBe('path')
    expect(square('3,3')).not.toContain(s.cell)
    expect(road.some((r) => adjacent(r, s.cell))).toBe(false)
  }
  expect(p.steps.some((s) => s.ruleId?.startsWith('snake-queen'))).toBe(false)
  expect(p.status.join()).toContain('本轮不打')
})

it('still lays one room by the Foyer when no card fits either outer chain', async () => {
  const { loadPlaybooks } = await import('../src/main/storage')
  const shipped = (await loadPlaybooks('strategies')).packs.find(
    (p) => p.id === 'monster-snake',
  )!
  // Synthetic: road 8,4 → 3,4, Generator at 8,5, a hand with no Thaumaturge and no soldier room.
  const board = make(
    [
      room('3,1', 'Architect'),
      ...['8,4', '7,4', '6,4', '5,4', '4,4', '3,4'].map(path),
      room('8,5', 'Generator'),
    ],
    ['Path ↗↘', 'Flesh Surgeon', 'Treasure Vault'],
  )
  board.edges = [['8,4', '8,5']]
  board.strategy = shipped.id
  const p = snakeTemplatePlan(board, shipped)!
  expect(p.steps.map((s) => [s.card, s.ruleId])).toEqual([
    ['Flesh Surgeon', 'snake-outer-blocker'],
  ])
  const [step] = p.steps
  expect(Number(step.cell.split(',')[0])).toBeGreaterThanOrEqual(6)
  expect(square('3,3')).not.toContain(step.cell)
})

it('says to kill the Architect once a chain already reaches it (the kill eats the road)', async () => {
  const { loadPlaybooks } = await import('../src/main/storage')
  const shipped = (await loadPlaybooks('strategies')).packs.find(
    (p) => p.id === 'monster-snake',
  )!
  // Synthetic, like the player's 12-22 board: road to 3,4, Path 3,3, Golem Works 3,2 beside the
  // Architect at 3,1.
  const board = make(
    [
      room('3,1', 'Architect'),
      ...['8,4', '7,4', '6,4', '5,4', '4,4', '3,4', '3,3'].map(path),
      room('3,2', 'Golem Works'),
    ],
    ['Garrison', 'Garrison', 'Alchemy Lab'],
  )
  board.strategy = shipped.id
  const p = snakeTemplatePlan(board, shipped)!
  expect(p.steps.map((s) => [s.card, s.cell, s.ruleId])).toEqual([
    ['Garrison', '8,3', 'snake-left-room'],
  ])
  expect(p.status.join()).toContain('可以开庙打它')
})

it('never hangs a new Path on a room in the refresh route', () => {
  const snake = deckPack()
  // Synthetic: the road ends at 4,4 (clear of the target 3,5), the Architect sits at 1,2. Before the fix the route went
  // Armoury → 2,4, Path → 1,4 on that Armoury, Smithy → 1,3.
  const board = make(
    [
      room('1,2', 'Architect'),
      ...Array.from({ length: 5 }, (_, i) => room(i + 4 + ',4', 'Path ↗↘↙↖')),
    ],
    [
      'Treasure Vault',
      'Smithy',
      'Armoury',
      'Spymaster',
      'Path ↗↘↙↖',
      'Path ↗↘↖',
    ],
  )
  const steps = snakeTemplatePlan(board, snake)!.steps
  const placed = new Map(board.rooms.map((r) => [r.id, r.type]))
  for (const s of steps) {
    if (roomKind(s.card) === 'path')
      expect(roomKind(placed.get(s.anchor) ?? '')).toBe('path')
    placed.set(s.cell, s.card)
  }
  expect(steps.length).toBeGreaterThan(0)
})

it('respects a closed path exit, the reserved goal and unknown tokens', () => {
  const b = make(
    [path('8,4'), room('7,4', 'Path ↗↙'), room('7,6', 'Architect')],
    ['Commander'],
  )
  b.medallions = { "Uromoti's Medallion": 1 }
  b.reservedCells = ['8,5', '6,4']
  for (const st of snakeTemplatePlan(b, pack)!.steps)
    expect(['8,5', '6,4']).not.toContain(st.cell)
})

describe('SnooBAE85 board (shipped pack)', () => {
  it('is one chain from the Foyer through every room to the Architect', async () => {
    const { loadPlaybooks } = await import('../src/main/storage')
    const layout = (await loadPlaybooks('strategies')).packs.find(
      (p) => p.id === 'monster-snake',
    )!.snake!.layout!
    const cells = ['8,4', layout.architect, ...Object.keys(layout.rooms)]
    expect(Object.keys(layout.rooms)).toHaveLength(57)
    expect(layout.links).toHaveLength(cells.length - 1)
    const degree = new Map(cells.map((id) => [id, 0]))
    for (const [a, b] of layout.links)
      for (const id of [a, b]) degree.set(id, degree.get(id)! + 1)
    expect(
      [...degree]
        .filter(([, d]) => d === 1)
        .map(([id]) => id)
        .sort(),
    ).toEqual([layout.architect, '8,4'].sort())
    expect([...degree.values()].every((d) => d === 1 || d === 2)).toBe(true)
  })

  it('lays the outer chain first, hangs the trap rooms, then merges without a stray link', async () => {
    const { loadPlaybooks } = await import('../src/main/storage')
    const snake = (await loadPlaybooks('strategies')).packs.find(
      (p) => p.id === 'monster-snake',
    )!
    const layout = snake.snake!.layout!
    const card = (type: string) =>
      roomKind(type) === 'legion barracks' ? 'Garrison' : type
    let board = make([room(layout.architect, 'Architect')], [])
    const order: string[] = []
    for (let round = 0; round < 200; round++) {
      const missing = Object.entries(layout.rooms).filter(
        ([id]) => !board.rooms.some((r) => r.id === id),
      )
      if (!missing.length) break
      const before = board
      board = {
        ...board,
        cards: [
          'Path',
          'Path',
          'Corruption Chamber',
          ...new Set(missing.map(([, type]) => card(type))),
        ],
      }
      const plan = snakeTemplatePlan(board, snake, before)!
      expect(plan.problems).toEqual([])
      for (const step of plan.steps) {
        board = {
          ...board,
          rooms: [
            ...board.rooms,
            { id: step.cell, type: step.card, tier: 1, locked: false },
          ],
        }
        order.push(step.cell)
      }
      board = { ...board, cards: [] }
    }
    for (const [id, type] of Object.entries(layout.rooms))
      expect(roomKind(board.rooms.find((r) => r.id === id)!.type)).toBe(
        roomKind(card(type)),
      )
    // One chain at a time: nothing on the Architect side before the outer chain reaches 0,0.
    expect(order.indexOf('3,2')).toBeGreaterThan(order.indexOf('0,0'))
    // The merge (4,4) waits for every trap cell to hold a room.
    // The merge is the author's 4,4: the outer chain stops at 5,4, the inner one grows back to 4,5.
    const merge = order.indexOf('4,4')
    expect(order.indexOf('5,4')).toBeLessThan(merge)
    expect(order.indexOf('4,5')).toBeLessThan(merge)
    for (const id of layout.fodder)
      expect(order.indexOf(id)).toBeLessThan(merge)
    expect(snakeTemplatePlan(board, snake)!.problems).toEqual([])
  })

  it('never misplaces a room or closes a loop with random hands', async () => {
    const { loadPlaybooks } = await import('../src/main/storage')
    const snake = (await loadPlaybooks('strategies')).packs.find(
      (p) => p.id === 'monster-snake',
    )!
    const kinds = [
      'Path',
      'Garrison',
      'Commander',
      'Armoury',
      'Smithy',
      'Golem Works',
      'Alchemy Lab',
      'Thaumaturge',
      'Corruption Chamber',
      'Sacrificial Chamber',
      'Spymaster',
      'Generator',
    ]
    let seed = 7
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let game = 0; game < 20; game++) {
      let board = make([room('3,3', 'Architect')], [])
      for (let round = 0; round < 60; round++) {
        const before = board
        board = {
          ...board,
          cards: Array.from(
            { length: 6 },
            () => kinds[Math.floor(next() * kinds.length)],
          ),
        }
        const plan = snakeTemplatePlan(board, snake, before)!
        // Misplaced rooms, links through a wall and loops; the dead-end shortage is a risk note.
        expect(
          plan.problems.filter((text) => !text.startsWith('死胡同只有')),
        ).toEqual([])
        for (const step of plan.steps)
          board = {
            ...board,
            rooms: [
              ...board.rooms,
              { id: step.cell, type: step.card, tier: 1, locked: false },
            ],
          }
        board = { ...board, cards: [] }
      }
    }
    // 20 seeded games of 60 rounds: about 3-5 s on the Windows runner, over the 5 s default.
  }, 20_000)
})

it('lays a Path toward an unconnected Architect and keeps that corridor free of rooms', async () => {
  const { loadPlaybooks } = await import('../src/main/storage')
  const shipped = (await loadPlaybooks('strategies')).packs.find(
    (p) => p.id === 'monster-snake',
  )!
  // Synthetic: road 8,4 → 5,4 with 3,3's square empty, Architect far away at 1,6.
  const board = make(
    [room('1,6', 'Architect'), ...['8,4', '7,4', '6,4', '5,4'].map(path)],
    ['Path ↗↘↙↖', 'Garrison'],
  )
  board.strategy = shipped.id
  const p = snakeTemplatePlan(board, shipped)!
  const first = p.steps[0]
  expect(roomKind(first.card)).toBe('path')
  expect(square('3,3')).not.toContain(first.cell)
  for (const s of p.steps) expect(square('3,3')).not.toContain(s.cell)
})
