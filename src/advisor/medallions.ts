import type { Board, Playbook } from '../shared/model'
import {
  addedRooms,
  displayName,
  freeMedallionSlots,
  heldMedallions,
  maxMedallions,
  roomKind,
  uromoti,
} from '../shared/rooms'
import { medallionCatalog } from '../shared/poe2db'
import { quipolatlCells, quipolatlTarget, tierAt } from './engine'
import { forges, infuserTier } from './forge'
import type { GrowthRound } from './growth'
import { branchEnds } from './sacrifice'

/** What to do with one held medallion this round: use it on a cell, or keep it and why. */
export type MedallionNote = {
  /** PoE2DB English name, the key in `board.medallions`. */
  name: string
  text: string
  /** Set when it should be used now, after the cards are placed and before opening. */
  use?: { cell?: string }
  /** The tray is short of free slots and this one does nothing for the plan: throw it away. */
  discard?: boolean
}

const juatalotli = "Juatalotli's Medallion"
const quipolatl = "Quipolatl's Medallion"
const puhuarte = "Puhuarte's Medallion"

/** Held medallions that a snake which leaves the Architect alone never uses. */
export const idleMedallions = (board: Board) =>
  Object.keys(idle).reduce(
    (sum, name) => sum + (board.medallions?.[name] ?? 0),
    0,
  )

/** Why these do nothing for a plan that leaves the Architect alone (PoE2DB effect text). */
const idle: Record<string, string> = {
  "Hayoxi's Medallion": '只重骰限制房间，铺链用不上',
  "Estazunti's Medallion": '打倒建築師后才生效，现在不打他',
  "Zantipi's Medallion": '只给神廟加地图词缀，铺链用不上',
}

const zh = (name: string) =>
  medallionCatalog.find(({ names }) => names[0] === name)?.names[1] ?? name

/**
 * One line per held medallion. Room medallions cannot be used inside an open temple (0.5.0), so
 * every use belongs between the last card and opening.
 *
 * @param after the board once this round's steps are placed
 */
export function medallionNotes(
  board: Board,
  after: Board,
  round: GrowthRound,
  pack: Playbook | undefined,
): MedallionNote[] {
  const notes: MedallionNote[] = []
  const count = (name: string) => board.medallions?.[name] ?? 0
  const room = (cell: string) =>
    `${cell} ${displayName(after.rooms.find(({ id }) => id === cell)!.type)}`

  if (count(puhuarte)) {
    const left = round.kept.length
    const spare = heldMedallions(board) < maxMedallions
    notes.push(
      left >= (spare ? 2 : 1)
        ? {
            name: puhuarte,
            text: `上面的步骤摆完后，用它重骰剩下的 ${left} 张牌，再把新牌录进来重算`,
            use: {},
          }
        : { name: puhuarte, text: '这轮剩牌太少，留到剩 2 张以上再重骰' },
    )
  }
  if (count(quipolatl)) {
    const target = quipolatlTarget(after, pack)
    const tier = target && tierAt(after, target.id)
    const smithy =
      target &&
      roomKind(after.rooms.find(({ id }) => id === target.id)!.type) ===
        'smithy'
    const why = !smithy
      ? ''
      : tier === 1
        ? '。旁边再接一间魔像工坊就到 3 階'
        : tier === 2
          ? '。不用發電機供电也能到 3 階'
          : ''
    // One waits for the next Smithy, unless the tray needs its slot: on any other room it brings
    // no Infuser. In 64 simulated games this cost nothing and gave slightly more tier 3 Smithies.
    const spare =
      heldMedallions(board) - round.steps.filter(({ bonus }) => bonus).length <=
      maxMedallions - freeMedallionSlots
    const wait = !smithy && spare
    notes.push(
      wait && count(quipolatl) === 1
        ? {
            name: quipolatl,
            text: `现在没有能升的${displayName('smithy')}，留给下一间${displayName('smithy')}`,
          }
        : target
          ? {
              name: quipolatl,
              text: `${wait ? `留 1 个给下一间${displayName('smithy')}，多的` : ''}摆完牌后用在 ${room(target.id)}${tier ? `，${tier} 階升到 ${tier + 1} 階` : ''}${why}。每间房只能用一次`,
              use: { cell: target.id },
            }
          : { name: quipolatl, text: '没有还能升階的房间' },
    )
  }
  if (count(juatalotli)) {
    const cell = lockTarget(after, round)
    notes.push(
      cell
        ? {
            name: juatalotli,
            text: `摆完牌后用在 ${room(cell)}，防它下一次不穩定（效果未实测）`,
            use: { cell },
          }
        : { name: juatalotli, text: '还没有能保的链头' },
    )
  }
  for (const { card, reason } of round.held)
    notes.push({ name: uromoti, text: `增加${displayName(card)}：${reason}` })
  for (const kind of addedRooms(board))
    if (!kind)
      notes.push({
        name: uromoti,
        text: '房型还没录，点上房型才能算放哪一格',
      })
  for (const name of Object.keys(board.medallions ?? {}))
    if (count(name) && idle[name]) notes.push({ name, text: idle[name] })
  // A full tray takes no new medallion. These go only when the rest does not free enough slots.
  let held =
    heldMedallions(board) -
    round.steps.filter(({ bonus }) => bonus).length -
    notes.filter(({ use }) => use).length
  for (const note of notes)
    if (idle[note.name] && held > maxMedallions - freeMedallionSlots) {
      note.discard = true
      note.text = `聖徽满 ${maxMedallions} 个就拿不到新的，每轮要空出 ${freeMedallionSlots} 格。${note.text}，先丢这个腾位置`
      held--
    }
  return notes
}

/** The end of the longer chain that is not protected yet. */
function lockTarget(after: Board, { ends, chains }: GrowthRound) {
  const free = (cell?: string) =>
    cell && !after.rooms.find(({ id }) => id === cell)?.locked
      ? cell
      : undefined
  // A Smithy that gives Infusers and hangs on one room goes before a chain's end.
  const forge = forges(after).find(
    ({ cell, tier }) =>
      tier >= infuserTier && free(cell) && branchEnds(after).includes(cell),
  )
  if (forge) return forge.cell
  const [first, second] =
    chains.left > chains.right
      ? [ends.left, ends.right]
      : [ends.right, ends.left]
  return free(first) ?? free(second)
}

export const medallionLabel = ({ name }: MedallionNote) => zh(name)

/** Rooms the player may pick instead of the advised one, when the medallion goes on any room. */
export const otherCells = (board: Board, { name }: MedallionNote) =>
  name === quipolatl ? quipolatlCells(board) : []

/** The board after the player used the medallion in game. */
export function spendMedallion(
  board: Board,
  { name, use }: MedallionNote,
): Partial<Board> {
  const { [name]: held = 0, ...rest } = board.medallions ?? {}
  return {
    medallions: held > 1 ? { ...rest, [name]: held - 1 } : rest,
    ...(use?.cell && {
      rooms: board.rooms.map((room) =>
        room.id !== use.cell
          ? room
          : name === juatalotli
            ? { ...room, locked: true }
            : {
                ...room,
                tier: Math.min(4, (tierAt(board, room.id) ?? room.tier) + 1),
                upgraded: true,
              },
      ),
    }),
  }
}
