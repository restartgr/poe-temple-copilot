import { useState } from 'react'
import { useUnsaved } from '../unsaved'
import type { Board } from '../../../shared/model'
import { medallionCatalog, roomCatalog } from '../../../shared/poe2db'
import {
  addedRooms,
  updateAddedRooms,
  uromoti,
  legacyMedallions,
  heldMedallions,
  maxMedallions,
  cardExits,
  cardKinds,
  displayName,
  maxCards,
  pathCard,
  pathShapes,
  roomKind,
  sameCard,
  type Exit,
} from '../../../shared/rooms'
import { altarOf, isSacrificeCard } from '../../../advisor/sacrifice'
import { PathIcon } from './PathIcon'
import { RoomIcon } from './RoomIcon'

/** Room types that come as ordinary Room Cards (not conversions, fixed or restricted rooms). */
const cardRooms = cardKinds.flatMap(
  (kind) => roomCatalog.find((room) => room.kind === kind) ?? [],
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
  onSacrifice,
}: {
  board: Board
  /** Planned placements, in order. Shown on the matching cards. */
  plan?: readonly { card: string; cell: string; ruleId?: string }[]
  onChange: (patch: Partial<Board>) => void
  onCommitCards: () => void
  /** Use the Sacrifice Room card now instead of after the other cards. */
  onSacrifice?: () => void
}) {
  const [picker, setPicker] = useState<'path' | 'room'>()
  const [query, setQuery] = useState('')

  const [editing, setEditing] = useState<number>()
  useUnsaved((!!picker && !!query) || editing !== undefined)
  const held = heldMedallions(board)
  const extras = addedRooms(board)
  // The red Sacrifice Room card comes while a Sacrificial Chamber stands. It is one of the six
  // cards of a new hand, but right after the Chamber was placed it came on top of them (both seen
  // in game, 2026-12-28).
  const ordinary = (cards: string[]) =>
    cards.filter((card) => !isSacrificeCard(card)).length
  const count = board.cards.length
  const sacrificeOpen = !!altarOf(board) && !board.cards.some(isSacrificeCard)
  const full = count >= maxCards && !sacrificeOpen
  function setCards(cards: string[]) {
    if (ordinary(cards) > maxCards) return
    if (cards.length >= maxCards) setPicker(undefined)
    onChange({ cards })
    onCommitCards()
  }

  // Match each planned step to one card in the hand.
  const hints = new Map<number, { cell: string; order: number }>()
  plan?.forEach(({ card, cell, ruleId }, order) => {
    if (ruleId === 'snake-refresh-medallion') return
    const index = board.cards.findIndex(
      (value, i) => !hints.has(i) && sameCard(value, card),
    )
    if (index >= 0) hints.set(index, { cell, order })
  })

  const offered = sacrificeOpen
    ? [
        ...cardRooms,
        ...roomCatalog.filter(({ type }) => isSacrificeCard(type[0])),
      ]
    : cardRooms
  const rooms = offered.filter(({ type, tiers }) =>
    [...type, ...tiers.flatMap(({ names }) => names)].some((name) =>
      name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  )

  return (
    <>
      <h2>
        本轮房间牌{' '}
        <span className="hint">
          {count}/{maxCards} 张
        </span>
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
              {roomKind(card) === 'path' ? (
                <PathIcon exits={exits} size={30} />
              ) : (
                <RoomIcon type={card} size={30} />
              )}
              <span>
                {displayName(card)
                  .replace(/[↗↘↙↖]/g, '')
                  .trim()}
                <small className="card-hint">
                  {hint
                    ? `${hint.order === 0 ? '★ ' : ''}第 ${hint.order + 1} 步 → ${hint.cell}`
                    : isSacrificeCard(card)
                      ? '摆完牌后献一格'
                      : plan
                        ? ['monster-snake', 'road-snake'].includes(
                            board.strategy,
                          )
                          ? '暂未用'
                          : '不用摆'
                        : ''}
                </small>
              </span>
              {onSacrifice && isSacrificeCard(card) && (
                <button onClick={onSacrifice}>现在献</button>
              )}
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
        {!full && (
          <button className="card-chip add" onClick={() => setPicker('path')}>
            + 添加
          </button>
        )}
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
              <p className="hint">
                牌面写的是 1
                階名称，上面一行就是牌面的字。密庫、皇家通道室等限制房不是普通牌，摆出后在房间编辑里记录。
              </p>
              <input
                aria-label="搜索房间"
                placeholder="搜索房名，中英文都可以"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <div className="shapes rooms">
                {rooms.map(({ kind, type, tiers }) => (
                  <button
                    key={kind}
                    aria-label={`添加 ${displayName(type[0])}`}
                    title={type[0]}
                    onClick={() => setCards([...board.cards, type[0]])}
                  >
                    <RoomIcon type={type[0]} size={44} />
                    <small>{tiers[0].names[1]}</small>
                    <small className="hint">{type[1]}</small>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      <h3 className="subhead">
        持有的聖徽（{held}/{maxMedallions}）
      </h3>
      <div className="medallions">
        {medallionCatalog.map(({ names: [english, zhTW], effect, icon }) => {
          const count = board.medallions?.[english] ?? 0
          const legacy = legacyMedallions.has(english)
          if (legacy && !count) return null
          const image = (
            <img
              width={30}
              height={30}
              alt=""
              src={
                'https://cdn.poe2db.tw/image/Art/2DArt/UIImages/InGame/Incursion2/' +
                icon +
                '.webp'
              }
              onError={(e) => {
                e.currentTarget.hidden = true
              }}
            />
          )
          if (english === uromoti) {
            function save(rooms: string[]) {
              onChange(updateAddedRooms(board, rooms))
              setEditing(undefined)
            }
            return (
              <div key={english} className="room-medallions">
                <div className={'medallion' + (count ? ' owned' : '')}>
                  {image}
                  <span>{zhTW} · 增加房間</span>
                  <output>{count}</output>
                  <button
                    aria-label="添加一枚烏爾摩堤聖徽"
                    disabled={held >= maxMedallions}
                    onClick={() => {
                      save([...extras, ''])
                      setEditing(extras.length)
                    }}
                  >
                    +
                  </button>
                </div>
                {extras.map((kind, i) => (
                  <div key={i}>
                    <div className="medallion owned">
                      <button
                        className="bonus-room"
                        aria-expanded={editing === i}
                        onClick={() =>
                          setEditing(editing === i ? undefined : i)
                        }
                      >
                        {kind && <RoomIcon type={kind} size={32} />}
                        增加房間：{kind ? displayName(kind) : '房型未知'} ▾
                      </button>
                      <button
                        aria-label={'移除第' + (i + 1) + '枚' + zhTW}
                        onClick={() => save(extras.filter((_, j) => j !== i))}
                      >
                        −
                      </button>
                    </div>
                    {editing === i && (
                      <div
                        className="bonus-options"
                        role="group"
                        aria-label="选择聖徽房型"
                      >
                        {['', ...cardKinds].map((k) => (
                          <button
                            key={k}
                            aria-pressed={k === kind}
                            onClick={() =>
                              save(extras.map((v, j) => (i === j ? k : v)))
                            }
                          >
                            {k && <RoomIcon type={k} size={32} />}
                            {k ? displayName(k) : '房型未知'}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          }
          const set = (next: number) => {
            if (next < 0 || next > 99) return
            const rest = Object.fromEntries(
              Object.entries(board.medallions ?? {}).filter(
                ([name]) => name !== english,
              ),
            )
            onChange({ medallions: next ? { ...rest, [english]: next } : rest })
          }
          return (
            <div
              key={english}
              className={`medallion${count ? ' owned' : ''}`}
              title={`${english}：${effect}`}
            >
              {image}
              <span>
                {zhTW}
                {legacy ? '（旧版）' : ''}
              </span>
              <button
                aria-label={`${zhTW} 减一`}
                disabled={!count}
                onClick={() => set(count - 1)}
              >
                −
              </button>
              <output aria-label={`${zhTW} 数量`}>{count}</output>
              <button
                aria-label={`${zhTW} 加一`}
                disabled={legacy || held >= maxMedallions}
                onClick={() => set(count + 1)}
              >
                +
              </button>
            </div>
          )
        })}
      </div>
      <label>
        <input
          type="checkbox"
          checked={board.tierFour !== false}
          onChange={(event) => onChange({ tierFour: event.target.checked })}
        />{' '}
        已点出能升 4 階的神廟天赋
      </label>
      <label className="field">
        聖徽备注
        <input
          placeholder="其他说明，可留空"
          value={board.badges}
          onChange={(event) => onChange({ badges: event.target.value })}
        />
      </label>
    </>
  )
}
