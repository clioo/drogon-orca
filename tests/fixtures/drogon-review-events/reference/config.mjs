export function options(input = {}) {
  const integer = (value, fallback) =>
    Number.isFinite(value) ? Math.max(1, Math.floor(value)) : fallback
  return { leaseMs: integer(input.leaseMs, 100), maxAttempts: integer(input.maxAttempts, 2) }
}
