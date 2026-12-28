import type { Playbook, Round, Session } from './model'
import type { PriceState } from './prices'

export type TempleApi = {
  checkUpdate(): Promise<{
    version: string
    message: string
    error?: string
    /** The downloaded version a restart would open. */
    ready?: string
    /** A restart for it was already tried and did not take. */
    tried?: boolean
  }>
  /** Saves, closes and opens the downloaded version. False when it did not start. */
  restartToUpdate(auto: boolean): Promise<boolean>
  load(): Promise<{ session: Session; warnings: string[] }>
  save(session: Session): Promise<void>
  /** Writes old rounds to a new file beside the session and gives its path. */
  archive(rounds: Round[], first: number): Promise<string>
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
