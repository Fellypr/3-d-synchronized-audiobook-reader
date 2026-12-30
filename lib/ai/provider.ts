import {
  createOpenAICompatible,
  type OpenAICompatibleProvider,
} from '@ai-sdk/openai-compatible'
import { getAiConfig, type AiModelTier } from './config'

export interface AiGatewayHealthResult {
  ok: boolean
  configured: boolean
  status: number | null
  latencyMs: number
  configuredModels: Record<AiModelTier, string>
  availableModels: string[]
  missingModels: string[]
  hasDefaultModel: boolean
  allConfiguredModelsAvailable: boolean
  error?: string
}

const HEALTH_CHECK_TIMEOUT_MS = 5000

let providerSingleton: OpenAICompatibleProvider | null = null

export function getAiProvider(): OpenAICompatibleProvider {
  if (providerSingleton) {
    return providerSingleton
  }

  const config = getAiConfig()
  providerSingleton = createOpenAICompatible({
    name: 'auditeca-ai',
    baseURL: config.baseURL,
    apiKey: config.apiKey,
    // Garante `stream: false` explícito em chamadas `doGenerate`, pois o gateway
    // assume SSE (`text/event-stream`) quando o campo `stream` é omitido.
    // Em chamadas `doStream` (`streamText`), `body.stream` já chega `true` e é preservado.
    transformRequestBody: (body) => ({
      ...body,
      stream: body.stream === true,
    }),
  })

  return providerSingleton
}

export function getAiModelId(tier: AiModelTier = 'default'): string {
  const config = getAiConfig()
  return config.models[tier]
}

export function getAiModel(tier: AiModelTier = 'default') {
  const provider = getAiProvider()
  const modelId = getAiModelId(tier)
  return provider.chatModel(modelId)
}

export function resetAiProviderCache(): void {
  providerSingleton = null
}

/**
 * Verifica a disponibilidade do gateway OpenAI-compatible chamando `GET ${baseURL}/models`
 * com Bearer token e timeout curto (5000ms), checando se os modelos configurados existem.
 */
export async function checkAiGatewayHealth(): Promise<AiGatewayHealthResult> {
  const startedAt = Date.now()

  let config: ReturnType<typeof getAiConfig>
  try {
    config = getAiConfig()
  } catch {
    return {
      ok: false,
      configured: false,
      status: null,
      latencyMs: Date.now() - startedAt,
      configuredModels: {
        default: 'hermes-agent',
        fast: 'hermes-agent',
        smart: 'hermes-agent',
      },
      availableModels: [],
      missingModels: ['hermes-agent'],
      hasDefaultModel: false,
      allConfiguredModelsAvailable: false,
      error: 'Configuração de IA ausente ou inválida no servidor.',
    }
  }

  const configuredModels: Record<AiModelTier, string> = { ...config.models }
  const requiredModelIds = Array.from(new Set(Object.values(configuredModels)))

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), HEALTH_CHECK_TIMEOUT_MS)

  try {
    const response = await fetch(`${config.baseURL}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: controller.signal,
    })

    const latencyMs = Date.now() - startedAt

    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        status: response.status,
        latencyMs,
        configuredModels,
        availableModels: [],
        missingModels: requiredModelIds,
        hasDefaultModel: false,
        allConfiguredModelsAvailable: false,
        error: `Gateway retornou HTTP ${response.status}.`,
      }
    }

    let availableModels: string[] = []
    try {
      const payload = (await response.json()) as {
        data?: Array<{ id?: unknown }>
      }
      if (Array.isArray(payload?.data)) {
        availableModels = payload.data
          .map((item) => (typeof item?.id === 'string' ? item.id : null))
          .filter((id): id is string => id !== null)
      }
    } catch {
      return {
        ok: false,
        configured: true,
        status: response.status,
        latencyMs,
        configuredModels,
        availableModels: [],
        missingModels: requiredModelIds,
        hasDefaultModel: false,
        allConfiguredModelsAvailable: false,
        error: 'Resposta JSON inválida ao consultar /models.',
      }
    }

    const availableSet = new Set(availableModels)
    const missingModels = requiredModelIds.filter((id) => !availableSet.has(id))
    const hasDefaultModel = availableSet.has(configuredModels.default)
    const allConfiguredModelsAvailable = missingModels.length === 0

    return {
      ok: allConfiguredModelsAvailable,
      configured: true,
      status: response.status,
      latencyMs,
      configuredModels,
      availableModels,
      missingModels,
      hasDefaultModel,
      allConfiguredModelsAvailable,
      ...(allConfiguredModelsAvailable
        ? {}
        : {
            error: `Modelos ausentes no gateway: ${missingModels.join(', ')}.`,
          }),
    }
  } catch (err) {
    const latencyMs = Date.now() - startedAt
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.name === 'TimeoutError')

    return {
      ok: false,
      configured: true,
      status: null,
      latencyMs,
      configuredModels,
      availableModels: [],
      missingModels: requiredModelIds,
      hasDefaultModel: false,
      allConfiguredModelsAvailable: false,
      error: isAbort
        ? `Timeout ao consultar o gateway de IA (${HEALTH_CHECK_TIMEOUT_MS}ms).`
        : 'Não foi possível conectar ao gateway de IA.',
    }
  } finally {
    clearTimeout(timer)
  }
}
