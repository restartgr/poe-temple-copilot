import { useState } from 'react'
import type { Board } from '../../../shared/model'
import {
  cardExits,
  catalogRoom,
  displayName,
  roomKind,
} from '../../../shared/rooms'
import { roomCatalog } from '../../../shared/poe2db'
import { tierAt } from '../../../advisor/engine'
import { infuserTier } from '../../../advisor/forge'
import { exitVectors } from './PathIcon'
import { gameIconUrl, roomColor } from './RoomIcon'

function position(id: string) {
  const [row, col] = id.split(',').map(Number)
  return [300 + (col - row) * 27, 35 + (col + row) * 27]
}

/** The tier the game shows, neighbours included. Paths and one-tier rooms have none. */
function shownTier(board: Board, id: string, type: string): number | undefined {
  const kind = catalogRoom(type)?.kind
  const tiers = roomCatalog.find((room) => room.kind === kind)?.tiers.length
  return tiers && tiers > 1 ? tierAt(board, id) : undefined
}

/** The tier as a digit on its own badge; Smithies that give an Infuser get a gold one. */
function TierBadge({ board, room }: { board: Board; room: Board['rooms'][0] }) {
  const [x, y] = position(room.id)
  const tier = shownTier(board, room.id, room.type)
  const pays = roomKind(room.type) === 'smithy' && (tier ?? 0) >= infuserTier
  const names = ['badge', `t${tier}`, pays && 'pays', room.upgraded && 'raised']
  return (
    <g pointerEvents="none">
      {tier !== undefined && (
        <g className={names.filter(Boolean).join(' ')}>
          <circle cx={x} cy={y + 13} r={pays ? 9.5 : 8} />
          <text x={x} y={y + (pays ? 18.5 : 17.5)} textAnchor="middle">
            {tier}
          </text>
        </g>
      )}
      {room.locked && (
        <text x={x + 10} y={y + 11} className="locked">
          保
        </text>
      )}
    </g>
  )
}

type Props = {
  board: Board
  selected?: string
  highlighted?: ReadonlySet<string>
  /** Step numbers of the turn plan, drawn on their cells. */
  marks?: ReadonlyMap<string, string>
  /** Cells whose room was recorded as lost this round. */
  lost?: ReadonlySet<string>
  onSelect?: (id: string) => void
  /** Right-click on a placed room. */
  onRemove?: (id: string) => void
}

export function BoardView({
  board,
  selected,
  highlighted,
  marks,
  lost,
  onSelect,
  onRemove,
}: Props) {
  // Icons load from PoE2DB at run time; offline or blocked, fall back to the drawn label.
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
  const icon = (type: string) => {
    const url = gameIconUrl(type)
    return url && !failed.has(url) ? url : undefined
  }
  // The queen is outside the grid. Neither the portrait nor the label occupies a cell.
  const [queenX, queenY] = position('-1,' + Math.floor(board.size / 2))
  const portrait = icon("Atziri's Chamber")
  return (
    <svg
      // Tall enough for the bottom cell of this grid size, so smaller grids leave no empty band.
      viewBox={`0 0 600 ${70 + 2 * (board.size - 1) * 27}`}
      aria-label="神廟地图，左下为入口方向，阿茲里的密室固定在右上"
      role={onSelect ? undefined : 'img'}
    >
      {Array.from({ length: board.size * board.size }, (_, index) => {
        const id = `${Math.floor(index / board.size)},${index % board.size}`
        const [x, y] = position(id)
        const room = board.rooms.find((item) => item.id === id)
        const reserved = board.reservedCells?.includes(id)
        const tier = room && shownTier(board, id, room.type)
        return (
          <g
            key={id}
            className={onSelect ? 'editable-cell' : undefined}
            role={onSelect ? 'button' : undefined}
            aria-label={`${id} ${tier ? `${tier} 階` : ''}${room ? displayName(room.type) : reserved ? '保留' : '空'}`}
            aria-pressed={onSelect ? id === selected : undefined}
            tabIndex={onSelect ? 0 : undefined}
            onClick={onSelect ? () => onSelect(id) : undefined}
            onContextMenu={
              onRemove && room
                ? (event) => {
                    event.preventDefault()
                    onRemove(id)
                  }
                : undefined
            }
            onKeyDown={
              onSelect
                ? (event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    onSelect(id)
                  }
                : undefined
            }
          >
            {room && (
              <title>{`${displayName(room.type)}${tier ? ` ${tier} 階` : ''}`}</title>
            )}
            <rect
              x={x - 18}
              y={y - 18}
              width="36"
              height="36"
              transform={`rotate(45 ${x} ${y})`}
              fill={
                room
                  ? (roomColor(room.type) ?? '#615031')
                  : reserved
                    ? '#403653'
                    : '#252a30'
              }
              stroke={
                id === selected
                  ? '#e4ba67'
                  : lost?.has(id)
                    ? '#d06a5c'
                    : highlighted?.has(id)
                      ? '#82cc78'
                      : '#59616c'
              }
              strokeWidth={id === selected ? 3 : 1}
            />
            {room &&
              cardExits(room.type)?.map((exit) => {
                const [dx, dy] = exitVectors[exit]
                return (
                  <line
                    key={exit}
                    className="exit"
                    x1={x + dx * 6}
                    y1={y + dy * 6}
                    x2={x + dx * 12.5}
                    y2={y + dy * 12.5}
                  />
                )
              })}
            {room && icon(room.type) && (
              <image
                href={icon(room.type)}
                onError={() =>
                  setFailed((old) => new Set([...old, icon(room.type)!]))
                }
                x={x - 13}
                y={y - 21}
                width="26"
                height="26"
                pointerEvents="none"
              />
            )}
            {!(room && icon(room.type)) && (
              <text
                x={x}
                y={y}
                textAnchor="middle"
                className={
                  room || reserved || lost?.has(id) ? undefined : 'coord'
                }
              >
                {room
                  ? displayName(room.type)
                      .replace(/[↗↘↙↖]/g, '')
                      .trim()
                      .slice(0, 4)
                  : lost?.has(id)
                    ? '塌了'
                    : reserved
                      ? '保留'
                      : id}
              </text>
            )}
            {marks?.has(id) && !room && (
              <>
                <circle cx={x} cy={y + 11} r="7" className="step-mark" />
                <text
                  x={x}
                  y={y + 14}
                  textAnchor="middle"
                  className="step-text"
                >
                  {marks.get(id)}
                </text>
              </>
            )}
          </g>
        )
      })}
      <g role="img" aria-label="阿茲里的密室" pointerEvents="none">
        {portrait && (
          <image
            href={portrait}
            x={queenX - 17}
            y={queenY - 17}
            width="34"
            height="34"
            onError={() => setFailed((old) => new Set([...old, portrait]))}
          />
        )}
        <text
          x={queenX + (portrait ? 21 : 0)}
          y={queenY + 4}
          textAnchor="start"
          className="landmark"
        >
          阿茲里的密室
        </text>
      </g>
      {board.edges.map(([a, b]) => {
        const [x, y] = position(a)
        const [targetX, targetY] = position(b)
        return (
          <line
            key={`${a}:${b}`}
            x1={x}
            y1={y}
            x2={targetX}
            y2={targetY}
            stroke="#9bdb8a"
            strokeWidth="3"
            opacity=".7"
            pointerEvents="none"
          />
        )
      })}
      {board.rooms.map((room) => (
        <TierBadge key={room.id} board={board} room={room} />
      ))}
    </svg>
  )
}
