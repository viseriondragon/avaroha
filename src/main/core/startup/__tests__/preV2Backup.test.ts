import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { STARTUP_TASKS } from '../tasks'
import { PRE_V2_CONFIG_BACKUP, backupPreV2Config } from '../preV2Backup'

let dir: string
let configPath: string
let backupPath: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'avaroha-pre-v2-'))
  configPath = join(dir, 'config.json')
  backupPath = join(dir, PRE_V2_CONFIG_BACKUP)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const v1Config = `${JSON.stringify({ naming: { albumDescriptionTemplateId: 'peachfuzz' } }, null, 2)}\n`

describe('backupPreV2Config', () => {
  it('copies a 1.x config once and keeps it private', async () => {
    await writeFile(configPath, v1Config, { mode: 0o600 })

    expect(await backupPreV2Config(configPath)).toBe(true)
    expect(await readFile(backupPath, 'utf8')).toBe(v1Config)
    if (process.platform !== 'win32') {
      expect((await stat(backupPath)).mode & 0o777).toBe(0o600)
    }

    await writeFile(configPath, '{"naming":{}}\n')
    expect(await backupPreV2Config(configPath)).toBe(false)
    expect(await readFile(backupPath, 'utf8')).toBe(v1Config)
  })

  it('leaves v2 configs and fresh installs alone', async () => {
    expect(await backupPreV2Config(configPath)).toBe(false)

    await writeFile(configPath, '{"descriptions":{}}\n')
    expect(await backupPreV2Config(configPath)).toBe(false)
    await expect(stat(backupPath)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('runs before any startup task that can rewrite the config', () => {
    expect(STARTUP_TASKS[0]?.id).toBe('backup-pre-v2-config')
  })
})
