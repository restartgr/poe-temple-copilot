export type Room = { id: string; type: string; tier: number; locked: boolean }
export type Edge = [string, string]
export type Board = {
  rooms: Room[]
  edges: Edge[]
  cards: string[]
  badges: string
  version: string
  strategy: string
  size: number
  snakeStage?: SnakeStage
  queen?: QueenProgress
  reservedCells?: string[]
  /** Medallion counts keyed by PoE2DB English name, e.g. "Puhuarte's Medallion". */
  medallions?: Record<string, number>
}
export type SnakeStage = 'outer' | 'inner' | 'maintenance'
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
    'extend' | 'outer' | 'repair' | 'architect' | 'access' | 'atziri' | 'plan'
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
    version: '',
    strategy: 'smithy-hydra',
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
    timestamp: string
    outer: SnakeCandidateRule & {
      card: string
      anchors: string[]
      /** How many rings from the board edge count as the outer chain. Default 1 (edge only). */
      rings?: number
      /** Further tip → card pairs from other sources, at the same priority. */
      alternates?: SnakeOuterStep[]
    }
    repair: SnakeCandidateRule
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

export type SnakeOuterStep = {
  id: string
  source: string
  timestamp: string
  explanation: string
  card: string
  anchors: string[]
}

type SnakeCandidateRule = {
  id: string
  timestamp: string
  priority: number
  explanation: string
}
