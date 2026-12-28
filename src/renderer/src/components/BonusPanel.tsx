import {
  bonusGroups,
  bonusLabels,
  templeBonuses,
} from '../../../advisor/bonuses'
import type { Board } from '../../../shared/model'
import { displayName } from '../../../shared/rooms'

const percent = ([low, high]: [number, number], plus = '') =>
  low === high ? `${plus}${high}%` : `${plus}${low}~${high}%`

/** Listed totals of the linked rooms, in the groups a player looks for. */
export function BonusPanel({ board }: { board: Board }) {
  const { totals, boosts, talents, repeated } = templeBonuses(board)
  const shown = bonusGroups
    .map(({ title, keys }) => ({
      title,
      rows: keys.flatMap((key) => {
        const value = totals[key]
        return value ? [{ key, value }] : []
      }),
    }))
    .filter(({ rows }) => rows.length)
  return (
    <div className="bonuses">
      <h2>目前加成</h2>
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
      {!!talents && (
        <section>
          <h3>效果放大（已算进上面）</h3>
          <div className="bonus-row">
            <span>神廟天赋（按点满算）</span>
            <strong>+{talents}%</strong>
          </div>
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
