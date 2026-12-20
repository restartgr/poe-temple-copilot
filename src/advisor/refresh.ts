import type { Board, SnakeLayout, Placement } from '../shared/model'
import {
  addedRooms,
  cardKinds,
  cardExits,
  displayName,
  exitTarget,
  isCellInBounds,
  roomKind,
} from '../shared/rooms'
import { adjacentOffsets, offsetCell, foyerCell } from './placements'
import { interacts } from './engine'

const around = (id: string) =>
  adjacentOffsets.map((delta) => offsetCell(id, delta))
const opens = (type: string, id: string, next: string) =>
  cardExits(type)?.some((exit) => exitTarget(id, exit) === next) ?? true
type Option = { card: string; kind: string; bonus: boolean }
type Leg = Placement & { bonus: boolean }
type Route = { steps: Leg[]; message: string }
function connects(a: string, id: string, b: string, next: string) {
  const x = roomKind(a),
    y = roomKind(b)
  return (
    opens(a, id, next) &&
    opens(b, next, id) &&
    (x === 'path' ||
      y === 'path' ||
      x === 'architect' ||
      y === 'architect' ||
      interacts(x, y))
  )
}

// Use existing access before clearing the queen road. Search short bridges with the
// actual inventory; longer routes get a single path extension and are recalculated.
export function refreshRoute(
  board: Board,
  layout: SnakeLayout,
  goal: string,
): Route {
  const rooms = new Map(board.rooms.map((r) => [r.id, r.type]))
  const start = foyerCell(board.size)
  const reached = new Set<string>()
  const traversable = (id: string) => {
    const kind = roomKind(rooms.get(id) ?? '')
    return (
      kind === 'path' || (cardKinds.includes(kind) && kind !== 'treasure vault')
    )
  }
  if (
    traversable(start) &&
    opens(rooms.get(start)!, start, offsetCell(start, '1,0'))
  )
    reached.add(start)
  for (const id of reached)
    for (const n of around(id)) {
      if (!rooms.has(n) || reached.has(n)) continue
      if (
        !board.edges.some((e) => e.includes(id) && e.includes(n)) &&
        !connects(rooms.get(id)!, id, rooms.get(n)!, n)
      )
        continue
      if (n === goal)
        return {
          steps: [],
          message:
            '停手，已有路通往建築師 ' +
            goal +
            '。确认游戏内连通后开庙击杀，刷新后更新位置。',
        }
      if (traversable(n)) reached.add(n)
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
  const inventory: Option[] = [
    ...board.cards.map((card) => ({
      card,
      kind: roomKind(card),
      bonus: false,
    })),
    ...addedRooms(board)
      .filter(Boolean)
      .map((kind) => ({ card: kind, kind, bonus: true })),
  ].filter(
    (o) =>
      o.kind === 'path' ||
      (cardKinds.includes(o.kind) && o.kind !== 'treasure vault'),
  )
  const starts = reached.size ? [...reached] : ['foyer']
  let fallback: Leg | undefined,
    remaining = Infinity
  const prefix: Leg[] = []
  let best: Leg[] = []
  let score = Infinity
  // Hard cap to keep editing responsive even with duplicate cards and open boards.
  let budget = 12000
  function visit(anchor: string, items: Option[], limit: number, cost: number) {
    for (const cell of anchor === 'foyer' ? [start] : around(anchor)) {
      const d = distance.get(cell)
      if (!d || !free(cell) || d > limit) continue
      const seen = new Set<string>()
      for (const [i, o] of items.entries()) {
        if (--budget < 0) return
        const key = String(o.bonus) + o.card
        if (seen.has(key)) continue
        seen.add(key)
        const { card, kind, bonus } = o
        if (
          anchor === 'foyer'
            ? kind !== 'path' || !opens(card, cell, offsetCell(cell, '1,0'))
            : !connects(rooms.get(anchor)!, anchor, card, cell)
        )
          continue
        const near = around(cell)
        if (
          kind === 'generator' &&
          !near.some(
            (n) =>
              roomKind(rooms.get(n) ?? '') === 'path' &&
              opens(rooms.get(n)!, n, cell),
          )
        )
          continue
        if (
          kind === 'sacrificial chamber' &&
          [...rooms.values()].some((v) => roomKind(v) === kind)
        )
          continue
        if (
          near.some(
            (n) =>
              n !== anchor &&
              n !== goal &&
              rooms.has(n) &&
              connects(card, cell, rooms.get(n)!, n),
          )
        )
          continue
        const leg = { card, cell, anchor, bonus }
        if (
          !prefix.length &&
          kind === 'path' &&
          d < remaining &&
          near.some((n) => opens(card, cell, n) && distance.get(n) === d - 1)
        ) {
          fallback = leg
          remaining = d
        }
        const nextCost =
          cost +
          100 +
          (bonus ? 10 : 0) +
          (roomKind(layout.rooms[cell] ?? '') === kind ? 0 : 1)
        if (nextCost >= score) continue
        if (d === 1 && opens(card, cell, goal)) {
          best = [...prefix, leg]
          score = nextCost
          continue
        }
        if (limit <= 1 || d > 4 || nextCost + 100 >= score) continue
        rooms.set(cell, card)
        prefix.push(leg)
        visit(
          cell,
          items.filter((_, j) => i !== j),
          Math.min(4, limit) - 1,
          nextCost,
        )
        prefix.pop()
        rooms.delete(cell)
      }
    }
  }
  // Give every anchor a chance at a short connection before exploring detours.
  for (const limit of [1, 2, 3, Infinity]) {
    for (const a of starts) visit(a, inventory, limit, 0)
    if (best.length || budget <= 0) break
  }
  if (best.length)
    return {
      steps: best,
      message:
        '保留中路，绕开目标 ' +
        layout.architect +
        '。' +
        best
          .map(
            (s) =>
              (s.bonus ? '聖徽·' : '') + displayName(s.card) + ' → ' + s.cell,
          )
          .join('，') +
        '，接建築師 ' +
        goal +
        '。每步核对游戏高亮，接通后停手。',
    }
  if (fallback)
    return {
      steps: [fallback],
      message:
        '向建築師 ' +
        goal +
        ' 铺临时路，按空格估算还需 ' +
        remaining +
        ' 格。放后重算，目标 ' +
        layout.architect +
        ' 留空。',
    }
  return {
    steps: [],
    message:
      '建築師在 ' +
      goal +
      '。未找到可确认的短接路线，保留中路，检查开口、房间牌和聖徽房型，暂不拆路。',
  }
}
