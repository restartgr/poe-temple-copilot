import type {
  Board,
  BoardDiff,
  Edge,
  Room,
  Round,
  RoundStep,
  Session,
  StepPhase,
} from '../shared/model'
import { displayName } from '../shared/rooms'

const edgeKey = ([a, b]: Edge) => [a, b].sort().join(':')
const sameRoom = (a: Room, b: Room) =>
  a.type === b.type &&
  a.tier === b.tier &&
  a.locked === b.locked &&
  !a.upgraded === !b.upgraded

/** Cards removed and added, counting copies. */
function cardDelta(before: string[], after: string[]) {
  const left = [...before]
  const added: string[] = []
  for (const card of after) {
    const index = left.indexOf(card)
    if (index === -1) added.push(card)
    else left.splice(index, 1)
  }
  return { added, removed: left }
}

const trackedFields = [
  'badges',
  'medallions',
  'uromotiRooms',
  'version',
  'strategy',
  'size',
  'refreshPaths',
  'snakeStage',
  'queen',
  'reservedCells',
  'tierFour',
] as const

/** What changed between two boards, or undefined when nothing did. */
export function diffBoards(before: Board, after: Board): BoardDiff | undefined {
  const diff: BoardDiff = {}
  const old = new Map(before.rooms.map((room) => [room.id, room]))
  const next = new Map(after.rooms.map((room) => [room.id, room]))
  const added = after.rooms.filter(({ id }) => !old.has(id))
  const removed = before.rooms.filter(({ id }) => !next.has(id))
  const changed = after.rooms.flatMap((to) => {
    const from = old.get(to.id)
    return from && !sameRoom(from, to) ? [{ from, to }] : []
  })
  if (added.length) diff.roomsAdded = added
  if (removed.length) diff.roomsRemoved = removed
  if (changed.length) diff.roomsChanged = changed
  const oldEdges = new Set(before.edges.map(edgeKey))
  const newEdges = new Set(after.edges.map(edgeKey))
  const edgesAdded = after.edges.filter((edge) => !oldEdges.has(edgeKey(edge)))
  const edgesRemoved = before.edges.filter(
    (edge) => !newEdges.has(edgeKey(edge)),
  )
  if (edgesAdded.length) diff.edgesAdded = edgesAdded
  if (edgesRemoved.length) diff.edgesRemoved = edgesRemoved
  const cards = cardDelta(before.cards, after.cards)
  if (cards.added.length) diff.cardsAdded = cards.added
  if (cards.removed.length) diff.cardsRemoved = cards.removed
  const fields: Record<string, unknown> = {}
  for (const key of trackedFields) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key]))
      fields[key] = after[key] ?? null
  }
  if (Object.keys(fields).length) diff.fields = fields
  return Object.keys(diff).length ? diff : undefined
}

export function roundPhase(round: Round): StepPhase {
  return round.afterCollapse
    ? 'done'
    : round.afterPlacement
      ? 'collapsing'
      : 'placing'
}

const roomText = (room: Room) =>
  `${displayName(room.type)} T${room.tier}@${room.id}${room.locked ? '🔒' : ''}`

/** A short readable summary of a board change. */
export function describeDiff(diff: BoardDiff): string {
  const parts = [
    ...(diff.roomsAdded ?? []).map((room) => `+${roomText(room)}`),
    ...(diff.roomsRemoved ?? []).map((room) => `−${roomText(room)}`),
    ...(diff.roomsChanged ?? []).map(
      ({ from, to }) => `${roomText(from)} → ${roomText(to)}`,
    ),
    ...(diff.edgesAdded ?? []).map(([a, b]) => `连 ${a}–${b}`),
    ...(diff.edgesRemoved ?? []).map(([a, b]) => `断 ${a}–${b}`),
    ...(diff.cardsAdded?.length
      ? [`手牌 +${diff.cardsAdded.map(displayName).join('、')}`]
      : []),
    ...(diff.cardsRemoved?.length
      ? [`手牌 −${diff.cardsRemoved.map(displayName).join('、')}`]
      : []),
    // Queen progress flags follow from the rooms above; they stay in the diff data only.
    ...Object.entries(diff.fields ?? {})
      .filter(([key]) => key !== 'queen')
      .map(([key, value]) => `${key}=${JSON.stringify(value)}`),
  ]
  return parts.join('；')
}

type Loggable = { type: string; advice?: string[] } & Record<string, unknown>

const actionLabels: Record<string, string> = {
  start: '开始本轮',
  board: '编辑棋盘',
  place: '按建议摆放',
  removeRoom: '移除房间',
  restoreRoom: '取消刚记的塌房',
  queenAction: '女王短线操作',
  observeCards: '记下本轮手牌',
  reopen: '回到本轮补填塌房',
  earlyLosses: '开启神廟前删掉的房记成塌房',
  stepNote: '备注',
}

function labelFor(action: Loggable): string {
  if (action.type === 'mark')
    return action.stage === 'afterPlacement'
      ? '已开启神廟（摆放完成）'
      : '本轮结束（坍塌已记录）'
  if (action.type === 'removeRoom')
    return action.kind === 'collapse'
      ? action.becamePath
        ? '不穩定：房间变成路徑'
        : '不穩定：房间消失'
      : '手动移除房间'
  if (action.type === 'place') {
    const placement = action.placement as
      { ruleId?: string; evidence?: string; stage?: string } | undefined
    const rule = placement?.ruleId ?? placement?.evidence ?? ''
    return `按建议摆放${rule ? `（${rule}${placement?.stage ? ` · ${placement.stage}` : ''}）` : ''}`
  }
  if (action.type === 'queenAction') return `女王短线：${String(action.label)}`
  return actionLabels[action.type] ?? action.type
}

/** Text-only board edits within this window are merged into one step, e.g. typing in the badge box. */
const mergeWindowMs = 15_000

/**
 * Wraps the session reducer so every change made during a round is appended to that round's
 * step log, with the time, phase, board diff and the advice shown at that moment.
 */
export function withStepLog<A extends { type: string }>(
  reducer: (session: Session, action: A) => Session,
  now: () => string = () => new Date().toISOString(),
) {
  return (session: Session, action: A & { advice?: string[] }): Session => {
    const next = reducer(session, action)
    if (next === session) return next
    const loggable = action as unknown as Loggable
    if (['draft', 'note', 'import', 'delete'].includes(action.type)) return next
    const id =
      action.type === 'start' || action.type === 'reopen'
        ? next.activeRoundId
        : session.activeRoundId
    const round = next.history.find((item) => item.id === id)
    if (!round) return next
    const previous = session.history.find((item) => item.id === id)
    const diff =
      action.type === 'start' || action.type === 'stepNote'
        ? undefined
        : diffBoards(
            // What changed by hand since the round was ended.
            (action.type === 'reopen' && previous?.afterCollapse) ||
              session.board,
            next.board,
          )
    const phase = previous ? roundPhase(previous) : 'placing'
    const steps = round.steps ?? []
    const at = now()
    const last = steps.at(-1)
    const textOnly =
      diff &&
      Object.keys(diff).length === 1 &&
      diff.fields &&
      !('strategy' in diff.fields) &&
      !('size' in diff.fields)
    let logged: RoundStep[]
    if (
      action.type === 'board' &&
      textOnly &&
      last?.action === 'board' &&
      last.diff &&
      Object.keys(last.diff).length === 1 &&
      last.diff.fields &&
      Date.parse(at) - Date.parse(last.at) < mergeWindowMs
    ) {
      const merged: BoardDiff = {
        fields: { ...last.diff.fields, ...diff.fields },
      }
      logged = [
        ...steps.slice(0, -1),
        {
          ...last,
          at,
          diff: merged,
          label: `编辑棋盘：${describeDiff(merged)}`,
        },
      ]
    } else {
      if (
        !diff &&
        !['start', 'mark', 'reopen', 'observeCards', 'stepNote'].includes(
          action.type,
        )
      )
        return next
      const label = labelFor(loggable)
      const step: RoundStep = {
        seq: (last?.seq ?? 0) + 1,
        at,
        phase,
        action: action.type,
        label: diff ? `${label}：${describeDiff(diff)}` : label,
        ...(diff && { diff }),
        ...(action.advice?.length && { advice: action.advice }),
        ...(action.type === 'stepNote' && {
          note: String(loggable.note ?? ''),
        }),
      }
      logged = [...steps, step]
    }
    return {
      ...next,
      history: next.history.map((item) =>
        item === round ? { ...item, steps: logged } : item,
      ),
    }
  }
}
