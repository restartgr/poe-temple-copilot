import { useState } from 'react'
import { useUnsaved } from '../unsaved'
import type { Placement, Room, RoomRemoval } from '../../../shared/model'
import { roomCatalog } from '../../../shared/poe2db'
import {
  displayName,
  cardExits,
  pathCard,
  pathShapes,
  roomKind,
} from '../../../shared/rooms'
import { PathIcon } from './PathIcon'
import { RoomIcon } from './RoomIcon'

// Keep the full catalog for old saves and replay, but only offer editable rooms.
const excluded = new Set([
  "atziri's chamber",
  'entrance',
  'terraforming research',
])
const editableRooms = roomCatalog.filter((room) => !excluded.has(room.kind))

type Props = {
  selected: string
  room?: Room
  /** The room's tier with its neighbours counted. */
  roomTier?: number
  placement?: Placement
  onCancelPlacement: () => void
  linking: boolean
  canCollapse: boolean
  onRecord: (room: Room) => void
  onToggleLock: () => void
  onToggleRaised: () => void
  onToggleLink: () => void
  onRemove: (kind: RoomRemoval['kind'], becamePath?: boolean) => void
}

export function RoomEditor({
  selected,
  room,
  roomTier,
  placement,
  onCancelPlacement,
  linking,
  canCollapse,
  onRecord,
  onToggleLock,
  onToggleRaised,
  onToggleLink,
  onRemove,
}: Props) {
  const [type, setType] = useState(placement?.card ?? room?.type ?? 'Path')
  // The tier the game shows, so a room can be corrected straight away.
  const shown = roomTier ?? room?.tier ?? 1
  const [tier, setTier] = useState(String(placement ? 1 : shown))
  const [changed, setChanged] = useState(false)
  useUnsaved(changed)
  const tierValue = Number(tier)
  const kind = roomKind(type)
  const entry = roomCatalog.find((candidate) => candidate.kind === kind)
  const exits = cardExits(type)
  // An empty cell outside a guide placement: one click on a room (or a Path shape) records it.
  const quickAdd = !room && !placement
  const add = (value: string, at: number) =>
    selected && onRecord({ id: selected, type: value, tier: at, locked: false })
  const valid =
    selected &&
    type.trim() &&
    Number.isInteger(tierValue) &&
    tierValue >= 1 &&
    tierValue <= 4
  return (
    <>
      <h2>房间编辑 {selected}</h2>
      <p className="hint">
        房间：
        {entry
          ? kind === 'path'
            ? '路徑'
            : entry.type[1]
          : `${type}（不在 PoE2DB 房间表）`}
        {room && !placement && (
          <span>
            （已记录：{displayName(room.type)} · {shown} 階）
          </span>
        )}
      </p>
      <div className="shapes rooms small" role="group" aria-label="房间">
        {editableRooms.map((candidate) => (
          <button
            key={candidate.kind}
            aria-label={candidate.kind === 'path' ? '路徑' : candidate.type[1]}
            title={candidate.type[0]}
            aria-pressed={candidate.kind === kind}
            onClick={() => {
              if (quickAdd && candidate.kind !== 'path') {
                add(candidate.type[0], candidate.tiers[0].tier)
                return
              }
              setChanged(true)
              setType(
                candidate.kind === 'path'
                  ? pathCard(exits ?? pathShapes[0])
                  : candidate.type[0],
              )
              if (room && candidate.kind === roomKind(room.type))
                setTier(String(shown))
              else if (!candidate.tiers.some((t) => t.tier === tierValue))
                setTier(String(candidate.tiers[0].tier))
            }}
          >
            {candidate.kind === 'path' ? (
              <PathIcon exits={['↗', '↙']} size={30} />
            ) : (
              <RoomIcon type={candidate.type[0]} size={30} />
            )}
          </button>
        ))}
      </div>
      {kind === 'path' && (
        <div className="shapes" role="group" aria-label="路徑开口">
          {pathShapes.map((shape) => (
            <button
              key={shape.join('')}
              aria-label={`开口 ${shape.join('')}`}
              aria-pressed={exits?.join('') === shape.join('')}
              onClick={() => {
                if (quickAdd) return add(pathCard(shape), 1)
                setChanged(true)
                setType(pathCard(shape))
              }}
            >
              <PathIcon exits={shape} size={34} />
            </button>
          ))}
        </div>
      )}
      {quickAdd && (
        <p className="hint">
          点房间图标直接添加；路徑直接点开口形状。按该房间的最低階记录，之后可在这里改階級。
        </p>
      )}
      {kind !== 'path' && !quickAdd && (
        <label>
          階級{' '}
          <select
            value={tier}
            onChange={(event) => {
              setChanged(true)
              setTier(event.target.value)
            }}
          >
            {[1, 2, 3, 4].map((value) => {
              const name = entry?.tiers.find((t) => t.tier === value)?.names[1]
              return (
                <option key={value} value={value}>
                  {value} 階{name ? ` · ${name}` : ''}
                </option>
              )
            })}
          </select>
        </label>
      )}
      <button
        hidden={quickAdd}
        disabled={!valid || !!(room && !placement && !changed)}
        onClick={() =>
          valid &&
          onRecord({
            id: selected,
            type: type.trim(),
            tier: tierValue,
            locked: room?.locked ?? false,
          })
        }
      >
        {placement
          ? placement.anchor === 'unlinked'
            ? '确认摆放皇家通道室'
            : `确认摆放并连接 ${placement.anchor === 'foyer' ? '入口' : placement.anchor}`
          : '记录房间'}
      </button>
      {placement && <button onClick={onCancelPlacement}>改为手动记录</button>}
      {room && (
        <>
          <div className="actions">
            <button onClick={onToggleLink} aria-pressed={linking}>
              {linking ? '取消编辑连接' : '编辑连接'}
            </button>
            <button onClick={onToggleLock} aria-pressed={room.locked}>
              瓦爾羅特聖徽保护
            </button>
            {roomKind(room.type) !== 'path' && (
              <button onClick={onToggleRaised} aria-pressed={!!room.upgraded}>
                用过克特帕托聖徽
              </button>
            )}
            <button className="danger" onClick={() => onRemove('manual')}>
              手动删除
            </button>
          </div>
          <p className="actions-label">开启神廟后记录不穩定</p>
          <div className="actions">
            <button
              className="danger"
              disabled={!canCollapse}
              onClick={() => onRemove('collapse')}
            >
              不穩定后消失
            </button>
            <button
              className="danger"
              disabled={!canCollapse || roomKind(room.type) === 'path'}
              onClick={() => onRemove('collapse', true)}
              title="0.5.0 起：不穩定的房间如果还连着别的房间，会变成路徑而不是消失"
            >
              不穩定后变成路徑
            </button>
          </div>
        </>
      )}
      {linking && <p role="status">请选择相邻房间以添加或移除连接。</p>}
    </>
  )
}
