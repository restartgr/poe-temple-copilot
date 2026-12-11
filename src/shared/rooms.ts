import type { Board } from './model'
import { ambiguousNames, medallionCatalog, roomCatalog } from './poe2db'

export type RoomName = { kind: string; tier?: number }

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').replace(/[‘’]/g, "'").toLowerCase()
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
  return room ? (zhNames.get(room.kind) ?? value) : value.trim()
}

export function roomKind(value: string): string {
  return catalogRoom(value)?.kind ?? normalizeName(value)
}

export function cleanCards(values: string[]): string[] {
  return values
    .map((value) => value.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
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

/** The board as the advisors see it: cards the player chose to skip are left out. */
export function withoutSkippedCards(board: Board): Board {
  const skipped = new Set((board.skippedCards ?? []).map(roomKind))
  return skipped.size
    ? {
        ...board,
        cards: board.cards.filter((card) => !skipped.has(roomKind(card))),
      }
    : board
}

/** Whether the player has this medallion, by recorded count or by a free-form note. */
export function hasMedallion(board: Board, english: string): boolean {
  return (
    (board.medallions?.[english] ?? 0) > 0 ||
    mentionsMedallion(board.badges, english)
  )
}
