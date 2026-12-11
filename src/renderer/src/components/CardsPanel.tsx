import { useState } from 'react'
import type { Board } from '../../../shared/model'
import { cleanCards } from '../../../shared/rooms'

export function CardsPanel({
  board,
  onChange,
  onCommitCards,
}: {
  board: Board
  onChange: (patch: Partial<Board>) => void
  onCommitCards: () => void
}) {
  const cardsText = board.cards.join('\n')
  const [draft, setDraft] = useState(cardsText)
  const displayed =
    cleanCards(draft.split(/\r?\n/)).join('\n') === cardsText
      ? draft
      : cardsText
  return (
    <>
      <h2>本轮房间牌</h2>
      <textarea
        aria-label="本轮房间牌，每行一张"
        value={displayed}
        onChange={(event) => {
          setDraft(event.target.value)
          onChange({ cards: cleanCards(event.target.value.split(/\r?\n/)) })
        }}
        onBlur={() => {
          setDraft(board.cards.join('\n'))
          onCommitCards()
        }}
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
