import type {
  MentuAdapterCapability,
  MentuCapability,
  MentuExecutionOwner,
  MentuJsonObject,
  MentuWorkspaceTarget
} from '../../shared/mentu-recipe-contract'
import { resolveMentuHostRoute } from './mentu-host-route'
import { invokeMentuCli, MENTU_PROBE_TIMEOUT_MS, type MentuCliContext } from './mentu-cli-process'

const OPERATIONS = ['check', 'doctor', 'run', 'resume', 'retry-step', 'read-run'] as const

function object(value: unknown): value is MentuJsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function version(output: string): string | null {
  return output.match(/mentu-recipes\s+([0-9]+(?:\.[0-9]+)*(?:[-+][A-Za-z0-9.-]+)?)/i)?.[1] ?? null
}

function optionalString(raw: MentuJsonObject, key: string): string | undefined {
  return typeof raw[key] === 'string' ? raw[key] : undefined
}

function optionalBoolean(raw: MentuJsonObject, key: string): boolean | undefined {
  return typeof raw[key] === 'boolean' ? raw[key] : undefined
}

function adapters(output: string): MentuAdapterCapability[] | null {
  try {
    const parsed: unknown = JSON.parse(output)
    const values = Array.isArray(parsed)
      ? parsed
      : object(parsed) && Array.isArray(parsed.adapters)
        ? parsed.adapters
        : null
    if (!values) {
      return null
    }
    return values.filter(object).map((raw) => ({
      name: optionalString(raw, 'name') ?? 'unknown',
      ...(optionalBoolean(raw, 'available') !== undefined
        ? { available: optionalBoolean(raw, 'available') }
        : {}),
      ...(optionalString(raw, 'execution_kind')
        ? { execution_kind: optionalString(raw, 'execution_kind') }
        : {}),
      ...(optionalString(raw, 'stream_format')
        ? { stream_format: optionalString(raw, 'stream_format') }
        : {}),
      ...(optionalString(raw, 'completion_policy')
        ? { completion_policy: optionalString(raw, 'completion_policy') }
        : {}),
      ...(optionalString(raw, 'system_context_handling')
        ? { system_context_handling: optionalString(raw, 'system_context_handling') }
        : {}),
      ...(optionalBoolean(raw, 'can_run_offline') !== undefined
        ? { can_run_offline: optionalBoolean(raw, 'can_run_offline') }
        : {}),
      ...(optionalBoolean(raw, 'requires_network') !== undefined
        ? { requires_network: optionalBoolean(raw, 'requires_network') }
        : {}),
      ...(optionalBoolean(raw, 'requires_credential') !== undefined
        ? { requires_credential: optionalBoolean(raw, 'requires_credential') }
        : {}),
      ...(optionalBoolean(raw, 'is_local') !== undefined
        ? { is_local: optionalBoolean(raw, 'is_local') }
        : {}),
      ...(optionalBoolean(raw, 'supports_tools') !== undefined
        ? { supports_tools: optionalBoolean(raw, 'supports_tools') }
        : {}),
      ...(optionalBoolean(raw, 'supports_tool_allow_list') !== undefined
        ? { supports_tool_allow_list: optionalBoolean(raw, 'supports_tool_allow_list') }
        : {}),
      ...(optionalBoolean(raw, 'supports_tool_deny_list') !== undefined
        ? { supports_tool_deny_list: optionalBoolean(raw, 'supports_tool_deny_list') }
        : {}),
      ...(optionalBoolean(raw, 'supports_reasoning') !== undefined
        ? { supports_reasoning: optionalBoolean(raw, 'supports_reasoning') }
        : {}),
      ...(optionalBoolean(raw, 'supports_thinking') !== undefined
        ? { supports_thinking: optionalBoolean(raw, 'supports_thinking') }
        : {}),
      ...(optionalBoolean(raw, 'supports_max_output_tokens') !== undefined
        ? { supports_max_output_tokens: optionalBoolean(raw, 'supports_max_output_tokens') }
        : {}),
      ...(optionalBoolean(raw, 'reports_token_usage') !== undefined
        ? { reports_token_usage: optionalBoolean(raw, 'reports_token_usage') }
        : {}),
      ...(optionalBoolean(raw, 'supports_structured_completion') !== undefined
        ? { supports_structured_completion: optionalBoolean(raw, 'supports_structured_completion') }
        : {}),
      raw
    }))
  } catch {
    return null
  }
}

function missing(error: unknown): boolean {
  return (
    error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT'
  )
}

function base(context: MentuCliContext, owner: MentuExecutionOwner) {
  return {
    label: 'Mentu Recipes',
    installation: 'explicit-user-action',
    networkInstallation: false,
    owner,
    executable: context.command,
    operations: OPERATIONS
  } as const
}

function unresolvedWsl(result: object): boolean {
  return 'environmentResolved' in result && result.environmentResolved === false
}

export async function detectMentuCapability(
  context: MentuCliContext,
  target?: MentuWorkspaceTarget
): Promise<MentuCapability> {
  const effective = target ?? { workspacePath: process.cwd() }
  const resolved = resolveMentuHostRoute(effective)
  const owner = 'failure' in resolved ? resolved.failure.owner : resolved.route.owner
  const common = base(context, owner)
  if (
    'failure' in resolved ||
    resolved.route.kind === 'ssh' ||
    resolved.route.kind === 'paired-runtime'
  ) {
    return {
      ...common,
      status: 'unavailable',
      capabilities: [],
      hostObservation: 'unverifiable',
      reason: 'remote-host-unavailable',
      message: 'The execution host must report its own Mentu Recipes capability.'
    }
  }
  try {
    const versionResult = await invokeMentuCli(
      context,
      resolved.route,
      ['--version'],
      MENTU_PROBE_TIMEOUT_MS
    )
    if (resolved.route.kind === 'wsl' && unresolvedWsl(versionResult)) {
      return {
        ...common,
        status: 'unavailable',
        capabilities: [],
        hostObservation: 'unverifiable',
        reason: 'wsl-environment-unverifiable',
        message: 'WSL login environment could not be resolved.'
      }
    }
    const foundVersion = version(versionResult.stdout)
    if (!foundVersion || versionResult.code !== 0) {
      const executableMissing = versionResult.code === 127 && !foundVersion
      return {
        ...common,
        status: executableMissing ? 'unavailable' : 'invalid',
        capabilities: [],
        hostObservation: versionResult.code === null ? 'unverifiable' : 'exited',
        reason: executableMissing ? 'not-installed' : 'invalid-version',
        message: versionResult.stderr || 'Mentu Recipes returned no recognized version.'
      }
    }
    const adapterResult = await invokeMentuCli(
      context,
      resolved.route,
      ['adapters', '--json'],
      MENTU_PROBE_TIMEOUT_MS
    )
    if (resolved.route.kind === 'wsl' && unresolvedWsl(adapterResult)) {
      return {
        ...common,
        status: 'unavailable',
        version: foundVersion,
        capabilities: [],
        hostObservation: 'unverifiable',
        reason: 'wsl-environment-unverifiable',
        message: 'WSL login environment could not be resolved.'
      }
    }
    const foundAdapters = adapters(adapterResult.stdout)
    if (!foundAdapters || adapterResult.code !== 0) {
      return {
        ...common,
        status: 'invalid',
        version: foundVersion,
        capabilities: [],
        hostObservation: adapterResult.code === null ? 'unverifiable' : 'exited',
        reason: 'probe-failed',
        message: adapterResult.stderr || 'Mentu Recipes returned invalid capabilities.'
      }
    }
    return {
      ...common,
      status: 'available',
      version: foundVersion,
      capabilities: foundAdapters,
      hostObservation: 'exited'
    }
  } catch (error) {
    return {
      ...common,
      status: 'unavailable',
      capabilities: [],
      hostObservation: 'live',
      reason: missing(error) ? 'not-installed' : 'probe-failed',
      message: error instanceof Error ? error.message : 'Mentu Recipes could not be started.'
    }
  }
}
