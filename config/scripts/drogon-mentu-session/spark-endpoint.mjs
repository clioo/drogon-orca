function privateIpv4(hostname) {
  const parts = hostname.split('.').map((part) => Number(part))
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return false
  }
  const [first, second] = parts
  return (
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 192 && second === 168) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 100 && second >= 64 && second <= 127)
  )
}

function privateHost(hostname) {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  return (
    normalized === 'localhost' ||
    privateIpv4(normalized) ||
    normalized === '::1' ||
    (isIP(normalized) === 6 &&
      (normalized.startsWith('fc') ||
        normalized.startsWith('fd') ||
        normalized.startsWith('fe80:'))) ||
    normalized.endsWith('.local')
  )
}

export function configuredSparkEndpoint(value, label = 'DROGON_SPARK_UPSTREAM_URL') {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error(`${label} must be an absolute HTTP(S) URL.`)
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !privateHost(url.hostname)
  ) {
    throw new Error(
      `${label} must be a private, explicitly configured Spark endpoint without embedded credentials.`
    )
  }
  url.pathname = url.pathname.replace(/\/$/, '')
  return url
}
import { isIP } from 'node:net'
