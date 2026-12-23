import type { Board, Edge } from '../shared/model'
import {
  cardExits,
  heldMedallions,
  maxMedallions,
  roomKind,
  withoutCard,
} from '../shared/rooms'
import { anchorFor, capLinks, interacts, upgrades } from './engine'

/**
 * Grow the temple as a tree of linked rooms from the board the player has. Nothing here names a
 * cell: the Architect, the vaults and the rooms already placed come from the board.
 *
 * Dead ends are what destabilisation removes, and a hand is a fixed number of cards, so a temple
 * keeps growing only while nearly every card finds a legal cell. Each room therefore gets
 * exactly one link when it is placed (no loops), and a hand is searched for the order that places
 * the most cards while leaving cells for as many different cards as possible next round. Every
 * card is judged: rooms that fit are placed, and each kept card gets its reason.
 */

export type GrowthStep = {
  card: string
  cell: string
  anchor: string
  /** Which outer chain the room lengthens, a road Path, or a loose room that only takes hits. */
  role: 'left' | 'right' | 'path' | 'bait'
  /** Comes from an Uromoti's Medallion, not from the hand. */
  bonus?: boolean
}
export type GrowthPlan = {
  steps: GrowthStep[]
  kept: string[]
  /** Why each kept card stays in the hand, in the order of `kept`. */
  reasons: string[]
  /** Rooms in a row on each outer chain once the steps are placed. */
  chains: { left: number; right: number }
  /** The last room of each outer chain once the steps are placed. */
  ends: { left?: string; right?: string }
}
export type GrowthRound = GrowthPlan & {
  /** Uromoti's Medallions not used this round, and why. */
  held: { card: string; reason: string }[]
}
export type GrowthWeights = {
  placed: number
  room: number
  options: number
  frontier: number
  tier: number
  deep: number
  chain: number
  edge: number
  beam: number
}
export const growthWeights: GrowthWeights = {
  placed: -3,
  room: 13,
  options: 5,
  frontier: 0.1,
  tier: 0.5,
  deep: 0,
  chain: 3,
  edge: 3,
  beam: 2,
}

/** Kinds that arrive as ordinary cards; the search keeps cells open for each of them. */
const growable = [
  'garrison',
  'commander',
  'armoury',
  'smithy',
  'golem works',
  'alchemy lab',
  'thaumaturge',
  'corruption chamber',
  'sacrificial chamber',
  'generator',
  'spymaster',
  'flesh surgeon',
  'synthflesh lab',
  'treasure vault',
]
const vaults = new Set([
  'currency vault',
  'lineage gems vault',
  'augments vault',
  'tablets vault',
  'uniques vault',
  'royal access chamber',
  'extraction chamber',
])
/** These turn a neighbouring barracks into another room, which can cut the link it hangs on. */
const converters: Record<string, string[]> = {
  spymaster: ['garrison'],
  'synthflesh lab': ['garrison', 'legion barracks'],
}
const converts = (a: string, b: string) =>
  !!converters[a]?.includes(b) || !!converters[b]?.includes(a)

// Cells are numbered row * size + column. Exit bits: ↗ up 1, ↘ right 2, ↙ down 4, ↖ left 8.
const bits: Record<string, number> = { '↗': 1, '↘': 2, '↙': 4, '↖': 8 }
const exitMask = (card: string) => {
  const exits = cardExits(card)
  return exits ? exits.reduce((mask, exit) => mask | bits[exit], 0) : 15
}

type Kind = string | undefined
/** A copy with one value changed. */
function set<T>(list: readonly T[], at: number, value: T): T[] {
  const copy = list.slice()
  copy[at] = value
  return copy
}
type Next = readonly [cell: number, out: number, back: number][]
type State = {
  kind: Kind[]
  exits: number[]
  depth: number[]
  /** Rooms in a row back to the Foyer: positive right of it, negative left, 0 off the chains. */
  chain: number[]
  steps: { card: string; cell: number; anchor: number }[]
  hand: string[]
  score: number
}
type Ground = { next: Next[]; closed: boolean[]; size: number }

/** Links that hold after placing: rooms that interact without one turning the other. */
const pairCache = new Map<string, Map<string, boolean>>()
function pair(a: string, b: string): boolean {
  let row = pairCache.get(a)
  if (!row) pairCache.set(a, (row = new Map()))
  let value = row.get(b)
  if (value === undefined)
    row.set(b, (value = interacts(a, b) && !converts(a, b)))
  return value
}
/** How many upgraders of a kind count for a target, by target then source. */
const caps = new Map<string, Map<string, number>>()
for (const { target, source, max, contested } of upgrades) {
  if (contested) continue
  if (!caps.has(target)) caps.set(target, new Map())
  caps.get(target)!.set(source, max)
}
/** A room only one other kind can follow would end a chain at its first cell. */
const starts = (kind: string) =>
  growable.filter((other) => pair(kind, other)).length > 1
const forges = new Set(['smithy', 'golem works'])
const touches = (a: string, b: string) => pair(a, b) || converts(a, b)

function groundOf(board: Board): Ground {
  const { size } = board
  const next: Next[] = []
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      const list: [number, number, number][] = []
      if (r > 0) list.push([(r - 1) * size + c, 1, 4])
      if (c < size - 1) list.push([r * size + c + 1, 2, 8])
      if (r < size - 1) list.push([(r + 1) * size + c, 4, 1])
      if (c > 0) list.push([r * size + c - 1, 8, 2])
      next.push(list)
    }
  const at = (id: string) => {
    const [r, c] = id.split(',').map(Number)
    return r * size + c
  }
  const closed = Array<boolean>(size * size).fill(false)
  for (const id of board.reservedCells ?? []) closed[at(id)] = true
  // He links to whatever stands beside him, so those cells stay free.
  for (const room of board.rooms)
    if (roomKind(room.type) === 'architect')
      for (const [cell] of next[at(room.id)]) closed[cell] = true
  // The road's upper part (the Architect's rows) gets nothing beside it: its tip is the dead end
  // that may go, and the chains need that space later.
  const middle = Math.floor(size / 2)
  for (const room of board.rooms) {
    const cell = at(room.id)
    if (roomKind(room.type) === 'architect' || cell % size !== middle) continue
    if (cell < 4 * size)
      for (const [side, out] of next[cell])
        // Repairing the road itself from below stays possible.
        if (out !== 4) closed[side] = true
  }
  return { next, closed, size }
}

/** The one linked neighbour a card would hang on, or -1 when the cell does not suit it. */
function anchorOf(
  ground: Ground,
  state: State,
  kind: string,
  exits: number,
  cell: number,
): number {
  if (state.kind[cell] || ground.closed[cell]) return -1
  let anchor = -1
  for (const [other, out, back] of ground.next[cell]) {
    const k = state.kind[other]
    if (!k) continue
    let link: boolean
    if (kind === 'path') {
      if (!(exits & out)) continue
      if (vaults.has(k)) return -1
      link = k !== 'path' || !!(state.exits[other] & back)
      if (link && k !== 'path') return -1
    } else if (k === 'path') link = !!(state.exits[other] & back)
    else {
      if (vaults.has(k)) continue
      link = converts(kind, k)
        ? legionLink(ground, state, kind, cell, other)
        : pair(kind, k)
      if (!link && converts(kind, k)) return -1
      if (link && kind === 'generator') return -1
    }
    if (!link) continue
    if (anchor >= 0) return -1
    anchor = other
  }
  if (anchor < 0 || state.depth[anchor] < 0) return -1
  // A second upgrader of these pairs may not link (CONN-7), so do not rely on it. Other pairs do:
  // both finished boards link one Garrison to two Commanders, and the 1.0 one links one Smithy to
  // two Golem Works.
  const target = state.kind[anchor]!
  const beside = (cell: number, wanted: string) =>
    ground.next[cell].filter(([other]) => state.kind[other] === wanted)
  if (capLinks.has(`${target}<${kind}`) && beside(anchor, kind).length)
    return -1
  // Another planner (HonorCodes/a-temple-solver) says a fourth room in a row of Smithies and Golem
  // Works needs a Path beside it. Unverified, so the chain does not count on that fourth room.
  if (
    forges.has(kind) &&
    forges.has(target) &&
    beside(anchor, kind).some(([middle]) => beside(middle, target).length > 1)
  )
    return -1
  return anchor
}

/**
 * A Garrison beside a Spymaster is a Legion Barracks, and it never links to a Commander. Both
 * finished boards we have run a chain through Legion Barracks, Spymaster, Legion Barracks. A
 * Garrison already beside a Commander may not turn (CONV-4), so it is left alone.
 */
function turnsLegion(ground: Ground, kinds: readonly Kind[], garrison: number) {
  const near = ground.next[garrison].map(([cell]) => kinds[cell])
  return near.includes('spymaster') && !near.includes('commander')
}

/** The board's rooms with every Garrison the game has turned recorded as a Legion Barracks. */
export function settleBarracks(board: Board): Board['rooms'] {
  const ground = groundOf(board)
  const kinds: Kind[] = []
  const at = (id: string) => {
    const [r, c] = id.split(',').map(Number)
    return r * board.size + c
  }
  for (const { id, type } of board.rooms) kinds[at(id)] = roomKind(type)
  return board.rooms.map((room) =>
    roomKind(room.type) === 'garrison' &&
    turnsLegion(ground, kinds, at(room.id))
      ? { ...room, type: 'Legion Barracks', tier: Math.max(2, room.tier) }
      : room,
  )
}

/** Whether a Spymaster and a Garrison may link here without the turned room losing a link. */
function legionLink(
  ground: Ground,
  state: State,
  kind: string,
  cell: number,
  other: number,
): boolean {
  const garrison = kind === 'garrison' ? cell : other
  return (
    [kind, state.kind[other]].sort().join() === 'garrison,spymaster' &&
    ground.next[garrison].every(
      ([c]) =>
        c === cell ||
        c === other ||
        // A new room gets one link; a standing one may keep its Path or Armoury.
        !state.kind[c] ||
        (garrison === cell
          ? !touches(state.kind[c], 'legion barracks')
          : state.kind[c] === 'path' ||
            pair(state.kind[c], 'legion barracks') ||
            !touches(state.kind[c], 'garrison')),
    )
  )
}

/** How many cells take each kind of card, turned into "is there one, and a spare". */
function options(ground: Ground, state: State): [number, number] {
  let total = 0
  let cells = 0
  const count = growable.map(() => 0)
  let paths = 0
  const unique = state.kind.includes('sacrificial chamber')
  for (let cell = 0; cell < state.kind.length; cell++) {
    if (state.kind[cell] || ground.closed[cell]) continue
    let near = false
    for (const [other] of ground.next[cell])
      if (state.kind[other] && state.depth[other] >= 0) near = true
    if (!near) {
      cells += 0.5
      continue
    }
    let any = false
    growable.forEach((kind, i) => {
      if (unique && kind === 'sacrificial chamber') return
      if (anchorOf(ground, state, kind, 0, cell) >= 0) {
        count[i]++
        any = true
      }
    })
    for (const [other, , back] of ground.next[cell])
      if (state.kind[other] === 'path' && state.exits[other] & back) paths++
    if (any) cells++
  }
  for (const n of count) total += 1 - 0.5 ** n
  // Paths are about as common as all rooms of three kinds together.
  total += 3 * (1 - 0.6 ** paths)
  return [total, cells]
}

function tiers(ground: Ground, state: State): [number, number] {
  let sum = 0
  let deep = 0
  state.kind.forEach((kind, cell) => {
    if (!kind || kind === 'path' || state.depth[cell] < 0) return
    const rules = caps.get(kind)
    const used = new Map<string, number>()
    let tier = kind === 'legion barracks' ? 2 : 1
    let garrisons = 0
    let links = 0
    for (const [other, , back] of ground.next[cell]) {
      const k = state.kind[other]
      if (!k) continue
      if (k === 'path' ? state.exits[other] & back : pair(kind, k)) links++
      if (k === 'garrison') garrisons++
      const max = rules?.get(k)
      if (!max || (used.get(k) ?? 0) >= max) continue
      used.set(k, (used.get(k) ?? 0) + 1)
      tier++
    }
    if (kind === 'commander') tier = Math.max(1, garrisons)
    tier = Math.min(3, tier)
    sum += tier - 1
    if (links > 1) deep += tier
  })
  return [sum, deep]
}

export function growthPlan(
  board: Board,
  weights: GrowthWeights = growthWeights,
): GrowthPlan {
  const ground = groundOf(board)
  const { size } = board
  const cells = size * size
  const id = (cell: number) => `${Math.floor(cell / size)},${cell % size}`
  const start: State = {
    kind: Array<Kind>(cells).fill(undefined),
    exits: Array<number>(cells).fill(0),
    depth: Array<number>(cells).fill(-1),
    chain: Array<number>(cells).fill(0),
    steps: [],
    hand: [...board.cards],
    score: 0,
  }
  for (const room of board.rooms) {
    const [r, c] = room.id.split(',').map(Number)
    const kind = roomKind(room.type)
    start.kind[r * size + c] = kind === 'entrance' ? 'path' : kind
    start.exits[r * size + c] = exitMask(room.type)
  }
  const settle = (kinds: Kind[]): Kind[] =>
    kinds.map((kind, cell) =>
      kind === 'garrison' && turnsLegion(ground, kinds, cell)
        ? 'legion barracks'
        : kind,
    )
  start.kind = settle(start.kind)
  const recorded = (a: number, b: number) =>
    board.edges.some(
      (edge: Edge) => edge.includes(id(a)) && edge.includes(id(b)),
    )
  const foyer = (size - 1) * size + Math.floor(size / 2)
  if (!start.kind[foyer])
    return {
      steps: [],
      kept: board.cards,
      reasons: [],
      chains: { left: 0, right: 0 },
      ends: {},
    }
  const chainOf = (chain: number[], cell: number, anchor: number) =>
    anchor === foyer
      ? Math.sign(cell - foyer)
      : chain[anchor] + Math.sign(chain[anchor])
  start.depth[foyer] = 0
  for (let queue = [foyer], i = 0; i < queue.length; i++) {
    const cell = queue[i]
    const a = start.kind[cell]!
    if (a === 'architect') continue
    for (const [other, out, back] of ground.next[cell]) {
      const b = start.kind[other]
      if (!b || start.depth[other] >= 0) continue
      const link =
        a === 'path' || b === 'path'
          ? (a !== 'path' || !!(start.exits[cell] & out)) &&
            (b !== 'path' || !!(start.exits[other] & back))
          : touches(a, b)
      if (!link && !recorded(cell, other)) continue
      start.depth[other] = start.depth[cell] + 1
      start.chain[other] =
        b === 'path' || b === 'architect'
          ? 0
          : chainOf(start.chain, other, cell)
      queue.push(other)
    }
  }
  const sides = (state: State) => {
    return Math.max(...state.chain) - Math.min(...state.chain)
  }
  // Chain rooms against the wall leave the inside free for later turns.
  const walled = (state: State) =>
    state.chain.reduce(
      (sum, n, cell) => sum + (n && ground.next[cell].length < 4 ? 1 : 0),
      0,
    )
  const evaluate = (state: State) => {
    const [open, frontier] = options(ground, state)
    const [tier, deep] = tiers(ground, state)
    return (
      weights.placed * state.steps.length +
      weights.room *
        state.steps.filter(({ card }) => roomKind(card) !== 'path').length +
      weights.options * open +
      weights.frontier * frontier +
      weights.tier * tier +
      weights.deep * deep +
      weights.chain * sides(state) +
      weights.edge * walled(state)
    )
  }
  start.score = evaluate(start)
  // The outer chains climb along the walls. A room there may link to one neighbour only, so bait or
  // a Path on a free wall cell, or beside one, would stop the chain when it gets that far.
  const wall = (state: State, cell: number) => {
    const row = Math.floor(cell / size)
    const column = cell % size
    return (
      !state.kind[cell] &&
      row >= 2 &&
      (row === size - 1 || column === 0 || column === size - 1)
    )
  }
  const onRoute = (state: State, cell: number) =>
    wall(state, cell) || ground.next[cell].some(([c]) => wall(state, c))
  const grow = (beam: State[]) => {
    const found = new Map<string, State>()
    for (const state of beam)
      for (const card of new Set(state.hand)) {
        const kind = roomKind(card)
        if (kind !== 'path' && !growable.includes(kind)) continue
        if (kind === 'sacrificial chamber' && state.kind.includes(kind))
          continue
        const exits = kind === 'path' ? exitMask(card) : 0
        for (let cell = 0; cell < cells; cell++) {
          const anchor = anchorOf(ground, state, kind, exits, cell)
          if (anchor < 0) continue
          if (anchor === foyer && kind !== 'path' && !starts(kind)) continue
          const chain = kind === 'path' ? 0 : chainOf(state.chain, cell, anchor)
          if (!chain && onRoute(state, cell)) continue
          const steps = [...state.steps, { card, cell, anchor }]
          const key = steps
            .map((s) => `${s.cell}${s.card}`)
            .sort()
            .join()
          if (found.has(key)) continue
          const next: State = {
            kind: settle(set(state.kind, cell, kind)),
            exits: set(state.exits, cell, exits),
            depth: set(state.depth, cell, state.depth[anchor] + 1),
            chain: set(state.chain, cell, chain),
            steps,
            hand: withoutCard(state.hand, card),
            score: 0,
          }
          next.score = evaluate(next)
          found.set(key, next)
        }
      }
    return [...found.values()].sort((a, b) => b.score - a.score)
  }
  let best = start
  for (let beam = [start]; beam.length;) {
    beam = grow(beam).slice(0, weights.beam)
    if (beam.length && beam[0].score > best.score) best = beam[0]
  }
  // A card left over is gone, so a room that still fits goes where it costs the plan least. A Path
  // does not: it takes a cell for good and gives no tier, so it is laid only when it raises the score.
  const isRoom = (state: State) => roomKind(state.steps.at(-1)!.card) !== 'path'
  for (
    let next = grow([best]).find(isRoom);
    next;
    next = grow([best]).find(isRoom)
  )
    best = next
  // The longest row of rooms so far decides whether a placed room is chain or bait.
  let left = Math.max(0, -Math.min(...start.chain))
  let right = Math.max(0, ...start.chain)
  const steps = best.steps.map(({ card, cell, anchor }): GrowthStep => {
    const reach = best.chain[cell]
    let role: GrowthStep['role'] = roomKind(card) === 'path' ? 'path' : 'bait'
    if (reach > right) {
      role = 'right'
      right = reach
    } else if (-reach > left) {
      role = 'left'
      left = -reach
    }
    return { card, cell: id(cell), anchor: id(anchor), role }
  })
  const placed = placeAll(board, steps)
  return {
    steps,
    kept: best.hand,
    reasons: best.hand.map((card) => keptReason(placed, best, card)),
    chains: { left, right },
    ends: {
      left: left ? id(best.chain.indexOf(-left)) : undefined,
      right: right ? id(best.chain.indexOf(right)) : undefined,
    },
  }

  function keptReason(after: Board, state: State, card: string): string {
    const kind = roomKind(card)
    if (kind !== 'path' && !growable.includes(kind))
      return '这种牌不按普通房间摆'
    if (kind === 'path' && grow([{ ...state, hand: [card] }]).length)
      return '能放，但会占掉以后摆房间的格，模拟里没有好处'
    const legal = state.kind.flatMap((taken, cell) =>
      !taken && anchorFor(after, card, id(cell)) ? [cell] : [],
    )
    if (!legal.length)
      return kind === 'sacrificial chamber' && state.kind.includes(kind)
        ? '神廟里只能有一间'
        : '盘面上没有能接它的位置'
    const free = legal.filter((cell) => !ground.closed[cell])
    if (!free.length) return '只剩建築師四边或中路上段的空格，这些要留空'
    if (free.every((cell) => onRoute(state, cell)))
      return '只剩两条链靠墙要走的格子，先留空'
    return '剩下的位置会接出闭环、卡住链头或转换旁边的房'
  }
}

/** How many other kinds can follow this one in a chain. A Generator needs a Path beside it. */
const partners = (kind: string) =>
  kind === 'generator'
    ? 0
    : growable.filter((other) => pair(kind, other)).length

/**
 * The hand first, then Uromoti's Medallions. One that makes an outer chain longer is used at
 * once. The others wait for a chain, but a full tray takes no new medallion, so then the ones
 * least useful to a chain are hung as bait until one slot is free.
 */
export function growthRound(
  board: Board,
  weights: GrowthWeights = growthWeights,
): GrowthRound {
  const plan = growthPlan(board, weights)
  const steps = [...plan.steps]
  let { chains, ends } = plan
  let grown = placeAll(board, steps)
  let left = (board.uromotiRooms ?? []).filter(Boolean)
  const tray = heldMedallions(board)
  let used = 0
  const spend = (card: string, onlyChain: boolean) => {
    const more = growthPlan({ ...grown, cards: [card] }, weights)
    const step = more.steps[0]
    if (!step || (onlyChain && step.role !== 'left' && step.role !== 'right'))
      return false
    steps.push({ ...step, bonus: true })
    grown = placeAll(grown, [step])
    chains = more.chains
    ends = more.ends
    left = withoutCard(left, card)
    used++
    return true
  }
  for (let again = true; again;) {
    again = false
    for (const card of new Set(left)) if (spend(card, true)) again = true
  }
  const byUse = [...left].sort(
    (a, b) => partners(roomKind(a)) - partners(roomKind(b)),
  )
  for (const card of byUse) if (tray - used >= maxMedallions) spend(card, false)
  const held = left.map((card) => ({
    card,
    reason: growthPlan({ ...grown, cards: [card] }, weights).steps.length
      ? '这轮接不长链，留到能接的时候用'
      : '盘面上没有能接它的位置',
  }))
  return {
    steps,
    kept: plan.kept,
    reasons: plan.reasons,
    chains,
    ends,
    held,
  }
}

function placeAll(board: Board, steps: readonly GrowthStep[]): Board {
  return {
    ...board,
    rooms: [
      ...board.rooms,
      ...steps.map(({ card, cell }) => ({
        id: cell,
        type: card,
        tier: 1,
        locked: false,
      })),
    ],
  }
}
