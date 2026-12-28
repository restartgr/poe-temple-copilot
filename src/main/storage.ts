import { randomUUID } from 'node:crypto'
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import {
  initial,
  schemaVersion,
  type Playbook,
  type Session,
} from '../shared/model'
import {
  parseHistory,
  parsePlaybook,
  parseSession,
  UnsupportedSchemaVersion,
} from '../shared/schema'

const backupInterval = 15 * 60 * 1000

function errorCode(error: unknown) {
  return (error as NodeJS.ErrnoException).code
}

async function replaceFile(from: string, to: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to)
      return
    } catch (error) {
      if (
        attempt >= 4 ||
        !['EPERM', 'EBUSY', 'EACCES'].includes(errorCode(error) ?? '')
      )
        throw error
      await setTimeout(50 * (attempt + 1))
    }
  }
}

export async function writeAtomic(file: string, session: unknown) {
  const temp = `${file}.${randomUUID()}.tmp`
  await mkdir(dirname(file), { recursive: true })
  try {
    await writeFile(temp, JSON.stringify(session, null, 2) + '\n', {
      flag: 'wx',
      flush: true,
    })
    await replaceFile(temp, file)
  } finally {
    await rm(temp, { force: true }).catch(() => {})
  }
}

async function readSession(file: string) {
  let contents: string
  try {
    contents = await readFile(file, 'utf8')
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return { status: 'missing' } as const
    throw error
  }
  try {
    return {
      status: 'ok',
      session: parseSession(JSON.parse(contents)),
    } as const
  } catch (error) {
    if (error instanceof UnsupportedSchemaVersion) throw error
    return { status: 'invalid' } as const
  }
}

export function createSessionStore(file: string) {
  const backup = file + '.bak'
  let previous: Session | undefined
  let lastBackupTime = 0
  let queue = Promise.resolve()

  return {
    async load() {
      const primary = await readSession(file)
      if (primary.status === 'ok') {
        previous = primary.session
        return { session: primary.session, warnings: [] }
      }

      const recovery = await readSession(backup)
      const warnings: string[] = []
      if (primary.status === 'invalid') {
        const name = `session.corrupt-${Date.now()}-${randomUUID()}.json`
        await replaceFile(file, join(dirname(file), name))
        warnings.push(`存档损坏，原文件已保留为 ${name}。`)
      }
      if (recovery.status === 'ok') {
        await writeAtomic(file, recovery.session)
        previous = recovery.session
        lastBackupTime = Date.now()
        warnings.push('已从 session.json.bak 恢复最近的备份，请核对最新记录。')
        return { session: recovery.session, warnings }
      }
      if (primary.status === 'invalid' || recovery.status === 'invalid') {
        warnings.push('没有可用备份，已打开空白地图。')
      }
      return { session: structuredClone(initial), warnings }
    },

    save(value: unknown): Promise<void> {
      const session = parseSession(value)
      const job = queue.then(async () => {
        if (previous) {
          if (!lastBackupTime) {
            lastBackupTime = await stat(backup).then(
              (info) => info.mtimeMs,
              (error: unknown) => {
                if (errorCode(error) !== 'ENOENT') throw error
                return 0
              },
            )
          }
          const startedRound =
            session.activeRoundId &&
            session.activeRoundId !== previous.activeRoundId
          const removedHistory =
            session.history.length < previous.history.length
          if (
            startedRound ||
            removedHistory ||
            Date.now() - lastBackupTime >= backupInterval
          ) {
            await writeAtomic(backup, previous)
            lastBackupTime = Date.now()
          }
        }
        await writeAtomic(file, session)
        previous = session
      })
      queue = job.catch(() => {})
      return job
    },
  }
}

/** Old rounds in the export format, so 导入历史 can read them back. Reads the file to be sure. */
export async function archiveRounds(
  directory: string,
  value: unknown,
  first: number,
): Promise<string> {
  const rounds = parseHistory({ schemaVersion, rounds: value })
  if (!rounds.length || !Number.isInteger(first))
    throw new Error('没有可归档的轮次')
  const file = join(
    directory,
    `rounds-${first}-${first + rounds.length - 1}-${Date.now()}.json`,
  )
  await writeAtomic(file, { schemaVersion, rounds })
  const written = parseHistory(JSON.parse(await readFile(file, 'utf8')))
  if (written.length !== rounds.length) throw new Error('归档文件不完整')
  return file
}

export async function loadPlaybooks(directory: string) {
  const packs: Playbook[] = []
  const warnings: string[] = []
  let files: string[]
  try {
    files = await readdir(directory)
  } catch {
    return { packs, warnings: ['无法读取本地策略目录。'] }
  }
  for (const file of files.filter((name) => name.endsWith('.json')).sort()) {
    try {
      const pack = parsePlaybook(
        JSON.parse(await readFile(join(directory, file), 'utf8')),
      )
      if (packs.some(({ id }) => id === pack.id)) {
        warnings.push(`已跳过 ${file}，策略 ID ${pack.id} 重复。`)
      } else {
        packs.push(pack)
      }
    } catch {
      warnings.push(`已跳过无法读取或格式错误的策略文件 ${file}。`)
    }
  }
  return { packs, warnings }
}
