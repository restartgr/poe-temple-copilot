import { useEffect, useRef, useState } from 'react'
import type { TempleApi } from '../../../shared/ipc'
import { hasUnsaved, mayRestart } from '../unsaved'

type State = Awaited<ReturnType<TempleApi['checkUpdate']>>
// GitHub allows 60 requests an hour without a login. After an error, wait longer: each try may
// download the whole package again.
export const checkDelay = (failed: boolean) => (failed ? 30 : 5) * 60 * 1000

export function updateLabel(state: State | undefined, busy: boolean) {
  if (busy) return '正在检查并准备更新…'
  if (state?.ready)
    return state.tried
      ? `${state.ready} 已下载，点击重启更新`
      : `${state.ready} 已下载，空闲 1 分钟后自动重启（点击立即更新）`
  return (state?.version ? `v${state.version} · ` : '') + (state?.message ?? '')
}

/** Checks for a new version, then restarts into it once the App has been left alone. */
export function UpdateControl() {
  const [state, setState] = useState<State>()
  const [busy, setBusy] = useState(true)
  const lastInput = useRef(0)
  const ready = !!state?.ready
  const tried = !!state?.tried

  function check() {
    setBusy(true)
    void window.temple
      .checkUpdate()
      .then(setState, () =>
        setState({ version: '', message: '更新检查失败，点击重试' }),
      )
      .finally(() => setBusy(false))
  }
  function restart(auto: boolean) {
    void window.temple.restartToUpdate(auto).then(
      (started) => {
        if (!started) setState((old) => old && { ...old, tried: true })
      },
      () => setState((old) => old && { ...old, tried: true }),
    )
  }

  useEffect(() => {
    lastInput.current = Date.now()
    const touch = () => {
      lastInput.current = Date.now()
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const
    for (const name of events) window.addEventListener(name, touch, true)
    return () => {
      for (const name of events) window.removeEventListener(name, touch, true)
    }
  }, [])
  useEffect(() => {
    check()
  }, [])
  useEffect(() => {
    if (ready || busy) return
    const failed = !state?.version || !!state.error
    const timer = window.setTimeout(check, checkDelay(failed))
    return () => window.clearTimeout(timer)
  }, [ready, busy, state])
  useEffect(() => {
    if (!ready || tried) return
    const timer = window.setInterval(() => {
      if (
        mayRestart({
          ready,
          tried,
          unsaved: hasUnsaved(),
          lastInput: lastInput.current,
          now: Date.now(),
        })
      ) {
        window.clearInterval(timer)
        restart(true)
      }
    }, 5000)
    return () => window.clearInterval(timer)
  }, [ready, tried])

  return (
    <button
      disabled={busy}
      onClick={() => (ready ? restart(false) : check())}
      title={
        state?.error ??
        (ready
          ? '重启前会先存档。摆牌途中或有没写完的内容时不会自动重启'
          : '从 GitHub 检查更新，每 5 分钟自动检查一次')
      }
    >
      {updateLabel(state, busy)}
    </button>
  )
}
