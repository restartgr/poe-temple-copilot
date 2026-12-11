import { useLayoutEffect, useRef, useState } from 'react'
import type { Session } from '../../shared/model'

export function useSessionPersistence(session: Session | undefined) {
  const [saveError, setSaveError] = useState('')
  const [closing, setClosing] = useState(false)
  const latest = useRef(session)
  const saved = useRef(session)
  const pending = useRef<{ session: Session; job: Promise<void> } | undefined>(
    undefined,
  )

  function save(target: Session): Promise<void> {
    if (pending.current?.session === target) return pending.current.job
    if (saved.current === target && !pending.current) return Promise.resolve()
    const job = window.temple
      .save(target)
      .then(
        () => {
          saved.current = target
          if (latest.current === target) setSaveError('')
        },
        (error: unknown) => {
          if (latest.current === target)
            setSaveError(`保存失败：${String(error)}`)
          throw error
        },
      )
      .finally(() => {
        if (pending.current?.job === job) pending.current = undefined
      })
    pending.current = { session: target, job }
    return job
  }

  useLayoutEffect(() => {
    latest.current = session
    if (!session) return
    if (!saved.current) {
      saved.current = session
      return
    }
    const timeout = window.setTimeout(() => {
      void save(session).catch(() => {})
    }, 500)
    return () => window.clearTimeout(timeout)
  }, [session])

  useLayoutEffect(
    () =>
      window.temple.onCloseRequested(async () => {
        setClosing(true)
        try {
          let current = latest.current
          while (current) {
            await save(current)
            if (latest.current === current) break
            current = latest.current
          }
        } catch (error) {
          setClosing(false)
          throw error
        }
      }),
    [],
  )

  return {
    closing,
    saveError,
    retrySave: () => {
      if (session) void save(session).catch(() => {})
    },
  }
}
