import type { Candidate } from '../../../advisor/placements'
import { beneficial, ruleSources, type HandPlan } from '../../../advisor/engine'
import { medallionLabel, type MedallionNote } from '../../../advisor/medallions'
import { displayName } from '../../../shared/rooms'
import type { Playbook, RecordedPlacement } from '../../../shared/model'
import { isGuideSourceUrl, isGuideVideoUrl } from '../../../shared/links'
import { smithyValue } from '../../../shared/prices'
import { usePrices } from '../prices'
import { isSupportedVersion, normalizeVersion } from '../../../shared/version'

function label({ card, cell, anchor }: RecordedPlacement) {
  return `${displayName(card)} → ${cell}（接 ${anchor}）`
}

export function AdvicePanel({
  candidates,
  handPlan,
  quipolatl,
  medallions = [],
  onPick,
  canPlace,
  guide,
  gameVersion,
  hasPuhuarte,
  snake,
  snakeWarnings = [],
  snakeStatus = [],
  notes = [],
  infuserForges = 0,
}: {
  candidates: Candidate[]
  handPlan?: HandPlan
  quipolatl?: { id: string; gain: number }
  medallions?: MedallionNote[]
  onPick: (placement: RecordedPlacement) => void
  canPlace: boolean
  guide?: Playbook['hydra'] | Playbook['snake']
  gameVersion: string
  hasPuhuarte: boolean
  snake: boolean
  snakeWarnings?: string[]
  snakeStatus?: string[]
  /** Shown under the plan: Smithy tiers and what each room is for. */
  notes?: string[]
  /** Smithies that give an Infuser after this round, for their market value. */
  infuserForges?: number
}) {
  const [prices, , now] = usePrices()
  return (
    <>
      {canPlace && handPlan && (
        <section aria-label="本轮计划">
          <h3>本轮计划（规则推演，未实测）</h3>
          {handPlan.steps.length ? (
            <ol>
              {handPlan.steps.map((step, index) => (
                <li key={JSON.stringify([step.anchor, step.cell])}>
                  <button disabled={index > 0} onClick={() => onPick(step)}>
                    {step.ruleId === 'snake-refresh-medallion' ? '聖徽·' : ''}
                    {displayName(step.card)} → {step.cell}
                    （接 {step.anchor === 'foyer' ? '入口' : step.anchor}）
                  </button>
                  <span className="hint"> {step.reason}</span>
                </li>
              ))}
            </ol>
          ) : snake ? (
            <p>{snakeStatus[0] ?? '暂未找到模板落点。'}</p>
          ) : (
            <p>
              手上的牌摆下去都不能让神廟价值增加 {beneficial} 以上。
              {hasPuhuarte &&
                '可考虑普希瓦爾聖徽重骰房间牌（限制房间不受影响）。'}
            </p>
          )}
          {!!notes.length && (
            <>
              <h4>鑄造師</h4>
              <ul aria-label="鑄造師">
                {[
                  notes[0],
                  ...smithyValue(prices, infuserForges, now),
                  ...notes.slice(1),
                ].map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          )}
          {!!handPlan.kept.length && (
            <>
              <h4>{snake ? '当前计划未用的牌' : '本轮可以不摆的牌'}</h4>
              <ul aria-label="没用上的牌">
                {handPlan.kept.map((card, index) => {
                  const reason = handPlan.reasons?.[index]
                  return (
                    <li key={index}>
                      {displayName(card)}
                      {reason && <span className="hint">：{reason}。</span>}
                    </li>
                  )
                })}
              </ul>
              <p className="hint">
                没用上的牌在开启神廟时会消失；游戏要求至少摆一张时以游戏为准。
              </p>
            </>
          )}
          {!!medallions.length && (
            <>
              <h4>其余聖徽</h4>
              <ul aria-label="聖徽用法">
                {medallions.map((note, index) => (
                  <li key={index}>
                    {note.use
                      ? '本轮用：'
                      : note.discard
                        ? '丢掉：'
                        : '先留着：'}
                    {medallionLabel(note)}。{note.text}。
                  </li>
                ))}
              </ul>
            </>
          )}
          {quipolatl && (
            <p>
              克特帕托聖徽（房间 +1 階）：优先给 {quipolatl.id}
              。每间房只能用一次；点了神廟天赋才能升到 4 階。
            </p>
          )}
          {!!handPlan.steps.length && (
            <p className="hint">
              先摆第 1 步，确认后会重算。以游戏内高亮为准。
            </p>
          )}
        </section>
      )}
      <details>
        <summary>依据、攻略候选与其他建议</summary>
        <p className="hint">
          做法参考
          ex3ma1/atziri-temple-assistant：每张牌试遍所有能放的格，按「已连入口的房间
          階級 ×
          攻略权重」算价值，逐张选最优，比较不同首张的结果。升级与转换依据
          <a href={ruleSources.roomUpgrades} target="_blank" rel="noreferrer">
            PoE2DB
          </a>
          ；摆放与连接规则来自 0.5.5 的 PoE2
          Wiki（含路徑开口朝向；没选形状的路徑按四面都通算），電力按發電機階級的范围沿路徑计算并加階，聖徽加成未计入。以游戏内高亮为准。
        </p>
        {guide && (
          <>
            <h2>{snake ? '蛇链' : 'Hydra'} 攻略候选（未实测）</h2>
            <p>
              基于 {guide.sourceVersion}，0.5 起通用
              {'chain' in guide &&
                ` · ${guide.chain.map(displayName).join(' → ')}`}
            </p>
            <p>
              {isGuideVideoUrl(guide.source) ? '录像' : '页码'}{' '}
              {guide.timestamp} ·{' '}
              {isGuideSourceUrl(guide.source) ? (
                <a href={guide.source} target="_blank" rel="noreferrer">
                  {isGuideVideoUrl(guide.source) ? '攻略视频' : '攻略幻灯片'}
                </a>
              ) : (
                guide.source
              )}
            </p>
            {snake && canPlace && (
              <>
                {snakeStatus.map((line) => (
                  <p key={line}>{line}</p>
                ))}
                {snakeWarnings.map((warning) => (
                  <p className="warn" key={warning}>
                    {warning}
                  </p>
                ))}
              </>
            )}
            {canPlace &&
              (candidates.length ? (
                candidates.map((candidate) => (
                  <button
                    key={JSON.stringify([
                      candidate.anchor,
                      candidate.cell,
                      candidate.card,
                    ])}
                    title={candidate.reason}
                    onClick={() => onPick(candidate)}
                  >
                    {label(candidate)}
                  </button>
                ))
              ) : (
                <p>当前没有可靠的摆放建议。</p>
              ))}
            {!!candidates.length && (
              <ul aria-label="候选依据">
                {[
                  ...new Map(
                    candidates.map((item) => [item.reason, item]),
                  ).values(),
                ].map((item) => (
                  <li key={item.reason}>
                    {item.reason}（{item.timestamp}）
                  </li>
                ))}
              </ul>
            )}
            {isSupportedVersion(gameVersion) &&
              normalizeVersion(gameVersion) !==
                normalizeVersion(guide.sourceVersion) && (
                <p className="warn">
                  {normalizeVersion(gameVersion)} 沿用 {guide.sourceVersion}{' '}
                  攻略候选，待实战确认。
                </p>
              )}
            {canPlace &&
              isSupportedVersion(gameVersion) &&
              !candidates.length &&
              hasPuhuarte && (
                <p>
                  若本轮缺计划中的房间牌，可考虑普希瓦爾聖徽。按 PoE2DB
                  说明，它重骰可供放置的房间，限制房间不受影响。使用后再更新牌面。
                </p>
              )}
            <p>请以游戏内的可放置提示为准。</p>
          </>
        )}
      </details>
    </>
  )
}
