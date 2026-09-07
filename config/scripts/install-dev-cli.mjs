#!/usr/bin/env node
// Symlinks the orca-dev and drogon-dev wrappers into /usr/local/bin so the dev
// CLI is available globally after `pnpm run build:cli`. Both names point at
// the same wrapper; `drogon` is the product brand, `orca` stays as a
// compatibility alias.
import { existsSync, lstatSync, readlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const scriptDir = import.meta.dirname
const source = path.join(scriptDir, 'orca-dev.mjs')

const commandNames = ['orca-dev', 'drogon-dev']

function commandPathFor(name) {
  if (process.platform !== 'darwin' && process.platform !== 'linux') {
    return null
  }
  return `/usr/local/bin/${name}`
}

if (commandPathFor('orca-dev') === null) {
  console.log('[orca-dev] Skipping global symlink (unsupported platform).')
  process.exit(0)
}

function isOwnedByUs(target) {
  try {
    if (!lstatSync(target).isSymbolicLink()) {
      return false
    }
    return readlinkSync(target) === source
  } catch {
    return false
  }
}

function installOne(commandPath) {
  if (existsSync(commandPath)) {
    if (isOwnedByUs(commandPath)) {
      console.log(`[orca-dev] ${commandPath} already points to dev CLI.`)
      return
    }
    console.error(
      `[orca-dev] ${commandPath} exists but is not our symlink. Remove it manually if you want the dev CLI installed globally.`
    )
    return
  }

  try {
    execFileSync('ln', ['-s', source, commandPath], { stdio: 'inherit' })
    console.log(`[orca-dev] Symlinked ${commandPath} → ${source}`)
  } catch {
    console.log(
      `[orca-dev] Could not create ${commandPath} (permission denied). Run once with:\n` +
        `  sudo ln -s ${source} ${commandPath}`
    )
  }
}

for (const name of commandNames) {
  installOne(commandPathFor(name))
}
