import { describe, expect, it } from 'vitest'
import { anchorFor, bestMoves } from '../src/advisor/engine'
import { initial, type Board, type Room } from '../src/shared/model'
import {
  cardExits,
  cardKinds,
  maxCards,
  cleanCards,
  displayName,
  pathCard,
  pathShapes,
  roomKind,
  sameCard,
  withoutCard,
} from '../src/shared/rooms'

// Synthetic boards only. Row−1 is ↗ (toward Atziri), row+1 is ↙ (toward the Foyer).
const room = (id: string, type: string): Room => ({
  id,
  type,
  tier: 1,
  locked: false,
})
const board = (rooms: Room[], cards: string[] = []): Board => ({
  ...initial.board,
  strategy: 'smithy-hydra',
  version: '0.5.5',
  rooms,
  edges: [],
  cards,
})

describe('path shapes', () => {
  it('offers the 11 shapes once each', () => {
    expect(pathShapes).toHaveLength(11)
    expect(new Set(pathShapes.map((s) => s.join(''))).size).toBe(11)
  })

  it('reads and canonicalises exits, keeping the kind', () => {
    expect(cardExits('Path ↙↗')).toEqual(['↗', '↙'])
    expect(cardExits('Path')).toBeUndefined()
    expect(roomKind('路徑 ↗↙')).toBe('path')
    expect(cleanCards(['路徑 ↙↗', 'Smithy'])).toEqual(['Path ↗↙', 'Smithy'])
    expect(displayName(pathCard(['↗', '↙']))).toBe('路徑 ↗↙')
  })

  it('tells shapes apart and removes the exact card first', () => {
    expect(sameCard('Path ↗↙', 'Path ↙↗')).toBe(true)
    expect(sameCard('Path ↗↙', 'Path ↘↖')).toBe(false)
    expect(withoutCard(['Path ↘↖', 'Path ↗↙'], 'Path ↗↙')).toEqual(['Path ↘↖'])
  })
})

describe('path placement', () => {
  const spine = [room('8,4', 'Path ↗↙'), room('7,4', 'Path ↗↙')]

  it('needs an exit facing the Foyer on the Foyer cell', () => {
    expect(anchorFor(board([]), 'Path ↗↙', '8,4')).toEqual({
      id: 'foyer',
      label: '門廳',
    })
    expect(anchorFor(board([]), 'Path ↘↖', '8,4')).toBeUndefined()
  })

  it('needs an exit facing an adjacent Path', () => {
    // 6,4 is ↗ of 7,4: a ↗↙ straight faces back with ↙, a ↘↖ straight does not.
    expect(anchorFor(board(spine), 'Path ↗↙', '6,4')).toEqual({
      id: '7,4',
      label: '7,4',
    })
    expect(anchorFor(board(spine), 'Path ↘↖', '6,4')).toBeUndefined()
  })

  it('treats a Path without a shape as having every exit', () => {
    expect(anchorFor(board(spine), 'Path', '7,5')).toEqual({
      id: '7,4',
      label: '7,4',
    })
  })

  it('needs a Path exit facing a Generator', () => {
    // 7,4 is ↗↙, so it faces 6,4 but not 7,5.
    expect(anchorFor(board(spine), 'Generator', '6,4')).toEqual({
      id: '7,4',
      label: '7,4',
    })
    expect(anchorFor(board(spine), 'Generator', '7,5')).toBeUndefined()
  })

  it('plans different shapes as different cards', () => {
    const moves = bestMoves(board(spine, ['Path ↗↙', 'Path ↘↖']), undefined)
    const cards = new Set(moves.map(({ card }) => card))
    expect(cards.has('Path ↗↙')).toBe(true)
    expect(cards.has('Path ↘↖')).toBe(true)
  })
})

describe('room cards', () => {
  it('lists only ordinary rooms, six at most', () => {
    expect(maxCards).toBe(6)
    for (const kind of [
      'legion barracks',
      'transcendent barracks',
      'architect',
      "atziri's chamber",
      'royal access chamber',
      'currency vault',
      'path',
    ])
      expect(cardKinds).not.toContain(kind)
    expect(cardKinds).toContain('smithy')
    expect(cardKinds).toHaveLength(14)
  })

  it('never plans a restricted room from the hand', () => {
    const b = board([room('8,4', 'Path ↗↙')], ['Currency Vault'])
    expect(bestMoves(b, undefined)).toEqual([])
  })
})
