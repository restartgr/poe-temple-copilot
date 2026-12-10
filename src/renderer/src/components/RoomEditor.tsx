import { useState } from 'react'
import type { Room, RoomRemoval } from '../../../shared/model'
import { roomSuggestions } from '../../../shared/rooms'

type Props = {
  selected: string
  room?: Room
  suggestedType?: string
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
  suggestedType,
  linking,
  canCollapse,
  onRecord,
  onToggleLock,
  onToggleLink,
  onRemove,
}: Props) {
  const [type, setType] = useState(suggestedType ?? room?.type ?? 'Smithy')
  const [tier, setTier] = useState(String(room?.tier ?? 1))
  const tierValue = Number(tier)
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
      <datalist id="room-types">
        {roomSuggestions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <label>
        等级{' '}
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
        记录房间
      </button>
      <button disabled={!room} onClick={() => onRemove('manual')}>
        手动删除
      </button>
      <button
        disabled={!room || !canCollapse}
        onClick={() => onRemove('collapse')}
      >
        记录房间坍塌
      </button>
      <button disabled={!room} onClick={onToggleLock}>
        切换锁房
      </button>
      <button disabled={!room} onClick={onToggleLink}>
        {linking ? '取消编辑连接' : '编辑连接'}
      </button>
      {linking && <p role="status">请选择相邻房间以添加或移除连接。</p>}
    </>
  )
}
