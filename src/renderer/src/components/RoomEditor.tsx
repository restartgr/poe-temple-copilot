import { useState } from 'react'
import type { Placement, Room, RoomRemoval } from '../../../shared/model'
import { roomCatalog } from '../../../shared/poe2db'
import {
  cardExits,
  pathCard,
  pathShapes,
  roomKind,
} from '../../../shared/rooms'
import { PathIcon } from './PathIcon'
import { RoomIcon } from './RoomIcon'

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
  onRemove: (kind: RoomRemoval['kind'], becamePath?: boolean) => void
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
  const kind = roomKind(type)
  const entry = roomCatalog.find((candidate) => candidate.kind === kind)
  const exits = cardExits(type)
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
      </p>
      <div className="shapes rooms small" role="group" aria-label="房间">
        {roomCatalog.map((candidate) => (
          <button
            key={candidate.kind}
            aria-label={candidate.kind === 'path' ? '路徑' : candidate.type[1]}
            title={candidate.type[0]}
            aria-pressed={candidate.kind === kind}
            onClick={() => {
              setType(
                candidate.kind === 'path'
                  ? pathCard(exits ?? pathShapes[0])
                  : candidate.type[0],
              )
              if (!candidate.tiers.some((t) => t.tier === tierValue))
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
              onClick={() => setType(pathCard(shape))}
            >
              <PathIcon exits={shape} size={34} />
            </button>
          ))}
        </div>
      )}
      {kind !== 'path' && (
        <label>
          階級{' '}
          <select
            value={tier}
            onChange={(event) => setTier(event.target.value)}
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
      <button
        disabled={!room || !canCollapse || roomKind(room.type) === 'path'}
        onClick={() => onRemove('collapse', true)}
        title="0.5.0 起：不穩定的房间如果还连着别的房间，会变成路徑而不是消失"
      >
        不穩定后变成路徑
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
