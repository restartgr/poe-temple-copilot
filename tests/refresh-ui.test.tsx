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
  onRemove: noop,
}
it('defaults to Path on empty and filled cells without committing over existing rooms', () => {
  for (const room of [
    undefined,
    { id: '1,0', type: 'Smithy', tier: 2, locked: false },
  ]) {
    const html = renderToStaticMarkup(<RoomEditor {...props} room={room} />)
    expect(html).toContain('aria-label="路徑开口"')
    if (room) {
      expect(html).toContain('已记录：鑄造師')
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
