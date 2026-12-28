import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import {
  lstat,
  readdir,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { gt, valid, prerelease, rcompare } from 'semver'
import { openPromise } from 'yauzl'
import { z } from 'zod'

const repo = 'restartgr/poe-temple-copilot'
const releasesUrl =
  'https://api.github.com/repos/' + repo + '/releases?per_page=30'
const rootName = '.temple-updates'
const exe = 'TempleCopilot.exe'
const marker = 'resources/portable-update-v1.txt'
const required = [
  exe,
  marker,
  'resources/app.asar',
  ...['queen-rush', 'monster-snake', 'smithy-hydra'].map(
    (k) => 'resources/strategies/' + k + '.json',
  ),
]
const release = z.object({
  tag_name: z.string(),
  draft: z.boolean(),
  prerelease: z.boolean(),
  assets: z.array(
    z.object({
      name: z.string(),
      size: z.number(),
      digest: z.string().nullable().optional(),
    }),
  ),
})
const safeVersion = (s: string) =>
  /^[0-9]+\.[0-9]+\.[0-9]+(?:-beta\.[0-9]+(?:\.[0-9]+)?)?$/.test(s) &&
  valid(s) === s
export function newest(data: unknown, current: string) {
  const entries = z.array(release).parse(data)
  return entries
    .flatMap((r) => {
      const version = r.tag_name.slice(1)
      if (
        r.draft ||
        !r.tag_name.startsWith('v') ||
        !safeVersion(version) ||
        !gt(version, current)
      )
        return []
      if (!prerelease(current) && (r.prerelease || prerelease(version)))
        return []
      const name = 'TempleCopilot-' + version + '-windows-x64.zip'
      const file = r.assets.find((a) => a.name === name)
      if (
        !file ||
        file.size <= 0 ||
        file.size > 350 * 1024 ** 2 ||
        !r.assets.some((a) => a.name === 'SHA256SUMS.txt')
      )
        return []
      return [
        {
          version,
          name,
          size: file.size,
          digest: file.digest,
          url:
            'https://github.com/' +
            repo +
            '/releases/download/' +
            r.tag_name +
            '/',
        },
      ]
    })
    .sort((a, b) => rcompare(a.version, b.version))[0]
}

export function checkEntry(name: string) {
  if (
    !name ||
    /[\\:<>"|?*\x00-\x1f]/.test(name) ||
    name
      .replace(/\/$/, '')
      .split('/')
      .some(
        (s) =>
          !s ||
          /[. ]$/.test(s) ||
          /^(con|nul|aux|prn|com\d|lpt\d)(\.|$)/i.test(s),
      ) ||
    /(^|\/)(private|data|logs|screenshots|\.temple-updates)(\/|$)/i.test(name)
  )
    throw Error('更新包包含不允许的路径')
}

export async function unpack(zipPath: string, destination: string) {
  const zip = await openPromise(zipPath, { strictFileNames: true })
  const files = new Set<string>()
  let total = 0
  try {
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName
      checkEntry(name)
      total += entry.uncompressedSize
      if (
        total > 1024 ** 3 ||
        files.size >= 5000 ||
        ((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000
      )
        throw Error('更新包格式异常')
      if (name.endsWith('/')) continue
      const path = join(destination, name)
      await mkdir(dirname(path), { recursive: true })
      // Write .asar as an ordinary file, not through Electron's virtual archive filesystem.
      await pipeline(
        await zip.openReadStreamPromise(entry),
        createWriteStream(path + '.partial', { flags: 'wx' }),
      )
      if (files.has(name.toLowerCase())) throw Error('重复的更新文件')
      await rename(path + '.partial', path)
      files.add(name.toLowerCase())
    }
  } finally {
    zip.close()
  }
  if (
    required.some((name) => !files.has(name.toLowerCase())) ||
    (await readFile(join(destination, marker), 'utf8')).trim() !==
      'TempleCopilot portable v1'
  )
    throw Error('更新包不支持便携存档')
}

export function portableRoot(dir: string) {
  return basename(dirname(dir)) === rootName && safeVersion(basename(dir))
    ? dirname(dirname(dir))
    : dir
}
async function pointer(dir: string, name: string) {
  try {
    const v = (await readFile(join(dir, name), 'utf8')).trim()
    return safeVersion(v) ? v : undefined
  } catch {
    return undefined
  }
}
async function publish(dir: string, name: string, v: string) {
  const tmp = join(dir, randomUUID() + '.tmp')
  await writeFile(tmp, v, { flag: 'wx' })
  await rename(tmp, join(dir, name))
}

// A pending version gets one trial. It becomes current only after the renderer
// has loaded the session and registered its save-on-close handler.
export async function launchTarget(root: string, base: string) {
  const dir = join(root, rootName)
  if ((await lstat(dir).catch(() => null))?.isSymbolicLink()) return
  for (const file of ['pending', 'current']) {
    const v = await pointer(dir, file)
    if (!v || !gt(v, base)) continue
    const path = join(dir, v, exe)
    if (!(await stat(path).catch(() => null))?.isFile()) continue
    if (
      (await lstat(dirname(path)).catch(() => null))?.isSymbolicLink() ||
      (await lstat(path)).isSymbolicLink()
    )
      continue
    if (
      (
        await readFile(join(dirname(path), marker), 'utf8').catch(() => '')
      ).trim() !== 'TempleCopilot portable v1'
    )
      continue
    if (file === 'pending')
      await rename(join(dir, 'pending'), join(dir, 'trial'))
    return path
  }
}
export async function confirmBoot(root: string, version: string) {
  const dir = join(root, rootName)
  if ((await pointer(dir, 'trial')) !== version) return
  await publish(dir, 'current', version)
  await rm(join(dir, 'trial'), { force: true })
}

/** What the window looked like when the App restarted itself, and for which version. */
const restartNote = z.object({
  version: z.string(),
  at: z.number(),
  focused: z.boolean(),
  minimized: z.boolean(),
  maximized: z.boolean(),
  bounds: z.object({
    x: z.number().int(),
    y: z.number().int(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  }),
})
export type WindowNote = Omit<z.infer<typeof restartNote>, 'version' | 'at'>
const noteFile = 'restart.json'
async function readNote(root: string) {
  try {
    return restartNote.parse(
      JSON.parse(await readFile(join(root, rootName, noteFile), 'utf8')),
    )
  } catch {
    return undefined
  }
}

/**
 * The downloaded version a restart would open. `tried` means the App already restarted once for
 * it and still runs the old version, so it must not restart on its own again.
 */
export async function restartTarget(root: string, current: string) {
  const dir = join(root, rootName)
  const version = await pointer(dir, 'pending')
  if (
    !version ||
    !gt(version, current) ||
    !(await stat(join(dir, version, exe)).catch(() => null))?.isFile()
  )
    return
  return { version, tried: (await readNote(root))?.version === version }
}
/** Written before the restart; if this fails the App must not restart on its own. */
export async function noteRestart(
  root: string,
  version: string,
  view: WindowNote,
  now = Date.now(),
) {
  const dir = join(root, rootName)
  const tmp = join(dir, randomUUID() + '.tmp')
  await writeFile(tmp, JSON.stringify({ ...view, version, at: now }), {
    flag: 'wx',
  })
  await rename(tmp, join(dir, noteFile))
}
/** The window to put back, only when this launch is the restart itself. */
export async function restartedWindow(root: string, now = Date.now()) {
  const note = await readNote(root)
  if (!note || now < note.at || now - note.at > 2 * 60 * 1000) return
  return note
}

// Remove only abandoned download scratch directories created by this updater.
// Installed versions and all user files outside this namespace are retained.
async function cleanStaging(dir: string) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^stage-[a-z0-9]{6}$/i.test(entry.name))
      continue
    const folder = join(dir, entry.name)
    if (
      (await readFile(join(folder, '.download'), 'utf8').catch(() => '')) !==
      repo
    )
      continue
    await rm(folder, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * Deletes installed versions older than the one before the running version. Only version folders
 * directly inside .temple-updates are touched, and only once the running version is confirmed.
 * `remove` must see app.asar as a plain file, so the App passes Electron's original-fs.
 */
export async function removeOldVersions(
  root: string,
  running: string,
  remove: (path: string) => Promise<void>,
) {
  const dir = join(root, rootName)
  if ((await lstat(dir).catch(() => null))?.isSymbolicLink()) return []
  if ((await pointer(dir, 'current')) !== running) return []
  const pending = await pointer(dir, 'pending')
  const older = (await readdir(dir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && safeVersion(entry.name))
    .map(({ name }) => name)
    .filter((name) => gt(running, name))
    .sort(rcompare)
  const removed: string[] = []
  for (const name of older.slice(1)) {
    if (name === pending) continue
    // A locked file leaves the folder for the next launch.
    await remove(join(dir, name)).then(
      () => removed.push(name),
      (error: unknown) => console.error(error),
    )
  }
  return removed
}

type Fetcher = (url: string, options: RequestInit) => Promise<Response>
export async function checkUpdate(
  root: string,
  current: string,
  request: Fetcher,
) {
  const dir = join(root, rootName)
  if ((await lstat(dir).catch(() => null))?.isSymbolicLink())
    throw Error('更新目录不能使用链接')
  if ((await stat(dir).catch(() => null))?.isDirectory())
    await cleanStaging(dir)
  const staged = await pointer(dir, 'pending')
  if (
    staged &&
    gt(staged, current) &&
    (await stat(join(dir, staged, exe)).catch(() => null))?.isFile()
  )
    return staged
  async function fetchOk(url: string, ms = 20000) {
    const response = await request(url, {
      signal: AbortSignal.timeout(ms),
      credentials: 'omit',
      headers: { 'User-Agent': 'TempleCopilot/' + current },
    })
    if (!response.ok) throw Error('GitHub HTTP ' + response.status)
    return response
  }
  const latest = newest(await (await fetchOk(releasesUrl)).json(), current)
  if (!latest) return
  if ((await pointer(dir, 'trial')) === latest.version)
    throw Error('上次新版启动失败，已保留旧版')
  const sum = (await (await fetchOk(latest.url + 'SHA256SUMS.txt')).text())
    .trim()
    .split(/\s+/)
  if (
    sum.length !== 2 ||
    sum[1] !== latest.name ||
    !/^([a-f0-9]{64})$/i.test(sum[0]) ||
    latest.digest !== 'sha256:' + sum[0].toLowerCase()
  )
    throw Error('发布摘要不一致')
  await mkdir(dir, { recursive: true })
  const temp = await mkdtemp(join(dir, 'stage-'))
  try {
    await writeFile(join(temp, '.download'), repo)
    const zip = join(temp, 'download.zip')
    const body = (await fetchOk(latest.url + latest.name, 240000)).body
    if (!body) throw Error('下载为空')
    const hash = createHash('sha256')
    let size = 0
    const reader = body.getReader()
    async function* chunks() {
      try {
        for (;;) {
          const part = await reader.read()
          if (part.done) break
          size += part.value.length
          if (size > latest.size) throw Error('下载超过预期大小')
          hash.update(part.value)
          yield part.value
        }
      } finally {
        await reader.cancel()
      }
    }
    await pipeline(chunks(), createWriteStream(zip, { flags: 'wx' }))
    if (size !== latest.size || hash.digest('hex') !== sum[0].toLowerCase())
      throw Error('下载校验失败')
    const dest = join(temp, 'app')
    await unpack(zip, dest)
    await rename(dest, join(dir, latest.version))
    await publish(dir, 'pending', latest.version)
    return latest.version
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}
