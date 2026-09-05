import type { MentuJsonObject } from '../../shared/mentu-recipe-contract'
import { asMentuObject } from './mentu-session-input-snapshots'

export function mentuAdapterRoute(backend: string, providers?: MentuJsonObject) {
  const normalized = backend.trim().toLowerCase().replaceAll('_', '-')
  const config = asMentuObject(providers?.[backend] ?? providers?.[normalized])
  if (config) {
    const names: Record<string, string> = {
      responses: 'openai',
      chat_completions: 'openai-chat',
      shell: 'shell',
      pi: 'pi',
      cli: normalized === 'codex' ? 'codex' : 'claude'
    }
    const api = typeof config.api === 'string' ? config.api : 'chat_completions'
    return { adapter: names[api] ?? normalized, provider: backend, config }
  }
  const aliases: Record<string, string> = { 'openai-responses': 'openai', chatgpt: 'openai' }
  return { adapter: aliases[normalized] ?? normalized }
}
