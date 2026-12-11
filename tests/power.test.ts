import { describe, expect, it } from 'vitest'
import { simulate, tierAt } from '../src/advisor/engine'
import { initial, type Board, type Room } from '../src/shared/model'

// Synthetic boards only. The Foyer touches 8,4. "Path ↗↘↙↖" is open on every side.
const room = (id: string, type: string, tier = 1): Room => ({
  id,
  type,
  tier,
  locked: false,
})
const board = (rooms: Room[]): Board => ({
  ...initial.board,
  strategy: 'smithy-hydra',
  version: '1.0',
  rooms,
  edges: [],
  cards: [],
})
const cross = 'Path ↗↘↙↖'

describe('power', () => {
  // Generator at 8,5 (tier 1, reach 3) next to the Foyer path 8,4.
  const spine = [
    room('8,4', cross),
    room('7,4', cross),
    room('6,4', cross),
    room('5,4', cross),
    room('8,5', 'Generator'),
  ]

  it('raises a powered Smithy by one tier on top of Golem Works', () => {
    const b = board([
      ...spine,
      room('7,3', 'Smithy'),
      room('7,2', 'Golem Works'),
      room('6,1', 'Smithy'),
      room('6,2', 'Golem Works'),
    ])
    expect(tierAt(b, '7,3')).toBe(3) // Golem Works + power
    expect(tierAt(b, '6,1')).toBe(2) // Golem Works, no Path next to it
  })

  it('stops at the Generator reach, counting the room as a step', () => {
    // 8,4 is step 1, 7,4 step 2, 6,4 step 3: rooms by 7,4 are in reach, rooms by 6,4 are not.
    const b = board([...spine, room('7,3', 'Smithy'), room('6,3', 'Smithy')])
    expect(tierAt(b, '7,3')).toBe(2)
    expect(tierAt(b, '6,3')).toBe(1)
  })

  it('needs drawn exits from the Generator along the Paths to the room', () => {
    // A ↗↙ straight at 8,4 faces neither the Generator at 8,5 nor the room at 8,3.
    const b = board([
      room('8,4', 'Path ↗↙'),
      room('8,5', 'Generator'),
      room('8,3', 'Smithy'),
    ])
    expect(tierAt(b, '8,3')).toBe(1)
  })

  it('lets Golem Works take power from two Generators', () => {
    const b = board([
      room('8,4', cross),
      room('7,4', cross),
      room('8,5', 'Generator'),
      room('7,5', 'Generator'),
      room('8,3', 'Golem Works'),
    ])
    expect(tierAt(b, '8,3')).toBe(3)
  })

  it('ignores power for rooms that do not take it', () => {
    const b = board([...spine, room('8,3', 'Garrison')])
    expect(tierAt(b, '8,3')).toBe(1)
  })
})

describe('links and conversions from the Wiki rules', () => {
  it('links a Generator only through a Path exit facing it (CONN-3)', () => {
    // 8,4 straight ↗↙ does not face 8,5, so the Generator is not linked and powers nothing.
    const b = board([
      room('8,4', 'Path ↗↙'),
      room('7,4', cross),
      room('8,5', 'Generator'),
      room('7,3', 'Smithy'),
    ])
    expect(tierAt(b, '7,3')).toBe(1)
  })
  it('keeps a Garrison linked to an Armoury from converting (CONV-4)', () => {
    const base = [
      room('8,4', cross),
      room('7,4', cross),
      room('7,3', 'Garrison'),
    ]
    const free = simulate(board(base), 'Synthflesh Lab', '7,2')
    expect(free.get('7,3')?.kind).toBe('transcendent barracks')
    const held = simulate(
      board([...base, room('6,3', 'Armoury')]),
      'Synthflesh Lab',
      '7,2',
    )
    expect(held.get('7,3')?.kind).toBe('garrison')
  })
})
