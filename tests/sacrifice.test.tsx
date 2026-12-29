import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CardsPanel } from '../src/renderer/src/components/CardsPanel'
import {
  branchEnds,
  sacrificeCard,
  sacrificeChoices,
  sacrificed,
  worthSacrificing,
} from '../src/advisor/sacrifice'
import { initial, type Board } from '../src/shared/model'
import { parseSession } from '../src/shared/schema'

const boardOf = (rooms: [string, string, number?][]): Board => ({
  ...initial.board,
  cards: [sacrificeCard],
  rooms: rooms.map(([id, type, tier = 1]) => ({
    id,
    type,
    tier,
    locked: false,
  })),
})
const cross = 'Path ↗↘↙↖'

// The shape around the cells tried in game on 2026-12-28.
const loop = boardOf([
  ['8,4', cross],
  ['7,4', cross],
  ['6,4', cross],
  ['5,4', 'Path ↗↘↙'],
  ['4,4', cross],
  ['4,5', cross],
  ['5,5', 'Flesh Surgeon'],
  ['5,6', 'Synthflesh Lab'],
  ['6,3', 'Sacrificial Chamber'],
])

describe('Sacrifice Room card', () => {
  it('offers the last Path of a branch, not the one before it', () => {
    expect(branchEnds(loop)).toEqual(['4,5', '5,6'])
  })

  it('finds the same ends when the Foyer is recorded as an entrance', () => {
    const rooms = loop.rooms.map((item) =>
      item.id === '8,4' ? { ...item, type: 'Entrance' } : item,
    )
    expect(branchEnds({ ...loop, rooms })).toEqual(['4,5', '5,6'])
  })

  it('gives up a spare Path before a room and raises the altar', () => {
    const [best] = sacrificeChoices(loop)
    expect(best.cell).toBe('4,5')
    expect(worthSacrificing(best)).toBe(true)
    const after = sacrificed(loop, best.cell)
    expect(after.rooms.some(({ id }) => id === '4,5')).toBe(false)
    expect(after.rooms.find(({ id }) => id === '6,3')?.tier).toBe(2)
  })

  it('advises against it when only rooms can go', () => {
    const chain = boardOf([
      ['8,4', cross],
      ['7,4', 'Sacrificial Chamber'],
      ['8,3', 'Garrison'],
      ['8,2', 'Commander'],
      ['8,1', 'Garrison'],
      ['8,0', 'Armoury'],
    ])
    const [best] = sacrificeChoices(chain)
    expect(best.cell).toBe('8,0')
    expect(worthSacrificing(best)).toBe(false)
  })

  it('leaves the altar, protected rooms, rewards and the Architect alone', () => {
    const board = boardOf([
      ['8,4', cross],
      ['7,4', 'Sacrificial Chamber'],
      ['8,5', 'Smithy'],
      ['8,3', 'Currency Vault'],
    ])
    board.rooms[2].locked = true
    expect(branchEnds(board)).toEqual([])
  })

  it('has nothing to do without an altar or with one at tier 3', () => {
    const at = (tier: number) => ({
      ...loop,
      rooms: loop.rooms.map((room) =>
        room.id === '6,3' ? { ...room, tier } : room,
      ),
    })
    expect(sacrificeChoices(at(3))).toEqual([])
    expect(
      sacrificeChoices({
        ...loop,
        rooms: loop.rooms.filter(({ id }) => id !== '6,3'),
      }),
    ).toEqual([])
  })

  it('keeps the road the long snake still needs and prefers used road', () => {
    const kept = sacrificeChoices(loop, { keep: ['4,5'], used: [] })
    expect(kept.map(({ cell }) => cell)).toEqual(['5,6'])
    const gain = (used: string[]) =>
      sacrificeChoices(loop, { keep: [], used })[0].gain
    expect(gain(['4,5'])).toBe(gain([]) + 1)
  })

  const hand = (board: Board) =>
    renderToStaticMarkup(
      <CardsPanel
        board={board}
        plan={[]}
        onChange={() => {}}
        onCommitCards={() => {}}
        onSacrifice={() => {}}
      />,
    )

  it('is one of the six cards of a hand and survives a save', () => {
    const cards = [...Array<string>(5).fill('Smithy'), sacrificeCard]
    const { board } = parseSession({ ...initial, board: { ...loop, cards } })
    expect(board.cards).toEqual(cards)
    const html = hand(board)
    expect(html).toContain('6/6 张')
    expect(html).toContain('摆完牌后献一格')
    expect(html).toContain('现在献')
    expect(html).not.toContain('+ 添加')
  })

  it('can come on top of six cards only while a Sacrificial Chamber stands', () => {
    const cards = Array<string>(6).fill('Smithy')
    expect(hand({ ...loop, cards })).toContain('+ 添加')
    const rooms = loop.rooms.filter(({ id }) => id !== '6,3')
    expect(hand({ ...loop, cards, rooms })).not.toContain('+ 添加')
  })
})
