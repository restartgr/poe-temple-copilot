import { describe, expect, it } from 'vitest'
import { initial, type Board } from '../src/shared/model'
import { parseSession } from '../src/shared/schema'
import { hasMedallion } from '../src/shared/rooms'

const board: Board = {
  ...initial.board,
  version: '0.5.5',
  rooms: [{ id: '4,4', type: 'Bronzeworks', tier: 1, locked: false }],
  cards: ['Workshop', '路徑'],
}

describe('legacy skipped cards', () => {
  it('are dropped when an old save is loaded', () => {
    const saved = parseSession({
      ...initial,
      board: { ...board, skippedCards: ['Workshop'] },
    })
    expect(saved.board).not.toHaveProperty('skippedCards')
    expect(saved.board.cards).toEqual(['Workshop', '路徑'])
  })
})

describe('medallion counts', () => {
  it('persist by PoE2DB English name and reject unknown names', () => {
    const counted = {
      ...initial,
      board: { ...board, medallions: { "Puhuarte's Medallion": 2 } },
    }
    expect(parseSession(counted).board.medallions).toEqual({
      "Puhuarte's Medallion": 2,
    })
    expect(() =>
      parseSession({ ...initial, board: { ...board, medallions: { Foo: 1 } } }),
    ).toThrow()
    expect(() =>
      parseSession({
        ...initial,
        board: { ...board, medallions: { "Puhuarte's Medallion": -1 } },
      }),
    ).toThrow()
  })

  it('count either a recorded number or a note', () => {
    expect(hasMedallion(board, "Puhuarte's Medallion")).toBe(false)
    expect(
      hasMedallion(
        { ...board, medallions: { "Puhuarte's Medallion": 1 } },
        "Puhuarte's Medallion",
      ),
    ).toBe(true)
    expect(
      hasMedallion(
        { ...board, medallions: { "Puhuarte's Medallion": 0 } },
        "Puhuarte's Medallion",
      ),
    ).toBe(false)
    expect(
      hasMedallion(
        { ...board, badges: '普希瓦爾聖徽' },
        "Puhuarte's Medallion",
      ),
    ).toBe(true)
  })
})
