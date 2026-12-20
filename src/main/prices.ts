import { readFile } from 'node:fs/promises'
import {
  addSnapshot,
  canRefreshManually,
  initialPrices,
  nextFetchDelay,
  parsePriceState,
  recordFailure,
  type PriceLeague,
  type PriceQuote,
  type PriceState,
} from '../shared/prices'
import { writeAtomic } from './storage'

export type PriceSource = {
  /** Shown to the player next to the prices. */
  name: string
  /** Reads the market for one league: quotes for tracked rewards only, plus the league list. */
  load(
    league: string,
    fetchJson: (url: string) => Promise<unknown>,
  ): Promise<{
    leagues: PriceLeague[]
    quotes?: PriceQuote[]
    rates?: Record<string, number>
    error?: string
  }>
}

export const missingSource = '没有配置价格来源。'

type Options = {
  file: string
  source: PriceSource | undefined
  fetchJson(url: string): Promise<unknown>
  onUpdate(state: PriceState): void
  now?: () => number
  random?: () => number
  setTimer?: (run: () => void, ms: number) => unknown
  clearTimer?: (timer: unknown) => void
}

/** Hourly price fetches in the main process, cached in data/prices.json next to the save. */
export function createPriceService({
  file,
  source,
  fetchJson,
  onUpdate,
  now = Date.now,
  random = Math.random,
  setTimer = (run, ms) => setTimeout(run, ms),
  clearTimer = (timer) => clearTimeout(timer as NodeJS.Timeout),
}: Options) {
  let state: PriceState = initialPrices
  let timer: unknown
  let running: Promise<PriceState> | undefined
  let stopped = false

  async function update(next: PriceState) {
    state = next
    onUpdate(state)
    await writeAtomic(file, state).catch(() => {})
  }

  function schedule() {
    if (timer !== undefined) clearTimer(timer)
    timer = undefined
    if (stopped || !state.enabled || !source) return
    // Up to 5 minutes of spread so restarts do not all land on the hour.
    const delay = nextFetchDelay(state, now(), Math.floor(random() * 300_000))
    timer = setTimer(() => void fetchNow(), delay)
  }

  async function fetchNow(): Promise<PriceState> {
    if (running) return running
    running = (async () => {
      if (!source) {
        await update({ ...state, lastError: missingSource })
        return state
      }
      const league = state.league
      try {
        const result = await source.load(league, fetchJson)
        if (result.leagues.length) state = { ...state, leagues: result.leagues }
        if (result.error) throw new Error(result.error)
        const quotes = result.quotes ?? []
        if (!quotes.length)
          throw new Error('返回里没有找到任何神廟奖励的价格。')
        const fetchedAt = new Date(now()).toISOString()
        await update(
          addSnapshot(
            state,
            {
              fetchedAt,
              league,
              source: source.name,
              quotes,
              rates: result.rates ?? {},
            },
            now(),
          ),
        )
      } catch (error) {
        await update(
          recordFailure(
            state,
            error instanceof Error ? error.message : String(error),
            now(),
          ),
        )
      }
      return state
    })().finally(() => {
      running = undefined
      schedule()
    })
    return running
  }

  return {
    get: () => state,
    async start() {
      try {
        state = parsePriceState(JSON.parse(await readFile(file, 'utf8')))
      } catch {
        state = initialPrices
      }
      if (!source) state = { ...state, lastError: missingSource }
      onUpdate(state)
      schedule()
      return state
    },
    async refresh(): Promise<PriceState> {
      if (!state.enabled || !canRefreshManually(state, now())) return state
      state = { ...state, lastManualAt: new Date(now()).toISOString() }
      return fetchNow()
    },
    async setOptions(options: { enabled?: boolean; league?: string }) {
      const league = options.league?.trim()
      const changed = !!league && league !== state.league
      await update({
        ...state,
        ...(options.enabled !== undefined && { enabled: options.enabled }),
        ...(league && { league }),
        ...(changed && { failures: 0 }),
      })
      if (changed && state.enabled && source) return fetchNow()
      schedule()
      return state
    },
    stop() {
      stopped = true
      if (timer !== undefined) clearTimer(timer)
    },
  }
}
