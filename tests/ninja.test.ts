import { describe, expect, it } from 'vitest'
import {
  leagueName,
  ninjaSource,
  parseLeagues,
  parseOverview,
} from '../src/main/ninja'

// Synthetic responses in the shape poe.ninja's PoE2 API returns; every number is made up.
const indexState = {
  economyLeagues: [
    { name: 'Synthetic League', url: 'syntheticleague', hardcore: false },
    { name: 'HC Synthetic League', url: 'syntheticleaguehc', hardcore: true },
  ],
  buildLeagues: [],
}
const overview = {
  core: {
    items: [],
    rates: { exalted: 100, chaos: 20, broken: 0 },
    primary: 'divine',
    secondary: 'chaos',
  },
  items: [
    { id: 'architects-orb', name: "Architect's Orb", category: 'Currency' },
    { id: 'kopecs-orb-of-sacrifice', name: "Kopec's Orb of Sacrifice" },
    { id: 'vaal-siphoner', name: 'Vaal Siphoner' },
    { id: 'alch', name: 'Orb of Alchemy' },
    { id: 'core-destabiliser', name: 'Core Destabiliser' },
  ],
  lines: [
    {
      id: 'architects-orb',
      primaryValue: 0.5,
      volumePrimaryValue: 3,
      sparkline: { totalChange: 25, data: [null, 0, 25] },
    },
    { id: 'kopecs-orb-of-sacrifice', primaryValue: 0.25, sparkline: null },
    { id: 'vaal-siphoner', primaryValue: 0.01, volumePrimaryValue: 0.5 },
    { id: 'alch', primaryValue: 0.01 },
    { id: 'core-destabiliser', primaryValue: null },
  ],
}

describe('poe.ninja adapter', () => {
  it('reads leagues and resolves a URL slug to the name the API wants', () => {
    const leagues = parseLeagues(indexState)
    expect(leagues).toEqual([
      { name: 'Synthetic League', url: 'syntheticleague' },
      { name: 'HC Synthetic League', url: 'syntheticleaguehc' },
    ])
    expect(leagueName(leagues, 'syntheticleague')).toBe('Synthetic League')
    expect(leagueName(leagues, 'synthetic league')).toBe('Synthetic League')
    expect(leagueName(leagues, 'missing')).toBeUndefined()
  })

  it('keeps tracked temple rewards only, in the primary unit', () => {
    expect(parseOverview(overview)).toEqual({
      rates: { exalted: 100, chaos: 20 },
      quotes: [
        {
          id: 'Architects_Orb',
          value: 0.5,
          unit: 'divine',
          change7d: 0.25,
          volume: 3,
        },
        { id: 'Kopecs_Orb_of_Sacrifice', value: 0.25, unit: 'divine' },
        { id: 'Vaal_Siphoner', value: 0.01, unit: 'divine', volume: 0.5 },
      ],
    })
  })

  it('rejects a response without the expected fields', () => {
    expect(() => parseOverview({ lines: [] })).toThrow()
    expect(() => parseLeagues({})).toThrow()
  })

  it('asks for the league by name and reports an unknown league', async () => {
    const urls: string[] = []
    const fetchJson = async (url: string) => {
      urls.push(url)
      return url.endsWith('/index-state') ? indexState : overview
    }
    const result = await ninjaSource.load('syntheticleague', fetchJson)
    expect(urls).toEqual([
      'https://poe.ninja/poe2/api/data/index-state',
      'https://poe.ninja/poe2/api/economy/exchange/current/overview?league=Synthetic+League&type=Currency',
    ])
    expect(result.quotes).toHaveLength(3)
    const missing = await ninjaSource.load('gone', fetchJson)
    expect(missing.error).toContain('gone')
    expect(missing.quotes).toBeUndefined()
    expect(missing.leagues).toHaveLength(2)
  })
})
