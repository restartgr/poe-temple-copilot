import { useEffect, useState } from 'react'
import { initialPrices, type PriceState } from '../../shared/prices'

/** The prices the main process keeps, live, with a clock that ticks for their age. */
export function usePrices() {
  const [state, setState] = useState<PriceState>(initialPrices)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let alive = true
    void window.temple.prices().then((loaded) => {
      if (!alive) return
      setState(loaded)
    })
    const unsubscribe = window.temple.onPrices(setState)
    const clock = setInterval(() => setNow(Date.now()), 30_000)
    return () => {
      alive = false
      unsubscribe()
      clearInterval(clock)
    }
  }, [])

  return [state, setState, now] as const
}
