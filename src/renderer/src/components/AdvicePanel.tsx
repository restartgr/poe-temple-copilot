import type { Candidate } from '../../../advisor/hydra'
import { roomKind } from '../../../shared/rooms'

export function AdvicePanel({
  recommendations,
  candidates,
  onPick,
}: {
  recommendations: string[]
  candidates: Candidate[]
  onPick: (candidate: Candidate) => void
}) {
  return (
    <>
      <h2>建议</h2>
      {recommendations.length ? (
        recommendations.map((text) => <p key={text}>{text}</p>)
      ) : (
        <p className="warn">当前没有经过验证的匹配规则。请手动搭建。</p>
      )}
      <h2>攻略候选（未实测）</h2>
      {candidates.map((candidate) => (
        <button
          key={`${candidate.cell}:${roomKind(candidate.card)}:${candidate.anchor}`}
          onClick={() => onPick(candidate)}
        >
          {candidate.card} → {candidate.cell}（接 {candidate.anchor}）
        </button>
      ))}
      <p>请在游戏内确认房间连接和版本兼容性。</p>
    </>
  )
}
