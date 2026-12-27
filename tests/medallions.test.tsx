import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { CardsPanel } from '../src/renderer/src/components/CardsPanel'
import { NextStep } from '../src/renderer/src/components/NextStep'
import { gameIconUrl } from '../src/renderer/src/components/RoomIcon'
import { otherCells, spendMedallion } from '../src/advisor/medallions'
import { initial } from '../src/shared/model'
import {
  addedRooms,
  addedRoomSummary,
  heldMedallions,
  updateAddedRooms,
  uromoti,
} from '../src/shared/rooms'
import { parseSession } from '../src/shared/schema'
import { roomCatalog } from '../src/shared/poe2db'

it('uses the game tooltip and icon for each bonus room while keeping tier-one cards', () => {
  const kinds = ['spymaster', 'smithy', 'garrison', 'treasure vault']
  const b = { ...initial.board, ...updateAddedRooms(initial.board, kinds) }
  const board = parseSession({ ...initial, board: b }).board
  const html = renderToStaticMarkup(
    <CardsPanel board={board} onChange={() => {}} onCommitCards={() => {}} />,
  )
  expect(html).toContain('烏爾摩堤聖徽')
  expect(html).toContain('MedallionBonusRoom.webp')
  expect(html).toContain('MedallionLevelUpRoom.webp')
  for (const [i, [label, tier, icon]] of [
    ['情報師', '情報大師書房', 'IconViperSpymaster'],
    ['鑄造師', '青銅工坊', 'IconSmithy'],
    ['衛兵', '衛兵所', 'IconGarrison'],
    ['藏寶庫', '密封密庫', 'IconVault'],
  ].entries()) {
    expect(html).toContain('增加房間：' + label)
    expect(html).toContain(icon + '.webp')
    expect(gameIconUrl(kinds[i])).toContain(icon + '.webp')
    expect(
      roomCatalog.find((r) => r.kind === kinds[i])?.tiers[0].names[1],
    ).toBe(tier)
  }
  expect(board.cards).toEqual([])
})

it('preserves unassigned legacy counts and separates duplicates through save/load', () => {
  const old = {
    ...initial.board,
    medallions: {
      [uromoti]: 2,
      "Xopec's Medallion": 1,
      "Puhuarte's Medallion": 1,
    },
  }
  expect(addedRooms(old)).toEqual(['', ''])
  expect(heldMedallions(old)).toBe(3)
  const saved = parseSession({
    ...initial,
    board: {
      ...old,
      ...updateAddedRooms(old, ['garrison', 'smithy', 'garrison']),
    },
  }).board
  expect(addedRoomSummary(saved)).toBe('衛兵 ×2、鑄造師 ×1')
  expect(saved.medallions?.[uromoti]).toBe(3)
  expect(updateAddedRooms(saved, []).medallions).toEqual({
    "Xopec's Medallion": 1,
    "Puhuarte's Medallion": 1,
  })
  expect(() =>
    parseSession({ ...initial, board: { ...old, uromotiRooms: ['invalid'] } }),
  ).toThrow()
})

it('offers Juatalotli as a held medallion that counts toward the cap', () => {
  const juatalotli = "Juatalotli's Medallion"
  const empty = renderToStaticMarkup(
    <CardsPanel
      board={initial.board}
      onChange={() => {}}
      onCommitCards={() => {}}
    />,
  )
  expect(empty).toContain('瓦爾羅特聖徽 加一')
  expect(empty).not.toContain('瓦爾羅特聖徽（旧版）')
  const board = { ...initial.board, medallions: { [juatalotli]: 1 } }
  expect(heldMedallions(board)).toBe(1)
  expect(parseSession({ ...initial, board }).board.medallions).toEqual({
    [juatalotli]: 1,
  })
})

it('records the room the medallion was really used on', () => {
  const name = "Quipolatl's Medallion"
  const room = (id: string, type: string) => ({
    id,
    type,
    tier: 1,
    locked: false,
  })
  const board = {
    ...initial.board,
    rooms: [
      room('8,4', 'Path ↗↘↙↖'),
      room('8,3', 'Armoury'),
      room('8,2', 'Smithy'),
    ],
    medallions: { [name]: 1 },
  }
  const note = { name, text: '', use: { cell: '8,2' } }
  expect(otherCells(board, note)).toEqual(['8,3', '8,2'])
  expect(otherCells(board, { ...note, name: uromoti })).toEqual([])
  const after = spendMedallion(board, { ...note, use: { cell: '8,3' } })
  expect(after.rooms?.map(({ upgraded }) => !!upgraded)).toEqual([
    false,
    true,
    false,
  ])
  const html = renderToStaticMarkup(
    <NextStep
      step={{
        stage: '摆放 聖徽',
        title: '使用克特帕托聖徽',
        choice: {
          label: '实际用在',
          value: '8,2',
          options: [
            { value: '8,3', label: '8,3 軍械庫' },
            { value: '8,2', label: '8,2 鑄造師（推荐）' },
          ],
          change: () => {},
        },
      }}
    />,
  )
  expect(html).toContain('实际用在')
  expect(html).toContain('<option value="8,2" selected="">')
})
