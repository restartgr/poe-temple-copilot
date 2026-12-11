import type { Board } from '../../../shared/model'
import { cardExits, displayName } from '../../../shared/rooms'
import { exitVectors } from './PathIcon'
import { gameIconUrl, roomColor } from './RoomIcon'

function position(id: string) {
  const [row, col] = id.split(',').map(Number)
  return [300 + (col - row) * 27, 35 + (col + row) * 27]
}

type Props = {
  board: Board
  selected?: string
  highlighted?: ReadonlySet<string>
  /** Step numbers of the turn plan, drawn on their cells. */
  marks?: ReadonlyMap<string, string>
  onSelect?: (id: string) => void
}

export function BoardView({
  board,
  selected,
  highlighted,
  marks,
  onSelect,
}: Props) {
  return (
    <svg
      viewBox="0 0 600 650"
      aria-label="神廟地图，門廳在左下，阿茲里的密室在对面右上"
      role={onSelect ? undefined : 'img'}
    >
      {Array.from({ length: board.size * board.size }, (_, index) => {
        const id = `${Math.floor(index / board.size)},${index % board.size}`
        const [x, y] = position(id)
        const room = board.rooms.find((item) => item.id === id)
        const reserved = board.reservedCells?.includes(id)
        return (
          <g
            key={id}
            className={onSelect ? 'editable-cell' : undefined}
            role={onSelect ? 'button' : undefined}
            aria-label={`${id} ${room ? displayName(room.type) : reserved ? '保留' : '空'}`}
            aria-pressed={onSelect ? id === selected : undefined}
            tabIndex={onSelect ? 0 : undefined}
            onClick={onSelect ? () => onSelect(id) : undefined}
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
            {room && <title>{displayName(room.type)}</title>}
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
            {room && gameIconUrl(room.type) && (
              <image
                href={gameIconUrl(room.type)}
                x={x - 13}
                y={y - 21}
                width="26"
                height="26"
                pointerEvents="none"
              />
            )}
            {!(room && gameIconUrl(room.type)) && (
              <text x={x} y={y} textAnchor="middle">
                {room
                  ? displayName(room.type)
                      .replace(/[↗↘↙↖]/g, '')
                      .trim()
                      .slice(0, 4)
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
            {room && (
              <text
                x={x}
                y={gameIconUrl(room.type) ? y + 16 : y + 12}
                textAnchor="middle"
                className="tier"
              >
                T{room.tier}
                {room.locked ? ' 保' : ''}
              </text>
            )}
          </g>
        )
      })}
      {[
        { label: '門廳 · 左下', row: board.size, color: '#e4ba67' },
        { label: '阿茲里的密室 · 对面', row: -1, color: '#d89bcb' },
      ].map(({ label, row, color }) => {
        const [x, y] = position(`${row},${(board.size - 1) / 2}`)
        return (
          <g key={label} role="img" aria-label={label}>
            <circle cx={x} cy={y} r="9" fill={color} />
            <text
              x={x + (row < 0 ? 15 : -15)}
              y={y + 4}
              textAnchor={row < 0 ? 'start' : 'end'}
              className="landmark"
            >
              {label}
            </text>
          </g>
        )
      })}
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
    </svg>
  )
}
