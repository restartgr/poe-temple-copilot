import { it, expect } from 'vitest'
import { ZipFile } from 'yazl'
import { buffer } from 'node:stream/consumers'
import { createHash } from 'node:crypto'
import {
  mkdtemp,
  rm,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  newest,
  checkUpdate,
  checkEntry,
  launchTarget,
  portableRoot,
  confirmBoot,
  restartTarget,
  noteRestart,
  restartedWindow,
  removeOldVersions,
} from '../src/main/updates'

import { idleBeforeRestart, mayRestart } from '../src/renderer/src/unsaved'

const base = '0.1.0-beta.6.1'
const v = '0.1.0-beta.10'
const name = 'TempleCopilot-' + v + '-windows-x64.zip'
function release(size = 300, digest = '') {
  return {
    tag_name: 'v' + v,
    prerelease: true,
    draft: false,
    assets: [
      { name, size, digest: 'sha256:' + digest },
      { name: 'SHA256SUMS.txt', size: 120 },
    ],
  }
}
it('compares beta numbers numerically, skipping drafts, unrelated ZIPs and downgrades', () => {
  expect(newest([release()], base)?.version).toBe(v)
  expect(newest([release()], v)).toBeUndefined()
  expect(newest([release()], '0.0.9')).toBeUndefined()
  expect(newest([{ ...release(), draft: true }], base)).toBeUndefined()
  expect(newest([{ ...release(), assets: [] }], base)).toBeUndefined()
})
it('refuses private, absolute, traversal and device paths', () => {
  for (const path of [
    '/tmp/test',
    '../x',
    'D:/foo',
    'private/a',
    'resources/Data/a',
    'file:stream',
    'NUL.txt',
    'a./b',
    'a\\b',
    'screenshots/x',
  ])
    expect(() => checkEntry(path)).toThrow()
})
async function mockRelease(bad = false, missing = false) {
  const zip = new ZipFile()
  for (const path of [
    'TempleCopilot.exe',
    'resources/app.asar',
    ...['queen-rush', 'monster-snake', 'smithy-hydra'].map(
      (k) => 'resources/strategies/' + k + '.json',
    ),
  ])
    zip.addBuffer(Buffer.from('mock'), path)
  if (!missing)
    zip.addBuffer(
      Buffer.from('TempleCopilot portable v1'),
      'resources/portable-update-v1.txt',
    )
  zip.end()
  const bytes = await buffer(zip.outputStream)
  const digest = createHash('sha256').update(bytes).digest('hex')
  if (bad) bytes[5] ^= 1
  return async (url: string) => {
    if (url.startsWith('https://api.github.com/'))
      return Response.json([release(bytes.length, digest)])
    const prefix =
      'https://github.com/restartgr/poe-temple-copilot/releases/download/v' +
      v +
      '/'
    if (url === prefix + 'SHA256SUMS.txt')
      return new Response(digest + '  ' + name)
    if (url === prefix + name) return new Response(new Uint8Array(bytes))
    throw Error('unknown URL')
  }
}
it('stages once, falls back after an unsuccessful trial and retains portable data', async () => {
  const root = await mkdtemp(join(tmpdir(), 'temple-update-'))
  try {
    await mkdir(join(root, 'data'))
    const session = join(root, 'data', 'session.json')
    await writeFile(session, 'original')
    await expect(
      checkUpdate(root, base, await mockRelease(true)),
    ).rejects.toThrow('校验')
    await expect(
      checkUpdate(root, base, await mockRelease(false, true)),
    ).rejects.toThrow('便携')
    expect(await launchTarget(root, base)).toBeUndefined()
    expect(await checkUpdate(root, base, await mockRelease())).toBe(v)
    expect(
      await checkUpdate(root, base, async () => {
        throw Error('offline')
      }),
    ).toBe(v)
    const dir = join(root, '.temple-updates', v)
    expect(portableRoot(dir)).toBe(root)
    expect(await launchTarget(root, base)).toBe(join(dir, 'TempleCopilot.exe'))
    expect(await launchTarget(root, base)).toBeUndefined()
    await confirmBoot(root, v)
    expect(await launchTarget(root, base)).toBe(join(dir, 'TempleCopilot.exe'))
    expect(await readFile(session, 'utf8')).toBe('original')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
it('restarts on its own only once for a version, and puts the window back only right after', async () => {
  const root = await mkdtemp(join(tmpdir(), 'temple-restart-'))
  const view = {
    focused: false,
    minimized: false,
    maximized: false,
    bounds: { x: -1200, y: 40, width: 900, height: 700 },
  }
  try {
    expect(await restartTarget(root, base)).toBeUndefined()
    expect(await restartedWindow(root)).toBeUndefined()
    await checkUpdate(root, base, await mockRelease())
    expect(await restartTarget(root, base)).toEqual({
      version: v,
      tried: false,
    })
    // Already on that version: nothing to restart into.
    expect(await restartTarget(root, v)).toBeUndefined()
    await noteRestart(root, v, view, 1000)
    // The old version came up again with the update still pending.
    expect((await restartTarget(root, base))?.tried).toBe(true)
    expect(await restartedWindow(root, 5000)).toMatchObject(view)
    expect(await restartedWindow(root, 1000 + 3 * 60 * 1000)).toBeUndefined()
    // A failed trial leaves nothing pending, so nothing restarts again.
    await launchTarget(root, base)
    expect(await restartTarget(root, base)).toBeUndefined()
    await expect(checkUpdate(root, base, await mockRelease())).rejects.toThrow(
      '启动失败',
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
it('waits for a quiet minute with nothing half done', () => {
  const quiet = {
    ready: true,
    tried: false,
    unsaved: false,
    lastInput: 0,
    now: idleBeforeRestart,
  }
  expect(mayRestart(quiet)).toBe(true)
  expect(mayRestart({ ...quiet, now: idleBeforeRestart - 1 })).toBe(false)
  expect(mayRestart({ ...quiet, unsaved: true })).toBe(false)
  expect(mayRestart({ ...quiet, tried: true })).toBe(false)
  expect(mayRestart({ ...quiet, ready: false })).toBe(false)
})
it('keeps the running version and the one before it, and nothing outside version folders', async () => {
  const root = await mkdtemp(join(tmpdir(), 'temple-old-'))
  const dir = join(root, '.temple-updates')
  const remove = (path: string) => rm(path, { recursive: true })
  try {
    for (const name of [
      '0.1.0-beta.9',
      '0.1.0-beta.10',
      '0.1.0-beta.40',
      '0.1.0-beta.48',
      '0.1.0-beta.49',
      '0.1.0-beta.50',
      'mine',
    ])
      await mkdir(join(dir, name), { recursive: true })
    await mkdir(join(root, 'data'))
    // Not confirmed yet: the older versions are still the way back.
    await writeFile(join(dir, 'current'), '0.1.0-beta.48')
    expect(await removeOldVersions(root, '0.1.0-beta.49', remove)).toEqual([])
    await writeFile(join(dir, 'current'), '0.1.0-beta.49')
    await removeOldVersions(root, '0.1.0-beta.49', remove)
    expect((await readdir(dir)).sort()).toEqual([
      '0.1.0-beta.48',
      '0.1.0-beta.49',
      '0.1.0-beta.50',
      'current',
      'mine',
    ])
    expect(await readdir(root)).toContain('data')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
