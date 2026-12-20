import { it, expect } from 'vitest'
import { ZipFile } from 'yazl'
import { buffer } from 'node:stream/consumers'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  newest,
  checkUpdate,
  checkEntry,
  launchTarget,
  portableRoot,
  confirmBoot,
} from '../src/main/updates'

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

it('uses release feed after rate limiting, verifying the ZIP against GitHub and the checksum', async () => {
  const root = await mkdtemp(join(tmpdir(), 'temple-feed-'))
  try {
    const mock = await mockRelease()
    const baseUrl = 'https://github.com/restartgr/poe-temple-copilot/releases'
    const data = await (await mock('https://api.github.com/repos/')).json()
    const asset = data[0].assets[0]
    const request = async (url: string, opts: RequestInit) => {
      if (url.startsWith('https://api.github.com/'))
        return new Response(null, { status: 403 })
      if (url === baseUrl + '.atom')
        return new Response('<link href="' + baseUrl + '/tag/v' + v + '"/>')
      if (url === baseUrl + '/expanded_assets/v' + v)
        return new Response(
          '<clipboard-copy id="' +
            asset.digest +
            '" aria-label="Copy to clipboard digest for ' +
            name +
            '">',
        )
      if (opts.method === 'HEAD')
        return new Response(null, {
          headers: { 'content-length': String(asset.size) },
        })
      return mock(url)
    }
    expect(await checkUpdate(root, v, request)).toBeUndefined()
    expect(await checkUpdate(root, base, request)).toBe(v)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
