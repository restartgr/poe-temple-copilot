import { useState } from 'react'
import type { Board } from '../../../shared/model'
import { normalizeCards } from '../../../shared/rooms'

export function CardsPanel({
  board,
  onChange,
}: {
  board: Board
  onChange: (patch: Partial<Board>) => void
}) {
  const [draft, setDraft] = useState(board.cards.join('\n'))
  return (
    <>
      <h2>本轮房间牌</h2>
      <textarea
        aria-label="本轮房间牌，每行一张"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value)
          onChange({ cards: normalizeCards(event.target.value.split(/\r?\n/)) })
        }}
        onBlur={() => setDraft(board.cards.join('\n'))}
      />
      <label>
        徽章{' '}
        <input
          value={board.badges}
          onChange={(event) => onChange({ badges: event.target.value })}
        />
      </label>
    </>
  )
}
