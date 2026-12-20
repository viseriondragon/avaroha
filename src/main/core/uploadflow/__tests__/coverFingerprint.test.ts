import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyUpload } from '../upload'
import { hostCoverImagesForSubmit } from '../uploadReport'
import { newState } from '../state'
import { JPEG, cfgWithCoverHost } from './uploadTestFixtures'

let dir = ''

afterEach(async () => {
  vi.unstubAllGlobals()
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
})

describe('hosted cover reuse', () => {
  it('hosts a replaced cover again even though its name is the same', async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'avaroha-cover-'))
    const coverPath = path.join(dir, 'cover.jpg')
    await writeFile(coverPath, JPEG)
    let uploads = 0
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ data: { url: `https://i.ibb.co/${++uploads}.jpg` } })))

    const cfg = cfgWithCoverHost()
    const state = newState()
    state.upload = { ...emptyUpload(), selectedTrackerIds: ['redacted'], coverPath }

    const first = await hostCoverImagesForSubmit(state, cfg, ['redacted'])
    expect(first.hostedCoverImages.redacted?.url).toBe('https://i.ibb.co/1.jpg')

    state.upload.hostedCoverImages = first.hostedCoverImages
    const unchanged = await hostCoverImagesForSubmit(state, cfg, ['redacted'])
    expect(unchanged.hostedCoverImages.redacted?.url).toBe('https://i.ibb.co/1.jpg')
    expect(uploads).toBe(1)

    await writeFile(coverPath, Buffer.concat([JPEG, Buffer.from([0])]))
    await utimes(coverPath, new Date(), new Date(Date.now() + 5_000))
    const replaced = await hostCoverImagesForSubmit(state, cfg, ['redacted'])
    expect(replaced.hostedCoverImages.redacted?.url).toBe('https://i.ibb.co/2.jpg')
    expect(uploads).toBe(2)
  })
})
