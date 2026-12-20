import type { Board, SnakeLayout } from '../shared/model'
import {
  cardExits,
  exitTarget,
  isCellInBounds,
  roomKind,
} from '../shared/rooms'
import { adjacentOffsets, offsetCell, foyerCell } from './placements'

const around = (id: string) =>
  adjacentOffsets.map((delta) => offsetCell(id, delta))
const opens = (type: string, id: string, next: string) =>
  cardExits(type)?.some((exit) => exitTarget(id, exit) === next) ?? true

// Search from every reachable path. Only the first card is promised; subsequent
// cells are a geometric lower bound, not a prediction of future draws.
export function refreshRoute(board: Board, layout: SnakeLayout, goal: string) {
  const rooms = new Map(board.rooms.map((r) => [r.id, r.type]))
  const path = (id: string) => roomKind(rooms.get(id) ?? '') === 'path'
  const linked = (a: string, b: string) =>
    board.edges.some((edge) => edge.includes(a) && edge.includes(b)) ||
    (opens(rooms.get(a)!, a, b) && opens(rooms.get(b)!, b, a))
  const start = foyerCell(board.size)
  const reached = new Set<string>()
  if (path(start) && opens(rooms.get(start)!, start, offsetCell(start, '1,0')))
    reached.add(start)
  for (const id of reached)
    for (const n of around(id)) {
      if (n === goal && linked(id, n))
        return {
          message:
            '已有路通往建築師 ' +
            goal +
            '。确认游戏内连通后开庙击杀，刷新后更新位置。',
        }
      if (path(n) && linked(id, n)) reached.add(n)
    }
  const free = (id: string) =>
    isCellInBounds(id, board.size) &&
    !rooms.has(id) &&
    id !== layout.architect &&
    !board.reservedCells?.includes(id)
  const distance = new Map<string, number>()
  for (const id of around(goal)) if (free(id)) distance.set(id, 1)
  for (const [id, d] of distance)
    for (const n of around(id))
      if (free(n) && !distance.has(n)) distance.set(n, d + 1)
  const options: {
    card: string
    cell: string
    anchor: string
    length: number
  }[] = []
  for (const anchor of reached.size ? reached : ['foyer']) {
    for (const cell of anchor === 'foyer' ? [start] : around(anchor)) {
      const length = distance.get(cell)
      if (
        !length ||
        (anchor !== 'foyer' && !opens(rooms.get(anchor)!, anchor, cell))
      )
        continue
      const back = anchor === 'foyer' ? offsetCell(start, '1,0') : anchor
      for (const card of board.cards) {
        if (roomKind(card) !== 'path' || !opens(card, cell, back)) continue
        if (
          around(cell).some(
            (n) =>
              n !== anchor &&
              n !== goal &&
              rooms.has(n) &&
              opens(card, cell, n),
          )
        )
          continue
        if (
          !around(cell).some(
            (n) =>
              opens(card, cell, n) &&
              (length === 1 ? n === goal : distance.get(n) === length - 1),
          )
        )
          continue
        options.push({ card, cell, anchor, length })
      }
    }
  }
  const move = options.sort((a, b) => a.length - b.length)[0]
  return move
    ? {
        move,
        message:
          '向建築師 ' +
          goal +
          ' 铺临时路，最短候选还需 ' +
          move.length +
          ' 格。每放一张重新计算，目标 ' +
          layout.architect +
          ' 留空。',
      }
    : {
        message:
          '建築師在 ' +
          goal +
          '，当前没有可确认的接路牌。保留已有路，检查路口和预留格，换牌后重算。',
      }
}
