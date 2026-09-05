import {
  appendFile,
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile
} from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const projectRoot = resolve(import.meta.dirname, '../..')
const packageContract = require('./mentu-runtime-package.cjs')
const electronBuilderConfig = require('../electron-builder.config.cjs')
const lock = packageContract.readMentuRuntimeLock(projectRoot)
const source = join(projectRoot, lock.executable)

describe('Mentu runtime packaging contract', () => {
  it('derives the resource mapping from the approved lock', () => {
    expect(packageContract.sourceRelativePath(lock)).toBe(lock.executable)
    expect(packageContract.resourceRelativePath(lock)).toBe(
      `mentu-runtime/${lock.revision}/bin/mentu-recipes`
    )
    expect(packageContract.targetPlatform(lock, 'darwin', 3)).toBe(true)
    expect(packageContract.targetPlatform(lock, 'darwin', 1)).toBe(false)
    expect(packageContract.targetPlatform(lock, 'linux', 3)).toBe(false)
  })

  it('keeps workspace Mentu state out of the app while mapping only the locked resource', () => {
    expect(electronBuilderConfig.files).toContain('!.mentu{,/**/*}')
    const runtimeResources = electronBuilderConfig.mac.extraResources.filter((resource) =>
      String(resource.to).startsWith('mentu-runtime/')
    )
    expect(runtimeResources).toEqual([
      { from: lock.executable, to: packageContract.resourceRelativePath(lock) }
    ])
  })

  it('verifies the checked-in approved runtime source without consulting PATH', () => {
    expect(packageContract.verifyMentuRuntimeSource({ projectRoot, lock })).toMatchObject({
      path: source,
      sha256: lock.sha256
    })
  })

  it('verifies a packaged runtime and rejects bytes changed after signing', async () => {
    const resourcesDir = await mkdtemp(join(tmpdir(), 'mentu-runtime-package-'))
    try {
      const packaged = packageContract.resourcePath(resourcesDir, lock)
      await mkdir(dirname(packaged), { recursive: true })
      await copyFile(source, packaged)
      await chmod(packaged, 0o755)
      expect(
        packageContract.verifyPackagedMentuRuntime({
          resourcesDir,
          platform: 'darwin',
          arch: 3,
          lock
        })
      ).toMatchObject({ status: 'verified', sha256: lock.sha256 })

      await appendFile(packaged, Buffer.from('signer-rewrote-the-runtime'))
      expect(() =>
        packageContract.verifyPackagedMentuRuntime({
          resourcesDir,
          platform: 'darwin',
          arch: 3,
          lock
        })
      ).toThrow(/does not match the approved/)
    } finally {
      await rm(resourcesDir, { recursive: true, force: true })
    }
  })

  it('omits the approved runtime from unsupported package architectures', async () => {
    const resourcesDir = await mkdtemp(join(tmpdir(), 'mentu-runtime-unsupported-'))
    try {
      const packaged = packageContract.resourcePath(resourcesDir, lock)
      await mkdir(dirname(packaged), { recursive: true })
      await copyFile(source, packaged)
      await chmod(packaged, 0o755)
      expect(
        packageContract.preparePackagedMentuRuntime({
          resourcesDir,
          platform: 'darwin',
          arch: 1,
          lock
        })
      ).toMatchObject({ status: 'unsupported' })
      await expect(readFile(packaged)).rejects.toMatchObject({ code: 'ENOENT' })
      expect(
        packageContract.verifyPackagedMentuRuntime({
          resourcesDir,
          platform: 'darwin',
          arch: 1,
          lock
        })
      ).toMatchObject({ status: 'unsupported' })
    } finally {
      await rm(resourcesDir, { recursive: true, force: true })
    }
  })

  it.skipIf(!packageContract.isApprovedRuntimeHost(lock))(
    'provisions only the locked destination from an explicit source',
    async () => {
      const root = await mkdtemp(join(tmpdir(), 'mentu-runtime-provision-'))
      try {
        await mkdir(join(root, '.mentu'), { recursive: true })
        await copyFile(
          join(projectRoot, '.mentu/mentu-runtime-lock.json'),
          join(root, '.mentu/mentu-runtime-lock.json')
        )
        const temporaryLock = packageContract.readMentuRuntimeLock(root)
        const result = packageContract.provisionMentuRuntime({
          projectRoot: root,
          lock: temporaryLock,
          sourcePath: source
        })
        expect(result).toMatchObject({ status: 'provisioned', sha256: temporaryLock.sha256 })
        expect(
          packageContract.verifyMentuRuntimeSource({ projectRoot: root, lock: temporaryLock })
        ).toMatchObject({ sha256: temporaryLock.sha256 })
      } finally {
        await rm(root, { recursive: true, force: true })
      }
    }
  )

  it('fails closed for a tampered explicit provision source', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mentu-runtime-tampered-'))
    try {
      const tampered = join(root, 'mentu-recipes')
      await mkdir(join(root, '.mentu'), { recursive: true })
      await copyFile(
        join(projectRoot, '.mentu/mentu-runtime-lock.json'),
        join(root, '.mentu/mentu-runtime-lock.json')
      )
      await writeFile(tampered, 'tampered')
      await chmod(tampered, 0o755)
      const temporaryLock = packageContract.readMentuRuntimeLock(root)
      expect(() =>
        packageContract.provisionMentuRuntime({
          projectRoot: root,
          lock: temporaryLock,
          sourcePath: tampered
        })
      ).toThrow(/does not match the approved/)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
