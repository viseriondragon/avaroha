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
  it('finds images in a scans folder (any casing), sorted by name, ignoring other files', async () => {
    root = await mkdtemp(join(tmpdir(), 'avaroha-scans-'))
    const scans = join(root, 'Scans')
    await mkdir(scans)
    await writeFile(join(scans, 'b.jpg'), 'x')
    await writeFile(join(scans, 'a.png'), 'x')
    await writeFile(join(scans, 'notes.txt'), 'x')

    const result = await listScanImages(root, [])
    expect(result.map((path) => basename(path))).toEqual(['a.png', 'b.jpg'])
  })

  it('adds existing hand-picked images after the folder, without duplicates', async () => {
    root = await mkdtemp(join(tmpdir(), 'avaroha-scans-'))
    const scans = join(root, 'scans')
    await mkdir(scans)
    const auto = join(scans, 'front.jpg')
    await writeFile(auto, 'x')
    const manual = join(root, 'back.jpg')
    await writeFile(manual, 'x')
    const notImage = join(root, 'id_rsa')
    await writeFile(notImage, 'x')

    const result = await listScanImages(root, [manual, auto, '   ', join(root, 'gone.jpg'), notImage])
    expect(result).toEqual([auto, manual])
  })

  it('returns nothing without a scans folder or hand-picked images', async () => {
    root = await mkdtemp(join(tmpdir(), 'avaroha-scans-'))
    expect(await listScanImages(root, [])).toEqual([])
  })
})
