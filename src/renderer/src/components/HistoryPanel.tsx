import { placementLabel } from '../../../advisor/placements'
import { useState } from 'react'
import type { Round, RoundStage } from '../../../shared/model'
import { parseHistory } from '../../../shared/schema'
import { exportRounds } from '../session'

const stages: Record<RoundStage, string> = {
  before: '摆放前',
  afterPlacement: '摆放后',
  afterCollapse: '不穩定后',
}

export type Replay = { id: string; stage: RoundStage }

type Props = {
  history: Round[]
  active?: Round
  replay?: Replay
  onReplay: (replay?: Replay) => void
  onStart: () => void
  canStart: boolean
  canMark: boolean
  onMark: (stage: 'afterPlacement' | 'afterCollapse') => void
  onDraft: (id: string, note: string) => void
  onImport: (rounds: Round[]) => void
  onDelete: (id: string) => void
  onNote: (id: string, note: string) => void
}

function download(rounds: Round[], filename: string) {
  const url = URL.createObjectURL(
    new Blob([exportRounds(rounds)], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function HistoryPanel({
  history,
  active,
  replay,
  onReplay,
  onStart,
  canStart,
  canMark,
  onMark,
  onDraft,
  onImport,
  onDelete,
  onNote,
}: Props) {
  const [importMessage, setImportMessage] = useState('')
  const [importing, setImporting] = useState(false)
  const record = history.find(({ id }) => id === replay?.id)

  async function importFile(file: File) {
    setImporting(true)
    try {
      const rounds = parseHistory(JSON.parse(await file.text()))
      onImport(rounds)
      setImportMessage(`已读取 ${rounds.length} 轮。已有的轮次 ID 会自动跳过。`)
    } catch {
      setImportMessage('导入失败，请选择格式有效的 Temple Copilot 历史 JSON。')
    } finally {
      setImporting(false)
    }
  }

  return (
    <>
      <h2>历史记录</h2>
      {record && replay ? (
        <>
          <button onClick={() => onReplay()}>返回编辑地图</button>
          <h3>第 {history.indexOf(record) + 1} 轮回放</h3>
          <p>
            游戏版本 {record.gameVersion ?? '未记录'} ·{' '}
            {record.createdAt
              ? new Date(record.createdAt).toLocaleString()
              : '时间未记录'}
          </p>
          {Object.entries(stages).map(([key, label]) => {
            const stage = key as RoundStage
            return (
              <button
                key={stage}
                disabled={!record[stage]}
                aria-pressed={replay.stage === stage}
                onClick={() => onReplay({ id: record.id, stage })}
              >
                {label}
              </button>
            )
          })}
          <label>
            本轮反馈{' '}
            <textarea
              value={record.userFeedback}
              onChange={(event) => onNote(record.id, event.target.value)}
            />
          </label>
          {!!record.placements.length && (
            <ul aria-label="已确认的攻略摆放">
              {record.placements.map((placement, index) => (
                <li key={`${index}:${placement.cell}`}>
                  {placementLabel(placement)} ·{' '}
                  {placement.evidence === 'candidate' ? '攻略候选' : '验证规则'}{' '}
                  {placement.timestamp}
                </li>
              ))}
            </ul>
          )}
          <details>
            <summary>记录详情</summary>
            <pre>{JSON.stringify(record, null, 2)}</pre>
          </details>
          <button onClick={() => download([record], 'temple-round.json')}>
            导出本轮
          </button>
          <button
            onClick={() => {
              if (window.confirm('删除这轮历史记录？当前地图会保留。')) {
                onDelete(record.id)
              }
            }}
          >
            删除本轮记录
          </button>
        </>
      ) : (
        <>
          <button disabled={!!active || !canStart} onClick={onStart}>
            开始新一轮
          </button>
          {active && (
            <textarea
              aria-label="实际操作 / 反馈"
              placeholder="实际操作 / 反馈"
              value={active.actionDraft}
              onChange={(event) => onDraft(active.id, event.target.value)}
            />
          )}
          <button
            disabled={!active || !!active.afterPlacement || !canMark}
            onClick={() => onMark('afterPlacement')}
          >
            记录摆放完成
          </button>
          <button
            disabled={!active?.afterPlacement || !canMark}
            onClick={() => onMark('afterCollapse')}
          >
            记录房间不穩定后
          </button>
          {active && !active.afterPlacement && (
            <button
              onClick={() => {
                if (window.confirm('撤销这轮记录？当前地图会保留。')) {
                  onDelete(active.id)
                }
              }}
            >
              撤销开始本轮
            </button>
          )}
        </>
      )}
      <label>
        回放轮次
        <select
          value={replay?.id ?? ''}
          onChange={(event) =>
            onReplay(
              event.target.value
                ? { id: event.target.value, stage: 'before' }
                : undefined,
            )
          }
        >
          <option value="">选择历史记录（{history.length} 轮）</option>
          {history.map((round, index) => (
            <option key={round.id} value={round.id}>
              第 {index + 1} 轮 · {round.gameVersion ?? '版本未记录'} ·{' '}
              {round.afterCollapse ? '已完成' : '未完成'}
            </option>
          ))}
        </select>
      </label>
      <button
        disabled={!history.length}
        onClick={() => download(history, 'temple-history.json')}
      >
        导出全部历史
      </button>
      <label>
        导入历史{' '}
        <input
          type="file"
          accept=".json,application/json"
          disabled={importing}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void importFile(file)
          }}
        />
      </label>
      {importMessage && <p role="status">{importMessage}</p>}
    </>
  )
}
