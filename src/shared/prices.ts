import { z } from 'zod'

// Temple rewards as PoE2DB lists them on the Atziri's Temple page (繁中 and English, checked
// 2026-12-13): https://poe2db.tw/tw/Atziris_Temple. Only these names are priced; the market
// itself (poe.ninja) is read at run time and nothing it returns is bundled.
export type RewardGroup = 'currency' | 'item' | 'unique'
export type RewardItem = {
  /** PoE2DB page slug, stable across languages. */
  id: string
  en: string
  tw: string
  group: RewardGroup
  /** PoE2DB icon, loaded at run time and never bundled. */
  icon?: string
}

const currencyIcon = (file: string) =>
  `https://cdn.poe2db.tw/image/Art/2DItems/Currency/IncursionCraftingOrbs/${file}.webp`

export const templeRewards: readonly RewardItem[] = [
  [
    'Core_Destabiliser',
    'Core Destabiliser',
    '核心擾亂器',
    'IncursionCoreDestabliser',
  ],
  [
    'Vaal_Armourers_Infuser',
    "Vaal Armourer's Infuser",
    '瓦爾護甲鍛造師的灌注器',
    'VaakArmourersScrap',
  ],
  [
    'Vaal_Blacksmiths_Infuser',
    "Vaal Blacksmith's Infuser",
    '瓦爾鐵匠的灌注器',
    'VaalBlacksmithsWhetstone',
  ],
  [
    'Vaal_Arcanists_Infuser',
    "Vaal Arcanist's Infuser",
    '瓦爾奧術師的灌注器',
    'VaalArcanistsEtcher',
  ],
  [
    'Vaal_Catalysing_Infuser',
    'Vaal Catalysing Infuser',
    '瓦爾催化灌注器',
    'VaalCatalyst',
  ],
  [
    'Kamasas_Orb_of_Sacrifice',
    "Kamasa's Orb of Sacrifice",
    '卡瑪薩奉獻寶珠',
    'IncursionCorruptionOrb3',
  ],
  [
    'Yuguls_Orb_of_Sacrifice',
    "Yugul's Orb of Sacrifice",
    '伊果奉獻寶珠',
    'IncursionCorruptionOrb4',
  ],
  [
    'Yaomacs_Orb_of_Sacrifice',
    "Yaomac's Orb of Sacrifice",
    '堯馬克奉獻寶珠',
    'IncursionCorruptionOrb1',
  ],
  [
    'Kopecs_Orb_of_Sacrifice',
    "Kopec's Orb of Sacrifice",
    '科佩克奉獻寶珠',
    'IncursionCorruptionOrb2',
  ],
  ['Architects_Orb', "Architect's Orb", '策匠石', 'IncursionGreaterVaalOrb'],
  [
    'Ancient_Infuser',
    'Ancient Infuser',
    '遠古灌注器',
    'IncursionAncientInfusion',
  ],
  [
    'Orb_of_Extraction',
    'Orb of Extraction',
    '萃取石',
    'IncursionSocketableExtractorCurrency',
  ],
  [
    'Crystallised_Corruption',
    'Crystallised Corruption',
    '結晶腐化',
    'IncursionCrystallisedCorruption',
  ],
  [
    'Vaal_Cultivation_Orb',
    'Vaal Cultivation Orb',
    '瓦爾栽培寶珠',
    'IncursionHistoricVaalOrb',
  ],
]
  .map(([id, en, tw, icon]): RewardItem => ({
    id,
    en,
    tw,
    group: 'currency',
    icon: currencyIcon(icon),
  }))
  .concat(
    (
      [
        ['Temple_Tablet', 'Temple Tablet', '神廟碑牌', 'item'],
        ['Quipolatls_Thesis', "Quipolatl's Thesis", '克特帕托的假說', 'item'],
        ['Jiquanis_Thesis', "Jiquani's Thesis", '吉卡尼的假說', 'item'],
        ['Guatelitzis_Thesis', "Guatelitzi's Thesis", '瓜特利斯的假說', 'item'],
        [
          'Citaqualotls_Thesis',
          "Citaqualotl's Thesis",
          '希特克拉多的假說',
          'item',
        ],
        ['Vaal_Siphoner', 'Vaal Siphoner', '瓦爾虹吸器', 'item'],
        ['Sacrificial_Regalia', 'Sacrificial Regalia', '獻祭法衣', 'item'],
        ['Drillneck', 'Drillneck', '穿心', 'unique'],
        ['Atziris_Rule', "Atziri's Rule", '阿茲里的統御', 'unique'],
        ['Atziris_Splendour', "Atziri's Splendour", '阿茲里的威權', 'unique'],
        ['Atziris_Step', "Atziri's Step", '阿茲里的金履', 'unique'],
        ['Atziris_Contempt', "Atziri's Contempt", '阿茲里的輕視', 'unique'],
        ['Flesh_Crucible', 'Flesh Crucible', '血肉坩堝', 'unique'],
      ] as const
    ).map(([id, en, tw, group]): RewardItem => ({ id, en, tw, group })),
  )

const normalizedName = (name: string) =>
  name.normalize('NFKC').toLowerCase().replace(/[’']/g, "'").trim()
const byName = new Map(
  templeRewards.flatMap((item) => [
    [normalizedName(item.en), item],
    [normalizedName(item.tw), item],
  ]),
)

/**
 * The Vaal Infusers the Masterwork Forge of a tier 3 or 4 Smithy works with, one per variant of the
 * bench (https://poe2db.tw/us/Atziris_Temple, checked 2026-12-28). Which variant a Smithy gets, and
 * how often, has no source, so the four are priced side by side and never averaged.
 */
export const smithyInfusers = [
  { id: 'Vaal_Blacksmiths_Infuser', short: '鐵匠' },
  { id: 'Vaal_Armourers_Infuser', short: '護甲鍛造師' },
  { id: 'Vaal_Arcanists_Infuser', short: '奧術師' },
  { id: 'Vaal_Catalysing_Infuser', short: '催化' },
] as const

/** The tracked reward a market entry names, by its English or 繁中 name. */
export function findReward(name: string): RewardItem | undefined {
  return byName.get(normalizedName(name))
}

export const defaultLeague = 'conquerorsofwraeclast'
export const priceInterval = 60 * 60 * 1000
export const manualCooldown = 5 * 60 * 1000
const retryDelays = [5 * 60 * 1000, 15 * 60 * 1000, priceInterval]
const keepFor = 7 * 24 * 60 * 60 * 1000
const staleAfter = 2 * priceInterval

const quote = z.object({
  id: z.string(),
  /** Price in `unit`, as the market states it. */
  value: z.number().finite().nonnegative(),
  unit: z.string(),
  /** Relative change over the market's last 7 days, 0.25 for +25%. */
  change7d: z.number().finite().optional(),
  /** Traded per hour, in `unit`. */
  volume: z.number().finite().nonnegative().optional(),
})
const league = z.object({ url: z.string(), name: z.string() })
const snapshot = z.object({
  fetchedAt: z.string(),
  league: z.string(),
  source: z.string(),
  quotes: z.array(quote),
  /** How many of each currency one `unit` buys at fetch time, e.g. { chaos: 20 }. */
  rates: z.record(z.string(), z.number().finite().positive()).default({}),
})
export const priceStateSchema = z.object({
  enabled: z.boolean().default(true),
  league: z.string().trim().min(1).default(defaultLeague),
  /** Leagues the market lists, for the league picker. */
  leagues: z.array(league).default([]),
  snapshots: z.array(snapshot).default([]),
  lastAttemptAt: z.string().optional(),
  lastManualAt: z.string().optional(),
  lastError: z.string().optional(),
  failures: z.number().int().nonnegative().default(0),
})
export type PriceQuote = z.infer<typeof quote>
export type PriceLeague = z.infer<typeof league>
export type PriceSnapshot = z.infer<typeof snapshot>
export type PriceState = z.infer<typeof priceStateSchema>

export const initialPrices: PriceState = priceStateSchema.parse({})

export function parsePriceState(value: unknown): PriceState {
  const parsed = priceStateSchema.safeParse(value)
  return parsed.success ? parsed.data : initialPrices
}

const time = (value?: string) => (value ? Date.parse(value) || 0 : 0)

export function latestSnapshot(state: PriceState): PriceSnapshot | undefined {
  return state.snapshots.filter(({ league }) => league === state.league).at(-1)
}

/** Milliseconds until the next scheduled fetch: hourly, sooner after a failure. */
export function nextFetchDelay(
  state: PriceState,
  now: number,
  jitter = 0,
): number {
  const last = Math.max(
    time(latestSnapshot(state)?.fetchedAt),
    time(state.lastAttemptAt),
  )
  const wait = state.failures
    ? retryDelays[Math.min(state.failures, retryDelays.length) - 1]
    : priceInterval
  return Math.max(0, last + wait + jitter - now)
}

export function canRefreshManually(state: PriceState, now: number): boolean {
  return now - time(state.lastManualAt) >= manualCooldown
}

export function isStale(state: PriceState, now: number): boolean {
  const latest = latestSnapshot(state)
  return !latest || now - time(latest.fetchedAt) > staleAfter
}

/** Adds a fetched snapshot and drops what is older than 7 days. */
export function addSnapshot(
  state: PriceState,
  next: PriceSnapshot,
  now: number,
): PriceState {
  return {
    ...state,
    snapshots: [...state.snapshots, next].filter(
      ({ fetchedAt }) => now - time(fetchedAt) <= keepFor,
    ),
    lastAttemptAt: next.fetchedAt,
    lastError: undefined,
    failures: 0,
  }
}

export function recordFailure(
  state: PriceState,
  error: string,
  now: number,
): PriceState {
  return {
    ...state,
    lastAttemptAt: new Date(now).toISOString(),
    lastError: error,
    failures: state.failures + 1,
  }
}

/** Relative change against the snapshot closest to 24 hours before the latest one. */
export function change24h(state: PriceState, id: string): number | undefined {
  const latest = latestSnapshot(state)
  const current = latest?.quotes.find((entry) => entry.id === id)
  if (!latest || !current) return undefined
  const target = time(latest.fetchedAt) - 24 * priceInterval
  const earlier = state.snapshots
    .filter(
      ({ league, fetchedAt }) =>
        league === state.league &&
        time(fetchedAt) <= target + priceInterval / 2,
    )
    .at(-1)
    ?.quotes.find((entry) => entry.id === id && entry.unit === current.unit)
  if (!earlier || !earlier.value) return undefined
  return current.value / earlier.value - 1
}

function amount(value: number) {
  return value >= 100
    ? value.toFixed(0)
    : value >= 10
      ? value.toFixed(1)
      : value.toPrecision(2)
}

/**
 * A price in the largest currency it reaches: d (神聖石) from 1 divine, else c (混沌石) from 1 chaos,
 * else e (崇高石). `rates` says how many chaos and exalted one divine buys, as poe.ninja gives them.
 */
export function formatPrice(
  value: number,
  unit: string,
  rates: Record<string, number>,
): string {
  const divine = unit === 'divine' ? value : rates[unit] && value / rates[unit]
  if (divine === undefined || divine === 0 || !Number.isFinite(divine))
    return value === 0 ? '0' : `${amount(value)} ${unit}`
  if (divine >= 1) return `${amount(divine)}d`
  const chaos = rates.chaos && divine * rates.chaos
  if (chaos && chaos >= 1) return `${amount(chaos)}c`
  const exalted = rates.exalted && divine * rates.exalted
  return exalted ? `${amount(exalted)}e` : `${amount(divine)}d`
}

/** What `count` tier 3 or 4 Smithies are worth per run at the latest prices, one Infuser each. */
export function smithyValue(
  state: PriceState,
  count: number,
  now: number,
): string[] {
  const latest = latestSnapshot(state)
  if (!latest) return ['灌注器还没有市价，拿到后会显示在这里。']
  const { rates } = latest
  const priced = smithyInfusers
    .flatMap(({ id, short }) => {
      const entry = latest.quotes.find((quote) => quote.id === id)
      return entry ? [{ ...entry, short }] : []
    })
    .sort((a, b) => b.value - a.value)
  if (!priced.length) return ['市价里没有瓦爾灌注器。']
  const [top, low] = [priced[0], priced[priced.length - 1]]
  const show = (value: number) => formatPrice(value, top.unit, rates)
  const complete = priced.length === smithyInfusers.length
  return [
    `瓦爾灌注器市价${isStale(state, now) ? '（超过 2 小时没更新）' : ''}：${priced.map(({ short, value }) => `${short} ${show(value)}`).join('、')}。每间出哪一种还没有依据。`,
    ...(count && complete
      ? [
          `按每间出 1 个算，${count} 间一轮值 ${show(low.value * count)} 到 ${show(top.value * count)}。`,
        ]
      : []),
  ]
}
