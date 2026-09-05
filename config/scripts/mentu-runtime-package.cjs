'use strict'

const {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync
} = require('node:fs')
const { createHash } = require('node:crypto')
const { basename, dirname, join, relative, resolve, sep } = require('node:path')

const PROJECT_ROOT = resolve(__dirname, '../..')
const LOCK_RELATIVE_PATH = '.mentu/mentu-runtime-lock.json'

function inside(root, candidate) {
  const pathFromRoot = relative(root, candidate)
  return (
    pathFromRoot === '' ||
    (pathFromRoot !== '..' && !pathFromRoot.startsWith(`..${sep}`) && !pathFromRoot.startsWith(sep))
  )
}

function readMentuRuntimeLock(projectRoot = PROJECT_ROOT) {
  const lockPath = resolve(projectRoot, LOCK_RELATIVE_PATH)
  let lock
  try {
    lock = JSON.parse(readFileSync(lockPath, 'utf8'))
  } catch (error) {
    throw new Error(
      `[mentu-runtime] cannot read ${LOCK_RELATIVE_PATH}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
  if (
    !lock ||
    lock.schema_version !== 1 ||
    typeof lock.repository !== 'string' ||
    !/^[0-9a-f]{40}$/.test(lock.revision) ||
    typeof lock.version !== 'string' ||
    !/^[a-z0-9]+-[a-z0-9]+$/.test(lock.platform) ||
    typeof lock.executable !== 'string' ||
    lock.executable.startsWith('/') ||
    lock.executable.includes('\\') ||
    !/^[0-9a-f]{64}$/.test(lock.sha256)
  ) {
    throw new Error(`[mentu-runtime] invalid ${LOCK_RELATIVE_PATH}`)
  }
  const executable = resolve(projectRoot, lock.executable)
  if (!inside(resolve(projectRoot), executable)) {
    throw new Error(`[mentu-runtime] lock executable escapes the project root: ${lock.executable}`)
  }
  if (basename(lock.executable) !== 'mentu-recipes') {
    throw new Error(`[mentu-runtime] lock executable must be mentu-recipes: ${lock.executable}`)
  }
  return { ...lock, lockPath, executablePath: executable }
}

function normalizeArchitecture(arch) {
  if (arch === 3 || arch === 'arm64') {
    return 'arm64'
  }
  if (arch === 1 || arch === 'x64') {
    return 'x64'
  }
  return typeof arch === 'string' ? arch : String(arch)
}

function targetPlatform(lock, platform, arch) {
  return `${platform}-${normalizeArchitecture(arch)}` === lock.platform
}

function isApprovedRuntimeHost(lock = readMentuRuntimeLock()) {
  return targetPlatform(lock, process.platform, process.arch)
}

function sourceRelativePath(lock) {
  return lock.executable.replaceAll('\\', '/')
}

function resourceRelativePath(lock) {
  return `mentu-runtime/${lock.revision}/bin/${basename(lock.executable)}`
}

function mentuRuntimeSignIgnore(lock, isRelease) {
  return isRelease ? [] : [`/Contents/Resources/${resourceRelativePath(lock)}$`]
}

function resourcePath(resourcesDir, lock) {
  return join(resourcesDir, ...resourceRelativePath(lock).split('/'))
}

function fileSha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

function assertExecutableFile(filePath, lock, label) {
  let info
  try {
    info = lstatSync(filePath)
  } catch (error) {
    throw new Error(
      `[mentu-runtime] ${label} is missing at ${filePath}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new Error(`[mentu-runtime] ${label} must be a regular file: ${filePath}`)
  }
  if ((info.mode & 0o111) === 0) {
    throw new Error(`[mentu-runtime] ${label} is not executable: ${filePath}`)
  }
  const sha256 = fileSha256(filePath)
  if (sha256 !== lock.sha256) {
    throw new Error(
      `[mentu-runtime] ${label} does not match the approved ${lock.version} runtime lock ` +
        `(expected ${lock.sha256}, got ${sha256}).`
    )
  }
  return { path: filePath, bytes: info.size, sha256 }
}

function verifyMentuRuntimeSource({
  projectRoot = PROJECT_ROOT,
  lock = readMentuRuntimeLock(projectRoot)
} = {}) {
  const sourcePath = lock.executablePath ?? resolve(projectRoot, lock.executable)
  return assertExecutableFile(sourcePath, lock, 'approved runtime source')
}

function verifyPackagedMentuRuntime({
  resourcesDir,
  platform,
  arch,
  lock = readMentuRuntimeLock()
}) {
  const packagedPath = resourcePath(resourcesDir, lock)
  if (!targetPlatform(lock, platform, arch)) {
    if (existsSync(packagedPath)) {
      throw new Error(
        `[mentu-runtime] ${platform}-${normalizeArchitecture(arch)} is unsupported by the ` +
          `approved ${lock.platform} runtime, but a runtime was packaged at ${packagedPath}.`
      )
    }
    return { status: 'unsupported', path: packagedPath }
  }
  return { status: 'verified', ...assertExecutableFile(packagedPath, lock, 'packaged runtime') }
}

function preparePackagedMentuRuntime({
  resourcesDir,
  platform,
  arch,
  lock = readMentuRuntimeLock()
}) {
  const packagedPath = resourcePath(resourcesDir, lock)
  if (!targetPlatform(lock, platform, arch)) {
    if (existsSync(packagedPath)) {
      // This is inside the disposable build output, not a user workspace.
      rmSync(packagedPath, { force: true })
    }
    return { status: 'unsupported', path: packagedPath }
  }
  return verifyPackagedMentuRuntime({ resourcesDir, platform, arch, lock })
}

function provisionMentuRuntime({
  projectRoot = PROJECT_ROOT,
  sourcePath,
  lock = readMentuRuntimeLock(projectRoot)
}) {
  if (!targetPlatform(lock, process.platform, process.arch)) {
    throw new Error(
      `[mentu-runtime] provisioning is supported only on ${lock.platform}; ` +
        `this host is ${process.platform}-${normalizeArchitecture(process.arch)}.`
    )
  }
  const source = resolve(sourcePath ?? lock.executablePath ?? resolve(projectRoot, lock.executable))
  const sourceInfo = assertExecutableFile(source, lock, 'provision source')
  const destination = lock.executablePath ?? resolve(projectRoot, lock.executable)
  const root = resolve(projectRoot)
  if (!inside(root, destination) || destination !== resolve(root, lock.executable)) {
    throw new Error('[mentu-runtime] provisioning destination must be the locked executable path.')
  }
  if (source === destination) {
    return { status: 'already-provisioned', ...sourceInfo }
  }
  mkdirSync(dirname(destination), { recursive: true })
  const temporary = `${destination}.tmp-${process.pid}`
  try {
    copyFileSync(source, temporary)
    chmodSync(temporary, 0o755)
    assertExecutableFile(temporary, lock, 'staged runtime')
    if (existsSync(destination)) {
      rmSync(destination, { force: true })
    }
    renameSync(temporary, destination)
  } finally {
    if (existsSync(temporary)) {
      rmSync(temporary, { force: true })
    }
  }
  return {
    status: 'provisioned',
    ...assertExecutableFile(destination, lock, 'approved runtime source')
  }
}

module.exports = {
  isApprovedRuntimeHost,
  mentuRuntimeSignIgnore,
  normalizeArchitecture,
  preparePackagedMentuRuntime,
  provisionMentuRuntime,
  readMentuRuntimeLock,
  resourcePath,
  resourceRelativePath,
  sourceRelativePath,
  targetPlatform,
  verifyMentuRuntimeSource,
  verifyPackagedMentuRuntime
}
