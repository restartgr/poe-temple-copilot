const knownRooms = [
  [
    'smithy',
    'Smithy',
    '铁匠',
    '鐵匠',
    '铁匠铺',
    '鐵匠鋪',
    '鑄造師',
    '铸造师',
    'Bronzeworks',
    'Chamber of Iron',
    'Golden Forge',
    'Immaculate Forge',
    '青銅工坊',
    '青铜工坊',
    '鋼鍛之室',
    '黄金工坊',
    '黃金工坊',
  ],
  [
    'golemworks',
    'Golem Works',
    '魔像工坊',
    'Workshop',
    'Automaton Lab',
    '工坊',
  ],
  ['depot', 'Depot', '仓库', '倉庫', 'Armoury', '軍械庫', '军械库'],
  [
    'architect',
    'Architect',
    '建筑师',
    '建築師',
    "Architect's Chamber",
    '皇家建筑师',
    '皇家建築師',
    '建築師密室',
    '建筑师密室',
  ],
  ['entrance', 'Entrance', 'Foyer', '入口'],
  [
    'commander',
    'Commander',
    "Commander's Chamber",
    "Commander's Hall",
    '指挥官',
    '指揮官',
  ],
  ['garrison', 'Garrison', 'Guardhouse', '驻军', '駐軍'],
  ['transcendent barracks', 'Transcendent Barracks', 'Steelflesh Quarters'],
  ['generator', 'Generator', 'Dynamo', '發電機', '发电机'],
  ['path', 'Path', 'Corridor', '通道', '走廊', '路徑', '路径', '道路'],
  [
    'royal access chamber',
    '觐见厅',
    '覲見廳',
    '皇家觐见厅',
    '皇家覲見廳',
    'Royal Access Chamber',
    '皇家通道室',
    '皇家通道',
  ],
  ["atziri's chamber", "Atziri's Chamber", '阿茲里的密室', '阿兹里的密室'],
]

const aliases = new Map(
  knownRooms.flatMap(([kind, ...names]) =>
    [kind, ...names].map((name) => [name.toLowerCase(), kind] as const),
  ),
)
export const roomSuggestions = knownRooms.map(([, name]) => name)

export function roomKind(value: string): string {
  const name = value.trim().replace(/\s+/g, ' ').toLowerCase()
  return aliases.get(name) ?? name
}

export function cleanCards(values: string[]): string[] {
  return values
    .map((value) => value.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
}

export function uniqueCardTypes(cards: string[]): string[] {
  const unique = new Map<string, string>()
  for (const card of cleanCards(cards)) {
    const kind = roomKind(card)
    if (!unique.has(kind)) unique.set(kind, card)
  }
  return [...unique.values()]
}

export function mergeObservedCards(
  previous: string[],
  current: string[],
): string[] {
  const remaining = new Map<string, number>()
  for (const card of previous) {
    const kind = roomKind(card)
    remaining.set(kind, (remaining.get(kind) ?? 0) + 1)
  }
  return [
    ...previous,
    ...current.filter((card) => {
      const kind = roomKind(card)
      const copies = remaining.get(kind) ?? 0
      if (!copies) return true
      remaining.set(kind, copies - 1)
      return false
    }),
  ]
}

export function isCellInBounds(id: string, size: number): boolean {
  return (
    /^(0|[1-9]\d*),(0|[1-9]\d*)$/.test(id) &&
    id.split(',').every((part) => Number(part) < size)
  )
}

export function adjacent(a: string, b: string): boolean {
  const [row, col] = a.split(',').map(Number)
  const [otherRow, otherCol] = b.split(',').map(Number)
  return Math.abs(row - otherRow) + Math.abs(col - otherCol) === 1
}
