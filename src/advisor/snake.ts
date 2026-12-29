import { forgeKinds, forgeWeights, growthRound, settleBarracks } from './growth'
import { forgeReasons, forgeStatus, infuserForges } from './forge'
import { accessWarnings, awayFromAccess, vaultNotes } from './vaults'
import { queenChainPlan } from './queenChain'
import { medallionNotes, type MedallionNote } from './medallions'
import type { Board, Playbook, Room } from '../shared/model'
import {
  adjacent,
  cardExits,
  displayName,
  exitTarget,
  freeMedallionSlots,
  roomKind,
  withoutCard,
} from '../shared/rooms'
import { isSupportedVersion } from '../shared/version'
import { interacts, planStep, tierAt, type HandPlan } from './engine'
import { foyerCell } from './placements'

/**
 * The Smithy strategies. `monster-snake` grows both chains where the board stands (growth.ts);
 * `road-snake` starts at Atziri's Chamber and works back to the Foyer (queenChain.ts). The warnings come from the 1.0 slide
 * deck (strategies/research/deck-snake-1.0.md).
 */

export type SnakePlan = HandPlan & {
  /** 'architect' while he still has to be found or moved. */
  stage: 'architect' | 'chains'
  /** Progress and what the plan waits for. */
  status: string[]
  /** Every held medallion the steps do not use: what to do with it. */
  medallions?: MedallionNote[]
  /** The Smithies after this round, and what the rooms already there are for. */
  notes?: string[]
  /** Smithies that give an Infuser once this round's cards are down. */
  infuserForges?: number
  /** Long snake: road cells a Sacrifice Room card must leave, and those it may take first. */
  roads?: { keep: readonly string[]; used: readonly string[] }
}

const notRooms = new Set(['path', 'entrance', 'architect', "atziri's chamber"])

/** Deck P.07: these become a Path once their tier 3 reward is taken. */
const rewardToPath = [
  'corruption chamber',
  'alchemy lab',
  'thaumaturge',
  'sacrificial chamber',
]

const tierOf = (board: Board, id: string, recorded: number) =>
  tierAt(board, id) ?? recorded

/** Whether two room kinds side by side link: Paths and the Architect link to anything. */
const links = (a: string, b: string) =>
  [a, b].some((kind) => kind === 'path' || kind === 'architect') ||
  interacts(a, b)

/** Rooms whose only neighbour on the board is one Path: the deck's single-cell leaves. */
export function fodderLeaves(board: Board): { id: string; tier: number }[] {
  return board.rooms.flatMap((room) => {
    if (notRooms.has(roomKind(room.type))) return []
    const neighbours = board.rooms.filter(({ id }) => adjacent(id, room.id))
    return neighbours.length === 1 && roomKind(neighbours[0].type) === 'path'
      ? [{ id: room.id, tier: tierOf(board, room.id, room.tier) }]
      : []
  })
}

/** Cards the deck says not to place now: every Spymaster once a tier 3 Spymaster stands. */
export function blockedSnakeCards(board: Board): string[] {
  const spymaster = board.rooms.some(
    (room) =>
      roomKind(room.type) === 'spymaster' &&
      tierOf(board, room.id, room.tier) >= 3,
  )
  return spymaster
    ? board.cards.filter((card) => roomKind(card) === 'spymaster')
    : []
}

const spymasterStands = '已有 3 階情報師，再放会刺杀别的房间'

const roleReason = {
  left: '接长左链',
  right: '接长右链',
  path: '补路，给后面的房留位置',
  bait: '挂在旁边当诱饵，替两条链挡塌房',
}

/** Before the chains can grow the board needs the Architect recorded and the Foyer's own Path. */
function openingPlan(
  board: Board,
  source: string,
  architect: Room | undefined,
): SnakePlan {
  const foyer = foyerCell(board.size)
  const plan: SnakePlan = {
    steps: [],
    kept: board.cards,
    gain: 0,
    stage: 'architect',
    status: [
      '先在棋盘上标出建築師之室。',
      '他在哪里都行，两条链会绕着他铺，不用去打他。',
    ],
  }
  if (!architect) return plan
  const card = board.cards.find(
    (value) =>
      roomKind(value) === 'path' && (cardExits(value)?.includes('↙') ?? true),
  )
  if (!card)
    return {
      ...plan,
      stage: 'chains',
      status: [`入口 ${foyer} 还没有路徑，手上也没有开口朝 ↙ 的路徑。`],
    }
  return {
    ...plan,
    stage: 'chains',
    steps: [
      planStep(
        { card, cell: foyer, anchor: 'foyer' },
        '入口第一格路徑，两条链都从这里起步',
        'snake-growth',
        source,
      ),
    ],
    kept: withoutCard(board.cards, card),
    status: [`先把路徑摆到入口 ${foyer}。`],
  }
}

/**
 * The Smithy chain grown in place: the Architect stays where he is and both outer chains grow from
 * the Foyer around him (see growth.ts).
 */
export function smithySnake(board: Board, pack: Playbook): SnakePlan {
  const architect = board.rooms.find(
    ({ type }) => roomKind(type) === 'architect',
  )
  const foyer = foyerCell(board.size)
  const source = pack.snake!.source
  if (!architect || !board.rooms.some(({ id }) => id === foyer))
    return openingPlan(board, source, architect)
  const blocked = blockedSnakeCards(board)
  const cards = blocked.reduce(withoutCard, board.cards)
  // A new Spymaster kills others, so a medallion for one waits while a tier 3 one stands.
  const noSpymaster = blockedSnakeCards({ ...board, cards: ['Spymaster'] })
  const usable = (kind: string) =>
    !noSpymaster.length || roomKind(kind) !== 'spymaster'
  const extras = (board.uromotiRooms ?? []).filter(Boolean)
  const grown = growthRound(
    { ...board, cards, uromotiRooms: extras.filter(usable) },
    forgeWeights,
  )
  const spies = extras.filter((kind) => !usable(kind))
  const round = {
    ...grown,
    held: [
      ...grown.held,
      ...spies.map((card) => ({ card, reason: spymasterStands })),
    ],
  }
  const { steps, kept, reasons, chains } = round
  const placed = [
    ...board.rooms,
    ...steps.map(({ card, cell }) => ({
      id: cell,
      type: card,
      tier: 1,
      locked: false,
    })),
  ]
  const settled = settleBarracks({ ...board, rooms: placed })
  /** The barracks among a step's two rooms that turns, and what it becomes. */
  const turned = (cells: string[]) =>
    cells.flatMap((cell) => {
      const from = placed.find(({ id }) => id === cell)
      const to = settled.find(({ id }) => id === cell)
      return from && to && from.type !== to.type
        ? [`${displayName(from.type)}会转成${displayName(to.type)}，仍然连着`]
        : []
    })
  const after: Board = {
    ...board,
    rooms: settled,
    edges: [
      ...board.edges,
      ...steps.flatMap(({ cell, anchor }): Board['edges'] =>
        anchor === foyer ? [] : [[anchor, cell]],
      ),
    ],
  }
  const uses = steps.filter(({ bonus }) => bonus).length
  const raises = forgeReasons(board, steps)
  return {
    steps: steps.map(({ card, cell, anchor, role, bonus }, index) =>
      planStep(
        { card, cell, anchor },
        bonus && role === 'bait' && raises[index]
          ? `聖徽现在就用${raises[index]}`
          : bonus && role === 'bait'
            ? `聖徽栏要空出 ${freeMedallionSlots} 格，不然新掉的捡不了。先用掉最难接链的这个，${forgeKinds.has(roomKind(card)) ? '先放在旁边' : '挂在旁边当诱饵'}`
            : (role === 'bait' && forgeKinds.has(roomKind(card))
                ? '不当诱饵，先放在旁边，等相邻的房把鑄造師升階'
                : roleReason[role]) +
              turned([cell, anchor])
                .map((note) => `；${note}`)
                .join('') +
              raises[index],
        bonus ? 'snake-refresh-medallion' : 'snake-growth',
        source,
      ),
    ),
    kept: [...kept, ...blocked],
    reasons: [...reasons, ...blocked.map(() => spymasterStands)],
    gain: 0,
    stage: 'chains',
    status: [
      `建築師留在 ${architect.id}，不打他，也不打阿茲里。`,
      `本轮摆 ${steps.length} 张${uses ? `（其中聖徽 ${uses} 个）` : ''}，摆完左链 ${chains.left} 间，右链 ${chains.right} 间。`,
      `建築師四边的空格不摆。每间新房只和一间相连，避免接出闭环。`,
    ],
    notes: [...forgeStatus(after), ...vaultNotes(after)],
    infuserForges: infuserForges(after),
    medallions: medallionNotes(board, after, round, pack),
  }
}

/** The round plan of either Smithy strategy. */
export function snakePlan(board: Board, pack: Playbook): SnakePlan {
  const safe = awayFromAccess(board)
  if (board.size === 9 && pack.id === 'road-snake')
    return queenChainPlan(safe, pack)
  return smithySnake(safe, pack)
}

/** The deck's pitfalls that the recorded board shows. */
export function snakeWarnings(
  board: Board,
  pack: Playbook | undefined,
): string[] {
  if (!pack?.snake || !isSupportedVersion(board.version)) return []
  const warnings = accessWarnings(board)

  const reward = board.rooms.filter(
    (room) =>
      rewardToPath.includes(roomKind(room.type)) &&
      tierOf(board, room.id, room.tier) >= 3,
  )
  if (reward.length)
    warnings.push(
      `${reward.map((room) => `${room.id} ${displayName(room.type)}`).join('、')} 已到 3 階：主链里的这几间不要进场领奖励。领后会变成路徑，可能把两条链连成闭环。`,
    )

  if (blockedSnakeCards(board).length)
    warnings.push(
      '已有 3 階情報師：本轮的情報師牌不要放，连消耗区也不要放。新放的情報師可能刺杀別的房间，吃掉消耗房或炸掉 3 階情報師。',
    )

  const spies = board.rooms.filter(({ type }) => roomKind(type) === 'spymaster')
  const exposed = spies.filter(
    ({ id, locked }) =>
      !locked &&
      board.rooms.filter(
        (room) =>
          adjacent(room.id, id) &&
          links(roomKind(room.type), 'spymaster') &&
          // A Path that does not open towards it holds nothing.
          (cardExits(room.type)?.some(
            (exit) => exitTarget(room.id, exit) === id,
          ) ??
            true),
      ).length < 2,
  )
  if (spies.length > 1 && exposed.length)
    warnings.push(
      `有 ${spies.length} 间情報師，进神廟后会互相刺杀。${exposed.map(({ id }) => id).join('、')} 只连一边，可能被吃掉；想留住就先用瓦爾羅特聖徽保护。`,
    )

  const upgraded = fodderLeaves(board).filter(({ tier }) => tier > 1)
  if (upgraded.length)
    warnings.push(
      `消耗房 ${upgraded.map(({ id, tier }) => `${id}（${tier} 階）`).join('、')} 不是 1 階。攻略要求消耗房保持 1 階。`,
    )
  return warnings
}
