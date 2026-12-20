import { it, expect } from 'vitest'
import { greenDiamonds, mapGreens, rankRewards } from '../src/advisor/reward'
import { initial, type SnakeLayout } from '../src/shared/model'
import { roomKind } from '../src/shared/rooms'
import { sessionReducer } from '../src/renderer/src/session'
import { parseSession } from '../src/shared/schema'
it('recognizes green diamond borders and ignores filled controls', () => {
  const data = new Uint8ClampedArray(300 * 300 * 4)
  for (let y = 0; y < 300; y++)
    for (let x = 0; x < 300; x++) {
      const d = Math.abs(x - 150) + Math.abs(y - 150)
      if ((d >= 18 && d <= 20) || (x < 30 && y < 30))
        data.set([88, 115, 14, 255], (y * 300 + x) * 4)
    }
  expect(greenDiamonds({ data, width: 300, height: 300 })).toEqual([
    { x: 150, y: 150 },
  ])
})
it('maps calibrated anchors and rejects off-grid marks', () => {
  expect(
    mapGreens(
      [
        { x: 150, y: 150 },
        { x: 153, y: 152 },
        { x: 1, y: 290 },
        { x: 240, y: 240 },
      ],
      { x: 250, y: 50 },
      { x: 50, y: 250 },
      9,
    ),
  ).toEqual(['4,4'])
})
it('avoids blocked cells and warns when every free reward conflicts', () => {
  const layout: SnakeLayout = {
    architect: '3,5',
    rooms: { '0,2': 'Smithy' },
    spine: [],
    fodder: [],
    links: [],
  }
  const board = {
    ...initial.board,
    rooms: [{ id: '0,6', type: 'Path', tier: 1, locked: false }],
  }
  expect(
    rankRewards(board, layout, ['0,2', '3,5', '0,6']).every((o) => o.warning),
  ).toBe(true)
  expect(rankRewards(board, layout, ['0,2', '1,2'])[0].id).toBe('1,2')
})
it('persists restricted rooms and skips without altering the hand or board', () => {
  for (const name of [
    '皇家通道室',
    '奇夏拉的密庫',
    '遠古聖物密庫',
    '敬畏寶庫',
    '碑牌研究密庫',
    '吉卡尼的密庫',
  ]) {
    expect(roomKind(name)).toMatch(/vault|royal access chamber/)
    const next = sessionReducer(initial, {
      type: 'queenAction',
      label: name,
      patch: { rooms: [{ id: '0,2', type: name, tier: 1, locked: false }] },
    })
    expect(parseSession(next).board.rooms[0].type).toBe(name)
    expect(
      sessionReducer(next, { type: 'queenAction', label: 'skip', patch: {} })
        .board,
    ).toEqual(next.board)
  }
})
