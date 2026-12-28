import { useRef, useState } from 'react'
import { useUnsaved } from '../unsaved'
import {
  parseRewardCells,
  rankRewards,
  shouldSkipReward,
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
  const [name, setName] = useState('')
  const [cells, setCells] = useState<string[]>([])
  const [choice, choose] = useState('')
  const [typed, setTyped] = useState('')
  useUnsaved(cells.length > 0 || !!choice || !!typed)
  const hasRoyal = board.rooms.some((r) => isRoyal(r.type))
  const { bad } = parseRewardCells(typed, board.size)
  function reset() {
    setCells([])
    choose('')
    setTyped('')
  }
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
  // The green cells are fixed before the room type is offered, so this does not wait for it.
  const skip = name !== royal && shouldSkipReward(options)
  const close = () => dialog.current?.close()
  return (
    <section>
      <button
        onClick={() => {
          setName(pack.queen && !hasRoyal ? royal : '')
          dialog.current?.showModal()
        }}
      >
        建筑师奖励 · 记录绿格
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
            // Keep the green cells: the game fixes them before offering the room type.
            setName(e.target.value)
            choose('')
          }}
        >
          <option value="">请选择游戏里给的奖励房</option>
          {rewards.map((n) => (
            <option key={n} disabled={n === royal && hasRoyal}>
              {n}
            </option>
          ))}
        </select>
        <p>
          对照游戏里的绿格，在右侧棋盘上点格子，或在下面直接输入坐标（行,列，用空格分隔，例如
          3,4 5,6）。
        </p>
        <div
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}
        >
          <div>
            <label>
              绿格坐标{' '}
              <input
                aria-label="绿格坐标"
                value={typed}
                placeholder="3,4 5,6"
                onChange={(e) => {
                  setTyped(e.target.value)
                  choose('')
                  setCells(parseRewardCells(e.target.value, board.size).cells)
                }}
              />
            </label>
            {bad.length > 0 && (
              <p className="warn">无法识别或超出棋盘：{bad.join('、')}</p>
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
              const next = cells.includes(id)
                ? cells.filter((c) => c !== id)
                : [...cells, id]
              setCells(next)
              setTyped(next.join(' '))
            }}
          />
        </div>
        {skip && (
          <p className="warn" role="status">
            绿格全在我们必经的位置（{options.map((o) => o.warning).join('、')}
            ），跳过奖励：点「本次不放奖励房」。
          </p>
        )}
        {name && !!valid.length && !skip && (
          <p>
            {best
              ? '建议 ' +
                best +
                (plan
                  ? '，优先接入已连路线并靠近女王。'
                  : '，避开规划位。同等条件可任选。')
              : plan
                ? '暂无可推荐的皇家通道室位置，请核对高亮格与保留格。'
                : '全部与规划冲突，跳过奖励。'}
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
          className={skip ? 'primary' : undefined}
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
