import type { Playbook, Session } from './model'

export type TempleApi = {
  load(): Promise<{ session: Session; warnings: string[] }>
  save(session: Session): Promise<void>
  strategies(): Promise<{ packs: Playbook[]; warnings: string[] }>
  onCloseRequested(flush: () => Promise<void>): () => void
}
