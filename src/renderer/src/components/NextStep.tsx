export type Step = {
  /** Where the player is in the round, e.g. "第 1 步 / 共 3 步". */
  stage: string
  title: string
  detail?: string
  /** What the player really chose, when it may differ from the advice. */
  choice?: {
    label: string
    value: string
    options: { value: string; label: string }[]
    change: (value: string) => void
  }
  action?: { label: string; run: () => void }
  /** Go on without doing it, for a step the game does not allow. */
  skip?: { label: string; run: () => void }
  /** Return to the round that was ended too early. */
  back?: { label: string; run: () => void }
  /** A second task done in the same round, e.g. removing an old road cell. */
  also?: { text: string; action?: { label: string; run: () => void } }
}

/** The one thing to do now. The player only follows it. */
export function NextStep({ step }: { step: Step }) {
  return (
    <section className="next-step" aria-label="下一步">
      <p className="next-stage">{step.stage}</p>
      <h2>{step.title}</h2>
      {step.detail && <p className="hint">{step.detail}</p>}
      {step.choice && (
        <p>
          <label>
            {step.choice.label}{' '}
            <select
              value={step.choice.value}
              onChange={(event) => step.choice!.change(event.target.value)}
            >
              {step.choice.options.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </p>
      )}
      {step.action && (
        <button className="primary" onClick={step.action.run}>
          {step.action.label}
        </button>
      )}
      {step.skip && <button onClick={step.skip.run}>{step.skip.label}</button>}
      {step.back && (
        <p>
          <button onClick={step.back.run}>{step.back.label}</button>
        </p>
      )}
      {step.also && (
        <p className="hint">
          同时：{step.also.text}{' '}
          {step.also.action && (
            <button onClick={step.also.action.run}>
              {step.also.action.label}
            </button>
          )}
        </p>
      )}
    </section>
  )
}
