import { useEffect, useState } from 'react'
import {
  canRefreshManually,
  change24h,
  initialPrices,
  isStale,
  latestSnapshot,
  templeRewards,
  formatPrice,
  type PriceQuote,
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

/** 1d = Xc = Ye with the rates fetched alongside the prices. */
function rateLine(rates: Record<string, number>) {
  const parts = [
    rates.chaos && `${rates.chaos.toFixed(1)}c`,
    rates.exalted && `${rates.exalted.toFixed(1)}e`,
  ].filter(Boolean)
  return parts.length ? `1d = ${parts.join(' = ')}` : ''
}

function shortTime(value?: string) {
  if (!value) return ''
  const date = new Date(value)
  const sameDay = date.toDateString() === new Date().toDateString()
  return sameDay
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleString([], {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
}

/** The quote in divine, for sorting the most valuable rewards first. */
function inDivine(entry: PriceQuote, rates: Record<string, number>) {
  if (entry.unit === 'divine') return entry.value
  return rates[entry.unit] ? entry.value / rates[entry.unit] : 0
}

function Change({ value, label }: { value?: number; label: string }) {
  if (value === undefined) return null
  const tone = value > 0.005 ? 'up' : value < -0.005 ? 'down' : 'flat'
  return (
    <span className={`price-change ${tone}`} title={label}>
      {tone === 'up' ? '▲' : tone === 'down' ? '▼' : '•'}{' '}
      {percent(Math.abs(value)).replace('+', '')}
    </span>
  )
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
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let alive = true
    void window.temple.prices().then((loaded) => {
      if (!alive) return
      setState(loaded)
    })
    const unsubscribe = window.temple.onPrices(setState)
    const clock = setInterval(() => setNow(Date.now()), 30_000)
    return () => {
      alive = false
      unsubscribe()
      clearInterval(clock)
    }
  }, [])

  const [tab, setTab] = useState<RewardGroup>('currency')
  const latest = latestSnapshot(state)
  const rates = latest?.rates ?? {}
  const quotes = new Map(latest?.quotes.map((entry) => [entry.id, entry]))
  const shown = templeRewards
    .filter((item) => item.group === tab)
    .map((item) => ({ item, entry: quotes.get(item.id) }))
    .sort(
      (a, b) =>
        (b.entry ? inDivine(b.entry, rates) : -1) -
        (a.entry ? inDivine(a.entry, rates) : -1),
    )

  return (
    <div className="prices">
      <div className="prices-head">
        <div>
          <h2>神廟奖励市价</h2>
          <p className="muted">
            {latest
              ? `${latest.source} · ${shortTime(latest.fetchedAt)} 更新`
              : '尚未获取价格'}
            {state.enabled ? ' · 每小时自动更新' : ' · 自动更新已关闭'}
          </p>
        </div>
        <div className="prices-actions">
          {latest && rateLine(rates) && (
            <span className="rate-chip" title="随每次价格更新">
              {rateLine(rates)}
            </span>
          )}
          <select
            aria-label="赛季"
            value={state.league}
            onChange={(event) =>
              void window.temple
                .setPriceOptions({ league: event.target.value })
                .then(setState)
            }
          >
            {[
              ...state.leagues,
              ...(state.leagues.some(({ url }) => url === state.league)
                ? []
                : [{ url: state.league, name: state.league }]),
            ].map(({ url, name }) => (
              <option key={url} value={url}>
                {name}
              </option>
            ))}
          </select>
          <label className="price-toggle">
            <input
              type="checkbox"
              checked={state.enabled}
              onChange={(event) =>
                void window.temple
                  .setPriceOptions({ enabled: event.target.checked })
                  .then(setState)
              }
            />
            自动
          </label>
          <button
            disabled={!state.enabled || !canRefreshManually(state, now)}
            title="两次手动刷新至少间隔 5 分钟"
            onClick={() => void window.temple.refreshPrices().then(setState)}
          >
            ↻ 刷新
          </button>
        </div>
      </div>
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
      <div className="price-tabs" role="tablist">
        {groups.map(({ group, title }) => (
          <button
            key={group}
            role="tab"
            aria-selected={tab === group}
            className={tab === group ? 'active' : ''}
            onClick={() => setTab(group)}
          >
            {title}
            <span className="muted">
              {' '}
              {templeRewards.filter((i) => i.group === group).length}
            </span>
          </button>
        ))}
      </div>
      <div className="price-grid">
        {shown.map(({ item, entry }) => (
          <div
            key={item.id}
            className={`price-card${entry ? '' : ' empty'}`}
            title={item.en}
          >
            <Icon src={item.icon} />
            <div className="price-body">
              <div className="price-name">{item.tw}</div>
              <div className="price-line">
                <strong className="price-value">
                  {entry
                    ? formatPrice(entry.value, entry.unit, rates)
                    : '暂无价格'}
                </strong>
                <Change value={entry?.change7d} label="最近 7 天" />
              </div>
              {entry && (
                <div className="price-meta">
                  {change24h(state, item.id) !== undefined &&
                    `24 小时 ${percent(change24h(state, item.id))} · `}
                  {entry.volume !== undefined &&
                    `成交 ${formatPrice(entry.volume, entry.unit, rates)}/时`}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <p className="price-note">
        价格右侧为最近 7 天涨跌。奖励列表取自 PoE2DB，价格取自 poe.ninja
        通貨分类；物品与傳奇暂无价格来源。价格只作参考，不参与摆放建议。
      </p>
    </div>
  )
}
