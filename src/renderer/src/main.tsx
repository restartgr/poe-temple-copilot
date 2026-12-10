import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  initial,
  type Board,
  type Session,
  type Playbook,
} from '../../shared/model'
import { advise } from '../../advisor'
import { hydra } from '../../advisor/hydra'
import './style.css'
declare global {
  interface Window {
    temple: {
      load(): Promise<Session>
      save(s: Session): Promise<void>
      strategies(): Promise<Playbook[]>
    }
  }
}
function App() {
  const [s, S] = useState<Session>(initial),
    [packs, P] = useState<Playbook[]>([]),
    [ready, R] = useState(false),
    [error, E] = useState(''),
    [selected, Q] = useState(''),
    [type, T] = useState('Smithy'),
    [tier, L] = useState(1),
    [link, K] = useState(false),
    [note, N] = useState('')
  useEffect(() => {
    Promise.all([window.temple.load(), window.temple.strategies()])
      .then(([a, b]) => {
        S(a)
        P(b)
        R(true)
      })
      .catch((e) => E(String(e)))
  }, [])
  useEffect(() => {
    if (ready) window.temple.save(s).catch((e) => E(String(e)))
  }, [s, ready])
  const b = s.board,
    patch = (p: Partial<Board>) =>
      S((a) => ({ ...a, board: { ...a.board, ...p } }))
  const room = b.rooms.find((r) => r.id === selected),
    rec = advise(b, packs),
    candidates = hydra(b)
  const click = (id: string) => {
    if (
      link &&
      selected &&
      selected !== id &&
      b.rooms.some((r) => r.id === id) &&
      room
    ) {
      const [x, y] = selected.split(',').map(Number),
        [u, v] = id.split(',').map(Number)
      if (Math.abs(x - u) + Math.abs(y - v) !== 1) return
      const exists = b.edges.some((e) => e.includes(id) && e.includes(selected))
      patch({
        edges: exists
          ? b.edges.filter((e) => !(e.includes(id) && e.includes(selected)))
          : [...b.edges, [selected, id]],
      })
      K(false)
    }
    Q(id)
  }
  const snapshot = () => structuredClone(b)
  const round = s.history.at(-1)
  function start() {
    S((a) => ({
      ...a,
      history: [
        ...a.history,
        {
          id: crypto.randomUUID(),
          before: snapshot(),
          recommendations: [
            ...rec,
            ...candidates.map((c) => c.card + ' → ' + c.cell + ' (candidate)'),
          ],
          actualActions: [],
          strategyVersion:
            packs.find((p) => p.id === b.strategy)?.version ?? 'none',
          note: '',
        },
      ],
    }))
  }
  function mark(key: 'afterPlacement' | 'afterCollapse') {
    S((a) => ({
      ...a,
      history: a.history.map((r, i) =>
        i === a.history.length - 1
          ? {
              ...r,
              [key]: snapshot(),
              actualActions: note
                ? [...r.actualActions, note]
                : r.actualActions,
              note,
            }
          : r,
      ),
    }))
    N('')
  }
  function pos(id: string) {
    const [r, c] = id.split(',').map(Number)
    return [300 + (c - r) * 27, 35 + (c + r) * 27]
  }
  return (
    <main>
      <h1>
        Temple Copilot <small>开发预览</small>
      </h1>
      {error && <p className="warn">{error}</p>}
      {!ready ? (
        <p>读取本地数据…</p>
      ) : (
        <>
          <header>
            <label>
              游戏版本{' '}
              <input
                value={b.version}
                onChange={(e) => patch({ version: e.target.value })}
              />
            </label>
            <select
              value={b.strategy}
              onChange={(e) => patch({ strategy: e.target.value })}
            >
              <option value="smithy-hydra">铁匠 Hydra</option>
              <option value="monster-snake">蛇链</option>
              <option value="queen-rush">女王</option>
            </select>
            <label>
              网格{' '}
              <input
                type="number"
                min="5"
                max="11"
                value={b.size}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  if (
                    n >= 5 &&
                    n <= 11 &&
                    b.rooms.every((r) =>
                      r.id.split(',').every((v) => Number(v) < n),
                    )
                  )
                    patch({ size: n })
                }}
              />
            </label>
          </header>
          <section>
            <svg viewBox="0 0 600 650">
              {Array.from({ length: b.size * b.size }, (_, i) => {
                const id = Math.floor(i / b.size) + ',' + (i % b.size),
                  [x, y] = pos(id),
                  r = b.rooms.find((v) => v.id === id)
                return (
                  <g
                    key={id}
                    onClick={() => click(id)}
                    role="button"
                    aria-label={id + ' ' + (r?.type ?? '空')}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') click(id)
                    }}
                  >
                    <rect
                      x={x - 18}
                      y={y - 18}
                      width="36"
                      height="36"
                      transform={'rotate(45 ' + x + ' ' + y + ')'}
                      fill={r ? '#615031' : '#252a30'}
                      stroke={
                        id === selected
                          ? '#e4ba67'
                          : candidates.some((c) => c.cell === id)
                            ? '#82cc78'
                            : '#59616c'
                      }
                      strokeWidth={id === selected ? 3 : 1}
                    />
                    <text x={x} y={y} textAnchor="middle">
                      {r ? r.type.slice(0, 5) : id}
                    </text>
                    <text x={x} y={y + 12} textAnchor="middle">
                      {r ? 'T' + r.tier + (r.locked ? ' L' : '') : ''}
                    </text>
                  </g>
                )
              })}
              {b.edges.map(([a, c]) => {
                const [x, y] = pos(a),
                  [u, v] = pos(c)
                return (
                  <line
                    key={a + c}
                    x1={x}
                    y1={y}
                    x2={u}
                    y2={v}
                    stroke="#9bdb8a"
                    strokeWidth="3"
                    opacity=".7"
                    pointerEvents="none"
                  />
                )
              })}
            </svg>
            <aside>
              <h2>房间编辑 {selected}</h2>
              <input
                value={type}
                onChange={(e) => T(e.target.value)}
                placeholder="房间类型"
              />
              <input
                type="number"
                min="1"
                max="4"
                value={tier}
                onChange={(e) => L(Number(e.target.value))}
              />
              <button
                disabled={!selected || !type.trim() || tier < 1 || tier > 4}
                onClick={() =>
                  patch({
                    rooms: [
                      ...b.rooms.filter((r) => r.id !== selected),
                      {
                        id: selected,
                        type: type.trim(),
                        tier,
                        locked: room?.locked ?? false,
                      },
                    ],
                  })
                }
              >
                记录房间
              </button>
              <button
                disabled={!room}
                onClick={() =>
                  patch({
                    rooms: b.rooms.filter((r) => r.id !== selected),
                    edges: b.edges.filter((e) => !e.includes(selected)),
                  })
                }
              >
                删除 / 坍塌
              </button>
              <button
                disabled={!room}
                onClick={() =>
                  patch({
                    rooms: b.rooms.map((r) =>
                      r.id === selected ? { ...r, locked: !r.locked } : r,
                    ),
                  })
                }
              >
                切换锁房
              </button>
              <button disabled={!room} onClick={() => K(!link)}>
                {link ? '选择相邻目标' : '编辑连接'}
              </button>
              <h2>本轮房间牌</h2>
              <textarea
                value={b.cards.join('\n')}
                onChange={(e) => patch({ cards: e.target.value.split('\n') })}
              />
              <label>
                徽章{' '}
                <input
                  value={b.badges}
                  onChange={(e) => patch({ badges: e.target.value })}
                />
              </label>
              <h2>建议</h2>
              {rec.length ? (
                rec.map((x) => <p key={x}>{x}</p>)
              ) : (
                <p className="warn">
                  当前没有经过验证的匹配规则。请手动搭建；不会猜测坍塌。
                </p>
              )}
              <h2>攻略候选（未实测）</h2>
              {candidates.map((c) => (
                <button
                  key={c.cell + c.card + c.anchor}
                  onClick={() => {
                    Q(c.cell)
                    T(c.card)
                  }}
                >
                  {c.card} → {c.cell}（接 {c.anchor}）
                </button>
              ))}
              <p>候选仅供人工确认，不保证游戏合法或 1.0 兼容。</p>
              <h2>历史记录</h2>
              <button
                disabled={!!round && !round.afterCollapse}
                onClick={start}
              >
                开始新一轮
              </button>
              <textarea
                placeholder="实际操作 / 反馈"
                value={note}
                onChange={(e) => N(e.target.value)}
              />
              <button
                disabled={!round || !!round.afterPlacement}
                onClick={() => mark('afterPlacement')}
              >
                记录摆放完成
              </button>
              <button
                disabled={!round?.afterPlacement || !!round.afterCollapse}
                onClick={() => mark('afterCollapse')}
              >
                记录坍塌后
              </button>
              <details>
                <summary>历史 {s.history.length} 轮</summary>
                {s.history.map((r) => (
                  <details key={r.id}>
                    <summary>
                      {r.id.slice(0, 8)} · {r.afterCollapse ? '完成' : '进行中'}
                    </summary>
                    <pre>{JSON.stringify(r, null, 2)}</pre>
                  </details>
                ))}
              </details>
            </aside>
          </section>
        </>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
