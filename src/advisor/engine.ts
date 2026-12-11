import type { Board, Playbook, Room } from '../shared/model'
import { roomCatalog } from '../shared/poe2db'
import { isCellInBounds, roomKind } from '../shared/rooms'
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
  { target: 'corruption chamber', source: 'thaumaturge', max: 1 },
  { target: 'corruption chamber', source: 'sacrificial chamber', max: 1 },
]

/** PoE2DB Upgrades table: a Commander counts adjacent Garrisons and Transcendent Barracks, x3. */
const commanderSources = ['garrison', 'transcendent barracks']
/** PoE2DB Room Upgrades: these take the tier of the highest adjacent room of the given kind. */
const mirrorTier: Record<string, string> = {
  'flesh surgeon': 'synthflesh lab',
  thaumaturge: 'sacrificial chamber',
}
/** Rooms PoE2DB lists no adjacency upgrade for. The tier the player entered is kept. */
const enteredTier = new Set(['sacrificial chamber', 'spymaster'])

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
const capLinks = new Set(
  [
    ['garrison', 'armoury'],
    ['armoury', 'alchemy lab'],
    ['corruption chamber', 'thaumaturge'],
    ['legion barracks', 'spymaster'],
    ['transcendent barracks', 'synthflesh lab'],
  ].map(([target, source]) => `${target}<${source}`),
)

/** CONV-4 (C): a Garrison already linked to these may not convert. Strict: it does not. */
const conversionConflict: Record<string, string> = {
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

const labels = new Map(
  roomCatalog.map(({ kind, type }) => [
    kind,
    kind === 'path' ? '路徑' : type[1],
  ]),
)
/** PoE2DB zh-TW room type name. */
export function kindLabel(kind: string): string {
  return labels.get(kind) ?? kind
}

const neighbors = (id: string) =>
  adjacentOffsets.map((offset) => offsetCell(id, offset))

type Cell = { id: string; kind: string; tier: number }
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
        .map(({ id, type, tier }) => [id, { id, kind: roomKind(type), tier }]),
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
  const strict = world === 'strict'
  // CONN-3: a Path links to a Generator only through an exit facing it. Exits are not
  // recorded, so only a link the player recorded counts in the strict world.
  if (
    strict &&
    [a.kind, b.kind].includes('generator') &&
    [a.kind, b.kind].includes('path')
  )
    return false
  if (a.kind === 'path' || b.kind === 'path') return true
  if (a.kind === 'architect' || b.kind === 'architect') return true
  if (!interacts(a.kind, b.kind)) return false
  return !strict || (!overCap(state, a, b.kind) && !overCap(state, b, a.kind))
}

/** Cells linked to the Foyer: recorded links plus the Wiki link rules between adjacent rooms. */
function reachable(state: State, world: World = 'strict'): Set<string> {
  const start = state.cells.get(foyerCell(state.size))
  if (!start) return new Set()
  const seen = new Set([start.id])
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
      seen.add(id)
      queue.push(next)
    }
  }
  return seen
}

function adjacentKinds(state: State, id: string): Cell[] {
  return neighbors(id)
    .map((next) => state.cells.get(next))
    .filter((cell): cell is Cell => !!cell)
}

/**
 * The tier the rules give a room from its neighbours. Power and Quipolatl's Medallion are not
 * counted, so the result never exceeds what the player sees; the higher value is kept.
 */
function ruleTier(state: State, cell: Cell, world: World, depth = 0): number {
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
    tier = Math.max(
      1,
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
  return Math.min(tier, cap)
}

function effectiveTier(
  state: State,
  cell: Cell,
  world: World = 'strict',
  depth = 0,
): number {
  return Math.max(cell.tier, ruleTier(state, cell, world, depth))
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
  if (id === foyerCell(board.size) && kind !== 'generator')
    return { id: 'foyer', label: '門廳' }
  for (const cell of around) {
    if (!reach.has(cell.id)) continue
    const fits =
      cell.kind === 'path' ||
      (kind !== 'path' &&
        kind !== 'generator' &&
        interacts(kind, cell.kind) &&
        // CONN-7, strict: a further upgrader of a type already at its cap may not link.
        !overCap(
          {
            ...state,
            cells: new Map(state.cells).set(id, { id, kind, tier: 1 }),
          },
          cell,
          kind,
        ))
    if (fits) return { id: cell.id, label: cell.id }
  }
  return undefined
}

/** How much the strategy cares about each room kind. Kinds it names count three times. */
export function focusOf(pack: Playbook | undefined): Map<string, number> {
  const named = [
    ...(pack?.hydra?.chain ?? []),
    ...(pack?.snake
      ? [...pack.snake.outer.anchors, pack.snake.outer.card]
      : []),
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

/** Wiki-free tie-break: one newly placeable cell is worth 0.2 points when scoring a Path. */
export const expansionWeight = 0.2
/** A move is worth making when it adds at least this much. */
export const beneficial = 0.5

export type Move = Candidate & {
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
  const added: Cell = { id, kind, tier: tierRange.get(kind)?.[0] ?? 1 }
  cells.set(id, added)
  for (const cell of [added, ...adjacentKinds({ ...state, cells }, id)]) {
    const around = adjacentKinds({ ...state, cells }, cell.id)
    const rule = conversions.find(
      ({ from, by }) =>
        cell.kind === from &&
        around.some((next) => next.kind === by) &&
        !(
          world === 'strict' &&
          from === 'garrison' &&
          around.some((next) => next.kind === conversionConflict[by])
        ),
    )
    if (rule)
      cells.set(cell.id, {
        ...cell,
        kind: rule.to,
        tier: Math.max(cell.tier, tierRange.get(rule.to)?.[0] ?? 1),
      })
  }
  const next = { ...state, cells }
  cells.set(id, {
    ...cells.get(id)!,
    tier: ruleTier(next, cells.get(id)!, world),
  })
  return next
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
      changes.push(`新房间 ${effectiveTier(after, cell, world)} 階`)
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
  gain: number
}

function cardsAfter(cards: string[], card: string): string[] {
  const index = cards.findIndex((value) => roomKind(value) === roomKind(card))
  return cards.filter((_, i) => i !== index)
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
    board.cards.map((c) => [roomKind(c), c]),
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
    cards: cardsAfter(board.cards, move.card),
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

/** Quipolatl's Medallion: the linked room where one more tier adds the most value. */
export function quipolatlTarget(
  board: Board,
  pack: Playbook | undefined,
): { id: string; gain: number } | undefined {
  const state = stateOf(board)
  const reach = reachable(state)
  const focus = focusOf(pack)
  let best: { id: string; gain: number } | undefined
  for (const cell of state.cells.values()) {
    if (
      !reach.has(cell.id) ||
      pathKinds.has(cell.kind) ||
      notFromCards.has(cell.kind)
    )
      continue
    const tier = effectiveTier(state, cell)
    const [, high] = tierRange.get(cell.kind) ?? [1, 1]
    if (tier >= Math.min(3, high)) continue
    const gain = focus.get(cell.kind) ?? 1
    if (!best || gain > best.gain) best = { id: cell.id, gain }
  }
  return best
}
