const knownRooms = [
  ['smithy', 'Smithy', '铁匠', '鐵匠', '铁匠铺', '鐵匠鋪'],
  ['golemworks', 'Golem Works', '魔像工坊'],
  ['depot', 'Depot', '仓库', '倉庫'],
  ['architect', 'Architect', '建筑师', '建築師'],
  ['entrance', 'Entrance', '入口'],
  ['path', 'Path'],
  ['corridor', 'Corridor'],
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

export function normalizeCards(values: string[]): string[] {
  const unique = new Map<string, string>()
  for (const value of values) {
    const kind = roomKind(value)
    if (kind && !unique.has(kind))
      unique.set(kind, value.trim().replace(/\s+/g, ' '))
  }
  return [...unique.values()]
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
