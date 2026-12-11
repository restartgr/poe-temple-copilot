import { useState } from 'react'
import type { Board } from '../../../shared/model'
import { medallionCatalog } from '../../../shared/poe2db'
import {
  cleanCards,
  displayName,
  roomKind,
  uniqueCardTypes,
} from '../../../shared/rooms'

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
      {!!board.cards.length && (
        <fieldset className="skips">
          <legend>本轮不打算摆的牌（候选会忽略）</legend>
          {uniqueCardTypes(board.cards).map((card) => {
            const skipped = (board.skippedCards ?? []).some(
              (item) => roomKind(item) === roomKind(card),
            )
            return (
              <label key={roomKind(card)}>
                <input
                  type="checkbox"
                  checked={skipped}
                  onChange={() =>
                    onChange({
                      skippedCards: skipped
                        ? (board.skippedCards ?? []).filter(
                            (item) => roomKind(item) !== roomKind(card),
                          )
                        : [...(board.skippedCards ?? []), card],
                    })
                  }
                />
                跳过 {displayName(card)}
              </label>
            )
          })}
        </fieldset>
      )}
      <fieldset className="medallions">
        <legend>持有的聖徽（PoE2DB 名称）</legend>
        {medallionCatalog.map(({ names: [english, zhTW], effect }) => (
          <label key={english} title={`${english}：${effect}`}>
            <span>{zhTW}</span>
            <input
              type="number"
              min="0"
              max="99"
              step="1"
              value={board.medallions?.[english] ?? 0}
              onChange={(event) => {
                const count = Number(event.target.value)
                if (!Number.isInteger(count) || count < 0 || count > 99) return
                const rest = Object.fromEntries(
                  Object.entries(board.medallions ?? {}).filter(
                    ([name]) => name !== english,
                  ),
                )
                onChange({
                  medallions: count ? { ...rest, [english]: count } : rest,
                })
              }}
            />
          </label>
        ))}
      </fieldset>
      <label>
        聖徽备注{' '}
        <input
          value={board.badges}
          onChange={(event) => onChange({ badges: event.target.value })}
        />
      </label>
    </>
  )
}
