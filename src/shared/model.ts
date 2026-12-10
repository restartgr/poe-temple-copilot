export type Room = { id: string; type: string; tier: number; locked: boolean }
export type Board = {
  rooms: Room[]
  edges: [string, string][]
  cards: string[]
  badges: string
  version: string
  strategy: string
  size: number
}
export type Round = {
  id: string
  before: Board
  afterPlacement?: Board
  afterCollapse?: Board
  recommendations: string[]
  actualActions: string[]
  strategyVersion: string
  note: string
}
export type Session = { board: Board; history: Round[] }
export const initial: Session = {
  board: {
    rooms: [],
    edges: [],
    cards: [],
    badges: '',
    version: '1.0',
    strategy: 'smithy-hydra',
    size: 9,
  },
  history: [],
}
export type Rule = {
  id: string
  enabled: boolean
  version: string
  source: string
  timestamp: string
  evidence: 'verified' | 'candidate'
  match: {
    rooms: Room[]
    edges: [string, string][]
    cards: string[]
    badges: string
    size: number
  }
  advice: string
}
export type Playbook = { id: string; version: string; rules: Rule[] }
