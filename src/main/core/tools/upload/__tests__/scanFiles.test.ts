import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { listScanImages } from '../scanFiles'

let root = ''

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true })
  root = ''
})

describe('listScanImages', () => {
  it('finds images in a scans/ folder (any casing), filename-sorted, ignoring non-images', async () => {
    root = await mkdtemp(join(tmpdir(), 'avaroha-scans-'))
    const scans = join(root, 'Scans')
    await mkdir(scans)
    await writeFile(join(scans, 'b.jpg'), 'x')
    await writeFile(join(scans, 'a.png'), 'x')
    await writeFile(join(scans, 'notes.txt'), 'x')

    const result = await listScanImages(root, [])
    expect(result.map((path) => basename(path))).toEqual(['a.png', 'b.jpg'])
  })

  it('appends manual paths after the folder images, deduped and blank-free', async () => {
    root = await mkdtemp(join(tmpdir(), 'avaroha-scans-'))
    const scans = join(root, 'scans')
    await mkdir(scans)
    const auto = join(scans, 'front.jpg')
    await writeFile(auto, 'x')
    const manual = join(root, 'back.jpg')

    const result = await listScanImages(root, [manual, auto, '   '])
    expect(result).toEqual([auto, manual])
  })

  it('returns nothing when there is no scans folder and no manual paths', async () => {
    root = await mkdtemp(join(tmpdir(), 'avaroha-scans-'))
    expect(await listScanImages(root, [])).toEqual([])
  })
})
