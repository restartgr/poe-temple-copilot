import type { Board, SnakeLayout } from '../shared/model'
export type Point = { x: number; y: number }
export function greenDiamonds({
  width: w,
  height: h,
  data,
}: Pick<ImageData, 'width' | 'height' | 'data'>) {
  const mask = new Uint8Array(w * h)
  const points: Point[] = []
  for (let i = 0; i < mask.length; i++) {
    const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]
    if (g > 48 && g > r * 1.08 && r > g * 0.46 && b < g * 0.48) mask[i] = 1
  }
  const queue = new Int32Array(mask.length)
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    let left = w,
      right = 0,
      top = h,
      bottom = 0,
      n = 1
    queue[0] = i
    mask[i] = 0
    for (let j = 0; j < n; j++) {
      const p = queue[j],
        x = p % w,
        y = Math.floor(p / w)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      for (let a = Math.max(0, y - 1); a <= Math.min(h - 1, y + 1); a++)
        for (let c = Math.max(0, x - 1); c <= Math.min(w - 1, x + 1); c++) {
          const k = a * w + c
          if (mask[k]) {
            mask[k] = 0
            queue[n++] = k
          }
        }
    }
    const dx = (right - left) / 2,
      dy = (bottom - top) / 2
    if (dy < Math.max(9, h * 0.015) || dx < dy * 0.8 || dx > dy * 1.55) continue
    const x = left + dx,
      y = top + dy
    let rim = 0
    for (let j = 0; j < n; j++) {
      const p = queue[j],
        d = Math.abs((p % w) - x) / dx + Math.abs(Math.floor(p / w) - y) / dy
      if (d > 0.74 && d < 1.1) rim++
    }
    if (rim > n * 0.7) points.push({ x, y })
  }
  return points
}
// Anchors are the exterior queen and entrance, one cell beyond each end.
export function mapGreens(
  points: Point[],
  queen: Point,
  entrance: Point,
  size: number,
) {
  const dx = (queen.x - entrance.x) / (size + 1),
    dy = (entrance.y - queen.y) / (size + 1)
  if (dx <= 0 || dy <= 0) return []
  const cells = new Set<string>()
  for (const p of points) {
    const x = (p.x - queen.x) / dx,
      y = (p.y - queen.y) / dy
    const row = (y - x) / 2 - 1,
      col = (y + x) / 2 + Math.floor(size / 2)
    if (
      [row, col].every(
        (v) =>
          v >= -0.3 && v < size - 0.7 && Math.abs(v - Math.round(v)) <= 0.3,
      )
    )
      cells.add(Math.round(row) + ',' + Math.round(col))
  }
  return [...cells]
}
export function rankRewards(
  board: Board,
  layout: SnakeLayout,
  cells: string[],
) {
  return cells
    .filter((id) => !board.rooms.some((r) => r.id === id))
    .map((id) => {
      const warning = board.reservedCells?.includes(id)
        ? '手动保留格'
        : id === layout.architect
          ? '建筑师目标位'
          : layout.spine.includes(id)
            ? '主路'
            : layout.rooms[id]
              ? '蛇链规划位'
              : layout.fodder.includes(id)
                ? '临时房位'
                : ''
      return { id, warning }
    })
    .sort((a, b) => Number(!!a.warning) - Number(!!b.warning))
}
