import type { Board } from '../../../shared/model'

function position(id: string) {
  const [row, col] = id.split(',').map(Number)
  return [300 + (col - row) * 27, 35 + (col + row) * 27]
}

type Props = {
  board: Board
  selected?: string
  highlighted?: ReadonlySet<string>
  onSelect?: (id: string) => void
}

export function BoardView({ board, selected, highlighted, onSelect }: Props) {
  return (
    <svg
      viewBox="0 0 600 650"
      aria-label="神庙地图"
      role={onSelect ? undefined : 'img'}
    >
      {Array.from({ length: board.size * board.size }, (_, index) => {
        const id = `${Math.floor(index / board.size)},${index % board.size}`
        const [x, y] = position(id)
        const room = board.rooms.find((item) => item.id === id)
        return (
          <g
            key={id}
            className={onSelect ? 'editable-cell' : undefined}
            role={onSelect ? 'button' : undefined}
            aria-label={`${id} ${room?.type ?? '空'}`}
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
            <rect
              x={x - 18}
              y={y - 18}
              width="36"
              height="36"
              transform={`rotate(45 ${x} ${y})`}
              fill={room ? '#615031' : '#252a30'}
              stroke={
                id === selected
                  ? '#e4ba67'
                  : highlighted?.has(id)
                    ? '#82cc78'
                    : '#59616c'
              }
              strokeWidth={id === selected ? 3 : 1}
            />
            <text x={x} y={y} textAnchor="middle">
              {room ? room.type.slice(0, 5) : id}
            </text>
            {room && (
              <text x={x} y={y + 12} textAnchor="middle">
                T{room.tier}
                {room.locked ? ' L' : ''}
              </text>
            )}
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
