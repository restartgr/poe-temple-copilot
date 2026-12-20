import { describe, expect, it } from 'vitest'
import { loadPlaybooks } from '../src/main/storage'
import { catalogRoom } from '../src/shared/rooms'
import { includesVersion } from '../src/shared/version'

describe('shipped strategy packs', () => {
  it('load without warnings and only name rooms from the PoE2DB catalog', async () => {
    const { packs, warnings } = await loadPlaybooks('strategies')
    expect(warnings).toEqual([])
    expect(packs.map(({ id }) => id).sort()).toEqual([
      'monster-snake',
      'queen-rush',
      'smithy-hydra',
    ])
    for (const pack of packs) {
      for (const version of [
        '0.5.5',
        '0.5.5h',
        '1.0',
        '1.0.0',
        '1.0.0b',
        'v1.0D',
      ]) {
        expect(includesVersion(version, pack.candidateVersions)).toBe(true)
      }
      expect(includesVersion('1.0.1', pack.candidateVersions)).toBe(false)
      const names = [
        ...(pack.hydra?.chain ?? []),
        ...(pack.snake
          ? [
              pack.snake.outer.card,
              ...pack.snake.outer.anchors,
              ...(pack.snake.outer.alternates ?? []).flatMap(
                ({ card, anchors }) => [card, ...anchors],
              ),
            ]
          : []),
      ]
      for (const name of names) expect(catalogRoom(name), name).toBeDefined()
    }
  })
})
