import { useEffect, useState } from 'react'
import {
  canRefreshManually,
  change24h,
  initialPrices,
  isStale,
  latestSnapshot,
  templeRewards,
  type PriceState,
  type RewardGroup,
} from '../../../shared/prices'

const groups: { group: RewardGroup; title: string }[] = [
  { group: 'currency', title: '通貨' },
  { group: 'item', title: '物品' },
  { group: 'unique', title: '傳奇' },
]

function percent(value?: number) {
  if (value === undefined) return '—'
  const rounded = Math.round(value * 100)
  return `${rounded > 0 ? '+' : ''}${rounded}%`
}

function amount(value: number) {
  return value >= 100
    ? value.toFixed(0)
    : value >= 10
      ? value.toFixed(1)
      : value.toPrecision(2)
}

function localTime(value?: string) {
  return value ? new Date(value).toLocaleString() : '未记录'
}

function Icon({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) return <span className="price-icon" />
  return (
    <img
      className="price-icon"
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

/** Market prices of the temple's rewards, fetched hourly by the main process. */
export function PricesPanel() {
  const [state, setState] = useState<PriceState>(initialPrices)
  const [league, setLeague] = useState(initialPrices.league)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let alive = true
    void window.temple.prices().then((loaded) => {
      if (!alive) return
      setState(loaded)
      setLeague(loaded.league)
    })
    const unsubscribe = window.temple.onPrices(setState)
    const clock = setInterval(() => setNow(Date.now()), 30_000)
    return () => {
      alive = false
      unsubscribe()
      clearInterval(clock)
    }
  }, [])

  const latest = latestSnapshot(state)
  const quotes = new Map(latest?.quotes.map((entry) => [entry.id, entry]))

  return (
    <details className="prices" open>
      <summary>神廟奖励市价</summary>
      <div className="price-controls">
        <label>
          <input
            type="checkbox"
            checked={state.enabled}
            onChange={(event) =>
              void window.temple
                .setPriceOptions({ enabled: event.target.checked })
                .then(setState)
            }
          />{' '}
          每小时自动更新
        </label>
        <label>
          赛季{' '}
          <input
            value={league}
            onChange={(event) => setLeague(event.target.value)}
            onBlur={() => {
              if (league.trim() && league.trim() !== state.league)
                void window.temple
                  .setPriceOptions({ league: league.trim() })
                  .then(setState)
              else setLeague(state.league)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        </label>
        <button
          disabled={!state.enabled || !canRefreshManually(state, now)}
          title="两次手动刷新至少间隔 5 分钟"
          onClick={() => void window.temple.refreshPrices().then(setState)}
        >
          立即刷新
        </button>
      </div>
      <p>
        更新于 {localTime(latest?.fetchedAt)}
        {latest && ` · 数据来自 ${latest.source}`}
      </p>
      {state.lastError && (
        <p className="warn" role="status">
          {state.lastError}
          {latest && ' 下面是上次成功获取的价格。'}
        </p>
      )}
      {!state.lastError && state.enabled && isStale(state, now) && latest && (
        <p className="warn" role="status">
          价格超过 2 小时没有更新。
        </p>
      )}
      {groups.map(({ group, title }) => (
        <details key={group} open={group === 'currency'}>
          <summary>{title}</summary>
          <table className="price-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>价格</th>
                <th>24 小时</th>
                <th>7 天</th>
              </tr>
            </thead>
            <tbody>
              {templeRewards
                .filter((item) => item.group === group)
                .map((item) => {
                  const entry = quotes.get(item.id)
                  return (
                    <tr key={item.id}>
                      <td title={item.en}>
                        <Icon src={item.icon} /> {item.tw}
                      </td>
                      <td>
                        {entry ? `${amount(entry.value)} ${entry.unit}` : '—'}
                      </td>
                      <td>{percent(change24h(state, item.id))}</td>
                      <td>{percent(entry?.change7d)}</td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
        </details>
      ))}
      <p className="muted">
        奖励列表取自 PoE2DB 阿茲里的神廟页面。价格只作参考，不参与摆放建议。
      </p>
    </details>
  )
}
