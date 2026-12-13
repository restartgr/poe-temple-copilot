import type { Recommendation } from '../../../advisor'
import type { Candidate } from '../../../advisor/placements'
import { beneficial, ruleSources, type HandPlan } from '../../../advisor/engine'
import { displayName } from '../../../shared/rooms'
import type {
  Playbook,
  RecordedPlacement,
  SnakeStage,
} from '../../../shared/model'
import { isGuideVideoUrl } from '../../../shared/links'
import { includesVersion, normalizeVersion } from '../../../shared/version'

function label({ card, cell, anchor }: RecordedPlacement) {
  return `${displayName(card)} → ${cell}（接 ${anchor}）`
}

export function AdvicePanel({
  recommendations,
  candidates,
  handPlan,
  quipolatl,
  onPick,
  canPlace,
  guide,
  guideVersions,
  gameVersion,
  hasPuhuarte,
  snakeStage,
  onSnakeStage,
}: {
  recommendations: Recommendation[]
  candidates: Candidate[]
  handPlan?: HandPlan
  quipolatl?: { id: string; gain: number }
  onPick: (placement: RecordedPlacement) => void
  canPlace: boolean
  guide?: Playbook['hydra'] | Playbook['snake']
  guideVersions?: string[]
  gameVersion: string
  hasPuhuarte: boolean
  snakeStage?: SnakeStage
  onSnakeStage?: (stage: SnakeStage) => void
}) {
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
                    {displayName(step.card)} → {step.cell}
                    （接 {step.anchor === 'foyer' ? '門廳' : step.anchor}）
                  </button>
                  <span className="hint"> {step.reason}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p>
              手上的牌摆下去都不能让神廟价值增加 {beneficial} 以上。
              {hasPuhuarte &&
                '可考虑普希瓦爾聖徽重骰房间牌（限制房间不受影响）。'}
            </p>
          )}
          {!!handPlan.kept.length && (
            <p>
              本轮可以不摆：
              {handPlan.kept.map(displayName).join('、')}
              。没用上的牌在开启神廟时会消失；游戏要求至少摆一张时以游戏为准。
            </p>
          )}
          {quipolatl && (
            <p>
              克特帕托聖徽（房间 +1 階）：优先给 {quipolatl.id}
              。候选：不可叠加，能否超过 3 階未核实。
            </p>
          )}
          <p className="hint">
            做法参考
            ex3ma1/atziri-temple-assistant：每张牌试遍所有能放的格，按「已连門廳的房间
            階級 ×
            攻略权重」算价值，逐张选最优，比较不同首张的结果。升级与转换依据
            <a href={ruleSources.roomUpgrades} target="_blank" rel="noreferrer">
              PoE2DB
            </a>
            ；摆放与连接规则来自 0.5.5 的 PoE2
            Wiki（含路徑开口朝向；没选形状的路徑按四面都通算），電力按發電機階級的范围沿路徑计算并加階，聖徽加成未计入。以游戏内高亮为准。先摆第
            1 步，确认后会重算。
          </p>
        </section>
      )}
      <details>
        <summary>依据、攻略候选与其他建议</summary>
        <h2>建议</h2>
        {!canPlace ? (
          <p>本轮摆放已结束或版本待校正。</p>
        ) : recommendations.length ? (
          recommendations.map(({ text, placement }) => (
            <div
              key={JSON.stringify([text, placement?.anchor, placement?.cell])}
            >
              <p>{text}</p>
              {placement && (
                <button onClick={() => onPick(placement)}>
                  {label(placement)}
                </button>
              )}
            </div>
          ))
        ) : (
          <p className="warn">当前没有经过验证的匹配规则。请手动搭建。</p>
        )}
        {guide && (
          <>
            <h2>{onSnakeStage ? '高增益蛇链' : 'Hydra'} 攻略候选（未实测）</h2>
            <p>
              {guideVersions?.join('、')}
              {'chain' in guide &&
                ` · ${guide.chain.map(displayName).join(' → ')}`}
            </p>
            <p>
              录像 {guide.timestamp} ·{' '}
              {isGuideVideoUrl(guide.source) ? (
                <a href={guide.source} target="_blank" rel="noreferrer">
                  攻略视频
                </a>
              ) : (
                guide.source
              )}
            </p>
            {onSnakeStage && canPlace && (
              <>
                <label>
                  蛇链阶段
                  <select
                    value={snakeStage ?? ''}
                    onChange={(event) =>
                      onSnakeStage(event.target.value as SnakeStage)
                    }
                  >
                    <option value="" disabled>
                      选择当前阶段
                    </option>
                    <option value="outer">外链</option>
                    <option value="inner">内链和合链</option>
                    <option value="maintenance">维护与修复</option>
                  </select>
                </label>
                {snakeStage === 'outer' && (
                  <p>
                    在棋盘上选已有连接的外链末端。先预留内圈与合链位置，再考虑连接建築師之室。
                  </p>
                )}
                {snakeStage === 'inner' && (
                  <p>按录像保留与外链的汇合位。当前没有可靠的内链摆放表。</p>
                )}
                {snakeStage === 'maintenance' && (
                  <p>优先检查上一轮已记录不穩定的单连接末端。</p>
                )}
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
            {includesVersion(gameVersion, guideVersions) &&
              normalizeVersion(gameVersion) !==
                normalizeVersion(guide.sourceVersion) && (
                <p className="warn">
                  {normalizeVersion(gameVersion)} 沿用 {guide.sourceVersion}{' '}
                  攻略候选，待实战确认。
                </p>
              )}
            {canPlace &&
              includesVersion(gameVersion, guideVersions) &&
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
