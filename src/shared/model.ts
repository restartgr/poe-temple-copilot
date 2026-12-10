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
}
export type Snapshot = Pick<
  Board,
  'rooms' | 'edges' | 'cards' | 'badges' | 'size'
>
export type RoundStage = 'before' | 'afterPlacement' | 'afterCollapse'
export type RoomRemoval = { kind: 'manual' | 'collapse'; room: Room }
export const schemaVersion = 1
export type Round = {
  id: string
  schemaVersion: typeof schemaVersion
  createdAt: string | null
  gameVersion: string | null
  before: Board
  afterPlacement?: Board
  afterCollapse?: Board
  recommendations: string[]
  actualActions: string[]
  roomRemovals: RoomRemoval[]
  strategyVersion: string
  note: string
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
}
export type Playbook = {
  id: string
  version: string
  supportedVersions?: string[]
  candidateVersions?: string[]
  rules: Rule[]
}
