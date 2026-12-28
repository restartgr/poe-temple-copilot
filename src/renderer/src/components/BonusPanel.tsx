import {
  bonusGroups,
  bonusLabels,
  templeBonuses,
} from '../../../advisor/bonuses'
import type { Board, TempleTalent } from '../../../shared/model'
import { displayName } from '../../../shared/rooms'

const talents: { id: TempleTalent; name: string; text: string }[] = [
  { id: 'relays', name: 'Power Relays', text: '房间加成放大 10%' },
  {
    id: 'machinations',
    name: "Xipocado's Machinations",
    text: '每种房间放大 1%',
  },
  {
    id: 'arteries',
    name: 'Efficient Arteries',
    text: '四面都有房的放大 15%',
  },
]

const percent = ([low, high]: [number, number], plus = '') =>
  low === high ? `${plus}${high}%` : `${plus}${low}~${high}%`

/** Listed totals of the linked rooms, in the groups a player looks for. */
export function BonusPanel({
  board,
  onChange,
}: {
  board: Board
  /** Left out while a past round is shown. */
  onChange?: (talents: TempleTalent[]) => void
}) {
  const taken = board.templeTalents ?? []
  const { totals, boosts, different, surrounded, repeated } =
    templeBonuses(board)
  const shown = bonusGroups
    .map(({ title, keys }) => ({
      title,
      rows: keys.flatMap((key) => {
        const value = totals[key]
        return value ? [{ key, value }] : []
      }),
    }))
    .filter(({ rows }) => rows.length)
  const now: Record<TempleTalent, string> = {
    relays: '+10%',
    machinations: `+${different}%`,
    arteries: `+15% × ${surrounded} 间`,
  }
  return (
    <div className="bonuses">
      <h2>目前加成</h2>
      <h3>神廟天赋（勾上已点的）</h3>
      {talents.map(({ id, name, text }) => (
        <label key={id} className="bonus-row">
          <span>
            <input
              type="checkbox"
              checked={taken.includes(id)}
              disabled={!onChange}
              onChange={(event) =>
                onChange?.(
                  event.target.checked
                    ? [...taken, id]
                    : taken.filter((item) => item !== id),
                )
              }
            />{' '}
            {name} <span className="muted">{text}</span>
          </span>
          <strong className={taken.includes(id) ? '' : 'off'}>{now[id]}</strong>
        </label>
      ))}
      {shown.length ? (
        shown.map(({ title, rows }) => (
          <section key={title}>
            <h3>{title}</h3>
            {rows.map(({ key, value }) => (
              <div key={key} className="bonus-row">
                <span>{bonusLabels[key]}</span>
                <strong>{percent(value, '+')}</strong>
              </div>
            ))}
          </section>
        ))
      ) : (
        <p className="muted">还没有连到入口的房间。</p>
      )}
      {!!boosts.length && (
        <section>
          <h3>效果放大（已算进上面）</h3>
          {boosts.map(({ kind, value }) => (
            <div key={kind} className="bonus-row">
              <span>{displayName(kind)}</span>
              <strong>{percent(value, '+')}</strong>
            </div>
          ))}
        </section>
      )}
      <p className="bonus-note">
        按 PoE2DB 标示的数值合计，只算连到入口的房间，实际以游戏为准。
        {repeated &&
          '同种房间从第 4 间起会打折，幅度两种说法不同（每间剩 50% 或 90%），所以写成范围。'}
      </p>
    </div>
  )
}
