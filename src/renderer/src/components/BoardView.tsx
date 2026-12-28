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
import { gameIconUrl, roomColor, roomGlyph } from './RoomIcon'

const step = 27
function position(id: string) {
  const [row, col] = id.split(',').map(Number)
  return [300 + (col - row) * step, 35 + (col + row) * step]
}

const numerals = ['I', 'II', 'III', 'IV']
const classes = (...names: unknown[]) => names.filter(Boolean).join(' ')
/** Paths and unknown rooms get a plain stone colour. */
const color = (type: string) => roomColor(type) ?? '#8a7a58'

/** The tier the game shows, neighbours included. Paths and one-tier rooms have none. */
function shownTier(board: Board, id: string, type: string): number | undefined {
  const kind = catalogRoom(type)?.kind
  const tiers = roomCatalog.find((room) => room.kind === kind)?.tiers.length
  return tiers && tiers > 1 ? tierAt(board, id) : undefined
}

function Diamond({
  x,
  y,
  ...rest
}: { x: number; y: number } & Omit<React.SVGProps<SVGRectElement>, 'x' | 'y'>) {
  return (
    <rect
      x={x - 15}
      y={y - 15}
      width="30"
      height="30"
      rx="2"
      transform={`rotate(45 ${x} ${y})`}
      {...rest}
    />
  )
}

/** A short link with round ends over the gap between two cells, clear of both icons. */
function Link({ from, to }: { from: string; to: string }) {
  const [x, y] = position(from)
  const [targetX, targetY] = position(to)
  const at = (share: number) => [
    x + (targetX - x) * share,
    y + (targetY - y) * share,
  ]
  const [[ax, ay], [bx, by]] = [at(0.37), at(0.63)]
  return (
    <g className="link" pointerEvents="none">
      <line x1={ax} y1={ay} x2={bx} y2={by} />
      <circle cx={ax} cy={ay} r="1.9" />
      <circle cx={bx} cy={by} r="1.9" />
    </g>
  )
}

type Props = {
  board: Board
  selected?: string
  highlighted?: ReadonlySet<string>
  /** Numbers on empty cells: the steps of the turn plan, or the choices of a reward. */
  marks?: ReadonlyMap<string, string>
  /** What each marked cell will hold, drawn faintly so the board can be copied from. */
  ghosts?: ReadonlyMap<string, string>
  /** The cell to fill now. The other marks then step back. */
  current?: string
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
  ghosts,
  current,
  lost,
  onSelect,
  onRemove,
}: Props) {
  // Icons load from PoE2DB at run time; offline or blocked, fall back to one drawn character.
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
  const icon = (type: string) => {
    const url = gameIconUrl(type)
    return url && !failed.has(url) ? url : undefined
  }
  const fail = (url: string) => () => setFailed((old) => new Set([...old, url]))
  // The queen is outside the grid and occupies no cell.
  const [queenX, queenY] = position('-1,' + Math.floor(board.size / 2))
  const portrait = icon("Atziri's Chamber")
  const half = Math.max((board.size - 1) * step + 28, queenX - 300 + 28)
  return (
    <svg
      viewBox={`${300 - half} 7 ${2 * half} ${56 + 2 * (board.size - 1) * step}`}
      aria-label="神廟地图，左下为入口方向，阿茲里的密室固定在右上"
      role={onSelect ? undefined : 'img'}
    >
      {Array.from({ length: board.size * board.size }, (_, index) => {
        const id = `${Math.floor(index / board.size)},${index % board.size}`
        const [x, y] = position(id)
        const room = board.rooms.find((item) => item.id === id)
        const ghost = room ? undefined : ghosts?.get(id)
        const type = room?.type ?? ghost
        const exits = type ? cardExits(type) : undefined
        const reserved = !room && board.reservedCells?.includes(id)
        const tier = room && shownTier(board, id, room.type)
        const pays =
          room && roomKind(room.type) === 'smithy' && (tier ?? 0) >= infuserTier
        const url = type && icon(type)
        const mark = room ? undefined : marks?.get(id)
        const gone = !room && lost?.has(id)
        return (
          <g
            key={id}
            className={onSelect ? 'editable-cell' : undefined}
            role={onSelect ? 'button' : undefined}
            aria-label={`${id} ${tier ? `${tier} 階` : ''}${room ? displayName(room.type) : ghost ? `第 ${marks?.get(id)} 步放${displayName(ghost)}` : reserved ? '保留' : '空'}`}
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
            {(type || reserved) && (
              <title>
                {[
                  `${id} ${type ? displayName(type) : '保留的空格'}`,
                  ghost && `第 ${marks?.get(id)} 步要放`,
                  tier && `${tier} 階`,
                  room?.upgraded && '用过聖徽',
                  room?.locked && '受保护',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </title>
            )}
            <Diamond
              x={x}
              y={y}
              className={classes(
                'cell',
                room ? 'room' : ghost ? 'ghost' : 'empty',
                pays && 'pays',
                reserved && 'reserved',
                highlighted?.has(id) && 'open',
                !room && id === current && 'now',
                lost?.has(id) && 'lost',
                id === selected && 'selected',
              )}
              fill={type && color(type)}
              stroke={type && color(type)}
            />
            <g
              className={classes(
                ghost && 'ghost-art',
                ghost && id === current && 'now',
              )}
            >
              {exits?.map((exit) => {
                const [dx, dy] = exitVectors[exit]
                return (
                  <line
                    key={exit}
                    className="exit"
                    x1={x}
                    y1={y}
                    x2={x + dx * 10.5}
                    y2={y + dy * 10.5}
                  />
                )
              })}
              {url && (
                <image
                  href={url}
                  onError={fail(url)}
                  x={x - (tier || ghost ? 17.5 : 14)}
                  y={y - 14}
                  width="28"
                  height="28"
                  pointerEvents="none"
                />
              )}
              {type && !url && !exits && (
                <text
                  x={x - (tier || ghost ? 3 : 0)}
                  y={y + 5}
                  textAnchor="middle"
                  className="glyph"
                >
                  {roomGlyph(type) ?? displayName(type).slice(0, 1)}
                </text>
              )}
            </g>
            {tier && (
              <text
                x={x + 13}
                y={y + 4}
                textAnchor="middle"
                className={classes(
                  'tier',
                  `t${tier}`,
                  pays && 'pays',
                  room?.upgraded && 'raised',
                )}
              >
                {numerals[tier - 1]}
              </text>
            )}
            {mark && (
              <text
                x={ghost ? x + 13.5 : x}
                y={ghost ? y + 4 : y + 5}
                textAnchor="middle"
                className={classes(
                  'mark',
                  ghost && 'small',
                  current && id !== current && 'later',
                )}
              >
                {mark}
              </text>
            )}
            {!room && !mark && (
              <text
                x={x}
                y={y + 3}
                textAnchor="middle"
                className={gone ? 'gone' : 'coord'}
              >
                {gone ? '塌了' : id}
              </text>
            )}
          </g>
        )
      })}
      {board.edges.map(([a, b]) => (
        <Link key={`${a}:${b}`} from={a} to={b} />
      ))}
      <g role="img" aria-label="阿茲里的密室">
        <title>阿茲里的密室</title>
        <Diamond x={queenX} y={queenY} className="queen" />
        {portrait ? (
          <image
            href={portrait}
            x={queenX - 14}
            y={queenY - 14}
            width="28"
            height="28"
            onError={fail(portrait)}
          />
        ) : (
          <text x={queenX} y={queenY + 5} textAnchor="middle" className="glyph">
            {roomGlyph("Atziri's Chamber")}
          </text>
        )}
      </g>
    </svg>
  )
}
