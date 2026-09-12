import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { locateReleaseFolder } from '../locate'

describe('locateReleaseFolder', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'avaroha-locate-'))
  })
  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('returns the first configured directory that holds the release folder', async () => {
    const source = join(root, 'source')
    const seeding = join(root, 'seeding')
    await mkdir(join(seeding, 'Artist - Album (2020) [WEB FLAC]'), { recursive: true })

    const found = await locateReleaseFolder('Artist - Album (2020) [WEB FLAC]', [source, seeding])
    expect(found).toBe(join(seeding, 'Artist - Album (2020) [WEB FLAC]'))
  })

  it('returns null when the folder exists nowhere', async () => {
    expect(await locateReleaseFolder('Nope', [join(root, 'source')])).toBeNull()
  })

  it('ignores blank directories and a blank folder name', async () => {
    expect(await locateReleaseFolder('', [root])).toBeNull()
    expect(await locateReleaseFolder('x', ['', undefined])).toBeNull()
  })
})
