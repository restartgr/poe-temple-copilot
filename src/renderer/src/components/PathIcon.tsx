import { exitArrows, type Exit } from '../../../shared/rooms'

/** Screen direction of each exit on the diamond board. */
export const exitVectors: Record<Exit, [number, number]> = {
  '↗': [1, -1],
  '↘': [1, 1],
  '↙': [-1, 1],
  '↖': [-1, -1],
}

/** A Path tile in the board's diamond orientation, roads drawn toward its exits. */
export function PathIcon({
  exits,
  size = 40,
}: {
  exits?: readonly Exit[]
  size?: number
}) {
  return (
    <svg
      className="path-icon"
      width={size}
      height={size}
      viewBox="-20 -20 40 40"
      aria-hidden
    >
      <polygon points="0,-18 18,0 0,18 -18,0" className="tile" />
      {exitArrows
        .filter((exit) => exits?.includes(exit))
        .map((exit) => {
          const [x, y] = exitVectors[exit]
          return (
            <line
              key={exit}
              x1="0"
              y1="0"
              x2={x * 9}
              y2={y * 9}
              className="road"
            />
          )
        })}
      {exits ? (
        <circle r="3" className="road-hub" />
      ) : (
        <text y="4" textAnchor="middle" className="unknown">
          ?
        </text>
      )}
    </svg>
  )
}
