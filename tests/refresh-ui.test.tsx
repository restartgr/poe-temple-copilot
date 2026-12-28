import { BoardView } from '../src/renderer/src/components/BoardView'
import { initial } from '../src/shared/model'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { RoomEditor } from '../src/renderer/src/components/RoomEditor'
import { AdvicePanel } from '../src/renderer/src/components/AdvicePanel'
const noop = () => {}
const props = {
  selected: '1,0',
  linking: false,
  canCollapse: false,
  onRecord: noop,
  onCancelPlacement: noop,
  onToggleLink: noop,
  onToggleLock: noop,
  onToggleRaised: noop,
  onRemove: noop,
}
it('opens an empty cell on Path and a filled one on its room and tier, without committing', () => {
  for (const room of [
    undefined,
    { id: '1,0', type: 'Smithy', tier: 2, locked: false },
  ]) {
    const html = renderToStaticMarkup(<RoomEditor {...props} room={room} />)
    if (!room) expect(html).toContain('aria-label="路徑开口"')
    else {
      expect(html).toContain('已记录：鑄造師 · 2 階')
      expect(html).toMatch(/<option value="2" selected="">/)
      expect(html).toMatch(/disabled="">记录房间/)
    }
  }
  const planned = renderToStaticMarkup(
    <RoomEditor
      {...props}
      placement={{ card: 'Commander', cell: '1,0', anchor: '1,1' }}
    />,
  )
  expect(planned).not.toContain('aria-label="路徑开口"')
})
it('does not claim low value when the snake planner has stopped', () => {
  const html = renderToStaticMarkup(
    <AdvicePanel
      canPlace
      gameVersion="1.0"
      hasPuhuarte
      recommendations={[]}
      candidates={[]}
      onSnakeStage={noop}
      onPick={noop}
      snakeStatus={['已接通']}
      handPlan={{ steps: [], kept: ['Commander'], gain: 0 }}
    />,
  )
  expect(html).toContain('已接通')
  expect(html).not.toContain('不能让神廟价值增加')
  expect(html).not.toContain('本轮可以不摆')
})

it('fixes the queen outside the board and omits non-placeable rooms from the picker', () => {
  const editor = renderToStaticMarkup(<RoomEditor {...props} />)
  for (const key of [
    'IconAtziri',
    '門廳',
    '改造研究所',
    'Terraforming Research',
  ])
    expect(editor).not.toContain(key)
  expect(editor).toContain('IconArchitect')
  for (const size of [5, 9, 11]) {
    const map = renderToStaticMarkup(
      <BoardView board={{ ...initial.board, size }} />,
    )
    expect(map.match(/<image [^>]*IconAtziri\.webp/g)).toHaveLength(1)
    expect(map).toContain('aria-label="阿茲里的密室"')
    expect(map).not.toContain('門廳')
    expect(map).not.toContain('· 对面')
  }
})

it('shows a road removal alongside the round step', async () => {
  const { NextStep } = await import('../src/renderer/src/components/NextStep')
  const html = renderToStaticMarkup(
    <NextStep
      step={{
        stage: '铺双链 第 1 步 / 共 2 步',
        title: '把「魔像工坊」摆到 8,3',
        action: { label: '我已在游戏里摆好', run: () => {} },
        also: {
          text: '等中路 0,4 从女王端被删掉',
          action: { label: '0,4 已在游戏中消失', run: () => {} },
        },
      }}
    />,
  )
  expect(html).toContain('我已在游戏里摆好')
  expect(html).toContain('同时：等中路 0,4 从女王端被删掉')
  expect(html).toContain('0,4 已在游戏中消失')
})

it('records reward cells by hand instead of from a screenshot', async () => {
  const { RewardPanel } =
    await import('../src/renderer/src/components/RewardPanel')
  const { loadPlaybooks } = await import('../src/main/storage')
  const snake = (await loadPlaybooks('strategies')).packs.find(
    (p) => p.id === 'monster-snake',
  )!
  const html = renderToStaticMarkup(
    <RewardPanel board={initial.board} pack={snake} save={() => {}} />,
  )
  expect(html).toContain('aria-label="绿格坐标"')
  expect(html).not.toContain('<canvas')
  expect(html).not.toContain('截图')
})

it('shows the tier with its neighbours on the board, as the game does', () => {
  const at = (id: string, type: string, tier = 1) => ({
    id,
    type,
    tier,
    locked: false,
  })
  const html = renderToStaticMarkup(
    <BoardView
      board={{
        ...initial.board,
        rooms: [
          at('8,4', 'Path ↗↘↙↖'),
          at('8,3', 'Garrison'),
          at('8,2', 'Armoury'),
        ],
      }}
    />,
  )
  expect(html).toContain('8,3 2 階衛兵')
  expect(html).toContain('8,2 1 階軍械庫')
  expect(html.match(/class="tier/g)).toHaveLength(2)
  expect(html).not.toContain('T1')
})

it('marks Smithies that give an Infuser and rooms raised by a medallion', () => {
  const smithy = (id: string, upgraded: boolean) => ({
    id,
    type: 'Smithy',
    tier: 1,
    locked: false,
    upgraded,
  })
  const html = renderToStaticMarkup(
    <BoardView
      board={{
        ...initial.board,
        rooms: [
          { id: '8,4', type: 'Path ↗↘↙↖', tier: 1, locked: false },
          smithy('8,3', true),
          { id: '8,2', type: 'Golem Works', tier: 1, locked: false },
          smithy('1,1', true),
        ],
      }}
    />,
  )
  expect(html).toContain('class="tier t3 pays raised"')
  expect(html).toContain('class="tier t2 raised"')
})

it('draws a ghost of each planned room and the exits of each planned Path', () => {
  const html = renderToStaticMarkup(
    <BoardView
      board={{
        ...initial.board,
        rooms: [{ id: '8,4', type: 'Path ↗↘↙↖', tier: 1, locked: false }],
      }}
      marks={
        new Map([
          ['8,3', '1'],
          ['7,4', '2'],
        ])
      }
      ghosts={
        new Map([
          ['8,3', 'Smithy'],
          ['7,4', 'Path ↗↙'],
        ])
      }
      current="8,3"
    />,
  )
  expect(html).toContain('aria-label="8,3 第 1 步放鑄造師"')
  expect(html).toContain('class="cell ghost now"')
  expect(html.match(/IconSmithy/g)).toHaveLength(1)
  // Four exits on the placed Path and two on the planned one.
  expect(html.match(/class="exit"/g)).toHaveLength(6)
  expect(html.match(/class="tier/g)).toBeNull()
})
