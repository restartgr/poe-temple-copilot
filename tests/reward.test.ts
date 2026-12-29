import { it, expect } from 'vitest'
import { parseRewardCells, shouldSkipReward } from '../src/advisor/reward'
import { initial } from '../src/shared/model'
import { roomKind } from '../src/shared/rooms'
import { sessionReducer } from '../src/renderer/src/session'
import { parseSession } from '../src/shared/schema'
it('reads typed reward cells and reports what it cannot place', () => {
  expect(parseRewardCells(' 3,4  5,6、3,4；8，0 ', 9)).toEqual({
    cells: ['3,4', '5,6', '8,0'],
    bad: [],
  })
  expect(parseRewardCells('3,4 9,0 a,b 1,2,3 03,4', 9)).toEqual({
    cells: ['3,4'],
    bad: ['9,0', 'a,b', '1,2,3', '03,4'],
  })
  expect(parseRewardCells('', 9)).toEqual({ cells: [], bad: [] })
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
it('says to skip the reward only when every free green cell is in use', () => {
  expect(shouldSkipReward([{ warning: '保留格' }])).toBe(true)
  expect(shouldSkipReward([{ warning: '保留格' }, { warning: '' }])).toBe(false)
  expect(shouldSkipReward([])).toBe(false)
})
