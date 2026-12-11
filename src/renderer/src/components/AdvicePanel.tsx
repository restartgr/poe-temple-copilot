import type { Recommendation } from '../../../advisor'
import type { Candidate } from '../../../advisor/placements'
import type { TurnPlan } from '../../../advisor/turn'
import type {
  Playbook,
  RecordedPlacement,
  SnakeStage,
} from '../../../shared/model'
import { isGuideVideoUrl } from '../../../shared/links'
import { includesVersion, normalizeVersion } from '../../../shared/version'

function label({ card, cell, anchor }: RecordedPlacement) {
  return `${card} → ${cell}（接 ${anchor}）`
}

export function AdvicePanel({
  recommendations,
  candidates,
  turnPlan,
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
  turnPlan?: TurnPlan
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
      <h2>建议</h2>
      {!canPlace ? (
        <p>本轮摆放已结束或版本待校正。</p>
      ) : recommendations.length ? (
        recommendations.map(({ text, placement }) => (
          <div key={JSON.stringify([text, placement?.anchor, placement?.cell])}>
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
            {'chain' in guide && ` · ${guide.chain.join(' → ')}`}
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
          {canPlace && turnPlan && (
            <section aria-label="本轮计划">
              <h3>本轮计划</h3>
              {turnPlan.steps.length ? (
                <ol>
                  {turnPlan.steps.map((step, index) => (
                    <li key={JSON.stringify([step.anchor, step.cell])}>
                      <button
                        disabled={index > 0}
                        title={step.reason}
                        onClick={() => onPick(step)}
                      >
                        {label(step)}
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>手上的牌都接不上当前攻略。</p>
              )}
              {!!turnPlan.unused.length && (
                <p>
                  本轮攻略用不上：{turnPlan.unused.join('、')}
                  。可在上方勾选跳过；放不放、放哪里以游戏要求为准。
                </p>
              )}
              <p className="hint">
                顺序由工具按攻略链逐张推演得出，不是视频原话。先摆第 1
                步，确认后计划会按新棋盘重算。
              </p>
            </section>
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
    </>
  )
}
