import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const packaging = require('./mentu-runtime-package.cjs')
const config = require('../electron-builder.config.cjs')
const lock = packaging.readMentuRuntimeLock()
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

describe('Pinned Mentu signing boundary', () => {
  it('preserves only the exact nested runtime in a local package', () => {
    const patterns = packaging.mentuRuntimeSignIgnore(lock, false)
    expect(config.mac.signIgnore).toEqual(patterns)
    expect(patterns).toHaveLength(1)
    const pattern = new RegExp(patterns[0])
    const packaged = `/tmp/Drogon.app/Contents/Resources/${packaging.resourceRelativePath(lock)}`
    expect(pattern.test(packaged)).toBe(true)
    for (const unrelated of [
      `${packaged}.replacement`,
      `${packaged}/child`,
      packaged.replace(lock.revision, 'another-revision'),
      packaged.replace('mentu-runtime', 'unrelated-runtime'),
      '/tmp/Drogon.app/Contents/MacOS/Drogon',
      resolve(lock.executable)
    ]) {
      expect(pattern.test(unrelated), unrelated).toBe(false)
    }
  })

  it('does not exempt the local artifact from Developer ID release signing', () => {
    expect(packaging.mentuRuntimeSignIgnore(lock, true)).toEqual([])
  })
})

describe.skipIf(process.platform !== 'darwin' || process.arch !== 'arm64')(
  'Actual local macOS signing',
  () => {
    it('signs and deeply verifies the app while retaining approved Mentu bytes', async () => {
      const builderRequire = createRequire(require.resolve('electron-builder'))
      const appBuilderRequire = createRequire(builderRequire.resolve('app-builder-lib'))
      const { signAsync } = appBuilderRequire('@electron/osx-sign')
      const root = await mkdtemp(join(tmpdir(), 'mentu-runtime-signing-'))
      try {
        const app = join(root, 'Probe.app')
        const contents = join(app, 'Contents')
        const resourcesDir = join(contents, 'Resources')
        const executable = join(contents, 'MacOS', 'probe')
        const nested = packaging.resourcePath(resourcesDir, lock)
        packaging.verifyMentuRuntimeSource({ lock })
        for (const file of [executable, nested]) {
          await mkdir(dirname(file), { recursive: true })
          await copyFile(lock.executablePath, file)
          await chmod(file, 0o755)
        }
        await writeFile(
          join(contents, 'Info.plist'),
          `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.drogon.runtime-signature-test</string>
<key>CFBundleName</key><string>Probe</string>
<key>CFBundleExecutable</key><string>probe</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
</dict></plist>`
        )
        const original = digest(await readFile(nested))
        const patterns = (config.mac.signIgnore ?? []).map((value) => new RegExp(value))
        await signAsync({
          app,
          platform: 'darwin',
          identity: '-',
          identityValidation: false,
          preAutoEntitlements: false,
          preEmbedProvisioningProfile: false,
          ignore: (file) => patterns.some((pattern) => pattern.test(file)),
          optionsForFile: () => ({
            hardenedRuntime: false,
            entitlements: resolve('resources/build/entitlements.mac.plist')
          })
        })
        expect(digest(await readFile(nested))).toBe(original)
        expect(digest(await readFile(executable))).not.toBe(original)
        expect(
          packaging.verifyPackagedMentuRuntime({ resourcesDir, platform: 'darwin', arch: 3, lock })
        ).toMatchObject({ status: 'verified', sha256: lock.sha256 })
        packaging.verifyMentuRuntimeSource({ lock })
      } finally {
        await rm(root, { recursive: true, force: true })
      }
    })
  }
)
