import type { Board, Playbook } from '../shared/model'
const canonical = (
  b: Pick<Board, 'rooms' | 'edges' | 'cards' | 'badges' | 'size'>,
) =>
  JSON.stringify({
    rooms: [...b.rooms]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((r) => [r.id, r.type, r.tier, r.locked]),
    edges: b.edges.map((e) => [...e].sort().join(':')).sort(),
    cards: [...b.cards].sort(),
    badges: b.badges,
    size: b.size,
  })
export function advise(board: Board, packs: Playbook[]): string[] {
  return packs
    .filter((p) => p.id === board.strategy)
    .flatMap((p) =>
      p.rules
        .filter(
          (r) =>
            r.enabled &&
            r.evidence === 'verified' &&
            r.version === board.version &&
            r.source &&
            r.timestamp &&
            canonical(r.match) === canonical(board),
        )
        .map(
          (r) =>
            r.advice +
            ' [' +
            p.version +
            ' / ' +
            r.id +
            ' / ' +
            r.source +
            ' @ ' +
            r.timestamp +
            ']',
        ),
    )
}
