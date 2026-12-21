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
//
// A branch off the old queen road keeps every road cell between it and the Foyer alive as a
// bridge, and new rooms at the queen end take the round's removals instead of the road. In the
// player's 3 recorded rounds the road was eaten from the queen end only in the round
// with no refresh rooms above it. So each old road cell a branch would keep costs extra, and a
// slightly longer branch lower down is preferred (candidate, 3 recorded rounds only).
const bridgeCost = 60
// Longest route searched, in rooms: a hand holds up to six cards.
const depth = 6
export function refreshRoute(
  board: Board,
  layout: SnakeLayout,
  goal: string,
  // Cells the route may neither pass through, branch from nor build on (the old road while it
  // waits, the outer chain's and the lane's cells still to come).
  avoid: ReadonlySet<string> = new Set(),
  // The queen run keeps the old road and builds on from its tip: no penalty for high branches,
  // and the snake's target cell is not kept empty yet.
  bridge = true,
): Route {
  const rooms = new Map(board.rooms.map((r) => [r.id, r.type]))
  const start = foyerCell(board.size)
  const reached = new Set<string>()
  const parent = new Map<string, string>()
  const oldRoad = new Set(
    board.size === 9 && layout.spine[0] === start
      ? board.rooms
          .map((r) => r.id)
          .filter((id) => id.endsWith(',4') && !layout.spine.includes(id))
      : [],
  )
  // Old road cells on the way from the Foyer to this anchor: a branch here keeps them.
  const bridged = (anchor: string) => {
    let count = 0
    for (let id: string | undefined = anchor; id; id = parent.get(id))
      if (oldRoad.has(id)) count++
    return count
  }
  const traversable = (id: string) => {
    if (avoid.has(id)) return false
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
      if (!rooms.has(n) || reached.has(n) || avoid.has(n)) continue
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
      if (traversable(n)) {
        reached.add(n)
        parent.set(n, id)
      }
    }
  const free = (id: string) =>
    isCellInBounds(id, board.size) &&
    !rooms.has(id) &&
    !avoid.has(id) &&
    // SnooBAE85 01:10/11:40: the target's neighbours stay empty so it can respawn there.
    (!bridge ||
      (id !== layout.architect && !around(layout.architect).includes(id))) &&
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
        // Wiki: a new Path needs an exit facing an adjacent Path or the Foyer, never a room.
        if (
          kind === 'path' &&
          anchor !== 'foyer' &&
          roomKind(rooms.get(anchor) ?? '') !== 'path'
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
        if (limit <= 1 || d > depth || nextCost + 100 >= score) continue
        rooms.set(cell, card)
        prefix.push(leg)
        visit(
          cell,
          items.filter((_, j) => i !== j),
          Math.min(depth, limit) - 1,
          nextCost,
        )
        prefix.pop()
        rooms.delete(cell)
      }
    }
  }
  // Give every anchor a chance at a short connection before exploring detours. Stop once no
  // longer route can beat the best one: each extra leg costs at least 100.
  for (const limit of [1, 2, 3, Infinity]) {
    for (const a of starts)
      visit(
        a,
        inventory,
        limit,
        a === 'foyer' || !bridge ? 0 : bridged(a) * bridgeCost,
      )
    if ((best.length && score <= (limit + 1) * 100) || budget <= 0) break
  }
  if (best.length)
    return {
      steps: best,
      message:
        (oldRoad.size > bridged(best[0].anchor)
          ? '从中路靠門廳处的 ' +
            best[0].anchor +
            ' 分出，以上的旧中路不再挂新房，留给不穩定从女王端吃掉（候选），'
          : '保留中路，') +
        '绕开目标 ' +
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
      '。未找到可确认的短接路线，保留中路，检查开口、房间牌和聖徽房型，中路先留着。',
  }
}
