import { describe, expect, it } from 'vitest'
import {
  anchorFor,
  bestMoves,
  planHand,
  quipolatlCells,
  quipolatlTarget,
} from '../src/advisor/engine'
import {
  initial,
  type Board,
  type Playbook,
  type Room,
} from '../src/shared/model'

// Synthetic boards only. Coordinates are row,col; the Foyer touches 8,4.
const hydraPack: Playbook = {
  id: 'smithy-hydra',
  version: 'synthetic',
  candidateVersions: ['0.5.5'],
  hydra: {
    sourceVersion: '0.5.5',
    chain: ['Smithy', 'Golem Works', 'Smithy', 'Depot'],
    source: 'synthetic',
    timestamp: '00:01',
  },
  rules: [],
}
const room = (id: string, type: string, tier = 1): Room => ({
  id,
  type,
  tier,
  locked: false,
})
const board = (rooms: Room[], cards: string[]): Board => ({
  ...initial.board,
  strategy: 'smithy-hydra',
  version: '0.5.5',
  rooms,
  edges: [],
  cards,
})
const spine = [room('8,4', 'Path'), room('7,4', 'Path')]

describe('rule engine', () => {
  it('puts a Golem Works next to a linked Smithy before a weaker room', () => {
    const plan = planHand(
      board([...spine, room('7,3', 'Smithy')], ['Garrison', 'Golem Works']),
      hydraPack,
    )
    expect(plan.steps[0].card).toBe('Golem Works')
    expect(plan.steps[0].reason).toContain('7,3 鑄造師 1→2 階')
    expect(plan.steps.map(({ card }) => card)).toEqual([
      'Golem Works',
      'Garrison',
    ])
    expect(plan.kept).toEqual([])
  })

  it('starts an empty board from the Foyer', () => {
    const plan = planHand(board([], ['Smithy', 'Path']), hydraPack)
    expect(plan.steps[0]).toMatchObject({ cell: '8,4', anchor: 'foyer' })
    expect(plan.steps.length).toBeGreaterThanOrEqual(1)
  })

  it('keeps cards that add nothing', () => {
    const plan = planHand(board(spine, ['Path']), hydraPack)
    expect(plan.steps).toEqual([])
    expect(plan.kept).toEqual(['Path'])
  })

  it('links a stranded room with a Path', () => {
    const [move] = bestMoves(
      board([...spine, room('5,4', 'Smithy')], ['Path']),
      hydraPack,
    )
    expect(move.cell).toBe('6,4')
    expect(move.gain).toBeGreaterThan(3)
  })

  it('converts a Garrison next to a Spymaster', () => {
    const [move] = bestMoves(
      board([...spine, room('7,3', 'Garrison')], ['Spymaster']),
      undefined,
    )
    expect(move.reason).toContain('转为軍團營房')
  })

  it('follows the placement limits', () => {
    const b = board(
      [...spine, room('7,3', 'Garrison'), room('7,2', 'Commander')],
      ['Spymaster', 'Smithy'],
    )
    expect(anchorFor(b, 'Spymaster', '6,3')).toBeUndefined()
    // A Smithy has no link to a Garrison and needs a Path.
    expect(anchorFor(b, 'Smithy', '6,3')).toBeUndefined()
    expect(anchorFor(b, 'Smithy', '6,4')).toEqual({ id: '7,4', label: '7,4' })
    expect(anchorFor(b, 'Royal Access Chamber', '6,4')).toBeUndefined()
    expect(
      anchorFor({ ...b, reservedCells: ['6,4'] }, 'Smithy', '6,4'),
    ).toBeUndefined()
  })

  it('counts Garrisons for a Commander', () => {
    const [move] = bestMoves(
      board(
        [
          ...spine,
          room('6,3', 'Path'),
          room('6,2', 'Garrison'),
          room('7,3', 'Garrison'),
        ],
        ['Commander'],
      ),
      undefined,
    )
    expect(move.cell).toBe('7,2')
    expect(move.reason).toContain('新房间 1→2 階')
  })

  it('points Quipolatl at a focused room below the cap', () => {
    expect(
      quipolatlTarget(
        board([...spine, room('7,3', 'Smithy'), room('7,5', 'Garrison')], []),
        hydraPack,
      ),
    ).toMatchObject({ id: '7,3' })
  })

  it('uses Quipolatl once per room, first where neighbours stop at tier 2', () => {
    const rooms = [
      ...spine,
      room('7,3', 'Sacrificial Chamber'),
      room('7,2', 'Thaumaturge'),
      room('7,1', 'Alchemy Lab'),
    ]
    const target = (changed: Partial<Room>, extra: Partial<Board> = {}) =>
      quipolatlTarget(
        {
          ...board(
            rooms.map((r) => (r.id === '7,2' ? { ...r, ...changed } : r)),
            [],
          ),
          ...extra,
        },
        undefined,
      )?.id
    expect(target({})).toBe('7,2')
    expect(target({ upgraded: true })).not.toBe('7,2')
    const full = board([...spine, room('7,3', 'Smithy', 3)], [])
    expect(quipolatlTarget(full, hydraPack)?.id).toBe('7,3')
    expect(
      quipolatlTarget({ ...full, tierFour: false }, hydraPack),
    ).toBeUndefined()
  })

  it('raises a Smithy before an Armoury that is already at tier 3', () => {
    const rooms = [
      ...spine,
      room('7,3', 'Armoury', 3),
      room('7,2', 'Smithy'),
      room('7,1', 'Armoury', 2),
      room('7,0', 'Garrison', 3),
      room('7,5', 'Smithy', 2),
    ]
    const target = (changed: Room[]) =>
      quipolatlTarget(board(changed, []), hydraPack)?.id
    expect(target(rooms)).toBe('7,2')
    const used = rooms.map((r) =>
      r.type === 'Smithy' ? { ...r, upgraded: true } : r,
    )
    // Three rooms hang on 7,3 and it falls last; 7,1 would fall sooner, with the medallion.
    expect(target(used)).toBe('7,3')
    expect(quipolatlCells(board(used, []))).toEqual(['7,3', '7,1', '7,0'])
  })

  describe('strict world for contested rules', () => {
    it('does not count a Spymaster upgrading the Legion Barracks (TIER-11u)', () => {
      const [move] = bestMoves(
        board([...spine, room('7,3', 'Garrison')], ['Spymaster']),
        undefined,
      )
      expect(move.changes).toContain('7,3 衛兵 1→2 階')
      expect(move.possible).toContain('7,3 衛兵 1→3 階')
    })

    it('does not count a Synthflesh Lab upgrading the Transcendent Barracks (TIER-12u)', () => {
      const [move] = bestMoves(
        board([...spine, room('7,3', 'Garrison')], ['Synthflesh Lab']),
        undefined,
      )
      expect(move.changes).toContain('7,3 衛兵 1→2 階')
      expect(move.possible).toContain('7,3 衛兵 1→3 階')
    })

    it('keeps a Garrison linked to an Armoury unconverted (CONV-4)', () => {
      const rest = [...spine, room('6,4', 'Path')]
      const cells = Array.from(
        { length: 81 },
        (_, i) => `${Math.floor(i / 9)},${i % 9}`,
      )
      const [move] = bestMoves(
        {
          ...board(
            [...rest, room('6,3', 'Garrison'), room('5,3', 'Armoury')],
            ['Synthflesh Lab'],
          ),
          reservedCells: cells.filter((id) => id !== '7,3'),
        },
        undefined,
      )
      expect(move.cell).toBe('7,3')
      expect(move.changes.join()).not.toContain('转为')
      expect(move.possible).toContain('6,3 转为超凡營房')
    })

    it('does not link a second Armoury to one Garrison (CONN-7)', () => {
      const b = board(
        [...spine, room('7,3', 'Garrison'), room('6,3', 'Armoury')],
        ['Armoury', 'Smithy'],
      )
      expect(anchorFor(b, 'Armoury', '7,2')).toBeUndefined()
      const two = board([...b.rooms, room('7,2', 'Armoury')], ['Smithy'])
      // Neither Armoury is relied on once the Garrison has two.
      expect(anchorFor(two, 'Smithy', '6,2')).toBeUndefined()
    })

    it('links a Generator to a Path only through a known exit or a recorded link (CONN-3)', () => {
      const b = board([...spine, room('7,3', 'Generator')], ['Thaumaturge'])
      expect(anchorFor(b, 'Generator', '6,4')).toBeDefined()
      expect(anchorFor(b, 'Thaumaturge', '7,2')).toBeUndefined()
      expect(
        anchorFor({ ...b, edges: [['7,4', '7,3']] }, 'Thaumaturge', '7,2'),
      ).toEqual({ id: '7,3', label: '7,3' })
      // A Path at 7,4 with an exit facing west (↖) to the Generator.
      const faced = board(
        [
          room('8,4', 'Path'),
          room('7,4', 'Path ↗↙↖'),
          room('7,3', 'Generator'),
        ],
        ['Thaumaturge'],
      )
      expect(anchorFor(faced, 'Thaumaturge', '7,2')).toEqual({
        id: '7,3',
        label: '7,3',
      })
    })
  })
})
