import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  archiveRounds,
  createSessionStore,
  loadPlaybooks,
} from '../src/main/storage'
import { initial, schemaVersion } from '../src/shared/model'
import { parseHistory, UnsupportedSchemaVersion } from '../src/shared/schema'

let dir: string
let file: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'temple-test-'))
  file = join(dir, 'session.json')
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('session recovery', () => {
  it('migrates legacy boards, preserving rooms saved outside the reduced grid', async () => {
    const rooms = [{ id: '10,10', type: 'Smithy', tier: 2.5, locked: false }]
    const legacy = { rooms, edges: [], version: ' v0.5.5 ' }
    await writeFile(
      file,
      JSON.stringify({
        board: { ...legacy, size: 9 },
        history: [{ id: 'legacy', before: legacy }],
      }),
    )
    const { session } = await createSessionStore(file).load()
    expect(session.board).toMatchObject({ size: 11, cards: [], rooms })
    expect(session.activeRoundId).toBe('legacy')
    expect(session.history[0]).toMatchObject({
      schemaVersion,
      gameVersion: '0.5.5',
      createdAt: null,
      roomRemovals: [],
    })
  })

  it('preserves the malformed original and restores a valid backup', async () => {
    const corrupt = '{"board":'
    const backup = {
      ...initial,
      board: { ...initial.board, badges: 'synthetic backup' },
    }
    await writeFile(file, corrupt)
    await writeFile(file + '.bak', JSON.stringify(backup))
    const { session, warnings } = await createSessionStore(file).load()
    expect(session).toEqual(backup)
    expect(warnings).toHaveLength(2)
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(backup)
    const quarantine = (await readdir(dir)).find((name) =>
      name.startsWith('session.corrupt-'),
    )
    expect(await readFile(join(dir, quarantine!), 'utf8')).toBe(corrupt)
  })

  it('starts empty when both files are corrupt and preserves the originals', async () => {
    await writeFile(file, '{"board":null}')
    await writeFile(file + '.bak', 'bad backup')
    const { session, warnings } = await createSessionStore(file).load()
    expect(session).toEqual(initial)
    expect(warnings).toHaveLength(2)
    expect(await readFile(file + '.bak', 'utf8')).toBe('bad backup')
    expect(
      (await readdir(dir)).some((name) => name.startsWith('session.corrupt-')),
    ).toBe(true)
  })

  it('leaves a newer store untouched', async () => {
    const future = JSON.stringify({ ...initial, schemaVersion: 123 })
    await writeFile(file, future)
    await expect(createSessionStore(file).load()).rejects.toBeInstanceOf(
      UnsupportedSchemaVersion,
    )
    expect(await readFile(file, 'utf8')).toBe(future)
  })

  it('serializes concurrent saves and leaves the backup at a prior checkpoint', async () => {
    const store = createSessionStore(file)
    await store.load()
    const sessions = ['one', 'two', 'three'].map((badges) => ({
      ...initial,
      board: { ...initial.board, badges },
    }))
    await Promise.all(sessions.map((session) => store.save(session)))
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(sessions[2])
    expect(JSON.parse(await readFile(file + '.bak', 'utf8'))).toEqual(
      sessions[0],
    )

    const round = {
      id: 'round',
      schemaVersion: 1,
      before: initial.board,
    }
    await store.save({
      ...sessions[2],
      history: [round],
      activeRoundId: round.id,
    })
    expect(JSON.parse(await readFile(file + '.bak', 'utf8'))).toEqual(
      sessions[2],
    )
  })

  it('skips invalid and duplicate strategy packs individually', async () => {
    const pack = { id: 'synthetic', version: 'test', rules: [] }
    await writeFile(join(dir, 'a.json'), '{bad')
    await writeFile(
      join(dir, 'b.json'),
      JSON.stringify({ id: 'broken', version: 'test' }),
    )
    await writeFile(join(dir, 'c.json'), JSON.stringify(pack))
    await writeFile(
      join(dir, 'd.json'),
      JSON.stringify({ ...pack, version: 'duplicate' }),
    )
    const { packs, warnings } = await loadPlaybooks(dir)
    expect(packs).toEqual([pack])
    expect(warnings).toHaveLength(3)
  })
})

it('writes archived rounds to a file that can be imported again', async () => {
  await writeFile(
    file,
    JSON.stringify({
      ...initial,
      activeRoundId: null,
      history: ['a', 'b'].map((id) => ({ id, before: initial.board })),
    }),
  )
  const { history } = (await createSessionStore(file).load()).session
  const written = await archiveRounds(dir, history, 1)
  expect(written).toContain('rounds-1-2-')
  expect(parseHistory(JSON.parse(await readFile(written, 'utf8')))).toEqual(
    history,
  )
  await expect(archiveRounds(dir, [], 1)).rejects.toThrow()
})
