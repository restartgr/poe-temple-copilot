import {
  schemaVersion,
  type Board,
  type Round,
  type RoundStage,
  type Session,
} from '../../shared/model'
import { isCellInBounds } from '../../shared/rooms'

type Action =
  | { type: 'board'; patch: Partial<Board> }
  | { type: 'start'; round: Round }
  | { type: 'mark'; stage: Exclude<RoundStage, 'before'>; note: string }
  | { type: 'removeRoom'; id: string; kind: 'manual' | 'collapse' }
  | { type: 'import'; rounds: Round[] }
  | { type: 'delete'; id: string }
  | { type: 'note'; id: string; note: string }

export function sessionReducer(session: Session, action: Action): Session {
  const active = session.history.find(({ id }) => id === session.activeRoundId)
  switch (action.type) {
    case 'board':
      return { ...session, board: { ...session.board, ...action.patch } }
    case 'start':
      return active
        ? session
        : {
            ...session,
            history: [...session.history, action.round],
            activeRoundId: action.round.id,
          }
    case 'mark':
      if (
        !active ||
        active[action.stage] ||
        (action.stage === 'afterCollapse' && !active.afterPlacement)
      ) {
        return session
      }
      return {
        ...session,
        activeRoundId: action.stage === 'afterCollapse' ? null : active.id,
        history: session.history.map((round) =>
          round !== active
            ? round
            : {
                ...round,
                [action.stage]: session.board,
                actualActions: action.note
                  ? [...round.actualActions, action.note]
                  : round.actualActions,
                note: action.note || round.note,
              },
        ),
      }
    case 'removeRoom': {
      const room = session.board.rooms.find(({ id }) => id === action.id)
      if (!room || (action.kind === 'collapse' && !active?.afterPlacement))
        return session
      return {
        ...session,
        board: {
          ...session.board,
          rooms: session.board.rooms.filter(({ id }) => id !== action.id),
          edges: session.board.edges.filter(
            (edge) => !edge.includes(action.id),
          ),
        },
        history: session.history.map((round) =>
          round !== active
            ? round
            : {
                ...round,
                roomRemovals: [
                  ...round.roomRemovals,
                  { kind: action.kind, room },
                ],
              },
        ),
      }
    }
    case 'import': {
      const ids = new Set(session.history.map(({ id }) => id))
      const newRounds = action.rounds.filter(({ id }) => !ids.has(id))
      return newRounds.length
        ? { ...session, history: [...session.history, ...newRounds] }
        : session
    }
    case 'delete':
      return {
        ...session,
        history: session.history.filter(({ id }) => id !== action.id),
        activeRoundId:
          session.activeRoundId === action.id ? null : session.activeRoundId,
      }
    case 'note':
      return {
        ...session,
        history: session.history.map((round) =>
          round.id === action.id ? { ...round, note: action.note } : round,
        ),
      }
  }
}

export function validGridSize(input: string, board: Board): number | undefined {
  const size = Number(input)
  if (
    Number.isInteger(size) &&
    size >= 5 &&
    size <= 11 &&
    board.rooms.every(({ id }) => isCellInBounds(id, size))
  ) {
    return size
  }
}

export function exportRounds(rounds: Round[]) {
  return JSON.stringify({ schemaVersion, rounds }, null, 2) + '\n'
}
