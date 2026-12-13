import { readFile } from 'node:fs/promises'
import {
  addSnapshot,
  canRefreshManually,
  initialPrices,
  nextFetchDelay,
  parsePriceState,
  recordFailure,
  type PriceQuote,
  type PriceState,
} from '../shared/prices'
import { writeAtomic } from './storage'

export type PriceSource = {
  /** Shown to the player next to the prices. */
  name: string
  url(league: string): string
  /** Turns the market's JSON into quotes for tracked rewards only. */
  parse(json: unknown): PriceQuote[]
}

// poe.ninja's JSON has not been read from a real response yet: the site answers this project's
// build machine with a Cloudflare challenge, and the field names must not be guessed. Until a
// real response is checked, no market is wired in and the price panel says so.
export const marketSource: PriceSource | undefined = undefined
export const missingSource =
  '价格来源待接入：还没有核对过 poe.ninja 的接口返回格式。'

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
        const quotes = source.parse(await fetchJson(source.url(league)))
        if (!quotes.length)
          throw new Error('返回里没有找到任何神廟奖励的价格。')
        const fetchedAt = new Date(now()).toISOString()
        await update(
          addSnapshot(
            state,
            { fetchedAt, league, source: source.name, quotes },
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
