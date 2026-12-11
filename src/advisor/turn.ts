import type { Board } from '../shared/model'
import { roomKind } from '../shared/rooms'
import type { Candidate } from './placements'

export type TurnPlan = {
  /** Placements in the order to try them this round. */
  steps: Candidate[]
  /** Hand cards no step uses. */
  unused: string[]
}

/**
 * Orders the hand by replaying the strategy's own candidate rule: take its best
 * candidate, pretend it was placed and linked to its anchor, then ask again.
 * The order is the tool's inference from the strategy, not a sourced rule.
 */
export function planTurn(
  board: Board,
  next: (board: Board, last?: Candidate) => Candidate[],
): TurnPlan {
  const steps: Candidate[] = []
  let current = board
  let last: Candidate | undefined
  while (current.cards.length) {
    const step = next(current, last)[0]
    if (!step) break
    const linked = current.rooms.some(({ id }) => id === step.anchor)
    const index = current.cards.findIndex(
      (card) => roomKind(card) === roomKind(step.card),
    )
    if (index < 0) break
    steps.push(step)
    last = step
    current = {
      ...current,
      rooms: [
        ...current.rooms,
        { id: step.cell, type: step.card, tier: 1, locked: false },
      ],
      edges: linked
        ? [...current.edges, [step.anchor, step.cell]]
        : current.edges,
      cards: current.cards.filter((_, i) => i !== index),
    }
  }
  return { steps, unused: current.cards }
}
