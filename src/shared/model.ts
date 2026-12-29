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
  queen?: QueenProgress
  reservedCells?: string[]
  /** Medallion counts keyed by PoE2DB English name, e.g. "Puhuarte's Medallion". */
  medallions?: Record<string, number>
  /** False when the temple talent that allows tier 4 is not taken yet. */
  tierFour?: boolean
  /** Per Uromoti instance, room kind or empty if not identified. */
  uromotiRooms?: string[]
}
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
  /** Older rounds moved to a file of their own; the first round kept is number this plus one. */
  archivedRounds?: number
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
}
