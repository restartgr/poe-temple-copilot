import { foyerHops } from '../advisor/engine'
import { foyerCell } from '../advisor/placements'
import type { Board, Round } from '../shared/model'
import { roomKind, addedRoomSummary, uromoti } from '../shared/rooms'

/**
 * Collapse research data. Facts only: what was on the board when the temple was opened, and what
 * became of each room. No collapse model is fitted or claimed here (DESIGN.md P2/P3).
 */
export type CollapseOutcome =
  /** Room still there with the same type and tier. */
  | 'kept'
  /** Room gone from the board. */
  | 'removed'
  /** Room replaced by a plain Path (0.5.0 rule for rooms that still have other links). */
  | 'becamePath'
  /** Same type, different tier. */
  | 'tierChanged'
  /** Different type, not a Path. */
  | 'typeChanged'

export type RoomSample = {
  roundId: string
  /** 1-based position of the round in the history. */
  roundIndex: number
  gameVersion: string | null
  strategy: string
  cell: string
  row: number
  col: number
  kind: string
  name: string
  tier: number
  locked: boolean
  /** Placed during this round (absent before placement). */
  placedThisRound: boolean
  /** Consecutive earlier completed rounds that ended with this kind on this cell. */
  survivedRounds: number
  /** Link hops from the Foyer; null when not linked to the Foyer. */
  foyerHops: number | null
  /** Manhattan distance to the Foyer cell. */
  foyerDistance: number
  /** Adjacent occupied cells. */
  occupiedNeighbors: number
  /** Adjacent rooms that are also linked to the Foyer. */
  linkedNeighbors: number
  /** Recorded links touching this room. */
  recordedEdges: number
  /** Rooms that would lose their Foyer link if this room were deleted. */
  dependents: number
  /** Linked, nothing depends on it and at most one linked neighbour: an end of a chain. */
  chainEnd: boolean
  roomsOnBoard: number
  linkedRoomsOnBoard: number
  /** Medallion note when the temple was opened. */
  badges: string
  /** Medallion counts when the temple was opened, as "name:count" joined by ";". */
  medallions: string
  outcome: CollapseOutcome
  tierAfter: number | null
  kindAfter: string | null
}

const neighbours = (id: string) => {
  const [row, col] = id.split(',').map(Number)
  return [
    `${row - 1},${col}`,
    `${row + 1},${col}`,
    `${row},${col - 1}`,
    `${row},${col + 1}`,
  ]
}

function withoutRoom(board: Board, id: string): Board {
  return {
    ...board,
    rooms: board.rooms.filter((room) => room.id !== id),
    edges: board.edges.filter((edge) => !edge.includes(id)),
  }
}

function outcomeOf(
  before: Board['rooms'][number],
  after?: Board['rooms'][number],
): CollapseOutcome {
  if (!after) return 'removed'
  const kind = roomKind(before.type)
  const next = roomKind(after.type)
  if (next !== kind) return next === 'path' ? 'becamePath' : 'typeChanged'
  return after.tier !== before.tier ? 'tierChanged' : 'kept'
}

/** One sample per room on the board when the temple was opened, for completed rounds only. */
export function roundSamples(round: Round, history: Round[]): RoomSample[] {
  const opened = round.afterPlacement
  const closed = round.afterCollapse
  if (!opened || !closed) return []
  const roundIndex = history.indexOf(round) + 1
  const hops = foyerHops(opened)
  const occupied = new Set(opened.rooms.map(({ id }) => id))
  const before = new Map(round.before.rooms.map((room) => [room.id, room]))
  const after = new Map(closed.rooms.map((room) => [room.id, room]))
  const foyer = foyerCell(opened.size).split(',').map(Number)
  const earlier = history
    .slice(0, Math.max(0, roundIndex - 1))
    .filter((item) => item.afterCollapse)
  return opened.rooms.map((room) => {
    const [row, col] = room.id.split(',').map(Number)
    const kind = roomKind(room.type)
    const linkedHere = hops.has(room.id)
    let dependents = 0
    if (linkedHere) {
      const rest = foyerHops(withoutRoom(opened, room.id))
      for (const id of hops.keys())
        if (id !== room.id && !rest.has(id)) dependents++
    }
    const linkedNeighbors = neighbours(room.id).filter((id) =>
      hops.has(id),
    ).length
    let survivedRounds = 0
    for (const item of [...earlier].reverse()) {
      const kept = item.afterCollapse?.rooms.find(({ id }) => id === room.id)
      if (!kept || roomKind(kept.type) !== kind) break
      survivedRounds++
    }
    const next = after.get(room.id)
    return {
      roundId: round.id,
      roundIndex,
      gameVersion: round.gameVersion,
      strategy: opened.strategy,
      cell: room.id,
      row,
      col,
      kind,
      name: room.type,
      tier: room.tier,
      locked: room.locked,
      placedThisRound: !before.has(room.id),
      survivedRounds,
      foyerHops: hops.get(room.id) ?? null,
      foyerDistance: Math.abs(row - foyer[0]) + Math.abs(col - foyer[1]),
      occupiedNeighbors: neighbours(room.id).filter((id) => occupied.has(id))
        .length,
      linkedNeighbors,
      recordedEdges: opened.edges.filter((edge) => edge.includes(room.id))
        .length,
      dependents,
      chainEnd: linkedHere && dependents === 0 && linkedNeighbors <= 1,
      roomsOnBoard: opened.rooms.length,
      linkedRoomsOnBoard: hops.size,
      badges: opened.badges,
      medallions: Object.entries(opened.medallions ?? {})
        .filter(([, count]) => count > 0)
        .map(([name, count]) =>
          name === uromoti
            ? name + ':' + addedRoomSummary(opened)
            : `${name}:${count}`,
        )
        .join(';'),
      outcome: outcomeOf(room, next),
      tierAfter: next?.tier ?? null,
      kindAfter: next ? roomKind(next.type) : null,
    }
  })
}

export function researchSamples(history: Round[]): RoomSample[] {
  return history.flatMap((round) => roundSamples(round, history))
}

export type CollapseSummary = {
  rooms: number
  affected: RoomSample[]
  /** Rooms that appeared after the temple was opened, e.g. new rooms placed while collapsing. */
  appeared: string[]
}

/** What the collapse did in one round. */
export function collapseSummary(
  round: Round,
  history: Round[],
): CollapseSummary {
  const samples = roundSamples(round, history)
  const opened = new Set(round.afterPlacement?.rooms.map(({ id }) => id))
  return {
    rooms: samples.length,
    affected: samples.filter(({ outcome }) => outcome !== 'kept'),
    appeared: (round.afterCollapse?.rooms ?? [])
      .filter(({ id }) => !opened.has(id))
      .map(({ id, type }) => `${type}@${id}`),
  }
}

const csvColumns: (keyof RoomSample)[] = [
  'roundIndex',
  'roundId',
  'gameVersion',
  'strategy',
  'cell',
  'row',
  'col',
  'kind',
  'name',
  'tier',
  'locked',
  'placedThisRound',
  'survivedRounds',
  'foyerHops',
  'foyerDistance',
  'occupiedNeighbors',
  'linkedNeighbors',
  'recordedEdges',
  'dependents',
  'chainEnd',
  'roomsOnBoard',
  'linkedRoomsOnBoard',
  'badges',
  'medallions',
  'outcome',
  'tierAfter',
  'kindAfter',
]

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** One row per room per completed round, ready for a spreadsheet or pandas. */
export function samplesCsv(samples: RoomSample[]): string {
  return (
    [
      csvColumns.join(','),
      ...samples.map((sample) =>
        csvColumns.map((column) => csvCell(sample[column])).join(','),
      ),
    ].join('\n') + '\n'
  )
}
