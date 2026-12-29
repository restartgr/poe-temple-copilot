import type { Board, Playbook, Room } from '../shared/model'
import { roomCatalog } from '../shared/poe2db'
import {
  cardExits,
  displayName,
  exitTarget,
  isCellInBounds,
  pathCard,
  roomKind,
  withoutCard,
  type Exit,
} from '../shared/rooms'
import {
  adjacentOffsets,
  foyerCell,
  offsetCell,
  type Candidate,
} from './placements'

// Sources for every rule below. PoE2DB is the authority for game facts. The PoE2 Wiki rules
// come from ex3ma1/atziri-temple-assistant's knowledge audit (0.5.5), which cites the Wiki
// revision; they are candidates until checked in game.
export const ruleSources = {
  upgrades: 'https://poe2db.tw/us/Atziris_Temple#Upgrades',
  roomUpgrades: 'https://poe2db.tw/us/Room_Upgrades',
  wiki: 'https://www.poe2wiki.net/wiki/Atziri%27s_Temple',
} as const

/**
 * Strict counts only what the sources agree on; lenient also counts the contested rules
 * (ex3ma1 knowledge audit, levels C and D). Advice is chosen in the strict world.
 */
export type World = 'strict' | 'lenient'

type Upgrade = {
  target: string
  source: string
  max: number
  contested?: string
}

/** PoE2DB Upgrades table: who upgrades whom, with its "xN" caps. */
export const upgrades: readonly Upgrade[] = [
  { target: 'garrison', source: 'commander', max: 1 },
  { target: 'garrison', source: 'armoury', max: 1 },
  { target: 'armoury', source: 'smithy', max: 1 },
  { target: 'armoury', source: 'alchemy lab', max: 1 },
  { target: 'smithy', source: 'golem works', max: 1 },
  { target: 'generator', source: 'thaumaturge', max: 1 },
  { target: 'generator', source: 'sacrificial chamber', max: 1 },
  { target: 'legion barracks', source: 'armoury', max: 1 },
  // PoE2DB lists it; the PoE2 Wiki says a Spymaster does not upgrade it (TIER-11u, D).
  {
    target: 'legion barracks',
    source: 'spymaster',
    max: 1,
    contested: 'TIER-11u',
  },
  { target: 'synthflesh lab', source: 'flesh surgeon', max: 1 },
  // PoE2DB lists it; the PoE2 Wiki says it is not upgraded this way (TIER-12u, D).
  {
    target: 'transcendent barracks',
    source: 'synthflesh lab',
    max: 1,
    contested: 'TIER-12u',
  },
  { target: 'alchemy lab', source: 'thaumaturge', max: 2 },
  // The 1.0 slides (P.06) and Sulozor both give tier 3 to one between two Thaumaturges, so the
  // second counts and links. PoE2DB lists the pair without "x2".
  { target: 'corruption chamber', source: 'thaumaturge', max: 2 },
  { target: 'corruption chamber', source: 'sacrificial chamber', max: 1 },
]

/** PoE2DB Upgrades table: a Commander counts adjacent Garrisons and Transcendent Barracks, x3. */
const commanderSources = ['garrison', 'transcendent barracks']
/** PoE2DB Room Upgrades: these take the tier of the highest adjacent room of the given kind. */
export const mirrorTier: Record<string, string> = {
  'flesh surgeon': 'synthflesh lab',
  thaumaturge: 'sacrificial chamber',
}
/** Rooms PoE2DB lists no adjacency upgrade for. The tier the player entered is kept. */
export const enteredTier = new Set(['sacrificial chamber', 'spymaster'])

/** PoE2DB Room Upgrades: Garrison conversions. */
const conversions = [
  { from: 'garrison', by: 'spymaster', to: 'legion barracks' },
  { from: 'garrison', by: 'synthflesh lab', to: 'transcendent barracks' },
  {
    from: 'legion barracks',
    by: 'synthflesh lab',
    to: 'transcendent barracks',
  },
]

/**
 * CONN-7 (C): a second upgrader of the same type beyond the cap may not link. Only the pairs
 * where it was observed. Strict: none of the upgraders of that type is relied on for links.
 */
export const capLinks: ReadonlySet<string> = new Set(
  [
    ['garrison', 'armoury'],
    ['armoury', 'alchemy lab'],
    ['legion barracks', 'spymaster'],
    ['transcendent barracks', 'synthflesh lab'],
  ].map(([target, source]) => `${target}<${source}`),
)

const barracks = ['garrison', 'legion barracks', 'transcendent barracks']
/**
 * How many rooms of these kinds may be placed onto one target. The next one gets no green cell
 * there, unless another neighbour takes it. Seen in game (1.0, 2026-12-23): a Smithy beside one
 * Golem Works refused a second. The other pairs follow the placement rules of the Sulozor planner
 * and are not confirmed in game. Placing the target last, between two of them, stays possible.
 */
const placeLimits: readonly {
  targets: readonly string[]
  cards: readonly string[]
  max: number
}[] = [
  { targets: ['smithy'], cards: ['golem works'], max: 1 },
  { targets: ['armoury'], cards: ['smithy'], max: 1 },
  { targets: ['armoury'], cards: ['alchemy lab'], max: 1 },
  { targets: barracks, cards: ['armoury'], max: 1 },
  { targets: barracks, cards: ['synthflesh lab'], max: 1 },
  { targets: ['legion barracks'], cards: ['spymaster'], max: 1 },
  {
    targets: ['synthflesh lab'],
    cards: ['garrison', 'transcendent barracks'],
    max: 1,
  },
  { targets: ['corruption chamber'], cards: ['thaumaturge'], max: 1 },
  { targets: ['alchemy lab'], cards: ['thaumaturge'], max: 2 },
]

/** The most rooms like this card a target takes, when the kinds around it already reach that. */
export function filledBy(
  target: string,
  card: string,
  around: readonly (string | undefined)[],
): number | undefined {
  const limit = placeLimits.find(
    ({ targets, cards }) => targets.includes(target) && cards.includes(card),
  )
  if (!limit) return undefined
  const placed = around.filter((kind) => kind && limit.cards.includes(kind))
  return placed.length >= limit.max ? limit.max : undefined
}

/** These turn a barracks, so Sulozor keeps them off an unbranched row that leads to a Commander. */
const turners = new Set(['spymaster', 'synthflesh lab'])

/** Whether a row without branches runs from this cell through a barracks to a Commander. */
export function commanderBehind<T>(
  card: string,
  cell: T,
  start: T,
  near: (cell: T) => readonly T[],
  kindAt: (cell: T) => string | undefined,
): boolean {
  if (!turners.has(card)) return false
  const row = [cell, start]
  let passed = false
  for (let at = start; ;) {
    const kind = kindAt(at)!
    if (barracks.includes(kind)) passed = true
    if (kind === 'commander') return passed
    const onward = near(at).filter(
      (next) => kindAt(next) && !row.includes(next),
    )
    if (onward.length !== 1) return false
    at = onward[0]
    row.push(at)
  }
}

/** CONV-4 (C): a Garrison already linked to these may not convert. Strict: it does not. */
const conversionBlockers: Record<string, string> = {
  spymaster: 'commander',
  'synthflesh lab': 'armoury',
}

/** Restricted rooms and fixed rooms: they are not placed from ordinary Room Cards. */
const notFromCards = new Set([
  'architect',
  'entrance',
  "atziri's chamber",
  'royal access chamber',
  'currency vault',
  'lineage gems vault',
  'augments vault',
  'tablets vault',
  'uniques vault',
  'extraction chamber',
  'terraforming research',
  'sacrifice room',
])
/** Wiki: at most one of each per temple. */
const unique = new Set(['sacrificial chamber', 'royal access chamber'])

const pairKey = (a: string, b: string) => [a, b].sort().join('|')
const pairs = new Set([
  ...upgrades.map(({ target, source }) => pairKey(target, source)),
  ...conversions.map(({ from, by }) => pairKey(from, by)),
  ...commanderSources.map((source) => pairKey('commander', source)),
  ...Object.entries(mirrorTier).map(([a, b]) => pairKey(a, b)),
])

/** Wiki: rooms link to each other only when they interact; a Legion Barracks never links to a Commander. */
export function interacts(a: string, b: string): boolean {
  if (pairKey(a, b) === pairKey('commander', 'legion barracks')) return false
  return pairs.has(pairKey(a, b))
}

const tierRange = new Map(
  roomCatalog.map(({ kind, tiers }) => {
    const numbers = tiers.map(({ tier }) => tier)
    return [kind, [Math.min(...numbers), Math.max(...numbers)]] as const
  }),
)

/** PoE2DB zh-TW room type name. */
export function kindLabel(kind: string): string {
  return displayName(kind)
}

const neighbors = (id: string) =>
  adjacentOffsets.map((offset) => offsetCell(id, offset))

type Cell = {
  id: string
  kind: string
  tier: number
  exits?: Exit[]
  upgraded?: boolean
}
type State = {
  size: number
  cells: Map<string, Cell>
  edges: [string, string][]
}

function stateOf(board: Board): State {
  return {
    size: board.size,
    edges: board.edges,
    cells: new Map(
      board.rooms
        .filter(({ id }) => isCellInBounds(id, board.size))
        .map(({ id, type, tier, upgraded }) => [
          id,
          { id, kind: roomKind(type), tier, exits: cardExits(type), upgraded },
        ]),
    ),
  }
}

/** More upgraders of one type next to a target than its cap (CONN-7 pairs only). */
function overCap(state: State, target: Cell, source: string): boolean {
  if (!capLinks.has(`${target.kind}<${source}`)) return false
  const max =
    upgrades.find((u) => u.target === target.kind && u.source === source)
      ?.max ?? 1
  return (
    adjacentKinds(state, target.id).filter(({ kind }) => kind === source)
      .length > max
  )
}

function linked(state: State, a: Cell, b: Cell, world: World): boolean {
  // CONN-3: a Path links to a Generator only through an exit facing it. Strict: a Path whose
  // exits were not entered does not count; a link the player recorded always does.
  if (a.kind === 'generator' && b.kind === 'path') return faces(b, a.id, world)
  if (b.kind === 'generator' && a.kind === 'path') return faces(a, b.id, world)
  if (a.kind === 'path' || b.kind === 'path') return true
  if (a.kind === 'architect' || b.kind === 'architect') return true
  if (!interacts(a.kind, b.kind)) return false
  return (
    world === 'lenient' ||
    (!overCap(state, a, b.kind) && !overCap(state, b, a.kind))
  )
}

/** Link hops from the Foyer cell: recorded links plus the Wiki link rules between adjacent rooms. */
function hops(state: State, world: World = 'strict'): Map<string, number> {
  const start = state.cells.get(foyerCell(state.size))
  if (!start) return new Map()
  const seen = new Map([[start.id, 0]])
  const queue = [start]
  const recorded = new Map<string, string[]>()
  for (const [a, b] of state.edges) {
    recorded.set(a, [...(recorded.get(a) ?? []), b])
    recorded.set(b, [...(recorded.get(b) ?? []), a])
  }
  while (queue.length) {
    const cell = queue.shift()!
    for (const id of new Set([
      ...neighbors(cell.id),
      ...(recorded.get(cell.id) ?? []),
    ])) {
      const next = state.cells.get(id)
      if (!next || seen.has(id)) continue
      if (
        !recorded.get(cell.id)?.includes(id) &&
        !linked(state, cell, next, world)
      )
        continue
      seen.set(id, seen.get(cell.id)! + 1)
      queue.push(next)
    }
  }
  return seen
}

/** Cells linked to the Foyer: recorded links plus the Wiki link rules between adjacent rooms. */
function reachable(state: State, world: World = 'strict'): Set<string> {
  return new Set(hops(state, world).keys())
}

/**
 * Link hops from the Foyer cell for every room linked to it; unlinked rooms are absent.
 * Collapse research describes the temple as linked in game, so it keeps the lenient reading
 * (unknown Path exits open, every upgrader linked) rather than the strict scoring one.
 */
export function foyerHops(board: Board): Map<string, number> {
  return hops(stateOf(board), 'lenient')
}

/**
 * Power, from the PoE2 Wiki rules in ex3ma1's knowledge audit (0.5.5), strict reading:
 * POWER-1 a Generator powers the Paths it connects to, and a powered Path powers adjacent rooms;
 * POWER-2 only these rooms take power, each Generator counting once, up to the cap in tiers;
 * POWER-3 the reach is 3, 4 and 5 steps for Generator tiers 1, 2 and 3 (5 for tier 4), the room
 * itself counting as a step; POWER-5 power only runs along Paths; POWER-6 the first Path needs an
 * exit facing the Generator; POWER-7 Path to Path and Path to room only through drawn exits.
 * A Generator not linked to the Foyer powers nothing. A Path whose exits were not entered is
 * treated as open on every side. The player confirmed in game that power raises the tier;
 * the reach and the strict reading are untested.
 */
export const powerCaps: ReadonlyMap<string, number> = new Map([
  ['smithy', 1],
  ['synthflesh lab', 1],
  ['transcendent barracks', 1],
  ['golem works', 2],
])
export const powerReach = (tier: number) => Math.min(2 + tier, 5)

/** Whether a Path faces a cell. Unknown exits count as open, except for a Generator link in the strict world. */
const faces = (cell: Cell, target: string, world?: World) =>
  cell.exits
    ? cell.exits.some((exit) => exitTarget(cell.id, exit) === target)
    : world !== 'strict'

const powerCache = {
  strict: new WeakMap<Map<string, Cell>, Map<string, number>>(),
  lenient: new WeakMap<Map<string, Cell>, Map<string, number>>(),
}

/** How many Generators power each room, by cell id. */
function powered(state: State, world: World): Map<string, number> {
  const cached = powerCache[world].get(state.cells)
  if (cached) return cached
  const counts = new Map<string, number>()
  const reach = reachable(state, world)
  for (const generator of state.cells.values()) {
    if (generator.kind !== 'generator' || !reach.has(generator.id)) continue
    const range = powerReach(ruleTier(state, generator, world))
    const steps = new Map<string, number>()
    const queue: Cell[] = []
    for (const path of adjacentKinds(state, generator.id))
      if (path.kind === 'path' && faces(path, generator.id)) {
        steps.set(path.id, 1)
        queue.push(path)
      }
    const reached = new Set<string>()
    while (queue.length) {
      const path = queue.shift()!
      const step = steps.get(path.id)!
      if (step >= range) continue
      for (const next of adjacentKinds(state, path.id)) {
        if (!faces(path, next.id)) continue
        if (next.kind === 'path') {
          if (steps.has(next.id) || !faces(next, path.id)) continue
          steps.set(next.id, step + 1)
          queue.push(next)
        } else if (powerCaps.has(next.kind)) reached.add(next.id)
      }
    }
    for (const id of reached) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  powerCache[world].set(state.cells, counts)
  return counts
}

function adjacentKinds(state: State, id: string): Cell[] {
  return neighbors(id)
    .map((next) => state.cells.get(next))
    .filter((cell): cell is Cell => !!cell)
}

/**
 * The tier the rules give a room from its neighbours and from power. Quipolatl's Medallion is
 * not counted, so the result never exceeds what the player sees; the higher value is kept.
 */
function ruleTier(
  state: State,
  cell: Cell,
  world: World = 'strict',
  depth = 0,
): number {
  const [low, high] = tierRange.get(cell.kind) ?? [1, 1]
  const cap = Math.min(3, high)
  if (enteredTier.has(cell.kind)) return cell.tier
  const around = adjacentKinds(state, cell.id)
  let tier: number
  if (cell.kind === 'commander') {
    const count = around.filter(({ kind }) =>
      commanderSources.includes(kind),
    ).length
    tier = Math.max(1, Math.min(count, 3))
  } else if (mirrorTier[cell.kind]) {
    const source = around.some(({ kind }) => kind === mirrorTier[cell.kind])
    tier = Math.max(
      // The 1.0 slides (P.06) and Sulozor both show tier 2 beside a tier 1 Sacrificial Chamber.
      cell.kind === 'thaumaturge' && source ? 2 : 1,
      ...around
        .filter(({ kind }) => kind === mirrorTier[cell.kind])
        .map((next) =>
          depth ? next.tier : effectiveTier(state, next, world, 1),
        ),
    )
  } else {
    tier = low
    for (const { source, max } of upgrades.filter(
      ({ target, contested }) =>
        target === cell.kind && (world === 'lenient' || !contested),
    ))
      tier += Math.min(max, around.filter(({ kind }) => kind === source).length)
  }
  const power = powerCaps.get(cell.kind)
  if (power) tier += Math.min(power, powered(state, world).get(cell.id) ?? 0)
  return Math.min(tier, cap)
}

/** Each cell's room kind and tier after placing a card, as the rules see them. */
export function simulate(
  board: Board,
  card: string,
  id: string,
): Map<string, { kind: string; tier: number }> {
  const after = place(stateOf(board), card, id)
  return new Map(
    [...after.cells.values()].map((cell) => [
      cell.id,
      { kind: cell.kind, tier: effectiveTier(after, cell) },
    ]),
  )
}

/** The tier the rules give the room at a cell, or undefined for an empty cell. */
export function tierAt(board: Board, id: string): number | undefined {
  const state = stateOf(board)
  const cell = state.cells.get(id)
  return cell && effectiveTier(state, cell)
}

function effectiveTier(
  state: State,
  cell: Cell,
  world: World = 'strict',
  depth = 0,
): number {
  const rule = ruleTier(state, cell, world, depth)
  // Quipolatl's tier comes on top of what the neighbours give now, not of the total when it was used.
  // In game (1.0, 2026-12-28) all four such rooms of a board showed the rules' tier plus one, one of
  // them after it had lost a neighbour.
  if (cell.upgraded && !enteredTier.has(cell.kind)) return rule + 1
  return Math.max(cell.tier, rule)
}

export type Anchor = { id: string; label: string }

/** Wiki placement rules, checked against the cells linked to the Foyer. */
export function anchorFor(
  board: Board,
  card: string,
  id: string,
  state = stateOf(board),
  reach = reachable(state),
): Anchor | undefined {
  const kind = roomKind(card)
  if (
    !isCellInBounds(id, board.size) ||
    state.cells.has(id) ||
    board.reservedCells?.includes(id) ||
    notFromCards.has(kind) ||
    (unique.has(kind) && [...state.cells.values()].some((c) => c.kind === kind))
  )
    return undefined
  const around = adjacentKinds(state, id)
  if (
    kind === 'spymaster' &&
    around.some(
      (cell) =>
        cell.kind === 'garrison' &&
        adjacentKinds(state, cell.id).some(({ kind }) => kind === 'commander'),
    )
  )
    return undefined
  // Wiki: a new Path needs an exit facing an adjacent Path or the Foyer. A Path whose
  // shape was not entered is checked as if it had every exit.
  const exits = kind === 'path' ? cardExits(card) : undefined
  const faces = (target: string) =>
    !exits || exits.some((exit) => exitTarget(id, exit) === target)
  if (
    id === foyerCell(board.size) &&
    kind !== 'generator' &&
    (kind !== 'path' || !exits || exits.includes('↙'))
  )
    return { id: 'foyer', label: '入口' }
  for (const cell of around) {
    if (!reach.has(cell.id)) continue
    const fits =
      kind === 'path'
        ? cell.kind === 'path' && faces(cell.id)
        : kind === 'generator'
          ? // Wiki: a Generator needs an adjacent Path whose exit faces it.
            cell.kind === 'path' &&
            (!cell.exits ||
              cell.exits.some((exit) => exitTarget(cell.id, exit) === id))
          : cell.kind === 'path' ||
            (interacts(kind, cell.kind) &&
              !filledBy(
                cell.kind,
                kind,
                adjacentKinds(state, cell.id).map(({ kind }) => kind),
              ) &&
              !commanderBehind(kind, id, cell.id, neighbors, (at) =>
                reach.has(at) ? state.cells.get(at)?.kind : undefined,
              ))
    if (fits) return { id: cell.id, label: cell.id }
  }
  return undefined
}

/**
 * A room the game took where the rules see nothing to hang it on: the neighbouring Path whose
 * recorded shape lacks the exit that would explain it.
 */
export function missingExit(
  board: Board,
  card: string,
  id: string,
): { path: string; shape: string } | undefined {
  const rest = { ...board, rooms: board.rooms.filter((r) => r.id !== id) }
  if (roomKind(card) === 'path' || anchorFor(rest, card, id)) return undefined
  for (const room of rest.rooms) {
    const exits = cardExits(room.type)
    if (!exits || !neighbors(id).includes(room.id)) continue
    const exit = (['↗', '↘', '↙', '↖'] as const).find(
      (key) => exitTarget(room.id, key) === id,
    )
    if (!exit || exits.includes(exit)) continue
    const shape = pathCard([...exits, exit])
    const fixed = rest.rooms.map((r) =>
      r === room ? { ...r, type: shape } : r,
    )
    if (anchorFor({ ...rest, rooms: fixed }, card, id))
      return { path: room.id, shape }
  }
  return undefined
}

/** How much the strategy cares about each room kind. Kinds it names count three times. */
export function focusOf(pack: Playbook | undefined): Map<string, number> {
  const named = [
    ...(pack?.hydra?.chain ?? []),
    ...(pack?.snake?.chains.flat() ?? []),
  ].map(roomKind)
  return new Map(named.map((kind) => [kind, 3]))
}

const pathKinds = new Set(['path', 'entrance', 'architect'])

/** Sum of tier × focus over rooms linked to the Foyer. From the 4th copy of a kind, ×0.9 each (Wiki). */
function templeValue(
  state: State,
  focus: Map<string, number>,
  world: World = 'strict',
): number {
  const reach = reachable(state, world)
  const byKind = new Map<string, number[]>()
  for (const cell of state.cells.values()) {
    if (!reach.has(cell.id) || pathKinds.has(cell.kind)) continue
    if (notFromCards.has(cell.kind)) continue
    byKind.set(cell.kind, [
      ...(byKind.get(cell.kind) ?? []),
      effectiveTier(state, cell, world),
    ])
  }
  let total = 0
  for (const [kind, tiers] of byKind) {
    tiers
      .sort((a, b) => b - a)
      .forEach((tier, rank) => {
        total +=
          tier * (focus.get(kind) ?? 1) * (rank >= 3 ? 0.9 ** (rank - 2) : 1)
      })
  }
  return total
}

/** Empty cells next to a linked Path (or the Foyer cell): where the next rooms can go. */
function frontier(state: State, reach: Set<string>): number {
  let count = 0
  for (let row = 0; row < state.size; row++)
    for (let col = 0; col < state.size; col++) {
      const id = `${row},${col}`
      if (state.cells.has(id)) continue
      if (
        id === foyerCell(state.size) ||
        adjacentKinds(state, id).some(
          (cell) => cell.kind === 'path' && reach.has(cell.id),
        )
      )
        count++
    }
  return count
}

/** What a board is worth: its linked rooms, every kind counting the same, and a little for each cell that can take a card. */
export function boardValue(board: Board): number {
  const state = stateOf(board)
  return (
    templeValue(state, new Map()) +
    expansionWeight * frontier(state, reachable(state))
  )
}

/** Wiki-free tie-break: one newly placeable cell is worth 0.2 points when scoring a Path. */
export const expansionWeight = 0.2
/** A move is worth making when it adds at least this much. */
export const beneficial = 0.5

export type Move = Candidate & {
  /** The tier the rules give the new room. */
  tier: number
  gain: number
  changes: string[]
  /** Changes only the contested rules would bring (lenient world), not counted in gain. */
  possible: string[]
}

function place(
  state: State,
  card: string,
  id: string,
  world: World = 'strict',
): State {
  const kind = roomKind(card)
  const cells = new Map(state.cells)
  const added: Cell = {
    id,
    kind,
    tier: tierRange.get(kind)?.[0] ?? 1,
    exits: cardExits(card),
  }
  cells.set(id, added)
  for (const cell of [added, ...adjacentKinds({ ...state, cells }, id)]) {
    const rule = conversions.find(
      ({ from, by }) =>
        cell.kind === from &&
        // CONV-4 (Wiki, C): a Garrison already linked to the conflicting room (Commander for
        // Spymaster, Armoury for Synthflesh Lab) may not convert. Strict: it does not.
        !(
          world === 'strict' &&
          from === 'garrison' &&
          adjacentKinds({ ...state, cells }, cell.id).some(
            (next) => next.kind === conversionBlockers[by],
          )
        ) &&
        adjacentKinds({ ...state, cells }, cell.id).some(
          (next) => next.kind === by,
        ),
    )
    if (rule)
      cells.set(cell.id, {
        ...cell,
        kind: rule.to,
        tier: Math.max(cell.tier, tierRange.get(rule.to)?.[0] ?? 1),
      })
  }
  // Work out the new room's tier, then return a fresh map: power results are cached per map.
  const tier = ruleTier({ ...state, cells }, cells.get(id)!, world)
  const done = new Map(cells)
  done.set(id, { ...cells.get(id)!, tier })
  return { ...state, cells: done }
}

function describe(
  before: State,
  after: State,
  id: string,
  world: World = 'strict',
): string[] {
  const changes: string[] = []
  for (const cell of after.cells.values()) {
    const old = before.cells.get(cell.id)
    if (cell.id === id) {
      // Cards are tier 1; neighbours may raise the new room at once.
      const tier = effectiveTier(after, cell, world)
      changes.push(tier > 1 ? `新房间 1→${tier} 階` : '新房间 1 階')
      continue
    }
    if (!old) continue
    if (old.kind !== cell.kind)
      changes.push(`${cell.id} 转为${kindLabel(cell.kind)}`)
    const from = effectiveTier(before, old, world)
    const to = effectiveTier(after, cell, world)
    if (to !== from)
      changes.push(`${cell.id} ${kindLabel(old.kind)} ${from}→${to} 階`)
  }
  return changes
}

export type HandPlan = {
  steps: Move[]
  kept: string[]
  /** Why each kept card is not placed, in the order of `kept`. */
  reasons?: string[]
  gain: number
}

/** Every empty cell the rules allow for each card, scored by the change in temple value. */
export function bestMoves(
  board: Board,
  pack: Playbook | undefined,
  state = stateOf(board),
): Move[] {
  const focus = focusOf(pack)
  const reach = reachable(state)
  const value = templeValue(state, focus)
  const room = frontier(state, reach)
  const moves: Move[] = []
  for (const card of new Map(
    board.cards.map((c) => [
      `${roomKind(c)}${cardExits(c)?.join('') ?? ''}`,
      c,
    ]),
  ).values()) {
    let best: Move | undefined
    for (let row = 0; row < board.size; row++)
      for (let col = 0; col < board.size; col++) {
        const cell = `${row},${col}`
        const anchor = anchorFor(board, card, cell, state, reach)
        if (!anchor) continue
        const after = place(state, card, cell)
        const opened =
          roomKind(card) === 'path'
            ? frontier(after, reachable(after)) - room
            : 0
        const gain =
          templeValue(after, focus) - value + expansionWeight * opened
        if (best && gain <= best.gain) continue
        const changes = describe(state, after, cell)
        if (opened > 0) changes.push(`多出 ${opened} 个可摆位置`)
        const possible = describe(
          state,
          place(state, card, cell, 'lenient'),
          cell,
          'lenient',
        ).filter((change) => !changes.includes(change))
        best = {
          card,
          cell,
          anchor: anchor.id,
          gain,
          changes,
          possible,
          tier: effectiveTier(after, after.cells.get(cell)!),
          score: gain,
          evidence: 'candidate',
          source: ruleSources.roomUpgrades,
          timestamp: '规则推演',
          ruleId: 'engine-score',
          stage: 'plan',
          reason:
            `价值 ${gain >= 0 ? '+' : ''}${gain.toFixed(1)}：${changes.join('；') || '无变化'}` +
            (possible.length
              ? `。可能另有（有争议的规则，不计分）：${possible.join('；')}`
              : ''),
        }
      }
    if (best) moves.push(best)
  }
  return moves.sort((a, b) => b.gain - a.gain || a.cell.localeCompare(b.cell))
}

function boardAfter(board: Board, move: Move): Board {
  const rooms: Room[] = [
    ...board.rooms,
    { id: move.cell, type: move.card, tier: 1, locked: false },
  ]
  return {
    ...board,
    rooms,
    edges:
      move.anchor === 'foyer'
        ? board.edges
        : [...board.edges, [move.anchor, move.cell]],
    cards: withoutCard(board.cards, move.card),
  }
}

function greedy(board: Board, pack: Playbook | undefined, first: Move) {
  const steps = [first]
  let current = boardAfter(board, first)
  for (;;) {
    const next = bestMoves(current, pack)[0]
    if (!next || next.gain < beneficial) break
    steps.push(next)
    current = boardAfter(current, next)
  }
  return { steps, end: current }
}

/** A step of a plan drawn up as a whole, not scored card by card. */
export const planStep = (
  at: { card: string; cell: string; anchor: string },
  reason: string,
  ruleId: string,
  source: string,
  timestamp = '15:10',
): Move => ({
  ...at,
  reason,
  ruleId,
  tier: 1,
  score: 0,
  gain: 0,
  changes: [],
  possible: [],
  stage: 'plan',
  evidence: 'candidate',
  source,
  timestamp,
})

/**
 * The approach of ex3ma1/atziri-temple-assistant, reimplemented: try each card's best move
 * first, place the rest greedily, and keep the plan that leaves the most valuable temple.
 * A heuristic over move orders, not an exhaustive search.
 */
export function planHand(board: Board, pack: Playbook | undefined): HandPlan {
  const focus = focusOf(pack)
  const start = templeValue(stateOf(board), focus)
  let chosen: HandPlan | undefined
  // A first move may gain little on its own (a Path) and still open the best spot for a room.
  for (const first of bestMoves(board, pack)) {
    const { steps, end } = greedy(board, pack, first)
    const gain = templeValue(stateOf(end), focus) - start
    if (
      !chosen ||
      gain > chosen.gain + 1e-9 ||
      (Math.abs(gain - chosen.gain) < 1e-9 &&
        steps.length < chosen.steps.length)
    )
      chosen = { steps, kept: end.cards, gain }
  }
  return chosen && chosen.gain >= beneficial
    ? chosen
    : { steps: [], kept: board.cards, gain: 0 }
}

const medallionOnly = new Set(['thaumaturge', 'spymaster'])

/** Rooms that lose their way to the Foyer when this cell falls. */
function roomsBehind(state: State, id: string): number {
  const cells = new Map(state.cells)
  cells.delete(id)
  return reachable(state).size - 1 - reachable({ ...state, cells }).size
}

/** The linked rooms that can still take a Quipolatl's Medallion. */
function raisable(board: Board, state: State): { cell: Cell; tier: number }[] {
  const reach = reachable(state)
  return [...state.cells.values()].flatMap((cell) => {
    if (
      cell.upgraded ||
      !reach.has(cell.id) ||
      pathKinds.has(cell.kind) ||
      notFromCards.has(cell.kind)
    )
      return []
    const tier = effectiveTier(state, cell)
    const [, high] = tierRange.get(cell.kind) ?? [1, 1]
    return tier < Math.min(board.tierFour === false ? 3 : 4, high)
      ? [{ cell, tier }]
      : []
  })
}

/** Cells where the player may have used Quipolatl's Medallion. */
export const quipolatlCells = (board: Board): string[] =>
  raisable(board, stateOf(board)).map(({ cell }) => cell.id)

/** Quipolatl's Medallion: the linked room where one more tier adds the most value. */
export function quipolatlTarget(
  board: Board,
  pack: Playbook | undefined,
): { id: string; gain: number } | undefined {
  const state = stateOf(board)
  const focus = focusOf(pack)
  let best: { id: string; gain: number } | undefined
  for (const { cell, tier } of raisable(board, state)) {
    // Neighbours stop these two at tier 2 (1.0 slides, P.06).
    const stuck = medallionOnly.has(cell.kind) && tier === 2
    // The Smithy comes first: the player gets core currency from tier 3 (2026-12-27, not on
    // PoE2DB, which adds Infusers at tier 4). Without power its neighbours stop at tier 2.
    const smithy = cell.kind === 'smithy' ? 4 + (tier === 2 ? 0.5 : 0) : 0
    const gain =
      (focus.get(cell.kind) ?? 1) +
      smithy +
      (stuck ? 2 : 0) +
      // Rooms fall from the ends inward, so a room is as safe as the rooms that hang on it are many.
      // In round 32 a side branch of three rooms fell whole, and a medallion with it.
      Math.min(roomsBehind(state, cell.id), 6) / 2 +
      // Most rooms gain less with every tier: an Armoury's bonus is 10, 25, 35 and 40% (PoE2DB).
      (4 - tier) / 10
    if (!best || gain > best.gain) best = { id: cell.id, gain }
  }
  return best
}
