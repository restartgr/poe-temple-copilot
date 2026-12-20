import { useEffect, useRef, useState } from 'react'
import {
  greenDiamonds,
  mapGreens,
  rankRewards,
  type Point,
} from '../../../advisor/reward'
import { queenRoute } from '../../../advisor/queen'
import type { Board, Playbook } from '../../../shared/model'
import { roomKind } from '../../../shared/rooms'
import { BoardView } from './BoardView'

const royal = '皇家通道室'
const rewards = [
  royal,
  '奇夏拉的密庫',
  '遠古聖物密庫',
  '敬畏寶庫',
  '碑牌研究密庫',
  '吉卡尼的密庫',
]
const isRoyal = (type: string) => roomKind(type) === 'royal access chamber'
type Props = {
  board: Board
  pack: Playbook
  save: (label: string, patch: Partial<Board>) => void
}
export function RewardPanel({ board, pack, save }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const serial = useRef(0)
  const [name, setName] = useState('')
  const [cells, setCells] = useState<string[]>([])
  const [choice, choose] = useState('')
  const [points, setPoints] = useState<Point[]>([])
  const [anchor, setAnchor] = useState<Point>()
  const [message, report] = useState('')
  const hasRoyal = board.rooms.some((r) => isRoyal(r.type))
  function reset() {
    serial.current++
    setCells([])
    choose('')
    setPoints([])
    setAnchor(undefined)
    report('')
    if (canvas.current) canvas.current.width = 0
  }
  useEffect(() => {
    async function paste(e: ClipboardEvent) {
      if (!dialog.current?.open) return
      const file = Array.from(e.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith('image/'),
      )
      if (!file) return
      e.preventDefault()
      reset()
      const ticket = serial.current
      try {
        const image = await createImageBitmap(file)
        try {
          const c = canvas.current
          if (!c || ticket !== serial.current) return
          const scale = Math.min(1, 2400 / Math.max(image.width, image.height))
          const w = (c.width = Math.round(image.width * scale)),
            h = (c.height = Math.round(image.height * scale))
          const ctx = c.getContext('2d')!
          ctx.drawImage(image, 0, 0, w, h)
          const found = greenDiamonds(ctx.getImageData(0, 0, w, h))
          setPoints(found)
          // Approximate centred frame only. Crops can be calibrated on the preview.
          const draft = mapGreens(
            found,
            { x: w / 2 + 0.345 * h, y: 0.18 * h },
            { x: w / 2 - 0.345 * h, y: 0.773 * h },
            9,
          )
          setCells(draft)
          report(
            '检测到 ' +
              found.length +
              ' 个绿框，初步定位 ' +
              draft.length +
              ' 格。请对照原图核对。',
          )
        } finally {
          image.close()
        }
      } catch {
        if (ticket === serial.current)
          report('图片读取失败，请重新粘贴或手动点格。')
      }
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [])
  const valid = cells.filter((id) => !board.rooms.some((r) => r.id === id))
  const options = pack.snake?.layout
    ? rankRewards(board, pack.snake.layout, valid)
    : valid.map((id) => ({
        id,
        warning: board.reservedCells?.includes(id)
          ? '保留格'
          : id.endsWith(',4')
            ? '女王中路'
            : '',
      }))
  const plan =
    pack.queen && name === royal
      ? queenRoute({ ...board, cards: [royal] }, pack, {
          canPlace: false,
          accessCells: valid,
        })
      : undefined
  const best = plan
    ? plan.candidates[0]?.cell
    : options.find((o) => !o.warning)?.id
  const close = () => dialog.current?.close()
  return (
    <section>
      <button
        onClick={() => {
          setName(pack.queen && !hasRoyal ? royal : '')
          dialog.current?.showModal()
        }}
      >
        建筑师奖励 · 粘贴绿格截图
      </button>
      <dialog ref={dialog} className="reward" onClose={reset}>
        <button style={{ float: 'right' }} onClick={close}>
          取消 ×
        </button>
        <h3>建筑师奖励 · {pack.queen ? '速撕女王' : '蛇链'}</h3>
        <p>
          {pack.queen && !hasRoyal
            ? '速撕女王需要皇家通道室。控制台有给就优先选，其他奖励可以不放。'
            : '奖励可以不放。仅在游戏已放置后记录，连线按实机补记。'}
        </p>
        <select
          aria-label="奖励房"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            choose('')
            if (name) reset()
          }}
        >
          <option value="">请选择截图对应的奖励房</option>
          {rewards.map((n) => (
            <option key={n} disabled={n === royal && hasRoyal}>
              {n}
            </option>
          ))}
        </select>
        <p>
          在这里按 Ctrl+V
          粘贴棋盘截图，仅本地处理。也可直接点棋盘增删绿格。换房后请重新粘贴。
        </p>
        <div
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}
        >
          <div>
            <canvas
              ref={canvas}
              width={0}
              height={0}
              style={{ width: '100%', cursor: 'crosshair' }}
              onClick={(e) => {
                const c = e.currentTarget,
                  rect = c.getBoundingClientRect()
                const p = {
                  x: ((e.clientX - rect.left) * c.width) / rect.width,
                  y: ((e.clientY - rect.top) * c.height) / rect.height,
                }
                choose('')
                if (!anchor) {
                  setAnchor(p)
                  setCells([])
                  report('再点左下入口圆盘中心。')
                  return
                }
                const next = mapGreens(points, anchor, p, 9)
                setCells(next)
                setAnchor(undefined)
                report('校准后定位 ' + next.length + ' 格，请核对。')
              }}
            />
            <p>{message}</p>
            {points.length > 0 && (
              <p>
                如有偏移，在截图上依次点右上女王头像中心、左下入口圆盘中心校准。
              </p>
            )}
            {cells.length !== valid.length && (
              <p>
                已排除占用格{' '}
                {cells.filter((id) => !valid.includes(id)).join('、')}
                ，请核对棋盘。
              </p>
            )}
          </div>
          <BoardView
            board={board}
            selected={choice}
            highlighted={new Set(valid)}
            marks={new Map(valid.map((id, i) => [id, String(i + 1)]))}
            onSelect={(id) => {
              if (board.rooms.some((r) => r.id === id)) return
              choose('')
              setCells(
                cells.includes(id)
                  ? cells.filter((c) => c !== id)
                  : [...cells, id],
              )
            }}
          />
        </div>
        {name && !!valid.length && (
          <p>
            {best
              ? '建议 ' +
                best +
                (plan
                  ? '，优先接入已连路线并靠近女王。'
                  : '，避开规划位。同等条件可任选。')
              : plan
                ? '暂无可推荐的皇家通道室位置，请核对高亮格与保留格。'
                : '全部与规划冲突，建议不放。'}
          </p>
        )}
        <div>
          {options.map(({ id, warning }) => (
            <button key={id} disabled={!name} onClick={() => choose(id)}>
              {valid.indexOf(id) + 1} · {id} {warning}{' '}
              {choice === id ? '✓' : ''}
            </button>
          ))}
        </div>
        <p>核对后点击上方坐标，再确认实机结果。</p>
        <button
          disabled={!choice || !name || !valid.includes(choice)}
          onClick={() => {
            save('建筑师奖励 ' + name + ' ' + choice, {
              rooms: [
                ...board.rooms,
                { id: choice, type: name, tier: 1, locked: false },
              ],
              ...(name === royal && {
                cards: board.cards.filter((c) => !isRoyal(c)),
              }),
              reservedCells: board.reservedCells?.filter((id) => id !== choice),
            })
            close()
          }}
        >
          记录已放置 {name} {choice}
        </button>{' '}
        <button
          onClick={() => {
            save('建筑师奖励未放置', {})
            close()
          }}
        >
          本次不放奖励房
        </button>
      </dialog>
    </section>
  )
}
