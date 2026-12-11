import { useState } from 'react'
import type { Placement, Room, RoomRemoval } from '../../../shared/model'
import { catalogRoom, roomSuggestions } from '../../../shared/rooms'

type Props = {
  selected: string
  room?: Room
  placement?: Placement
  onCancelPlacement: () => void
  linking: boolean
  canCollapse: boolean
  onRecord: (room: Room) => void
  onToggleLock: () => void
  onToggleLink: () => void
  onRemove: (kind: RoomRemoval['kind']) => void
}

export function RoomEditor({
  selected,
  room,
  placement,
  onCancelPlacement,
  linking,
  canCollapse,
  onRecord,
  onToggleLock,
  onToggleLink,
  onRemove,
}: Props) {
  const [type, setType] = useState(placement?.card ?? room?.type ?? 'Smithy')
  const [tier, setTier] = useState(String(room?.tier ?? 1))
  const tierValue = Number(tier)
  const known = catalogRoom(type)
  const valid =
    selected &&
    type.trim() &&
    Number.isInteger(tierValue) &&
    tierValue >= 1 &&
    tierValue <= 4
  return (
    <>
      <h2>房间编辑 {selected}</h2>
      <label>
        房间类型{' '}
        <input
          value={type}
          onChange={(event) => setType(event.target.value)}
          list="room-types"
        />
      </label>
      {type.trim() &&
        (known ? (
          known.tier !== undefined &&
          known.tier !== tierValue && (
            <p className="warn" role="status">
              PoE2DB 房间表中这是第 {known.tier} 階的名称。
            </p>
          )
        ) : (
          <p className="warn" role="status">
            不在 PoE2DB 房间表中。攻略候选不会把它当作已知房型。
          </p>
        ))}
      <datalist id="room-types">
        {roomSuggestions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <label>
        階級{' '}
        <input
          type="number"
          min="1"
          max="4"
          step="1"
          value={tier}
          onChange={(event) => setTier(event.target.value)}
        />
      </label>
      <button
        disabled={!valid}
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
            : `确认摆放并连接 ${placement.anchor === 'foyer' ? '門廳' : placement.anchor}`
          : '记录房间'}
      </button>
      {placement && <button onClick={onCancelPlacement}>改为手动记录</button>}
      <button disabled={!room} onClick={() => onRemove('manual')}>
        手动删除
      </button>
      <button
        disabled={!room || !canCollapse}
        onClick={() => onRemove('collapse')}
      >
        记录房间不穩定
      </button>
      <button disabled={!room} onClick={onToggleLock}>
        标记瓦爾羅特聖徽保护
      </button>
      <button disabled={!room} onClick={onToggleLink}>
        {linking ? '取消编辑连接' : '编辑连接'}
      </button>
      {linking && <p role="status">请选择相邻房间以添加或移除连接。</p>}
    </>
  )
}
