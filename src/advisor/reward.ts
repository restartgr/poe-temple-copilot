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
/** Every free green cell sits on our route, plan or reserved cells: skip the reward. */
export function shouldSkipReward(options: readonly { warning: string }[]) {
  return options.length > 0 && options.every((o) => !!o.warning)
}
