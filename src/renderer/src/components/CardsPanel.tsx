import { useState } from 'react'
import type { Board } from '../../../shared/model'
import { medallionCatalog, roomCatalog } from '../../../shared/poe2db'
import {
  cardExits,
  displayName,
  pathCard,
  pathShapes,
  roomKind,
  sameCard,
  type Exit,
} from '../../../shared/rooms'
import { PathIcon } from './PathIcon'
import { RoomIcon } from './RoomIcon'

/** Room types that come as ordinary Room Cards (not conversions, fixed or restricted rooms). */
// Path has its own tab; the Foyer and Atziri's chamber are fixed parts of the board.
const cardRooms = roomCatalog.filter(
  ({ kind }) => !['path', 'entrance', "atziri's chamber"].includes(kind),
)

function shapeName(exits: readonly Exit[]): string {
  if (exits.length === 4) return '十字'
  if (exits.length === 3) return 'T 字'
  const straight =
    (exits.includes('↗') && exits.includes('↙')) ||
    (exits.includes('↘') && exits.includes('↖'))
  return straight ? '直线' : '拐角'
}

export function CardsPanel({
  board,
  plan,
  onChange,
  onCommitCards,
}: {
  board: Board
  /** Planned placements, in order. Shown on the matching cards. */
  plan?: readonly { card: string; cell: string }[]
  onChange: (patch: Partial<Board>) => void
  onCommitCards: () => void
}) {
  const [picker, setPicker] = useState<'path' | 'room'>()
  const [query, setQuery] = useState('')

  function setCards(cards: string[]) {
    onChange({ cards })
    onCommitCards()
  }

  // Match each planned step to one card in the hand.
  const hints = new Map<number, { cell: string; order: number }>()
  plan?.forEach(({ card, cell }, order) => {
    const index = board.cards.findIndex(
      (value, i) => !hints.has(i) && sameCard(value, card),
    )
    if (index >= 0) hints.set(index, { cell, order })
  })

  const rooms = cardRooms.filter(({ type, tiers }) =>
    [...type, ...tiers.flatMap(({ names }) => names)].some((name) =>
      name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  )

  return (
    <>
      <h2>
        本轮房间牌 <span className="hint">{board.cards.length} 张</span>
      </h2>
      <div className="hand">
        {board.cards.map((card, index) => {
          const hint = hints.get(index)
          const exits = cardExits(card)
          return (
            <div
              key={`${card}-${index}`}
              className={`card-chip${hint?.order === 0 ? ' first' : ''}`}
            >
              {roomKind(card) === 'path' && (
                <PathIcon exits={exits} size={30} />
              )}
              <span>
                {displayName(card)
                  .replace(/[↗↘↙↖]/g, '')
                  .trim()}
                <small className="card-hint">
                  {hint
                    ? `${hint.order === 0 ? '★ ' : ''}第 ${hint.order + 1} 步 → ${hint.cell}`
                    : plan
                      ? '不用摆'
                      : ''}
                </small>
              </span>
              <button
                aria-label={`移除 ${displayName(card)}`}
                onClick={() =>
                  setCards(board.cards.filter((_, i) => i !== index))
                }
              >
                ×
              </button>
            </div>
          )
        })}
        <button className="card-chip add" onClick={() => setPicker('path')}>
          + 添加
        </button>
      </div>
      {picker && (
        <div className="picker" role="dialog" aria-label="选择房间牌">
          <div className="tabs">
            <button
              aria-pressed={picker === 'path'}
              onClick={() => setPicker('path')}
            >
              路徑
            </button>
            <button
              aria-pressed={picker === 'room'}
              onClick={() => setPicker('room')}
            >
              房间
            </button>
            <button onClick={() => setPicker(undefined)}>完成</button>
          </div>
          {picker === 'path' ? (
            <>
              <p className="hint">
                照游戏里牌面的开口选。路徑不能旋转，方向与棋盘相同：↗
                朝阿茲里，↙ 朝門廳。
              </p>
              <div className="shapes">
                {pathShapes.map((exits) => (
                  <button
                    key={exits.join('')}
                    aria-label={`路徑 ${shapeName(exits)} ${exits.join('')}`}
                    onClick={() => setCards([...board.cards, pathCard(exits)])}
                  >
                    <PathIcon exits={exits} size={44} />
                    <small>
                      {shapeName(exits)} {exits.join('')}
                    </small>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <input
                aria-label="搜索房间"
                placeholder="搜索房名，中英文都可以"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <div className="shapes rooms">
                {rooms.map(({ kind, type }) => (
                  <button
                    key={kind}
                    aria-label={`添加 ${displayName(type[0])}`}
                    title={type[0]}
                    onClick={() => setCards([...board.cards, type[0]])}
                  >
                    <RoomIcon type={type[0]} size={44} />
                    <small>{displayName(type[0])}</small>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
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
