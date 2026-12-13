import { z } from 'zod'
import { findReward, type PriceLeague, type PriceQuote } from '../shared/prices'
import type { PriceSource } from './prices'

// poe.ninja's PoE2 economy API, as read from real responses on 2026-12-13:
// - /poe2/api/data/index-state lists leagues as { name, url } under economyLeagues.
// - /poe2/api/economy/exchange/current/overview?league=<name>&type=Currency takes the league
//   name ("Conquerors of Wraeclast"), not the URL slug (the slug returns empty lists).
//   items[] holds { id, name }; lines[] holds { id, primaryValue, volumePrimaryValue,
//   sparkline.totalChange }; core.primary names the unit of primaryValue (divine) and
//   core.rates says how many of each other currency one primary buys.
// Checked against the site: Kopec's Orb of Sacrifice 0.2674 divine × 20.2 chaos = 5.4 chaos,
// as poe.ninja's Value column showed. All 14 temple currencies and Vaal Siphoner are listed
// under type=Currency. Only tracked temple rewards are kept.
const base = 'https://poe.ninja/poe2/api'

const indexState = z.object({
  economyLeagues: z.array(z.object({ name: z.string(), url: z.string() })),
})

const overview = z.object({
  core: z.object({
    primary: z.string(),
    rates: z.record(z.string(), z.number()).default({}),
  }),
  items: z.array(z.object({ id: z.string(), name: z.string() })),
  lines: z.array(
    z.object({
      id: z.string(),
      primaryValue: z.number().nullish(),
      volumePrimaryValue: z.number().nullish(),
      sparkline: z.object({ totalChange: z.number().nullish() }).nullish(),
    }),
  ),
})

export function parseLeagues(json: unknown): PriceLeague[] {
  return indexState
    .parse(json)
    .economyLeagues.map(({ name, url }) => ({ name, url }))
}

/** The league's API name, by its URL slug or its name. */
export function leagueName(
  leagues: PriceLeague[],
  league: string,
): string | undefined {
  const wanted = league.trim().toLowerCase()
  return leagues.find(
    ({ name, url }) =>
      url.toLowerCase() === wanted || name.toLowerCase() === wanted,
  )?.name
}

export function parseOverview(json: unknown): {
  quotes: PriceQuote[]
  rates: Record<string, number>
} {
  const { core, items, lines } = overview.parse(json)
  const names = new Map(items.map(({ id, name }) => [id, name]))
  const quotes = lines.flatMap((line): PriceQuote[] => {
    const reward = findReward(names.get(line.id) ?? '')
    const value = line.primaryValue
    if (!reward || value == null || !Number.isFinite(value) || value < 0)
      return []
    const change = line.sparkline?.totalChange
    const volume = line.volumePrimaryValue
    return [
      {
        id: reward.id,
        value,
        unit: core.primary,
        ...(change != null &&
          Number.isFinite(change) && { change7d: change / 100 }),
        ...(volume != null &&
          Number.isFinite(volume) &&
          volume >= 0 && { volume }),
      },
    ]
  })
  const rates = Object.fromEntries(
    Object.entries(core.rates).filter(
      ([, rate]) => Number.isFinite(rate) && rate > 0,
    ),
  )
  return { quotes, rates }
}

export const ninjaSource: PriceSource = {
  name: 'poe.ninja',
  async load(league, fetchJson) {
    const leagues = parseLeagues(await fetchJson(`${base}/data/index-state`))
    const name = leagueName(leagues, league)
    if (!name)
      return {
        leagues,
        error: `poe.ninja 目前没有「${league}」这个赛季，请在列表里重新选择。`,
      }
    const params = new URLSearchParams({ league: name, type: 'Currency' })
    const { quotes, rates } = parseOverview(
      await fetchJson(`${base}/economy/exchange/current/overview?${params}`),
    )
    return { leagues, quotes, rates }
  },
}
