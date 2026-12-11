export type Step = {
  /** Where the player is in the round, e.g. "第 1 步 / 共 3 步". */
  stage: string
  title: string
  detail?: string
  action?: { label: string; run: () => void }
}

/** The one thing to do now. The player only follows it. */
export function NextStep({ step }: { step: Step }) {
  return (
    <section className="next-step" aria-label="下一步">
      <p className="next-stage">{step.stage}</p>
      <h2>{step.title}</h2>
      {step.detail && <p className="hint">{step.detail}</p>}
      {step.action && (
        <button className="primary" onClick={step.action.run}>
          {step.action.label}
        </button>
      )}
    </section>
  )
}
