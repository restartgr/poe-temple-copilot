import type { Board } from '../shared/model'
import { displayName, roomKind } from '../shared/rooms'
import { anchorFor, simulate, tierAt } from './engine'
import { growthTiers } from './growth'
import { adjacentOffsets, offsetCell } from './placements'

/** Smithies give an Infuser each run from this tier on. */
export const infuserTier = 3

/** Every linked Smithy with its tier, and what would bring it to tier 3. */
export type Forge = { cell: string; tier: number; missing: string[] }

/** What each linked Smithy still needs, a neighbour, power or the medallion. */
export function forges(board: Board): Forge[] {
  const linked = growthTiers(board)
  const at = new Map(board.rooms.map((room) => [room.id, room]))
  const empty: string[] = []
  for (let row = 0; row < board.size; row++)
    for (let column = 0; column < board.size; column++)
      if (!at.has(`${row},${column}`)) empty.push(`${row},${column}`)
  const generatorCells = empty.filter((id) => anchorFor(board, 'Generator', id))
  const withGenerator = generatorCells.map(
    (id) => [id, simulate(board, 'Generator', id)] as const,
  )
  return board.rooms
    .filter(({ id, type }) => roomKind(type) === 'smithy' && linked.has(id))
    .map(({ id, upgraded }) => {
      const tier = tierAt(board, id) ?? 1
      if (tier >= infuserTier) return { cell: id, tier, missing: [] }
      const missing: string[] = []
      const near = adjacentOffsets.map((delta) => offsetCell(id, delta))
      const kinds = near.map((cell) => roomKind(at.get(cell)?.type ?? ''))
      if (!kinds.includes('golem works')) {
        const free = near.find(
          (cell) => !at.has(cell) && anchorFor(board, 'Golem Works', cell),
        )
        if (free) missing.push(`${free} 放魔像工坊`)
      }
      const power = withGenerator.find(
        ([, after]) => (after.get(id)?.tier ?? 0) > tier,
      )
      if (power) missing.push(`${power[0]} 放發電機供电`)
      if (!upgraded) missing.push('用克特帕托聖徽')
      return { cell: id, tier, missing }
    })
    .sort((a, b) => b.tier - a.tier || a.cell.localeCompare(b.cell))
}

/** How many linked Smithies give an Infuser. */
export const infuserForges = (board: Board) =>
  forges(board).filter(({ tier }) => tier >= infuserTier).length

/** The Smithies of the board after this round's cards, in lines for the advice panel. */
export function forgeStatus(board: Board): string[] {
  const all = forges(board)
  const ready = all.filter(({ tier }) => tier >= infuserTier)
  const rest = all.filter(({ tier }) => tier < infuserTier)
  return [
    `摆完后 ${infuserTier} 階以上${displayName('smithy')} ${ready.length} / ${all.length} 间${ready.length ? `：${ready.map(({ cell, tier }) => `${cell}（${tier} 階）`).join('、')}` : ''}。`,
    ...rest.map(
      ({ cell, tier, missing }) =>
        `${cell} ${displayName('smithy')} ${tier} 階，还差 ${infuserTier - tier} 階：${missing.length ? missing.join('，或 ') : '旁边现在没有能升階的格'}。`,
    ),
  ]
}

/** For each step in turn, the Smithies it raises, as the end of its reason. */
export function forgeReasons(
  board: Board,
  steps: readonly { card: string; cell: string }[],
): string[] {
  let now = board
  return steps.map(({ card, cell }) => {
    const after = simulate(now, card, cell)
    const raised = now.rooms.flatMap(({ id, type }) => {
      const tier = after.get(id)?.tier ?? 0
      return roomKind(type) === 'smithy' && tier > (tierAt(now, id) ?? 1)
        ? [`；${id} ${displayName('smithy')}升到 ${tier} 階`]
        : []
    })
    now = {
      ...now,
      rooms: [...now.rooms, { id: cell, type: card, tier: 1, locked: false }],
    }
    return raised.join('')
  })
}
