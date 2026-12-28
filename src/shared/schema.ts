import { z } from 'zod'
import {
  initial,
  schemaVersion,
  templeTalents,
  type Board,
  type Playbook,
  type Round,
  type Session,
} from './model'
import { medallionCatalog } from './poe2db'
import {
  adjacent,
  cardKinds,
  isCellInBounds,
  cleanCards,
  mergeObservedCards,
} from './rooms'
import { normalizeVersion } from './version'

const text = z.string().trim().min(1)
const readableVersion = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(schemaVersion),
])
const coordinate = z.string().regex(/^(0|[1-9]\d*),(0|[1-9]\d*)$/)
const offset = z.string().regex(/^(0|-?[1-9]\d*),(0|-?[1-9]\d*)$/)
const gridSize = z.number().int().min(5).max(11)
// Older builds accepted fractional tiers. Preserve recorded values when reading their data.
const room = z.object({
  id: coordinate,
  type: text,
  tier: z.number().min(1).max(4),
  locked: z.boolean(),
  upgraded: z.boolean().optional(),
})
const snapshot = z.object({
  rooms: z.array(room),
  edges: z.array(z.tuple([coordinate, coordinate])),
  cards: z.array(z.string()),
  badges: z.string(),
  size: gridSize,
})

function validGraph(board: Pick<Board, 'rooms' | 'edges' | 'size'>) {
  const ids = new Set(board.rooms.map((room) => room.id))
  const edges = new Set(board.edges.map(([a, b]) => [a, b].sort().join(':')))
  return (
    ids.size === board.rooms.length &&
    edges.size === board.edges.length &&
    board.rooms.every(({ id }) => isCellInBounds(id, board.size)) &&
    board.edges.every(([a, b]) => ids.has(a) && ids.has(b) && adjacent(a, b))
  )
}

const board = snapshot
  .extend({
    size: gridSize.optional(),
    cards: snapshot.shape.cards.default([]),
    badges: z.string().default(''),
    version: z.string().default(''),
    strategy: text.default(initial.board.strategy),
    refreshPaths: z.array(coordinate).optional(),
    reservedCells: z.array(coordinate).optional(),
    tierFour: z.boolean().optional(),
    templeTalents: z.array(z.enum(templeTalents)).optional(),
    uromotiRooms: z
      .array(z.string().refine((k) => k === '' || cardKinds.includes(k)))
      .max(99)
      .optional(),
    medallions: z
      .record(
        z
          .string()
          .refine(
            (name) => medallionCatalog.some(({ names }) => names[0] === name),
            '未知的聖徽',
          ),
        z.number().int().min(0).max(99),
      )
      .optional(),
    snakeStage: z
      .preprocess(
        // Saves before the deck-based snake used outer / inner / maintenance.
        (value) =>
          value === 'outer' || value === 'inner'
            ? 'chains'
            : value === 'maintenance'
              ? 'expand'
              : value,
        z.enum(['architect', 'chains', 'fodder', 'expand']),
      )
      .optional(),
    queen: z
      .object({
        goal: z.enum(['architect', 'atziri']),
        foyerLinked: z.boolean().optional(),
        queenLinked: z.boolean().optional(),
        accessDone: coordinate.optional(),
      })
      .optional(),
  })
  .transform((value) => {
    const minimumSize = Math.max(
      0,
      ...value.rooms.flatMap(({ id }) =>
        id.split(',').map((part) => Number(part) + 1),
      ),
    )
    // The legacy editor could write outside a reduced grid. Expand it to recover those rooms.
    return {
      ...value,
      size: Math.max(value.size ?? initial.board.size, minimumSize),
      cards: cleanCards(value.cards),
      ...(value.reservedCells && {
        reservedCells: [...new Set(value.reservedCells)].filter(
          (id) =>
            isCellInBounds(
              id,
              Math.max(value.size ?? initial.board.size, minimumSize),
            ) && !value.rooms.some((room) => room.id === id),
        ),
      }),
    }
  })
  .refine(
    (value) => value.size <= 11 && validGraph(value),
    '房间坐标或连接无效',
  )

const edge = z.tuple([coordinate, coordinate])
const step = z.object({
  seq: z.number().int().min(1),
  at: z.iso.datetime(),
  phase: z.enum(['placing', 'collapsing', 'done']),
  action: text,
  label: z.string(),
  diff: z
    .object({
      roomsAdded: z.array(room).optional(),
      roomsRemoved: z.array(room).optional(),
      roomsChanged: z.array(z.object({ from: room, to: room })).optional(),
      edgesAdded: z.array(edge).optional(),
      edgesRemoved: z.array(edge).optional(),
      cardsAdded: z.array(z.string()).optional(),
      cardsRemoved: z.array(z.string()).optional(),
      // A log entry: keep whatever board fields an older or newer build wrote.
      fields: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
  advice: z.array(z.string()).optional(),
  note: z.string().optional(),
})

const round = z
  .object({
    id: text,
    schemaVersion: readableVersion.optional(),
    createdAt: z.iso.datetime().nullable().default(null),
    gameVersion: z.string().nullable().optional(),
    before: board,
    afterPlacement: board.optional(),
    afterCollapse: board.optional(),
    reopened: z.boolean().optional(),
    leftoverCards: z.array(z.string()).optional(),
    availableCards: z.array(z.string()).optional(),
    recommendations: z.array(z.string()).default([]),
    actualActions: z.array(z.string()).default([]),
    actionDraft: z.string().default(''),
    placements: z
      .array(
        z
          .object({
            cell: coordinate,
            card: text,
            anchor: z.union([
              coordinate,
              z.literal('foyer'),
              z.literal('unlinked'),
            ]),
            evidence: z.enum(['verified', 'candidate']),
            source: text,
            timestamp: text,
            ruleId: text.optional(),
            stage: z
              .enum([
                'extend',
                'outer',
                'repair',
                'fodder',
                'architect',
                'access',
                'atziri',
                'plan',
              ])
              .optional(),
          })
          .refine(
            ({ cell, anchor }) =>
              anchor === 'foyer' ||
              anchor === 'unlinked' ||
              adjacent(cell, anchor),
            '摆放连接必须相邻',
          ),
      )
      .default([]),
    roomRemovals: z
      .array(
        z.object({
          kind: z.enum(['manual', 'collapse']),
          room,
          becamePath: z.boolean().optional(),
        }),
      )
      .default([]),
    strategyVersion: z.string().default('none'),
    steps: z.array(step).optional(),
    note: z.string().optional(),
    userFeedback: z.string().optional(),
  })
  .refine(
    (value) => !value.afterCollapse || !!value.afterPlacement,
    '缺少摆放完成快照',
  )
  .transform((value): Round => {
    const versions = [value.before, value.afterPlacement, value.afterCollapse]
      .filter((snapshot) => snapshot !== undefined)
      .map((snapshot) => normalizeVersion(snapshot.version))
    const [first] = versions
    const version =
      value.gameVersion === undefined
        ? first
        : normalizeVersion(value.gameVersion ?? '')
    const { note, ...record } = value
    return {
      ...record,
      schemaVersion,
      availableCards: value.availableCards
        ? cleanCards(value.availableCards)
        : mergeObservedCards(
            value.before.cards,
            value.afterPlacement?.cards ?? [],
          ),
      userFeedback: value.userFeedback ?? note ?? '',
      gameVersion:
        version && versions.every((entry) => entry === version)
          ? version
          : null,
    }
  })

const history = z
  .array(round)
  .refine(
    (rounds) => new Set(rounds.map(({ id }) => id)).size === rounds.length,
    '重复的历史轮次 ID',
  )

export class UnsupportedSchemaVersion extends Error {}

export function parseSession(value: unknown): Session {
  if (
    typeof value === 'object' &&
    value !== null &&
    'schemaVersion' in value &&
    typeof value.schemaVersion === 'number' &&
    value.schemaVersion > schemaVersion
  ) {
    throw new UnsupportedSchemaVersion(
      '本地存档由更新版本创建，请用对应版本打开',
    )
  }
  const parsed = z
    .object({
      schemaVersion: readableVersion.optional(),
      board,
      history: history.default([]),
      activeRoundId: text.nullable().optional(),
    })
    .parse(value)
  const lastRound = parsed.history.at(-1)
  const activeRoundId =
    parsed.activeRoundId === undefined
      ? lastRound && !lastRound.afterCollapse
        ? lastRound.id
        : null
      : parsed.activeRoundId
  if (
    activeRoundId &&
    !parsed.history.some(
      (item) => item.id === activeRoundId && !item.afterCollapse,
    )
  ) {
    throw new Error('当前轮次不存在或已经完成')
  }
  return { ...parsed, schemaVersion, activeRoundId }
}

export function parseHistory(value: unknown): Round[] {
  return z
    .object({ schemaVersion: readableVersion, rounds: history })
    .parse(value).rounds
}

const roomCondition = z.object({
  type: text.optional(),
  tier: room.shape.tier.int().optional(),
  locked: z.boolean().optional(),
})
const pattern = z
  .strictObject({
    mode: z.literal('pattern'),
    anchor: roomCondition.extend({ type: text }).strict(),
    rooms: z.array(roomCondition.extend({ id: offset }).strict()).optional(),
    edges: z.array(z.tuple([offset, offset])).optional(),
    cards: z.array(text).optional(),
    badges: z.string().optional(),
    size: gridSize.optional(),
  })
  .refine((value) => {
    const ids = new Set(['0,0', ...(value.rooms ?? []).map(({ id }) => id)])
    return (
      ids.size === 1 + (value.rooms?.length ?? 0) &&
      (value.edges ?? []).every(
        ([a, b]) => ids.has(a) && ids.has(b) && adjacent(a, b),
      )
    )
  }, '模式连接必须引用已定义的相邻节点')

const version = text.refine(
  (value) => !!normalizeVersion(value),
  '无效的游戏版本',
)
const snakeRule = z.object({
  id: text,
  timestamp: text,
  priority: z.number().int(),
  explanation: text,
})

const strategy = z
  .object({
    id: text,
    version: text,
    supportedVersions: z.array(version).optional(),
    candidateVersions: z.array(version).optional(),
    queen: z
      .object({
        sourceVersion: version,
        source: text,
        chapters: z.object({ architect: text, access: text, atziri: text }),
      })
      .optional(),
    snake: z
      .object({
        sourceVersion: version,
        source: text,
        timestamp: text,
        chains: z.array(z.array(text).min(2)).min(1),
        fodder: snakeRule
          .extend({
            min: z.number().int().min(1),
            max: z.number().int().min(1),
          })
          .refine(({ min, max }) => min <= max, '消耗房下限不能大于上限'),
        layout: z
          .object({
            architect: coordinate,
            innerAfter: coordinate.optional(),
            merge: coordinate.optional(),
            spine: z.array(coordinate).min(1),
            fodder: z.array(coordinate),
            rooms: z.record(coordinate, text),
            links: z.array(z.tuple([coordinate, coordinate])),
          })
          .refine(({ architect, spine, fodder, rooms }) => {
            const cells = [
              architect,
              ...spine,
              ...fodder,
              ...Object.keys(rooms),
            ]
            return new Set(cells).size === cells.length
          }, '目标布局的格子不能重复')
          .refine(({ architect, spine, rooms, links }) => {
            const known = new Set([architect, ...spine, ...Object.keys(rooms)])
            return links.every(
              ([a, b]) => known.has(a) && known.has(b) && adjacent(a, b),
            )
          }, '目标布局的连线必须连接两个相邻的已定义格子')
          .refine(
            ({ innerAfter, merge, rooms }) =>
              (!innerAfter || innerAfter in rooms) &&
              (!merge || merge in rooms),
            '内链起步格和合链格必须是布局里的房间',
          )
          .optional(),
      })
      .optional(),
    hydra: z
      .object({
        sourceVersion: version,
        chain: z.array(text).min(2),
        source: text,
        timestamp: text,
      })
      .optional(),
    rules: z.array(
      z
        .object({
          id: text,
          enabled: z.boolean(),
          version,
          source: z.string(),
          timestamp: z.string(),
          evidence: z.enum(['verified', 'candidate']),
          match: z.union([pattern, snapshot.strict().refine(validGraph)]),
          advice: text,
          placement: z
            .object({
              card: text,
              offset: offset.refine(
                (value) => adjacent('0,0', value),
                '摆放目标必须与锚点相邻',
              ),
            })
            .optional(),
        })
        .refine(
          (rule) => !rule.placement || 'mode' in rule.match,
          '摆放动作需要锚点模式',
        ),
    ),
  })
  .refine(
    ({ rules }) => new Set(rules.map(({ id }) => id)).size === rules.length,
    '重复的规则 ID',
  )

export function parsePlaybook(value: unknown): Playbook {
  return strategy.parse(value)
}
