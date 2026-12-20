import type { Playbook, Session } from './model'
import type { PriceState } from './prices'

export type TempleApi = {
  checkUpdate(): Promise<{ version: string; message: string; error?: string }>
  load(): Promise<{ session: Session; warnings: string[] }>
  save(session: Session): Promise<void>
  strategies(): Promise<{ packs: Playbook[]; warnings: string[] }>
  onCloseRequested(flush: () => Promise<void>): () => void
  prices(): Promise<PriceState>
  refreshPrices(): Promise<PriceState>
  setPriceOptions(options: {
    enabled?: boolean
    league?: string
  }): Promise<PriceState>
  onPrices(listener: (state: PriceState) => void): () => void
}
