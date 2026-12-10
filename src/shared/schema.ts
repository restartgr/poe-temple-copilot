import { z } from 'zod'
import {
  initial,
  schemaVersion,
  type Board,
  type Playbook,
  type Round,
  type Session,
} from './model'
import { adjacent, isCellInBounds, normalizeCards } from './rooms'
import { normalizeVersion } from './version'

const text = z.string().trim().min(1)
const coordinate = z.string().regex(/^(0|[1-9]\d*),(0|[1-9]\d*)$/)
const offset = z.string().regex(/^(0|-?[1-9]\d*),(0|-?[1-9]\d*)$/)
const gridSize = z.number().int().min(5).max(11)
// Older builds accepted fractional tiers. Preserve recorded values when reading their data.
const room = z.object({
  id: coordinate,
  type: text,
  tier: z.number().min(1).max(4),
  locked: z.boolean(),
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
      cards: normalizeCards(value.cards),
    }
  })
  .refine(
    (value) => value.size <= 11 && validGraph(value),
    '房间坐标或连接无效',
  )

const round = z
  .object({
    id: text,
    schemaVersion: z.literal(schemaVersion).optional(),
    createdAt: z.iso.datetime().nullable().default(null),
    gameVersion: z.string().nullable().optional(),
    before: board,
    afterPlacement: board.optional(),
    afterCollapse: board.optional(),
    recommendations: z.array(z.string()).default([]),
    actualActions: z.array(z.string()).default([]),
    roomRemovals: z
      .array(
        z.object({
          kind: z.enum(['manual', 'collapse']),
          room,
        }),
      )
      .default([]),
    strategyVersion: z.string().default('none'),
    note: z.string().default(''),
  })
  .refine(
    (value) => !value.afterCollapse || !!value.afterPlacement,
    '缺少摆放完成快照',
  )
  .transform((value): Round => ({
    ...value,
    schemaVersion,
    gameVersion:
      value.gameVersion === undefined
        ? normalizeVersion(value.before.version) || null
        : value.gameVersion,
  }))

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
      schemaVersion: z.literal(schemaVersion).optional(),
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
    .object({ schemaVersion: z.literal(schemaVersion), rounds: history })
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
const strategy = z
  .object({
    id: text,
    version: text,
    supportedVersions: z.array(version).optional(),
    candidateVersions: z.array(version).optional(),
    rules: z.array(
      z.object({
        id: text,
        enabled: z.boolean(),
        version,
        source: z.string(),
        timestamp: z.string(),
        evidence: z.enum(['verified', 'candidate']),
        match: z.union([pattern, snapshot.strict().refine(validGraph)]),
        advice: text,
      }),
    ),
  })
  .refine(
    ({ rules }) => new Set(rules.map(({ id }) => id)).size === rules.length,
    '重复的规则 ID',
  )

export function parsePlaybook(value: unknown): Playbook {
  return strategy.parse(value)
}
