import {
  schemaVersion,
  type Board,
  type Round,
  type RecordedPlacement,
  type RoomRemoval,
  type Room,
  type RoundStage,
  type Session,
} from '../../shared/model'
import {
  addedRooms,
  updateAddedRooms,
  isCellInBounds,
  mergeObservedCards,
  roomKind,
  withoutCard,
} from '../../shared/rooms'
import { CURRENT_GAME_VERSION, normalizeVersion } from '../../shared/version'
import { settleBarracks } from '../../advisor/growth'
import { placementIsAvailable, placementLabel } from '../../advisor/placements'
import { queenEntrance, queenGate, queenProgress } from '../../advisor/queen'

export type SessionAction = Action
type Action =
  | { type: 'board'; patch: Partial<Board> }
  | { type: 'start'; round: Round }
  | { type: 'mark'; stage: Exclude<RoundStage, 'before'> }
  /** Goes back to the last ended round to finish recording its losses. */
  | { type: 'reopen' }
  | { type: 'observeCards' }
  | { type: 'queenAction'; label: string; patch: Partial<Board> }
  | { type: 'draft'; id: string; note: string }
  | { type: 'place'; placement: RecordedPlacement; room: Room }
  | {
      type: 'removeRoom'
      id: string
      kind: 'manual' | 'collapse'
      becamePath?: boolean
    }
  /** Takes back a loss recorded this round. */
  | { type: 'restoreRoom'; id: string }
  | { type: 'import'; rounds: Round[] }
  | { type: 'delete'; id: string }
  /** Drops rounds that were just written to an archive file. */
  | { type: 'archive'; ids: string[] }
  | { type: 'note'; id: string; note: string }
  /** A free-text line in the active round's step log. */
  | { type: 'stepNote'; note: string }

export function sessionReducer(session: Session, action: Action): Session {
  return trackLeftovers(session, reduce(session, action))
}

const leftoversOf = (round: Round) =>
  round.leftoverCards ?? round.afterPlacement?.cards ?? []

/** `cards` without one copy of each card in `taken`. */
function minusCards(cards: string[], taken: string[]): string[] {
  const left = [...taken]
  return cards.filter((card) => {
    const index = left.indexOf(card)
    if (index >= 0) left.splice(index, 1)
    return index < 0
  })
}

/** A card taken out of the hand after opening is one of this round's, when it has such a card. */
function trackLeftovers(session: Session, next: Session): Session {
  const id = session.activeRoundId
  const active = session.history.find((round) => round.id === id)
  if (
    !active?.afterPlacement ||
    next.activeRoundId !== id ||
    next.board.cards === session.board.cards
  )
    return next
  const gone = minusCards(session.board.cards, next.board.cards)
  const leftoverCards = minusCards(leftoversOf(active), gone)
  return {
    ...next,
    history: next.history.map((round) =>
      round.id === id ? { ...round, leftoverCards } : round,
    ),
  }
}

function reduce(session: Session, action: Action): Session {
  const active = session.history.find(({ id }) => id === session.activeRoundId)
  switch (action.type) {
    case 'board': {
      const { version, ...change } = action.patch
      const roundVersion = roundSnapshotVersion(active)
      const nextVersion =
        version === undefined ||
        (roundVersion && normalizeVersion(version) !== roundVersion)
          ? session.board.version
          : version
      return {
        ...session,
        board: { ...session.board, ...change, version: nextVersion },
      }
    }
    case 'queenAction':
      return {
        ...session,
        board: { ...session.board, ...action.patch },
        history: session.history.map((round) =>
          round === active
            ? {
                ...round,
                actualActions: [...round.actualActions, action.label],
              }
            : round,
        ),
      }
    case 'start':
      return active || !normalizeVersion(session.board.version)
        ? session
        : {
            ...session,
            history: [...session.history, action.round],
            activeRoundId: action.round.id,
          }
    case 'mark': {
      if (
        !active ||
        active[action.stage] ||
        (action.stage === 'afterCollapse' && !active.afterPlacement) ||
        !roundVersionMatches(active, session.board)
      )
        return session
      const note = active.actionDraft.trim()
      const complete = action.stage === 'afterCollapse'
      return {
        ...session,
        board: complete
          ? {
              ...session.board,
              version: CURRENT_GAME_VERSION,
              // Cards entered since the temple was opened are the next round's hand.
              cards: minusCards(session.board.cards, leftoversOf(active)),
              ...(session.board.queen && {
                queen: { ...session.board.queen, accessDone: undefined },
              }),
            }
          : session.board,
        activeRoundId: complete ? null : active.id,
        history: session.history.map((round) =>
          round !== active
            ? round
            : {
                ...round,
                [action.stage]: complete
                  ? {
                      ...session.board,
                      cards: round.reopened
                        ? round.afterPlacement!.cards
                        : leftoversOf(round),
                    }
                  : session.board,
                ...(complete && {
                  reopened: undefined,
                  leftoverCards: undefined,
                }),
                availableCards: complete
                  ? round.availableCards
                  : mergeObservedCards(
                      round.availableCards,
                      session.board.cards,
                    ),
                actualActions: note
                  ? [...round.actualActions, note]
                  : round.actualActions,
                actionDraft: '',
              },
        ),
      }
    }
    case 'reopen': {
      const last = reopenableRound(session)
      if (!last) return session
      const { afterCollapse, ...round } = last
      const opened = last.afterPlacement!
      return {
        ...session,
        board: { ...session.board, version: opened.version },
        // A next round that has only been started is dropped; its hand stays on the board.
        history: session.history
          .filter((item) => item !== active)
          .map((item) =>
            item === last
              ? {
                  ...round,
                  reopened: true,
                  // This round's cards were cleared when it was first ended.
                  leftoverCards: [],
                  roomRemovals: lossesOnBoard(
                    last,
                    opened,
                    afterCollapse!,
                    session.board,
                  ),
                }
              : item,
          ),
        activeRoundId: last.id,
      }
    }
    case 'observeCards':
      return active && !active.afterPlacement
        ? {
            ...session,
            history: session.history.map((round) =>
              round === active
                ? {
                    ...round,
                    availableCards: mergeObservedCards(
                      round.availableCards,
                      session.board.cards,
                    ),
                  }
                : round,
            ),
          }
        : session
    case 'draft':
      return active?.id === action.id
        ? {
            ...session,
            history: session.history.map((round) =>
              round === active ? { ...round, actionDraft: action.note } : round,
            ),
          }
        : session
    case 'place': {
      const { placement, room } = action
      const board = session.board
      const bonus = placement.ruleId === 'snake-refresh-medallion'
      const extras = addedRooms(board)
      const index = extras.indexOf(roomKind(placement.card))
      if (bonus && (index < 0 || !roomKind(placement.card))) return session
      const source = bonus ? { ...board, cards: [placement.card] } : board
      // Placement provenance belongs to a round. Without one, record the room manually.
      if (
        !active ||
        (active.afterPlacement && placement.anchor !== 'unlinked') ||
        room.id !== placement.cell ||
        roomKind(placement.card) !== roomKind(room.type) ||
        !placementIsAvailable(source, placement)
      )
        return session
      return {
        ...session,
        board: {
          ...board,
          ...(bonus &&
            updateAddedRooms(
              board,
              extras.filter((_, i) => i !== index),
            )),
          ...((bonus || placement.ruleId === 'snake-refresh') && {
            refreshPaths: [...(board.refreshPaths ?? []), room.id],
          }),
          rooms: ['monster-snake', 'road-snake'].includes(board.strategy)
            ? settleBarracks({ ...board, rooms: [...board.rooms, room] })
            : [...board.rooms, room],
          edges: ['foyer', 'unlinked'].includes(placement.anchor)
            ? board.edges
            : [...board.edges, [placement.anchor, placement.cell]],
          ...(placement.anchor === 'foyer' && {
            queen: { ...queenProgress(board), foyerLinked: true },
          }),
          cards: bonus ? board.cards : withoutCard(board.cards, placement.card),
        },
        history: session.history.map((round) =>
          round === active
            ? {
                ...round,
                placements: [...round.placements, placement],
                availableCards: mergeObservedCards(
                  round.availableCards,
                  board.cards,
                ),
                recommendations: [
                  ...new Set([
                    ...round.recommendations,
                    `${placementLabel(placement)}[${placement.ruleId ?? placement.evidence} @ ${placement.timestamp}]`,
                  ]),
                ],
              }
            : round,
        ),
      }
    }
    case 'removeRoom': {
      const room = session.board.rooms.find(({ id }) => id === action.id)
      if (!room || (action.kind === 'collapse' && !active?.afterPlacement))
        return session
      return {
        ...session,
        board: {
          ...session.board,
          ...(session.board.refreshPaths && {
            refreshPaths: session.board.refreshPaths.filter(
              (id) => id !== action.id,
            ),
          }),
          rooms: action.becamePath
            ? session.board.rooms.map((item) =>
                item.id === action.id
                  ? { id: item.id, type: 'Path', tier: 1, locked: false }
                  : item,
              )
            : session.board.rooms.filter(({ id }) => id !== action.id),
          ...(session.board.queen && {
            queen: {
              ...session.board.queen,
              ...(action.id === queenEntrance && { foyerLinked: false }),
              ...(action.id === queenGate && { queenLinked: false }),
              ...(action.id === session.board.queen.accessDone && {
                accessDone: undefined,
              }),
            },
          }),
          edges: action.becamePath
            ? session.board.edges
            : session.board.edges.filter((edge) => !edge.includes(action.id)),
        },
        history: session.history.map((round) =>
          round !== active
            ? round
            : {
                ...round,
                roomRemovals: [
                  ...round.roomRemovals,
                  {
                    kind: action.kind,
                    room,
                    ...(action.becamePath && { becamePath: true }),
                  },
                ],
              },
        ),
      }
    }
    case 'restoreRoom': {
      const loss = active?.roomRemovals
        .filter(
          ({ kind, room }) => kind === 'collapse' && room.id === action.id,
        )
        .at(-1)
      if (!active?.afterPlacement || !loss) return session
      const { edges } = active.afterPlacement
      const rooms = [
        ...session.board.rooms.filter(({ id }) => id !== action.id),
        loss.room,
      ]
      const kept = new Set(rooms.map(({ id }) => id))
      const known = (edge: string[]) =>
        session.board.edges.some((other) =>
          edge.every((id) => other.includes(id)),
        )
      return {
        ...session,
        board: {
          ...session.board,
          rooms,
          edges: [
            ...session.board.edges,
            ...edges.filter(
              (edge) =>
                edge.includes(action.id) &&
                edge.every((id) => kept.has(id)) &&
                !known(edge),
            ),
          ],
        },
        history: session.history.map((round) =>
          round === active
            ? {
                ...round,
                roomRemovals: round.roomRemovals.filter(
                  (item) => item !== loss,
                ),
              }
            : round,
        ),
      }
    }
    case 'import': {
      const ids = new Set(session.history.map(({ id }) => id))
      const newRounds = action.rounds.filter(({ id }) => !ids.has(id))
      if (!newRounds.length) return session
      // Archived rounds that come back take their old places and numbers.
      const archived = session.archivedRounds ?? 0
      const first = session.history[0]?.createdAt
      const back = first
        ? newRounds
            .filter(({ createdAt }) => createdAt && createdAt < first)
            .slice(-archived || newRounds.length)
        : []
      if (!archived || !back.length)
        return { ...session, history: [...session.history, ...newRounds] }
      return {
        ...session,
        archivedRounds: archived - back.length,
        history: [
          ...back,
          ...session.history,
          ...newRounds.filter((round) => !back.includes(round)),
        ],
      }
    }
    case 'delete':
      return {
        ...session,
        history: session.history.filter(({ id }) => id !== action.id),
        activeRoundId:
          session.activeRoundId === action.id ? null : session.activeRoundId,
      }
    case 'archive': {
      const history = session.history.filter(
        ({ id }) => id === session.activeRoundId || !action.ids.includes(id),
      )
      return {
        ...session,
        history,
        archivedRounds:
          (session.archivedRounds ?? 0) +
          session.history.length -
          history.length,
      }
    }
    case 'stepNote':
      // The step log wrapper records the note; a new object marks the session as changed.
      return active && action.note.trim() ? { ...session } : session
    case 'note':
      return {
        ...session,
        history: session.history.map((round) =>
          round.id === action.id
            ? { ...round, userFeedback: action.note }
            : round,
        ),
      }
  }
}

/** The number the player knows a round by, counting archived rounds. */
export const roundNumber = (session: Session, round: Round) =>
  (session.archivedRounds ?? 0) + session.history.indexOf(round) + 1

const keptRounds = 12
/** Rounds old enough to archive. Offered once ten have piled up. */
export function archivableRounds(session: Session): Round[] {
  const old = session.history.slice(0, -keptRounds)
  return old.length >= 10 && old.every(({ afterCollapse }) => afterCollapse)
    ? old
    : []
}

/** The newest ended round, while nothing has been placed in the next one yet. */
export function reopenableRound(session: Session): Round | undefined {
  const active = session.history.find(({ id }) => id === session.activeRoundId)
  if (active?.afterPlacement || active?.placements.length) return
  // By time, not position: imported older rounds are appended at the end.
  return session.history
    .filter((round) => round.afterPlacement && round.afterCollapse)
    .reduce<Round | undefined>(
      (newest, round) =>
        newest && (newest.createdAt ?? '') > (round.createdAt ?? '')
          ? newest
          : round,
      undefined,
    )
}

/**
 * Removals of a round brought in line with the current board, so rooms the player deleted by hand
 * after ending it too early count as its losses and need not be marked again.
 */
function lossesOnBoard(
  round: Round,
  opened: Board,
  ended: Board,
  board: Board,
): RoomRemoval[] {
  const at = (rooms: Room[], id: string) => rooms.find((r) => r.id === id)
  let removals = round.roomRemovals
  for (const room of opened.rooms) {
    const kind = roomKind(room.type)
    if (['architect', 'entrance', "atziri's chamber"].includes(kind)) continue
    const now = at(board.rooms, room.id)
    const then = at(ended.rooms, room.id)
    if (now?.type === then?.type) continue
    const others = removals.filter(
      (item) => item.kind !== 'collapse' || item.room.id !== room.id,
    )
    const nowKind = now && roomKind(now.type)
    if (nowKind === kind) removals = others
    else if (!now || nowKind === 'architect')
      removals = [...others, { kind: 'collapse', room }]
    else if (nowKind === 'path')
      removals = [...others, { kind: 'collapse', room, becamePath: true }]
  }
  return removals
}

export function roundSnapshotVersion(round?: Round): string {
  return (
    normalizeVersion(round?.afterPlacement?.version ?? '') ||
    normalizeVersion(round?.before.version ?? '')
  )
}

export function roundVersionMatches(round: Round, board: Board): boolean {
  const expected = roundSnapshotVersion(round)
  return !expected || normalizeVersion(board.version) === expected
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

/**
 * The game version is no longer picked by hand. Outside a running round the working board is
 * always the live version; a running round keeps the version its snapshots were taken in.
 */
export function withCurrentVersion<T extends Session>(session: T): T {
  if (session.activeRoundId || session.board.version === CURRENT_GAME_VERSION)
    return session
  return {
    ...session,
    board: { ...session.board, version: CURRENT_GAME_VERSION },
  }
}
