import type { Board, TempleTalent } from '../shared/model'
import { roomKind } from '../shared/rooms'
import { tierAt } from './engine'
import { growthTiers } from './growth'
import { adjacentOffsets, offsetCell } from './placements'

/**
 * What each room adds to the whole temple by tier, as listed (checked 2026-12-28):
 * https://poe2db.tw/tw/Atziris_Temple . Legion and Transcendent Barracks have no tier 1 entry.
 */
export const bonusLabels = {
  packs: '怪物群數量',
  rare: '稀有怪物數量',
  magic: '魔法怪物數量',
  rareMods: '稀有怪物多一条詞綴的機率',
  normalEffect: '普通怪物的效用',
  rareEffect: '稀有怪物的效用',
  uniqueEffect: '傳奇怪物的效用',
  humanoidEffect: '人形怪物的效用',
  constructEffect: '創造物怪物的效用',
  experience: '怪物經驗',
  rarity: '怪物掉落物品稀有度',
  chestRarity: '箱子物品稀有度',
  rareChests: '稀有箱子數量',
  gold: '金幣掉落量',
} as const
export type BonusKey = keyof typeof bonusLabels
export const bonusGroups: { title: string; keys: BonusKey[] }[] = [
  {
    title: '掉落',
    keys: ['rarity', 'chestRarity', 'rareChests', 'gold'],
  },
  {
    title: '怪物',
    keys: [
      'packs',
      'rare',
      'magic',
      'rareMods',
      'rareEffect',
      'uniqueEffect',
      'humanoidEffect',
      'constructEffect',
      'normalEffect',
      'experience',
    ],
  },
]

const listed: Record<string, Partial<Record<BonusKey, number[]>>> = {
  garrison: { packs: [8, 12, 16, 20], normalEffect: [0, 10, 15, 18] },
  commander: { rareEffect: [10, 25, 35, 40] },
  armoury: { humanoidEffect: [10, 25, 35, 40] },
  smithy: { chestRarity: [15, 30, 45, 50] },
  generator: { constructEffect: [10, 25, 35, 40] },
  'legion barracks': { rare: [0, 25, 35, 40] },
  'transcendent barracks': { magic: [0, 25, 35, 40] },
  'synthflesh lab': { experience: [10, 20, 30, 35] },
  'flesh surgeon': { uniqueEffect: [10, 20, 30, 35] },
  'alchemy lab': { rarity: [10, 25, 35, 40], gold: [0, 0, 50, 60] },
  'corruption chamber': { rareMods: [10, 25, 35, 40] },
  'sacrificial chamber': { rareChests: [15, 30, 45, 50] },
  'treasure vault': { rarity: [25] },
}

/** Rooms that raise the bonuses of other kinds, by tier. */
const boosters: Record<string, readonly string[]> = {
  'golem works': [
    'garrison',
    'commander',
    'armoury',
    'smithy',
    'legion barracks',
  ],
  spymaster: [
    'generator',
    'synthflesh lab',
    'flesh surgeon',
    'transcendent barracks',
    'alchemy lab',
  ],
  thaumaturge: ['corruption chamber', 'treasure vault', 'sacrificial chamber'],
}
const boostByTier = [8, 15, 22, 25]

/**
 * How much each copy of a kind from the 4th on still counts, per copy. Sources disagree and the game
 * states none: the Wiki has 0.9, a-temple-solver 0.5 after a change it calls a nerf.
 */
const repeats = [0.5, 0.9] as const

export type Bonuses = {
  /** Lowest and highest total in percent; equal unless a kind has four or more copies. */
  totals: Partial<Record<BonusKey, [low: number, high: number]>>
  /** Extra effect on the kinds each booster room serves. */
  boosts: { kind: string; value: [low: number, high: number] }[]
  /** Percent from Xipocado's Machinations and rooms counted by Efficient Arteries. */
  different: number
  surrounded: number
  /** Whether any kind has four or more copies, so the totals are a range. */
  repeated: boolean
}

function sum(
  rooms: { kind: string; tier: number; full: boolean }[],
  general: number,
  arteries: boolean,
  repeat: number,
) {
  const seen = new Map<string, number>()
  // Copies beyond the third count less, so the best ones go first.
  const scaled = [...rooms]
    .sort((a, b) => b.tier - a.tier || Number(b.full) - Number(a.full))
    .map((room) => {
      const before = seen.get(room.kind) ?? 0
      seen.set(room.kind, before + 1)
      return { ...room, scale: repeat ** Math.max(0, before - 2) }
    })
  const boosts = Object.keys(boosters).map((kind) => ({
    kind,
    value: scaled
      .filter((room) => room.kind === kind)
      .reduce((all, { tier, scale }) => all + boostByTier[tier - 1] * scale, 0),
  }))
  const totals: Partial<Record<BonusKey, number>> = {}
  for (const { kind, tier, full, scale } of scaled) {
    const boost =
      general +
      (arteries && full ? 15 : 0) +
      boosts.reduce(
        (all, item) =>
          boosters[item.kind].includes(kind) ? all + item.value : all,
        0,
      )
    for (const [key, values] of Object.entries(listed[kind] ?? {})) {
      const value = values[Math.min(tier, values.length) - 1]
      if (value)
        totals[key as BonusKey] =
          (totals[key as BonusKey] ?? 0) + value * scale * (1 + boost / 100)
    }
  }
  return { totals, boosts }
}

/** The listed bonuses of the rooms linked to the Foyer, with the temple talents taken. */
export function templeBonuses(
  board: Board,
  talents: readonly TempleTalent[] = board.templeTalents ?? [],
): Bonuses {
  const linked = growthTiers(board)
  const rooms = board.rooms
    .filter(
      ({ id, type }) =>
        linked.has(id) && (listed[roomKind(type)] || boosters[roomKind(type)]),
    )
    .map(({ id, type }) => ({
      kind: roomKind(type),
      tier: tierAt(board, id) ?? 1,
      full: adjacentOffsets.every((delta) => linked.has(offsetCell(id, delta))),
    }))
  // The Foyer counts as one kind, as sulozor's planner shows (three kinds of room give 4%).
  const different = rooms.length
    ? new Set(rooms.map(({ kind }) => kind)).size + 1
    : 0
  const general =
    (talents.includes('relays') ? 10 : 0) +
    (talents.includes('machinations') ? different : 0)
  const [low, high] = repeats.map((repeat) =>
    sum(rooms, general, talents.includes('arteries'), repeat),
  )
  return {
    totals: Object.fromEntries(
      Object.entries(high.totals).map(([key, value]) => [
        key,
        [Math.round(low.totals[key as BonusKey] ?? 0), Math.round(value)],
      ]),
    ),
    boosts: high.boosts.flatMap(({ kind, value }, index) =>
      value
        ? [
            {
              kind,
              value: [Math.round(low.boosts[index].value), Math.round(value)],
            },
          ]
        : [],
    ),
    different,
    surrounded: rooms.filter(({ full }) => full).length,
    repeated: rooms.some(
      ({ kind }) => rooms.filter((room) => room.kind === kind).length > 3,
    ),
  }
}
