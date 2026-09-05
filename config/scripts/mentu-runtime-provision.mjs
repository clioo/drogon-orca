#!/usr/bin/env node

import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { provisionMentuRuntime, readMentuRuntimeLock } = require('./mentu-runtime-package.cjs')

const projectRoot = resolve(import.meta.dirname, '../..')
const sourceArgument = argumentValue('--source')
const lock = readMentuRuntimeLock(projectRoot)
const result = provisionMentuRuntime({
  projectRoot,
  lock,
  ...(sourceArgument ? { sourcePath: resolve(process.cwd(), sourceArgument) } : {})
})

console.log(`[mentu-runtime] ${result.status}: ${result.path} (${result.sha256})`)

function argumentValue(name) {
  const inline = process.argv.find((argument) => argument.startsWith(`${name}=`))
  if (inline) {
    return inline.slice(name.length + 1)
  }
  const index = process.argv.indexOf(name)
  return index !== -1 ? process.argv[index + 1] : undefined
}
