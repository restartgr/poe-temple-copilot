import { placementLabel } from '../../../advisor/placements'
import {
  queenEntrance,
  queenGate,
  queenProgress,
  type QueenPlan,
} from '../../../advisor/queen'
import type { Board, Playbook, RecordedPlacement } from '../../../shared/model'
import { roomKind } from '../../../shared/rooms'
import { includesVersion } from '../../../shared/version'

type Props = {
  board: Board
  pack: Playbook
  plan: QueenPlan
  recording: boolean
  accessCells: string[]
  onMarkCells: () => void
  onClearCells: () => void
  onPick: (placement: RecordedPlacement) => void
  onPatch: (patch: Partial<Board>) => void
  onAction: (label: string, patch: Partial<Board>) => void
}

export function QueenPanel({
  board,
  pack,
  plan,
  recording,
  accessCells,
  onMarkCells,
  onClearCells,
  onPick,
  onPatch,
  onAction,
}: Props) {
  const progress = queenProgress(board)
  const usable =
    board.size === 9 && includesVersion(board.version, pack.candidateVersions)
  const hasAccessCard = board.cards.some(
    (card) => roomKind(card) === 'royal access chamber',
  )
  const accessOnBoard = board.rooms.some(
    ({ type }) => roomKind(type) === 'royal access chamber',
  )
  const reachableArchitect = board.rooms.some(
    ({ id, type }) => plan.connected.has(id) && roomKind(type) === 'architect',
  )

  return (
    <>
      <h2>阿茲里短线（待实机验证）</h2>
      <p role="status">{plan.message}</p>
      {usable && (
        <>
          <label>
            本轮目标{' '}
            <select
              value={progress.goal}
              onChange={(event) =>
                onPatch({
                  queen: {
                    ...progress,
                    goal:
                      event.target.value === 'atziri' ? 'atziri' : 'architect',
                    accessDone: undefined,
                  },
                })
              }
            >
              <option value="architect">击败建築師 / 取得皇家通道室</option>
              <option value="atziri">接皇家通道室 / 挑战阿茲里</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!progress.foyerLinked}
              disabled={!board.rooms.some(({ id }) => id === queenEntrance)}
              onChange={(event) =>
                onPatch({
                  queen: { ...progress, foyerLinked: event.target.checked },
                })
              }
            />
            实机已连左下門廳
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!progress.queenLinked}
              disabled={!board.rooms.some(({ id }) => id === queenGate)}
              onChange={(event) =>
                onPatch({
                  queen: {
                    ...progress,
                    queenLinked: event.target.checked,
                    accessDone: undefined,
                  },
                })
              }
            />
            实机已连阿茲里的密室
          </label>
          {reachableArchitect &&
            progress.goal === 'architect' &&
            !accessOnBoard &&
            !hasAccessCard && (
              <button
                onClick={() =>
                  onAction('建築師已击败，希波卡多的控制台出现皇家通道室', {
                    cards: [...board.cards, '皇家通道室'],
                  })
                }
              >
                控制台给了皇家通道室
              </button>
            )}
          {hasAccessCard && !accessOnBoard && (
            <>
              <button aria-pressed={recording} onClick={onMarkCells}>
                {recording ? '完成录入高亮格' : '录入皇家通道室高亮格'}
              </button>
              {!!accessCells.length && (
                <button onClick={onClearCells}>
                  清空高亮格（{accessCells.length}）
                </button>
              )}
              {recording && (
                <p>点棋盘上游戏高亮的空格，再点「完成录入高亮格」。</p>
              )}
            </>
          )}
          {plan.canConfirmAccess && (
            <button
              onClick={() =>
                onAction('已在实机与皇家通道室互动', {
                  queen: { ...progress, accessDone: plan.canConfirmAccess },
                })
              }
            >
              实机已与皇家通道室互动
            </button>
          )}
          {!recording &&
            plan.candidates.map((item) => (
              <div key={`${item.anchor}:${item.cell}`}>
                <button onClick={() => onPick(item)}>
                  {placementLabel(item)}
                </button>
                <small>{item.reason}</small>
              </div>
            ))}
        </>
      )}
      {pack.queen && (
        <p>
          <a href={pack.queen.source} target="_blank" rel="noreferrer">
            Master T 的实战录像
          </a>{' '}
          · 0.5.5 来源，1.0 待实测
        </p>
      )}
    </>
  )
}
