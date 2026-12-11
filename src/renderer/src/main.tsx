import {
  Component,
  useEffect,
  useReducer,
  useState,
  type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import { advise } from '../../advisor'
import { hydra, type Candidate } from '../../advisor/hydra'
import type { TempleApi } from '../../shared/ipc'
import {
  initial,
  schemaVersion,
  type Board,
  type Playbook,
  type Room,
} from '../../shared/model'
import { adjacent, isCellInBounds } from '../../shared/rooms'
import { isSupportedVersion, normalizeVersion } from '../../shared/version'
import { AdvicePanel } from './components/AdvicePanel'
import { BoardView } from './components/BoardView'
import { CardsPanel } from './components/CardsPanel'
import { HistoryPanel, type Replay } from './components/HistoryPanel'
import { RoomEditor } from './components/RoomEditor'
import { useSessionPersistence } from './persistence'
import { sessionReducer, validGridSize } from './session'
import './style.css'

declare global {
  interface Window {
    temple: TempleApi
  }
}

class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <main>
          <h1>Temple Copilot</h1>
          <p role="alert">界面出现错误，请关闭窗口后重新启动。</p>
        </main>
      )
    }
    return this.props.children
  }
}

function App({
  loaded,
  packs,
  warnings,
}: {
  loaded: typeof initial
  packs: Playbook[]
  warnings: string[]
}) {
  const [session, dispatch] = useReducer(sessionReducer, loaded)
  const [selected, setSelected] = useState('')
  const [linking, setLinking] = useState(false)
  const [suggestedType, setSuggestedType] = useState<string>()
  const [gridDraft, setGridDraft] = useState(String(loaded.board.size))
  const [editorMessage, setEditorMessage] = useState('')
  const [replay, setReplay] = useState<Replay>()
  const { closing, saveError, retrySave } = useSessionPersistence(session)

  const board = session.board
  const room = board.rooms.find(({ id }) => id === selected)
  const active = session.history.find(({ id }) => id === session.activeRoundId)
  const replayBoard =
    replay && session.history.find(({ id }) => id === replay.id)?.[replay.stage]
  const pack = packs.find(({ id }) => id === board.strategy)
  const recommendations = advise(board, packs)
  const candidates = hydra(board, packs)
  const validVersion = isSupportedVersion(board.version, [
    ...(pack?.supportedVersions ?? []),
    ...(pack?.candidateVersions ?? []),
  ])

  function patch(change: Partial<Board>) {
    dispatch({ type: 'board', patch: change })
  }

  function commitGrid() {
    const size = validGridSize(gridDraft, board)
    if (size === undefined) {
      setGridDraft(String(board.size))
      setEditorMessage('请输入 5 到 11 的整数，并保留所有已记录房间。')
      return
    }
    setGridDraft(String(size))
    if (!isCellInBounds(selected, size)) {
      setSelected('')
      setSuggestedType(undefined)
      setLinking(false)
    }
    if (size !== board.size) patch({ size })
    setEditorMessage('')
  }

  function selectCell(id: string) {
    if (linking) {
      setLinking(false)
      if (
        room &&
        id !== selected &&
        adjacent(id, selected) &&
        board.rooms.some((item) => item.id === id)
      ) {
        const isLink = (edge: string[]) =>
          edge.includes(id) && edge.includes(selected)
        patch({
          edges: board.edges.some(isLink)
            ? board.edges.filter((edge) => !isLink(edge))
            : [...board.edges, [selected, id]],
        })
        setEditorMessage('')
      } else {
        setEditorMessage('连接编辑已取消。请选择相邻的已记录房间。')
      }
    } else {
      setEditorMessage('')
    }
    setSelected(id)
    setSuggestedType(undefined)
  }

  function pickCandidate(candidate: Candidate) {
    setLinking(false)
    setSelected(candidate.cell)
    setSuggestedType(candidate.card)
    setEditorMessage('')
  }

  function recordRoom(value: Room) {
    if (!isCellInBounds(value.id, board.size)) return
    patch({
      rooms: [...board.rooms.filter(({ id }) => id !== value.id), value],
    })
  }

  function startRound() {
    dispatch({
      type: 'start',
      round: {
        id: crypto.randomUUID(),
        schemaVersion,
        createdAt: new Date().toISOString(),
        gameVersion: normalizeVersion(board.version) || null,
        before: board,
        recommendations: [
          ...recommendations,
          ...candidates.map(
            ({ card, cell }) => `${card} → ${cell}（未实测候选）`,
          ),
        ],
        actualActions: [],
        roomRemovals: [],
        strategyVersion: pack?.version ?? 'none',
        note: '',
      },
    })
  }

  return (
    <main inert={closing}>
      <h1>
        Temple Copilot <small>开发预览</small>
      </h1>
      {warnings.map((warning) => (
        <p key={warning} className="warn" role="status">
          {warning}
        </p>
      ))}
      {saveError && (
        <p className="warn" role="alert">
          {saveError} <button onClick={retrySave}>重试保存</button>
        </p>
      )}
      {replayBoard ? (
        <p>历史回放 · 游戏版本 {replayBoard.version || '未记录'}</p>
      ) : (
        <header>
          <label>
            游戏版本{' '}
            <input
              value={board.version}
              placeholder="例如 0.5.5"
              onChange={(event) => patch({ version: event.target.value })}
              onBlur={() => {
                const version = normalizeVersion(board.version)
                if (version && version !== board.version) patch({ version })
              }}
            />
          </label>
          <label>
            攻略{' '}
            <select
              value={board.strategy}
              onChange={(event) => patch({ strategy: event.target.value })}
            >
              <option value="smithy-hydra">铁匠 Hydra</option>
              <option value="monster-snake">蛇链</option>
              <option value="queen-rush">女王</option>
              {packs
                .filter(
                  ({ id }) =>
                    !['smithy-hydra', 'monster-snake', 'queen-rush'].includes(
                      id,
                    ),
                )
                .map(({ id }) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              {!['smithy-hydra', 'monster-snake', 'queen-rush'].includes(
                board.strategy,
              ) &&
                !pack && (
                  <option value={board.strategy}>{board.strategy}</option>
                )}
            </select>
          </label>
          <label>
            网格{' '}
            <input
              type="number"
              min="5"
              max="11"
              step="1"
              value={gridDraft}
              onChange={(event) => setGridDraft(event.target.value)}
              onBlur={commitGrid}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
            />
          </label>
          {!validVersion && (
            <p className="warn">
              {board.version
                ? '当前游戏版本未通过此攻略的版本门槛。'
                : '填写游戏版本后可查看匹配建议。'}
            </p>
          )}
        </header>
      )}
      <section className="workspace">
        <div>
          {replayBoard ? (
            <BoardView board={replayBoard} />
          ) : (
            <>
              {editorMessage && (
                <p className="warn" role="status">
                  {editorMessage}
                </p>
              )}
              <BoardView
                board={board}
                selected={selected}
                highlighted={new Set(candidates.map(({ cell }) => cell))}
                onSelect={selectCell}
              />
            </>
          )}
        </div>
        <aside>
          {!replayBoard && (
            <>
              <RoomEditor
                key={JSON.stringify([selected, suggestedType, room?.id])}
                selected={selected}
                room={room}
                suggestedType={suggestedType}
                linking={linking}
                canCollapse={!!active?.afterPlacement}
                onRecord={recordRoom}
                onToggleLock={() =>
                  patch({
                    rooms: board.rooms.map((item) =>
                      item === room ? { ...item, locked: !item.locked } : item,
                    ),
                  })
                }
                onToggleLink={() => {
                  setLinking(!linking)
                  setEditorMessage('')
                }}
                onRemove={(kind) => {
                  setLinking(false)
                  dispatch({ type: 'removeRoom', id: selected, kind })
                }}
              />
              <CardsPanel board={board} onChange={patch} />
              <AdvicePanel
                recommendations={recommendations}
                candidates={candidates}
                onPick={pickCandidate}
              />
            </>
          )}
          {replayBoard && (
            <p>
              房间牌 {replayBoard.cards.join('、') || '无'} · 徽章{' '}
              {replayBoard.badges || '无'}
            </p>
          )}
          <HistoryPanel
            history={session.history}
            active={active}
            replay={replay}
            onReplay={(value) => {
              setLinking(false)
              setReplay(value)
            }}
            onStart={startRound}
            onMark={(stage, note) => dispatch({ type: 'mark', stage, note })}
            onImport={(rounds) => dispatch({ type: 'import', rounds })}
            onDelete={(id) => {
              setReplay(undefined)
              dispatch({ type: 'delete', id })
            }}
            onNote={(id, note) => dispatch({ type: 'note', id, note })}
          />
        </aside>
      </section>
    </main>
  )
}

function Loader() {
  const [data, setData] = useState<{
    session: typeof initial
    packs: Playbook[]
    warnings: string[]
  }>()
  const [error, setError] = useState('')

  useEffect(() => {
    void Promise.all([window.temple.load(), window.temple.strategies()]).then(
      ([{ session, warnings }, strategies]) =>
        setData({
          session,
          packs: strategies.packs,
          warnings: [...warnings, ...strategies.warnings],
        }),
      (error: unknown) => setError(`无法读取本地数据：${String(error)}`),
    )
  }, [])

  return data ? (
    <App loaded={data.session} packs={data.packs} warnings={data.warnings} />
  ) : (
    <main>
      <h1>Temple Copilot</h1>
      {error ? (
        <p className="warn" role="alert">
          {error}
        </p>
      ) : (
        <p>读取本地数据…</p>
      )}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <Loader />
  </ErrorBoundary>,
)
