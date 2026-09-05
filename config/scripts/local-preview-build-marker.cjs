const { writeFileSync } = require('node:fs')
const { join } = require('node:path')
const contract = require('../../src/shared/local-preview-marker-contract.json')

// Why this filename/shape lives in a shared JSON contract rather than being written ad hoc:
// src/main/updater-local-preview-marker.ts reads the same shape at runtime to decide whether a
// packaged build must never initiate updates. Packaging and runtime must never drift apart.
const LOCAL_PREVIEW_MARKER_FILENAME = 'orca-local-preview.json'

// Why an env var and not a CLI flag: this module is required from config/electron-builder.config.cjs,
// which electron-builder invokes with no ability to pass packaging-script-specific flags through.
function isLocalPreviewPackageBuild() {
  return process.env.ORCA_LOCAL_PREVIEW_BUILD === '1'
}

// Why immutable: the marker's only job is a boolean fact ("this exact packaged bundle is a local
// preview, never an installed release"), so it is written once, verbatim from the shared contract,
// and never mutated afterward.
function writeLocalPreviewMarker(resourcesDir) {
  writeFileSync(
    join(resourcesDir, LOCAL_PREVIEW_MARKER_FILENAME),
    `${JSON.stringify(contract, null, 2)}\n`,
    'utf8'
  )
}

module.exports = {
  LOCAL_PREVIEW_MARKER_FILENAME,
  isLocalPreviewPackageBuild,
  writeLocalPreviewMarker
}
