import type { Board, SnakeLayout } from '../shared/model'
import { isCellInBounds } from '../shared/rooms'

/**
 * Reads the Architect reward cells typed by hand as "row,col", separated by spaces, 、 or ;
 * (e.g. "3,4 5,6"). Cells off the grid or in another form are reported, not guessed.
 */
export function parseRewardCells(text: string, size: number) {
  const cells: string[] = []
  const bad: string[] = []
  for (const token of text.split(/[\s;；、]+/).filter(Boolean)) {
    const id = token.replace(/，/g, ',')
    if (isCellInBounds(id, size)) {
      if (!cells.includes(id)) cells.push(id)
    } else bad.push(token)
  }
  return { cells, bad }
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

/** Every free green cell sits on our route, plan or reserved cells: skip the reward. */
export function shouldSkipReward(options: readonly { warning: string }[]) {
  return options.length > 0 && options.every((o) => !!o.warning)
}
