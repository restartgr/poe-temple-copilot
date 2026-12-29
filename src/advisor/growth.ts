import type { Board, Edge } from '../shared/model'
import {
  cardExits,
  displayName,
  freeMedallionSlots,
  heldMedallions,
  maxMedallions,
  roomKind,
  withoutCard,
} from '../shared/rooms'
import { idleMedallions } from './medallions'
import {
  anchorFor,
  commanderBehind,
  enteredTier,
  filledBy,
  interacts,
  mirrorTier,
  powerCaps,
  powerReach,
  upgrades,
} from './engine'

/**
 * Grow the temple as a tree of linked rooms from the board the player has. Nothing here names a
 * cell: the Architect, the vaults and the rooms already placed come from the board.
 *
 * Dead ends are what destabilisation removes, and a hand is a fixed number of cards, so a temple
 * keeps growing only while nearly every card finds a legal cell. Each room therefore gets
 * exactly one link when it is placed (no loops; a side room may touch a second side room when that raises a tier, which is how
 * a Generator gets beside the room that upgrades it), and a hand is searched for the order that places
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
  forge?: ForgeWeights
}
/**
 * What the player farms: tier 3 and 4 Smithies give an Infuser each run. The numbers were chosen by
 * simulation (strategies/research/smithy-chain.md), not taken from the game.
 */
export type ForgeWeights = {
  /** Worth of a linked Smithy at tiers 1 to 4. */
  smithy: readonly [number, number, number, number]
  /** A Smithy below tier 3 with a free cell for its Golem Works. */
  golemCell: number
  /** A Smithy below tier 3 beside a Path, where power can reach it. */
  road: number
  /** Taken off for every tier of an Armoury: it only links here. */
  armoury: number
  /** An end that may fall without hurting a Smithy, and the same taken off for Smithy ends. */
  ends: number
}
export const growthWeights: GrowthWeights = {
  placed: -3,
  room: 13,
  options: 5,
  frontier: 0.1,
  tier: 1,
  deep: 0,
  chain: 3,
  edge: 3,
  beam: 2,
}
/** The same search, for boards that farm Smithies. */
export const forgeWeights: GrowthWeights = {
  ...growthWeights,
  // Ten plans side by side instead of two: about 0.2 more tier 3 Smithies a run from round 4 on.
  beam: 10,
  forge: {
    smithy: [5, 20, 60, 80],
    golemCell: 6,
    road: 4,
    armoury: 1,
    ends: 8,
  },
}
export const forgeKinds: ReadonlySet<string> = new Set([
  'smithy',
  'golem works',
])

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
type Ground = {
  next: Next[]
  closed: boolean[]
  size: number
  /** Tiers recorded on the board, and rooms Quipolatl's Medallion raised. */
  entered: Map<number, { tier: number; raised: boolean }>
}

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
/** Kinds whose chain needs a run of rare cards, so they do not open one beside the Foyer. */
const poorStarts = new Set(['flesh surgeon', 'synthflesh lab'])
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
    // A chain room that crosses this column is not the road.
    if (roomKind(room.type) !== 'path' || cell % size !== middle) continue
    if (cell < 4 * size)
      for (const [side, out] of next[cell])
        // Repairing the road itself from below stays possible.
        if (out !== 4) closed[side] = true
  }
  const entered = new Map(
    board.rooms.map(({ id, tier, upgraded }) => [
      at(id),
      { tier, raised: !!upgraded },
    ]),
  )
  return { next, closed, size, entered }
}

/**
 * The linked neighbour a card would hang on, or -1 when the cell does not suit it. With `loops` a
 * cell off the chains may touch several linked rooms.
 */
function anchorOf(
  ground: Ground,
  state: State,
  kind: string,
  exits: number,
  cell: number,
  loops = false,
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
        ? barracksLink(ground, state, kind, cell, other)
        : pair(kind, k)
      if (!link && converts(kind, k)) return -1
      if (link && kind === 'generator' && !loops) return -1
    }
    if (!link) continue
    if (anchor >= 0) {
      // A second link is fine for a side room, never for one on a chain.
      if (!loops || state.chain[anchor] || state.chain[other]) return -1
      if (k !== 'path') continue
    }
    anchor = other
  }
  if (anchor < 0 || state.depth[anchor] < 0) return -1
  if (kind === 'generator' && state.kind[anchor] !== 'path') return -1
  return state.kind[anchor] !== 'path' &&
    (filled(ground, state, kind, anchor) ||
      rowToCommander(ground, state, kind, cell, anchor))
    ? -1
    : anchor
}

const filled = (ground: Ground, state: State, kind: string, anchor: number) =>
  filledBy(
    state.kind[anchor]!,
    kind,
    ground.next[anchor].map(([cell]) => state.kind[cell]),
  )

const rowToCommander = (
  ground: Ground,
  state: State,
  kind: string,
  cell: number,
  anchor: number,
) =>
  commanderBehind(
    kind,
    cell,
    anchor,
    (at) => ground.next[at].map(([other]) => other),
    (at) => (state.depth[at] >= 0 ? state.kind[at] : undefined),
  )

/**
 * What a Garrison or Legion Barracks beside these rooms turns into. A Spymaster makes a Legion
 * Barracks and a Synthflesh Lab a Transcendent Barracks. A Garrison already beside a Commander or
 * an Armoury may not turn (CONV-4), so it is left alone.
 */
function turnsInto(kind: Kind, near: readonly Kind[]): Kind {
  if (kind !== 'garrison' && kind !== 'legion barracks') return
  if (
    near.includes('synthflesh lab') &&
    (kind === 'legion barracks' || !near.includes('armoury'))
  )
    return 'transcendent barracks'
  if (
    kind === 'garrison' &&
    near.includes('spymaster') &&
    !near.includes('commander')
  )
    return 'legion barracks'
}

const settledKind = (ground: Ground, kinds: readonly Kind[], cell: number) =>
  turnsInto(
    kinds[cell],
    ground.next[cell].map(([other]) => kinds[other]),
  )

/** The board's rooms with every barracks the game has turned recorded as what it became. */
export function settleBarracks(board: Board): Board['rooms'] {
  const ground = groundOf(board)
  const kinds: Kind[] = []
  const at = (id: string) => {
    const [r, c] = id.split(',').map(Number)
    return r * board.size + c
  }
  for (const { id, type } of board.rooms) kinds[at(id)] = roomKind(type)
  const names: Record<string, string> = {
    'legion barracks': 'Legion Barracks',
    'transcendent barracks': 'Transcendent Barracks',
  }
  return board.rooms.map((room) => {
    const turned = settledKind(ground, kinds, at(room.id))
    return turned
      ? { ...room, type: names[turned], tier: Math.max(2, room.tier) }
      : room
  })
}

/** Whether a barracks and the room that turns it may link here with no other link changing. */
function barracksLink(
  ground: Ground,
  state: State,
  kind: string,
  cell: number,
  other: number,
): boolean {
  const own = kind === 'garrison' || kind === 'legion barracks'
  const barracks = own ? cell : other
  const before = own ? kind : state.kind[other]!
  const near = ground.next[barracks].map(([c]) =>
    c === cell ? kind : state.kind[c],
  )
  const after = turnsInto(before, near)
  return (
    !!after &&
    pair(after, own ? state.kind[other]! : kind) &&
    ground.next[barracks].every(([c]) => {
      const k = state.kind[c]
      return (
        c === cell ||
        c === other ||
        !k ||
        k === 'path' ||
        touches(k, before) === touches(k, after)
      )
    })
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

/** How many Generators power each cell: along Paths through their exits, as far as the tier reaches. */
function power(
  ground: Ground,
  state: State,
  tier: readonly number[],
): Map<number, number> {
  const counts = new Map<number, number>()
  state.kind.forEach((kind, generator) => {
    if (kind !== 'generator' || state.depth[generator] < 0) return
    const reach = powerReach(tier[generator])
    const steps = new Map([[generator, 0]])
    const fed = new Set<number>()
    for (const [cell, step] of steps)
      for (const [other, out, back] of ground.next[cell]) {
        if (cell !== generator && !(state.exits[cell] & out)) continue
        const k = state.kind[other]
        if (k === 'path') {
          if (step < reach && state.exits[other] & back && !steps.has(other))
            steps.set(other, step + 1)
        } else if (k && cell !== generator && step < reach && powerCaps.has(k))
          fed.add(other)
      }
    for (const cell of fed) counts.set(cell, (counts.get(cell) ?? 0) + 1)
  })
  return counts
}

/**
 * The tier of every linked room, 0 elsewhere. A fast copy of the engine's `tierAt` for the search;
 * a test keeps the two equal, so a rule added there has to be added here.
 */
function tierMap(ground: Ground, state: State): number[] {
  const rule = state.kind.map((kind, cell) => {
    if (!kind || kind === 'path' || state.depth[cell] < 0) return 0
    if (enteredTier.has(kind)) return ground.entered.get(cell)?.tier ?? 1
    const rules = caps.get(kind)
    const used = new Map<string, number>()
    let tier =
      kind === 'legion barracks' || kind === 'transcendent barracks' ? 2 : 1
    let garrisons = 0
    for (const [other] of ground.next[cell]) {
      const k = state.kind[other]
      if (!k) continue
      if (k === 'garrison' || k === 'transcendent barracks') garrisons++
      const max = rules?.get(k)
      if (!max || (used.get(k) ?? 0) >= max) continue
      used.set(k, (used.get(k) ?? 0) + 1)
      tier++
    }
    return Math.min(3, kind === 'commander' ? Math.max(1, garrisons) : tier)
  })
  for (const [cell, generators] of power(ground, state, rule)) {
    const max = powerCaps.get(state.kind[cell]!)!
    if (rule[cell])
      rule[cell] = Math.min(3, rule[cell] + Math.min(max, generators))
  }
  // What the board shows: a recorded tier stays, unless Quipolatl's tops the rules.
  const shown = (cell: number, tier: number) => {
    const entered = ground.entered.get(cell)
    if (!tier || !entered || enteredTier.has(state.kind[cell]!)) return tier
    return entered.raised ? tier + 1 : Math.max(entered.tier, tier)
  }
  return rule.map((tier, cell) => {
    const source = mirrorTier[state.kind[cell] ?? '']
    if (tier && source)
      for (const [other] of ground.next[cell])
        if (state.kind[other] === source)
          tier = Math.max(
            tier,
            state.kind[cell] === 'thaumaturge' ? 2 : 1,
            Math.min(3, shown(other, rule[other])),
          )
    return shown(cell, tier)
  })
}

const settleKinds = (ground: Ground, kinds: Kind[]): Kind[] =>
  kinds.map((kind, cell) => settledKind(ground, kinds, cell) ?? kind)

const chainOf = (
  foyer: number,
  chain: readonly number[],
  cell: number,
  anchor: number,
) =>
  anchor === foyer
    ? Math.sign(cell - foyer)
    : chain[anchor] + Math.sign(chain[anchor])

/** The board as the search holds it: kinds, exits, steps from the Foyer and rooms in a row. */
function startOf(board: Board): { ground: Ground; start: State } {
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
  start.kind = settleKinds(ground, start.kind)
  const recorded = (a: number, b: number) =>
    board.edges.some(
      (edge: Edge) => edge.includes(id(a)) && edge.includes(id(b)),
    )
  const foyer = (size - 1) * size + Math.floor(size / 2)
  if (!start.kind[foyer]) return { ground, start }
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
          : chainOf(foyer, start.chain, other, cell)
      queue.push(other)
    }
  }
  return { ground, start }
}

/** Tiers as the search sees them, by cell, for the test that compares them with the engine. */
export function growthTiers(board: Board): Map<string, number> {
  const { ground, start } = startOf(board)
  return new Map(
    tierMap(ground, start).flatMap((tier, cell) =>
      tier
        ? [[`${Math.floor(cell / board.size)},${cell % board.size}`, tier]]
        : [],
    ),
  )
}

/** Tiers above the first over the linked Smithies. */
const smithyTiers = (board: Board) => {
  const tiers = growthTiers(board)
  return board.rooms.reduce(
    (sum, { id, type }) =>
      roomKind(type) === 'smithy' ? sum + (tiers.get(id) ?? 1) - 1 : sum,
    0,
  )
}

/** Tiers above the lowest over the linked rooms, and the tiers of rooms linked on both sides. */
function tiers(ground: Ground, state: State): [number, number] {
  let sum = 0
  let deep = 0
  tierMap(ground, state).forEach((tier, cell) => {
    if (!tier) return
    sum += tier - 1
    let links = 0
    for (const [other, , back] of ground.next[cell]) {
      const k = state.kind[other]
      if (!k) continue
      if (k === 'path' ? state.exits[other] & back : pair(state.kind[cell]!, k))
        links++
    }
    if (links > 1) deep += tier
  })
  return [sum, deep]
}

/** What the Smithies of this board are worth to the search, and how well they are shielded. */
function forgeWorth(
  ground: Ground,
  state: State,
  weights: ForgeWeights,
): number {
  let worth = 0
  tierMap(ground, state).forEach((tier, cell) => {
    if (state.depth[cell] <= 0) return
    const kind = state.kind[cell]!
    if (vaults.has(kind) || kind === 'architect') return
    let links = 0
    for (const [other, out, back] of ground.next[cell]) {
      const k = state.kind[other]
      if (!k) continue
      if (kind === 'path' && !(state.exits[cell] & out)) continue
      if (k === 'path' && !(state.exits[other] & back)) continue
      if (kind === 'path' || k === 'path' || pair(kind, k)) links++
    }
    if (links < 2) worth += forgeKinds.has(kind) ? -weights.ends : weights.ends
    if (kind === 'armoury') worth -= (tier - 1) * weights.armoury
    if (kind !== 'smithy') return
    worth += weights.smithy[Math.min(4, tier) - 1]
    if (tier > 2) return
    const near = ground.next[cell].map(([other]) => other)
    if (
      !near.some((other) => state.kind[other] === 'golem works') &&
      near.some(
        (other) => anchorOf(ground, state, 'golem works', 0, other) === cell,
      )
    )
      worth += weights.golemCell
    if (near.some((other) => state.kind[other] === 'path'))
      worth += weights.road
  })
  return worth
}

/** `run` names a chain that starts elsewhere than at the Foyer. It grows on from its last cell. */
export function growthPlan(
  board: Board,
  weights: GrowthWeights = growthWeights,
  run: readonly string[] = [],
): GrowthPlan {
  const { ground, start } = startOf(board)
  const { size } = board
  const cells = size * size
  const id = (cell: number) => `${Math.floor(cell / size)},${cell % size}`
  const foyer = (size - 1) * size + Math.floor(size / 2)
  if (!start.kind[foyer])
    return {
      steps: [],
      kept: board.cards,
      reasons: [],
      chains: { left: 0, right: 0 },
      ends: {},
    }
  const from = run
    .map((cell) => cell.split(',').map(Number))
    .map(([r, c]) => r * size + c)
    .filter((cell) => start.depth[cell] >= 0)
  from.forEach((cell, i) => (start.chain[cell] = i + 1))
  // Rooms that already hang beyond the run belong to it too.
  for (const cell of from)
    for (const [other] of ground.next[cell]) {
      const kind = start.kind[other]
      if (!kind || kind === 'path' || kind === 'architect') continue
      if (start.chain[other] || start.depth[other] < 0) continue
      if (!touches(start.kind[cell]!, kind)) continue
      start.chain[other] = start.chain[cell] + 1
      from.push(other)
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
      weights.edge * walled(state) +
      (weights.forge ? forgeWorth(ground, state, weights.forge) : 0)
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
  /**
   * A Smithy or Golem Works that can lengthen a chain is not spent beside it. The player asked for
   * this (2026-12-29); the scores alone preferred a cell beside a Path, for power that may never come.
   */
  const extendsChain = (state: State, kind: string) => {
    const left = Math.min(...state.chain)
    const right = Math.max(...state.chain)
    return state.kind.some((taken, cell) => {
      if (taken) return false
      const anchor = anchorOf(ground, state, kind, 0, cell)
      if (anchor < 0 || (anchor === foyer && poorStarts.has(kind))) return false
      const chain = chainOf(foyer, state.chain, cell, anchor)
      return chain < left || chain > right
    })
  }
  const grow = (beam: State[]) => {
    const found = new Map<string, State>()
    for (const state of beam)
      for (const card of new Set(state.hand)) {
        const kind = roomKind(card)
        if (kind !== 'path' && !growable.includes(kind)) continue
        if (kind === 'sacrificial chamber' && state.kind.includes(kind))
          continue
        const exits = kind === 'path' ? exitMask(card) : 0
        const chainOnly =
          !!weights.forge && forgeKinds.has(kind) && extendsChain(state, kind)
        for (let cell = 0; cell < cells; cell++) {
          let anchor = anchorOf(ground, state, kind, exits, cell)
          const loop = anchor < 0 && kind !== 'path'
          if (loop) anchor = anchorOf(ground, state, kind, exits, cell, true)
          if (anchor < 0) continue
          if (anchor === foyer && poorStarts.has(kind)) continue
          const chain =
            kind === 'path' ? 0 : chainOf(foyer, state.chain, cell, anchor)
          if (chain ? loop : onRoute(state, cell)) continue
          if (chainOnly && !chain && !loop) continue
          const steps = [...state.steps, { card, cell, anchor }]
          const key = steps
            .map((s) => `${s.cell}${s.card}`)
            .sort()
            .join()
          if (found.has(key)) continue
          const next: State = {
            kind: settleKinds(ground, set(state.kind, cell, kind)),
            exits: set(state.exits, cell, exits),
            depth: set(state.depth, cell, state.depth[anchor] + 1),
            chain: set(state.chain, cell, chain),
            steps,
            hand: withoutCard(state.hand, card),
            score: 0,
          }
          // A second link is worth it only for a tier.
          if (loop && tiers(ground, next)[0] <= tiers(ground, state)[0])
            continue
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
    return {
      card,
      cell: id(cell),
      anchor: id(anchor),
      role,
    }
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
    if (kind === 'sacrificial chamber' && state.kind.includes(kind))
      return '神廟里只能有一间'
    const spare = state.kind.some(
      (taken, cell) => !taken && !!anchorFor(after, card, id(cell)),
    )
      ? '。别处能挂的格会接成闭环，或挡住以后走链'
      : ''
    const heads = [-1, 1].map((side) => {
      const reach =
        side < 0 ? Math.min(...state.chain) : Math.max(...state.chain)
      return reach ? state.chain.indexOf(reach) : foyer
    })
    if (!heads.includes(foyer)) {
      if (kind === 'path') return `路徑只能接路徑，两个链头都是房间${spare}`
      if (kind === 'treasure vault')
        return `藏寶庫只能接路徑，两个链头都是房间${spare}`
      if (kind === 'generator')
        return `發電機放下时要挨着开口朝它的路徑，两个链头都是房间${spare}`
    }
    const why = [...new Set(heads)].map((head) => blocker(head, kind))
    return [...new Set(why)].join('；') + spare
  }

  /** Why a kept card cannot follow the room at a chain's end, naming both rooms. */
  function blocker(head: number, kind: string): string {
    const state = best
    const name = displayName(kind)
    const label = (cell: number) =>
      cell === foyer
        ? '門廳'
        : `${id(cell)} ${displayName(state.kind[cell] ?? '')}`
    const end = label(head)
    const last = state.kind[head]!
    if (head === foyer && poorStarts.has(kind))
      return `門廳旁要留给能一直往下接的房，${name}后面能接的牌太少`
    if (last !== 'path') {
      if (kind === 'path' || kind === 'treasure vault' || kind === 'generator')
        return `${end}不是路徑，接不了${name}`
      if (!touches(last, kind)) {
        const next = growable.filter((other) => touches(last, other))
        return `${end}不连${name}，只连${next.map(displayName).join('、')}`
      }
      const most = filled(ground, state, kind, head)
      if (most) return `${end}已经接了 ${most} 间${name}，不能再往上放`
    }
    const cells = ground.next[head].filter(
      ([cell, out]) =>
        !state.kind[cell] && (last !== 'path' || state.exits[head] & out),
    )
    if (!cells.length) return `${end}旁边没有能接的空格`
    const open = cells.filter(([cell]) => !ground.closed[cell])
    if (!open.length) return `${end}旁边的空格挨着建築師或中路上段，要留空`
    if (last !== 'path' && converts(kind, last)) {
      const turning = open.find(
        ([cell]) => !barracksLink(ground, state, kind, cell, head),
      )
      if (turning) return turnReason(turning[0], head, kind, end)
    }
    if (open.every(([cell]) => rowToCommander(ground, state, kind, cell, head)))
      return `${end}往回一路接到指揮官，中间有衛兵，这条链上不能放${name}`
    const hits = open.flatMap(([cell]) =>
      ground.next[cell].flatMap(([other]) =>
        other !== head && state.kind[other] ? [label(other)] : [],
      ),
    )
    return hits.length
      ? `${end}旁边的空格还挨着 ${[...new Set(hits)].join('、')}，放${name}会多连一间，接成闭环`
      : `${end}旁边的空格要留给别的房`
  }

  /** Names the link that turning a barracks would change. */
  function turnReason(cell: number, head: number, kind: string, end: string) {
    const own = kind === 'garrison' || kind === 'legion barracks'
    const barracks = own ? cell : head
    const before = own ? kind : best.kind[head]!
    const by = own ? best.kind[head]! : kind
    const near = ground.next[barracks].map(([c]) =>
      c === cell ? kind : best.kind[c],
    )
    const after = turnsInto(before, near)
    if (!after) {
      const stop = by === 'spymaster' ? 'commander' : 'armoury'
      return `${end}：${displayName(before)}已经挨着${displayName(stop)}，再挨${displayName(by)}时转不转不确定，链可能断`
    }
    const lost = ground.next[barracks].find(([c]) => {
      const k = best.kind[c]
      return (
        c !== head &&
        k &&
        k !== 'path' &&
        touches(k, before) !== touches(k, after)
      )
    })
    return (
      `${end}：${displayName(by)}会把${displayName(before)}转成${displayName(after)}` +
      (lost
        ? `，它和 ${id(lost[0])} ${displayName(best.kind[lost[0]]!)}的连接会变，链会断`
        : `，两间就不连了`)
    )
  }
}

/** How many other kinds can follow this one in a chain. A Generator needs a Path beside it. */
const partners = (kind: string) =>
  kind === 'generator'
    ? 0
    : growable.filter((other) => pair(kind, other)).length

/**
 * The hand first, then Uromoti's Medallions. One that makes an outer chain longer is used at
 * once. The others wait for a chain, but a full tray takes no new medallion, so the ones least
 * useful to a chain are hung as bait until `freeMedallionSlots` are free.
 */
export function growthRound(
  board: Board,
  weights: GrowthWeights = growthWeights,
  run: readonly string[] = [],
): GrowthRound {
  const plan = growthPlan(board, weights, run)
  const steps = [...plan.steps]
  let { chains, ends } = plan
  let grown = placeAll(board, steps)
  let left = (board.uromotiRooms ?? []).filter(Boolean)
  const tray = heldMedallions(board)
  let used = 0
  const spend = (card: string, onlyChain: boolean) => {
    const more = growthPlan({ ...grown, cards: [card] }, weights, run)
    const step = more.steps[0]
    if (!step) return false
    const longer = step.role === 'left' || step.role === 'right'
    const raises =
      weights.forge &&
      forgeKinds.has(roomKind(card)) &&
      smithyTiers(placeAll(grown, [step])) > smithyTiers(grown)
    if (onlyChain && !longer && !raises) return false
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
  // Smithies and Golem Works wait for the smithy chain and its corners.
  const useful = (card: string) =>
    partners(roomKind(card)) +
    (weights.forge && forgeKinds.has(roomKind(card)) ? growable.length : 0)
  const byUse = [...left].sort((a, b) => useful(a) - useful(b))
  // Idle medallions can be thrown away first, which costs no room.
  const kept = tray - idleMedallions(board)
  for (const card of byUse)
    if (kept - used > maxMedallions - freeMedallionSlots) spend(card, false)
  const held = left.map((card) => {
    const { steps, reasons } = growthPlan(
      { ...grown, cards: [card] },
      weights,
      run,
    )
    return {
      card,
      reason: steps.length ? '这轮接不长链，留到能接的时候用' : reasons[0],
    }
  })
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
