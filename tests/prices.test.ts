import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createPriceService,
  missingSource,
  type PriceSource,
} from '../src/main/prices'
import {
  addSnapshot,
  canRefreshManually,
  change24h,
  formatPrice,
  findReward,
  initialPrices,
  isStale,
  nextFetchDelay,
  parsePriceState,
  priceInterval,
  recordFailure,
  smithyInfusers,
  smithyValue,
  templeRewards,
  type PriceState,
} from '../src/shared/prices'

// Synthetic market data only: made-up numbers in a made-up shape, never a real response.
const hour = priceInterval
const at = (ms: number) => new Date(ms).toISOString()
const t0 = Date.parse('2026-01-01T00:00:00.000Z')
const snapshotAt = (ms: number, value: number, league = 'synthetic') => ({
  fetchedAt: at(ms),
  league,
  source: 'synthetic',
  quotes: [{ id: 'Architects_Orb', value, unit: 'ex' }],
  rates: {},
})

describe('temple reward list', () => {
  it('holds the PoE2DB groups without duplicates', () => {
    const count = (group: string) =>
      templeRewards.filter((item) => item.group === group).length
    expect([count('currency'), count('item'), count('unique')]).toEqual([
      14, 7, 6,
    ])
    expect(new Set(templeRewards.map(({ id }) => id)).size).toBe(27)
  })

  it('matches English and 繁中 names', () => {
    expect(findReward('策匠石')?.id).toBe('Architects_Orb')
    expect(findReward(' architect’s orb ')?.id).toBe('Architects_Orb')
    expect(findReward('Vaal Orb')).toBeUndefined()
  })
})

describe('price schedule and cache', () => {
  const state: PriceState = { ...initialPrices, league: 'synthetic' }

  it('waits an hour after a success and backs off after failures', () => {
    const fetched = addSnapshot(state, snapshotAt(t0, 1), t0)
    expect(nextFetchDelay(fetched, t0)).toBe(hour)
    expect(nextFetchDelay(initialPrices, t0)).toBe(0)
    let failed = recordFailure(fetched, 'x', t0)
    expect(nextFetchDelay(failed, t0)).toBe(5 * 60 * 1000)
    failed = recordFailure(failed, 'x', t0)
    expect(nextFetchDelay(failed, t0)).toBe(15 * 60 * 1000)
    failed = recordFailure(recordFailure(failed, 'x', t0), 'x', t0)
    expect(nextFetchDelay(failed, t0)).toBe(hour)
  })

  it('keeps 7 days, flags stale prices and computes the 24 hour change', () => {
    let next = state
    for (let h = 0; h <= 8 * 24; h += 1)
      next = addSnapshot(
        next,
        snapshotAt(t0 + h * hour, 1 + h / 24),
        t0 + h * hour,
      )
    const end = t0 + 8 * 24 * hour
    expect(next.snapshots.length).toBe(7 * 24 + 1)
    expect(change24h(next, 'Architects_Orb')).toBeCloseTo(9 / 8 - 1)
    expect(change24h(next, 'Ancient_Infuser')).toBeUndefined()
    expect(isStale(next, end + hour)).toBe(false)
    expect(isStale(next, end + 3 * hour)).toBe(true)
    expect(isStale({ ...next, league: 'other' }, end)).toBe(true)
  })

  it('limits manual refreshes and reads damaged caches as empty', () => {
    expect(canRefreshManually(state, t0)).toBe(true)
    const pressed = { ...state, lastManualAt: at(t0) }
    expect(canRefreshManually(pressed, t0 + 60_000)).toBe(false)
    expect(canRefreshManually(pressed, t0 + 5 * 60_000)).toBe(true)
    expect(parsePriceState({ snapshots: 'broken' })).toEqual(initialPrices)
  })
})

describe('price service', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'temple-prices-'))
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  function harness(
    source: PriceSource | undefined,
    fetchJson: (url: string) => Promise<unknown> = async () => ({}),
  ) {
    let clock = t0
    const timers: { run: () => void; ms: number }[] = []
    const updates: PriceState[] = []
    const service = createPriceService({
      file: join(dir, 'prices.json'),
      source,
      fetchJson,
      onUpdate: (state) => updates.push(state),
      now: () => clock,
      random: () => 0,
      setTimer: (run, ms) => timers.push({ run, ms }),
      clearTimer: () => {},
    })
    return {
      service,
      timers,
      updates,
      tick: (ms: number) => (clock += ms),
    }
  }

  const source: PriceSource = {
    name: 'synthetic market',
    load: async (league, fetchJson) => {
      const json = (await fetchJson(`https://example.invalid/${league}`)) as {
        rows: { name: string; price: number }[]
      }
      return {
        leagues: [{ url: league, name: league }],
        rates: { chaos: 10 },
        quotes: json.rows.flatMap(({ name, price }) => {
          const item = findReward(name)
          return item ? [{ id: item.id, value: price, unit: 'ex' }] : []
        }),
      }
    },
  }

  it('says the market is not wired in and never fetches without a source', async () => {
    const { service, timers } = harness(undefined)
    const state = await service.start()
    expect(state.lastError).toBe(missingSource)
    expect(timers).toEqual([])
    expect((await service.refresh()).snapshots).toEqual([])
  })

  it('fetches at start, saves the cache and schedules the next hour', async () => {
    const urls: string[] = []
    const { service, timers, tick } = harness(source, async (url) => {
      urls.push(url)
      return {
        rows: [
          { name: '策匠石', price: 3 },
          { name: 'Unknown', price: 9 },
        ],
      }
    })
    await service.start()
    expect(timers[0].ms).toBe(0)
    await service.refresh()
    const state = service.get()
    expect(urls[0]).toBe('https://example.invalid/conquerorsofwraeclast')
    expect(state.snapshots.at(-1)?.quotes).toEqual([
      { id: 'Architects_Orb', value: 3, unit: 'ex' },
    ])
    expect(timers.at(-1)?.ms).toBe(hour)
    const saved = parsePriceState(
      JSON.parse(await readFile(join(dir, 'prices.json'), 'utf8')),
    )
    expect(saved.snapshots.length).toBe(state.snapshots.length)
    tick(60_000)
    await service.refresh()
    expect(urls.length).toBe(1)
    tick(5 * 60_000)
    await service.refresh()
    expect(urls.length).toBe(2)
  })

  it('keeps the last prices and records the error when a fetch fails', async () => {
    await writeFile(
      join(dir, 'prices.json'),
      JSON.stringify({
        ...initialPrices,
        snapshots: [snapshotAt(t0 - 2 * hour, 2, 'conquerorsofwraeclast')],
      }),
    )
    const { service, timers } = harness(source, async () => {
      throw new Error('HTTP 403')
    })
    await service.start()
    await service.refresh()
    const state = service.get()
    expect(state.lastError).toBe('HTTP 403')
    expect(state.failures).toBe(1)
    expect(state.snapshots.length).toBe(1)
    expect(timers.at(-1)?.ms).toBe(5 * 60 * 1000)
  })
})

describe('price format', () => {
  const rates = { chaos: 20, exalted: 100 }
  it('uses d from 1 divine, c from 1 chaos and e below', () => {
    expect(formatPrice(2.5, 'divine', rates)).toBe('2.5d')
    expect(formatPrice(1, 'divine', rates)).toBe('1.0d')
    expect(formatPrice(0.5, 'divine', rates)).toBe('10.0c')
    expect(formatPrice(0.05, 'divine', rates)).toBe('1.0c')
    expect(formatPrice(0.01, 'divine', rates)).toBe('1.0e')
    expect(formatPrice(0.002, 'divine', rates)).toBe('0.20e')
    expect(formatPrice(40, 'chaos', rates)).toBe('2.0d')
    expect(formatPrice(0.5, 'divine', {})).toBe('0.50d')
    expect(formatPrice(3, 'ex', {})).toBe('3.0 ex')
  })
})

describe('smithy value', () => {
  const at = '2026-01-01T00:00:00.000Z'
  const now = Date.parse(at)
  const ids = smithyInfusers.map(({ id }) => id)
  const state = (values: number[]) =>
    addSnapshot(
      initialPrices,
      {
        fetchedAt: at,
        league: initialPrices.league,
        source: 'test',
        quotes: values.map((value, index) => ({
          id: ids[index],
          value,
          unit: 'divine',
        })),
        rates: { chaos: 20 },
      },
      now,
    )

  it('names four rewards the market panel tracks', () => {
    for (const id of ids)
      expect(templeRewards.some((item) => item.id === id)).toBe(true)
  })

  it('gives the lowest and highest total, dearest first', () => {
    expect(smithyValue(state([2, 0.5, 1, 4]), 3, now)).toEqual([
      '瓦爾灌注器市价：催化 4.0d、鐵匠 2.0d、奧術師 1.0d、護甲鍛造師 10.0c。每间出哪一种还没有依据。',
      '按每间出 1 个算，3 间一轮值 1.5d 到 12.0d。',
    ])
  })

  it('gives no total without a Smithy or without all four prices', () => {
    expect(smithyValue(state([2, 1, 1, 4]), 0, now)).toHaveLength(1)
    expect(smithyValue(state([2]), 3, now)).toHaveLength(1)
    expect(smithyValue(initialPrices, 3, now)[0]).toContain('还没有市价')
  })

  it('says when the prices are old', () => {
    expect(smithyValue(state([2]), 1, now + 3 * 3600_000)[0]).toContain(
      '超过 2 小时没更新',
    )
  })
})
