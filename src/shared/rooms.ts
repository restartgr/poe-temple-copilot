import type { Board } from './model'
import { ambiguousNames, medallionCatalog, roomCatalog } from './poe2db'

export type RoomName = { kind: string; tier?: number }

/**
 * Path exits as seen on the diamond board: ↗ toward Atziri (row − 1), ↘ (col + 1),
 * ↙ toward the Foyer (row + 1), ↖ (col − 1). Path cards cannot be rotated.
 */
export const exitArrows = ['↗', '↘', '↙', '↖'] as const
export type Exit = (typeof exitArrows)[number]
export const exitOffsets: Record<Exit, [number, number]> = {
  '↗': [-1, 0],
  '↘': [0, 1],
  '↙': [1, 0],
  '↖': [0, -1],
}
const exitPattern = /[↗↘↙↖]/g

/** The 11 Path shapes: straights, corners, T-junctions and the cross. */
export const pathShapes: readonly Exit[][] = [
  ['↗', '↙'],
  ['↘', '↖'],
  ['↗', '↘'],
  ['↘', '↙'],
  ['↙', '↖'],
  ['↗', '↖'],
  ['↘', '↙', '↖'],
  ['↗', '↙', '↖'],
  ['↗', '↘', '↖'],
  ['↗', '↘', '↙'],
  ['↗', '↘', '↙', '↖'],
]

/** Exits written on a card or room name, e.g. "Path ↗↙". Undefined when none are given. */
export function cardExits(value: string): Exit[] | undefined {
  const found: string[] = value.match(exitPattern) ?? []
  const exits = exitArrows.filter((arrow) => found.includes(arrow))
  return exits.length ? exits : undefined
}

export function pathCard(exits: readonly Exit[]): string {
  return `Path ${exitArrows.filter((arrow) => exits.includes(arrow)).join('')}`
}

/** The cell a path exit at `id` points to. */
export function exitTarget(id: string, exit: Exit): string {
  const [row, col] = id.split(',').map(Number)
  const [dr, dc] = exitOffsets[exit]
  return `${row + dr},${col + dc}`
}

function normalizeName(value: string): string {
  return value
    .replace(exitPattern, '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[‘’]/g, "'")
    .toLowerCase()
}

const ambiguous = new Set(ambiguousNames.map(normalizeName))
const names = new Map<string, RoomName>()
for (const { kind, type, tiers } of roomCatalog) {
  for (const name of [kind, ...type]) {
    const key = normalizeName(name)
    if (!ambiguous.has(key) && !names.has(key)) names.set(key, { kind })
  }
  for (const { tier, names: tierNames } of tiers) {
    for (const name of tierNames) {
      const key = normalizeName(name)
      // Single-tier rooms reuse the type name, which already matches without a tier.
      if (!ambiguous.has(key) && (!names.has(key) || tiers.length > 1))
        names.set(key, tiers.length > 1 ? { kind, tier } : { kind })
    }
  }
}

// Room and tier names in English, Traditional and Simplified Chinese, as PoE2DB lists them.
export const roomSuggestions = [
  ...new Set(
    roomCatalog.flatMap(({ type, tiers }) => [
      ...type,
      ...tiers.flatMap(({ names }) => names),
    ]),
  ),
].filter((name) => !ambiguous.has(normalizeName(name)))

/** Looks up a PoE2DB room or tier name. Unknown names return undefined. */
export function catalogRoom(value: string): RoomName | undefined {
  return names.get(normalizeName(value))
}

const zhNames = new Map(
  roomCatalog.map(({ kind, type, tiers }) => [
    kind,
    kind === 'path' ? tiers[0].names[1] : type[1],
  ]),
)

/** The PoE2DB zh-TW room type name for any recorded name; unknown names are shown as entered. */
export function displayName(value: string): string {
  const room = catalogRoom(value)
  const name = room
    ? (zhNames.get(room.kind) ?? value)
    : value.replace(exitPattern, '').trim()
  const exits = cardExits(value)
  return exits ? `${name} ${exits.join('')}` : name
}

export function roomKind(value: string): string {
  return catalogRoom(value)?.kind ?? normalizeName(value)
}

/**
 * The console offers six Room Cards a round. Ordinary cards are Paths or one of these rooms,
 * and the card shows the room's tier 1 name. Conversion results, the Architect's and
 * Atziri's chambers are never cards; restricted rewards come from a separate pool.
 * Source: 0.5.5 PoE2 Wiki via ex3ma1/atziri-temple-assistant docs/knowledge-audit.md
 * (CARD-1, CARD-3, CARD-5), not yet checked in 1.0.
 */
export const maxCards = 6
export const cardKinds: readonly string[] = [
  'garrison',
  'commander',
  'armoury',
  'smithy',
  'generator',
  'spymaster',
  'synthflesh lab',
  'flesh surgeon',
  'alchemy lab',
  'thaumaturge',
  'golem works',
  'corruption chamber',
  'sacrificial chamber',
  'treasure vault',
]

export function cleanCards(values: string[]): string[] {
  return values
    .map((value) => value.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .map((value) => {
      const exits = cardExits(value)
      return exits && roomKind(value) === 'path' ? pathCard(exits) : value
    })
}

/** Two cards are the same when their room and Path exits match. */
export function sameCard(a: string, b: string): boolean {
  return (
    roomKind(a) === roomKind(b) &&
    (cardExits(a) ?? []).join('') === (cardExits(b) ?? []).join('')
  )
}

/** Removes one copy of a card, preferring an exact match over a card of the same kind. */
export function withoutCard(cards: string[], card: string): string[] {
  let index = cards.findIndex((value) => sameCard(value, card))
  if (index < 0)
    index = cards.findIndex((value) => roomKind(value) === roomKind(card))
  return cards.filter((_, i) => i !== index)
}

export function uniqueCardTypes(cards: string[]): string[] {
  const unique = new Map<string, string>()
  for (const card of cleanCards(cards)) {
    const kind = roomKind(card)
    if (!unique.has(kind)) unique.set(kind, card)
  }
  return [...unique.values()]
}

export function mergeObservedCards(
  previous: string[],
  current: string[],
): string[] {
  const remaining = new Map<string, number>()
  for (const card of previous) {
    const kind = roomKind(card)
    remaining.set(kind, (remaining.get(kind) ?? 0) + 1)
  }
  return [
    ...previous,
    ...current.filter((card) => {
      const kind = roomKind(card)
      const copies = remaining.get(kind) ?? 0
      if (!copies) return true
      remaining.set(kind, copies - 1)
      return false
    }),
  ]
}

export function isCellInBounds(id: string, size: number): boolean {
  return (
    /^(0|[1-9]\d*),(0|[1-9]\d*)$/.test(id) &&
    id.split(',').every((part) => Number(part) < size)
  )
}

export function adjacent(a: string, b: string): boolean {
  const [row, col] = a.split(',').map(Number)
  const [otherRow, otherCol] = b.split(',').map(Number)
  return Math.abs(row - otherRow) + Math.abs(col - otherCol) === 1
}

/** Whether free-form medallion notes mention the medallion with this English PoE2DB name. */
export function mentionsMedallion(text: string, english: string): boolean {
  const entry = medallionCatalog.find(({ names }) => names[0] === english)
  if (!entry) return false
  const value = normalizeName(text)
  const stem = english.replace(/'s Medallion$/, '')
  return [...entry.names, stem].some((name) =>
    value.includes(normalizeName(name)),
  )
}

/** Whether the player has this medallion, by recorded count or by a free-form note. */
export function hasMedallion(board: Board, english: string): boolean {
  return (
    (board.medallions?.[english] ?? 0) > 0 ||
    mentionsMedallion(board.badges, english)
  )
}

export const uromoti = "Uromoti's Medallion"
// Keep retired capacity entries readable in old saves. Juatalotli's Medallion is not
// retired: the in-game tooltip on 2026-12-21 still reads 「防止下一次房間不穩定」.
export const legacyMedallions = new Set([
  "Xopec's Medallion",
  "Azcapa's Medallion",
])
/** The game's medallion tray (also the cap in the editor). */
export const maxMedallions = 6
/**
 * Slots to clear before opening. The player finds one or two medallions a round and leaves the
 * rest behind once the tray is full.
 */
export const freeMedallionSlots = 2
export function heldMedallions(board: Board) {
  return Object.entries(board.medallions ?? {}).reduce(
    (sum, [name, n]) => (legacyMedallions.has(name) ? sum : sum + n),
    0,
  )
}
export function addedRooms(board: Board): string[] {
  return Array.from(
    { length: board.medallions?.[uromoti] ?? 0 },
    (_, i) => board.uromotiRooms?.[i] ?? '',
  )
}
export function updateAddedRooms(
  board: Board,
  rooms: string[],
): Partial<Board> {
  const medallions = { ...board.medallions }
  if (rooms.length) medallions[uromoti] = rooms.length
  else delete medallions[uromoti]
  return { medallions, uromotiRooms: rooms }
}
export function addedRoomSummary(board: Board) {
  const counts = new Map<string, number>()
  for (const kind of addedRooms(board))
    counts.set(kind, (counts.get(kind) ?? 0) + 1)
  return [...counts]
    .map(([kind, n]) => (kind ? displayName(kind) : '房型未知') + ' ×' + n)
    .join('、')
}
