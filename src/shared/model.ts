import { CURRENT_GAME_VERSION } from './version'
export type Room = {
  id: string
  type: string
  tier: number
  locked: boolean
  /** Quipolatl's Medallion was used on it. Each room takes one (1.0 slides, P.06). */
  upgraded?: boolean
}
export type Edge = [string, string]
export type Board = {
  rooms: Room[]
  edges: Edge[]
  cards: string[]
  badges: string
  version: string
  strategy: string
  size: number
  refreshPaths?: string[]
  snakeStage?: SnakeStage
  queen?: QueenProgress
  reservedCells?: string[]
  /** Medallion counts keyed by PoE2DB English name, e.g. "Puhuarte's Medallion". */
  medallions?: Record<string, number>
  /** False when the temple talent that allows tier 4 is not taken yet. */
  tierFour?: boolean
  /** Temple talents that raise room bonuses, ticked by the player. None are assumed. */
  templeTalents?: TempleTalent[]
  /** Per Uromoti instance, room kind or empty if not identified. */
  uromotiRooms?: string[]
}
export const templeTalents = ['relays', 'machinations', 'arteries'] as const
export type TempleTalent = (typeof templeTalents)[number]
export type SnakeStage = 'architect' | 'chains' | 'fodder' | 'expand'
export type QueenProgress = {
  goal: 'architect' | 'atziri'
  foyerLinked?: boolean
  queenLinked?: boolean
  accessDone?: string
}
export type Snapshot = Pick<
  Board,
  'rooms' | 'edges' | 'cards' | 'badges' | 'size'
>
export type RoundStage = 'before' | 'afterPlacement' | 'afterCollapse'
export type RoomRemoval = {
  kind: 'manual' | 'collapse'
  room: Room
  /** Since 0.5.0 a collapsing room that still has other links turns into a plain Path (Wiki). */
  becamePath?: boolean
}
export type Placement = { cell: string; card: string; anchor: string }
export type RecordedPlacement = Placement & {
  evidence: 'verified' | 'candidate'
  source: string
  timestamp: string
  ruleId?: string
  stage?:
    | 'extend'
    | 'outer'
    | 'repair'
    | 'fodder'
    | 'architect'
    | 'access'
    | 'atziri'
    | 'plan'
}
export const schemaVersion = 4
/** Board changes made by one recorded step. Rooms are compared by cell. */
export type BoardDiff = {
  roomsAdded?: Room[]
  roomsRemoved?: Room[]
  roomsChanged?: { from: Room; to: Room }[]
  edgesAdded?: Edge[]
  edgesRemoved?: Edge[]
  cardsAdded?: string[]
  cardsRemoved?: string[]
  /** New values of other board fields that changed, e.g. badges, medallions, strategy. */
  fields?: Record<string, unknown>
}
export type StepPhase = 'placing' | 'collapsing' | 'done'
/** One action taken during a round, in order, for later review of the strategy and of collapses. */
export type RoundStep = {
  seq: number
  at: string
  /** Round phase when the step was taken. */
  phase: StepPhase
  action: string
  label: string
  diff?: BoardDiff
  /** Advice the app showed when the step was taken. */
  advice?: string[]
  note?: string
}
export type Round = {
  id: string
  schemaVersion: typeof schemaVersion
  createdAt: string | null
  gameVersion: string | null
  before: Board
  afterPlacement?: Board
  afterCollapse?: Board
  /** Went back to it after it was ended; the hand now belongs to the next round. */
  reopened?: boolean
  /** Cards of this round still in hand after the temple was opened; the others are the next hand. */
  leftoverCards?: string[]
  availableCards: string[]
  recommendations: string[]
  actualActions: string[]
  actionDraft: string
  placements: RecordedPlacement[]
  roomRemovals: RoomRemoval[]
  strategyVersion: string
  userFeedback: string
  /** Step log since schema 4. Older rounds have none. */
  steps?: RoundStep[]
}
export type Session = {
  schemaVersion: typeof schemaVersion
  board: Board
  history: Round[]
  activeRoundId: string | null
}
export const initial: Session = {
  schemaVersion,
  board: {
    rooms: [],
    edges: [],
    cards: [],
    badges: '',
    version: CURRENT_GAME_VERSION,
    strategy: 'monster-snake',
    size: 9,
  },
  history: [],
  activeRoundId: null,
}

// Relative coordinates use "row,column" offsets from an actual board room.
export type PatternRoom = Partial<Omit<Room, 'id'>> & { id: string }
export type MatchPattern = {
  mode: 'pattern'
  anchor: Omit<PatternRoom, 'id'> & { type: string }
  rooms?: PatternRoom[]
  edges?: Edge[]
  cards?: string[]
  badges?: string
  size?: number
}
export type Rule = {
  id: string
  enabled: boolean
  version: string
  source: string
  timestamp: string
  evidence: 'verified' | 'candidate'
  match: Snapshot | MatchPattern
  advice: string
  placement?: { card: string; offset: string }
}
export type Playbook = {
  id: string
  version: string
  supportedVersions?: string[]
  candidateVersions?: string[]
  snake?: {
    sourceVersion: string
    source: string
    /** Where in the source, e.g. slide numbers "P.05–P.08". */
    timestamp: string
    /** Room kinds of each chain the guide builds; the round plan weights them. */
    chains: string[][]
    /** Tier-1 dead-end rooms on both sides of a Path, kept to absorb destabilisation. */
    fodder: SnakeCandidateRule & { min: number; max: number }
    /** The finished board the guide builds toward, cell by cell, with its links. */
    layout?: SnakeLayout
  }
  queen?: {
    sourceVersion: string
    source: string
    chapters: Record<'architect' | 'access' | 'atziri', string>
  }
  hydra?: {
    sourceVersion: string
    chain: string[]
    source: string
    timestamp: string
  }
  rules: Rule[]
}

export type SnakeLayout = {
  /** Cell the Architect must stand on before the chains are laid. */
  architect: string
  /** The Architect side waits until the Foyer side reaches this cell: one chain at a time. */
  innerAfter?: string
  /** The cell that joins the two sides; each side only lays the cells on its own side of it. */
  merge?: string
  /** Paths from the Foyer that carry the fodder, in laying order; each touches an earlier one. */
  spine: string[]
  /** Dead-end cells beside the spine for fodder rooms. */
  fodder: string[]
  /** Room type of every chain cell. */
  rooms: Record<string, string>
  /** Links of the finished board; any other pair of neighbours must stay unlinked. */
  links: Edge[]
}

type SnakeCandidateRule = {
  id: string
  timestamp: string
  priority: number
  explanation: string
}
