import { placementLabel } from '../../../advisor/placements'
import { useState } from 'react'
import { useUnsaved } from '../unsaved'
import type { Round, RoundStage } from '../../../shared/model'
import { parseHistory } from '../../../shared/schema'
import { displayName } from '../../../shared/rooms'
import { exportRounds } from '../session'
import {
  collapseSummary,
  researchSamples,
  samplesCsv,
} from '../../../research/collapse'

const stages: Record<RoundStage, string> = {
  before: '摆放前',
  afterPlacement: '摆放后',
  afterCollapse: '不穩定后',
}

export type Replay = { id: string; stage: RoundStage }

type Props = {
  history: Round[]
  /** How many older rounds are in archive files. */
  archived: number
  archivable: Round[]
  onArchive: (ids: string[]) => void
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
  onStepNote: (note: string) => void
}

const outcomeText = {
  kept: '保留',
  removed: '消失',
  becamePath: '变成路徑',
  tierChanged: '等级变化',
  typeChanged: '类型变化',
} as const

const phaseText = { placing: '摆放', collapsing: '不穩定', done: '结束' }

function StepList({ round, latest }: { round: Round; latest?: number }) {
  const steps = round.steps ?? []
  if (!steps.length) return <p>本轮没有步骤记录（旧版本记录的轮次）。</p>
  const shown = latest ? steps.slice(-latest) : steps
  return (
    <ol aria-label="本轮步骤" className="steps">
      {shown.map((step) => (
        <li key={step.seq} value={step.seq}>
          <small>
            {new Date(step.at).toLocaleTimeString()} · {phaseText[step.phase]}
          </small>{' '}
          {step.note ? `备注：${step.note}` : step.label}
          {!!step.advice?.length && (
            <details>
              <summary>当时的建议（{step.advice.length}）</summary>
              <ul>
                {step.advice.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </details>
          )}
        </li>
      ))}
    </ol>
  )
}

function save(text: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function download(rounds: Round[], filename: string) {
  save(exportRounds(rounds), 'application/json', filename)
}

/** Cells placed and lost over the last five finished rounds, straight from the records. */
export function recentTotals(history: Round[]): string | undefined {
  const done = history
    .filter((round) => round.afterPlacement && round.afterCollapse)
    .slice(-5)
  if (!done.length) return
  const placed = done.reduce(
    (sum, { before, afterPlacement }) =>
      sum + afterPlacement!.rooms.length - before.rooms.length,
    0,
  )
  const lost = done.reduce(
    (sum, { roomRemovals }) =>
      sum + roomRemovals.filter(({ kind }) => kind === 'collapse').length,
    0,
  )
  return `最近 ${done.length} 轮：多摆 ${placed} 格，塌 ${lost} 格`
}

export function HistoryPanel({
  history,
  archived,
  archivable,
  onArchive,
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
  onStepNote,
}: Props) {
  const [stepNote, setStepNote] = useState('')
  const [importMessage, setImportMessage] = useState('')
  const [importing, setImporting] = useState(false)
  useUnsaved(!!stepNote || importing)
  const record = history.find(({ id }) => id === replay?.id)
  const recent = recentTotals(history)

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

  async function archive() {
    const first = archived + 1
    const last = archived + archivable.length
    if (
      !window.confirm(
        `把第 ${first} 到 ${last} 轮存成单独的文件，并从日志里移走？当前地图和后面的轮次不变。`,
      )
    )
      return
    try {
      const file = await window.temple.archive(archivable, first)
      onArchive(archivable.map(({ id }) => id))
      setImportMessage(`第 ${first} 到 ${last} 轮已存到 ${file}`)
    } catch {
      setImportMessage('归档失败，日志没有改动。')
    }
  }

  return (
    <>
      <h2>历史记录</h2>
      {record && replay ? (
        <>
          <button onClick={() => onReplay()}>返回编辑地图</button>
          <h3>第 {archived + history.indexOf(record) + 1} 轮回放</h3>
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
          <details open>
            <summary>步骤记录（{record.steps?.length ?? 0}）</summary>
            <StepList round={record} />
          </details>
          {record.afterCollapse &&
            (() => {
              const summary = collapseSummary(record, history)
              return (
                <details open>
                  <summary>
                    不穩定结果：{summary.affected.length}/{summary.rooms}{' '}
                    个房间受影响
                  </summary>
                  <table className="collapse">
                    <thead>
                      <tr>
                        <th>格</th>
                        <th>房间</th>
                        <th>结果</th>
                        <th>距入口</th>
                        <th>依赖它</th>
                        <th>链末端</th>
                        <th>本轮新放</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.affected.map((sample) => (
                        <tr key={sample.cell}>
                          <td>{sample.cell}</td>
                          <td>
                            {displayName(sample.name)} T{sample.tier}
                          </td>
                          <td>
                            {outcomeText[sample.outcome]}
                            {sample.tierAfter !== null &&
                              sample.tierAfter !== sample.tier &&
                              ` → T${sample.tierAfter}`}
                          </td>
                          <td>{sample.foyerHops ?? '未连通'}</td>
                          <td>{sample.dependents}</td>
                          <td>{sample.chainEnd ? '是' : ''}</td>
                          <td>{sample.placedThisRound ? '是' : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!!summary.appeared.length && (
                    <p>开启后新出现：{summary.appeared.join('、')}</p>
                  )}
                </details>
              )
            })()}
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
          {recent && <p className="hint">{recent}</p>}
          {!active && (
            <button className="primary" disabled={!canStart} onClick={onStart}>
              开始新一轮
            </button>
          )}
          {active && (
            <textarea
              aria-label="实际操作 / 反馈"
              placeholder="实际操作 / 反馈"
              value={active.actionDraft}
              onChange={(event) => onDraft(active.id, event.target.value)}
            />
          )}
          {active && (
            <form
              className="step-note"
              onSubmit={(event) => {
                event.preventDefault()
                if (!stepNote.trim()) return
                onStepNote(stepNote.trim())
                setStepNote('')
              }}
            >
              <input
                aria-label="记一笔"
                placeholder="记一笔：例如 徽章用在 3,4 / 游戏里这格放不下"
                value={stepNote}
                onChange={(event) => setStepNote(event.target.value)}
              />
              <button type="submit" disabled={!stepNote.trim()}>
                记一笔
              </button>
            </form>
          )}
          {active && (
            <details open>
              <summary>本轮步骤（{active.steps?.length ?? 0}）</summary>
              <StepList round={active} latest={8} />
            </details>
          )}
          <div className="button-row">
            {active && !active.afterPlacement && (
              <button
                className="primary"
                disabled={!canMark}
                onClick={() => onMark('afterPlacement')}
              >
                记录摆放完成
              </button>
            )}
            {active?.afterPlacement && (
              <button
                className="primary"
                disabled={!canMark}
                onClick={() => onMark('afterCollapse')}
              >
                记录房间不穩定后
              </button>
            )}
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
          </div>
        </>
      )}
      <h3 className="subhead">回放与导出</h3>
      <label className="field">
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
              第 {archived + index + 1} 轮 · {round.gameVersion ?? '版本未记录'}{' '}
              · {round.afterCollapse ? '已完成' : '未完成'}
            </option>
          ))}
        </select>
      </label>
      <div className="button-row">
        <button
          disabled={!history.length}
          onClick={() => download(history, 'temple-history.json')}
        >
          导出全部历史
        </button>
        <button
          disabled={!history.some((round) => round.afterCollapse)}
          onClick={() =>
            save(
              samplesCsv(researchSamples(history)),
              'text/csv',
              'temple-collapse-samples.csv',
            )
          }
        >
          导出不穩定研究表（CSV）
        </button>
        {!active && !!archivable.length && (
          <button onClick={() => void archive()}>
            归档第 {archived + 1} 到 {archived + archivable.length} 轮
          </button>
        )}
        <label className={`file-button${importing ? ' disabled' : ''}`}>
          导入历史
          <input
            className="visually-hidden"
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
      </div>
      {importMessage && <p role="status">{importMessage}</p>}
    </>
  )
}
