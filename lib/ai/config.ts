import { z } from 'zod'

export type AiModelTier = 'default' | 'fast' | 'smart'

export interface AiConfig {
  baseURL: string
  apiKey: string
  models: Record<AiModelTier, string>
  timeoutMs: number
  maxTokens: number
}

export interface SafeAiConfigSummary {
  baseURL: string
  models: Record<AiModelTier, string>
  timeoutMs: number
  maxTokens: number
  hasApiKey: boolean
}

export const AI_EXPLAIN_LIMITS = {
  maxSelectedChars: 350,
  maxContextChars: 600,
  shortWordThreshold: 3,
  contextWordsShort: 18,
  contextWordsMedium: 30,
  contextWordsLongSelection: 15,
  longSelectionCharThreshold: 180,
  maxOutputTokensShort: 200,
  maxOutputTokensMedium: 300,
  serverCacheMaxEntries: 500,
  serverCacheTtlMs: 24 * 60 * 60 * 1000,
} as const

export const AI_QUIZ_LIMITS = {
  minQuestions: 3,
  maxQuestions: 5,
  defaultQuestions: 3,
  minExcerptChars: 80,
  maxExcerptChars: 2400,
  maxHighlightsChars: 300,
  maxOutputTokens: 750,
  serverCacheMaxEntries: 200,
  serverCacheTtlMs: 12 * 60 * 60 * 1000,
} as const

const DEFAULT_MODEL = 'hermes-agent'
const DEFAULT_TIMEOUT_MS = 25000
const DEFAULT_MAX_TOKENS = 1024

const aiEnvSchema = z.object({
  AI_BASE_URL: z
    .string()
    .trim()
    .url('AI_BASE_URL deve ser uma URL válida.')
    .transform((url) => url.replace(/\/+$/, '')),
  AI_API_KEY: z.string().trim().min(1, 'AI_API_KEY é obrigatória.'),
  AI_MODEL_DEFAULT: z
    .string()
    .trim()
    .min(1)
    .optional()
    .default(DEFAULT_MODEL),
  AI_MODEL_FAST: z
    .string()
    .trim()
    .min(1)
    .optional()
    .default(DEFAULT_MODEL),
  AI_MODEL_SMART: z
    .string()
    .trim()
    .min(1)
    .optional()
    .default(DEFAULT_MODEL),
  AI_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .max(120000)
    .optional()
    .default(DEFAULT_TIMEOUT_MS),
  AI_MAX_TOKENS: z.coerce
    .number()
    .int()
    .positive()
    .max(16384)
    .optional()
    .default(DEFAULT_MAX_TOKENS),
})

let cachedConfig: AiConfig | null = null

function assertServerRuntime(): void {
  if (typeof window !== 'undefined') {
    throw new Error('lib/ai/config só pode ser utilizado no servidor.')
  }
}

function emptyToUndefined(value: string | undefined): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export function getAiConfig(): AiConfig {
  assertServerRuntime()

  if (cachedConfig) {
    return cachedConfig
  }

  const parsed = aiEnvSchema.safeParse({
    AI_BASE_URL: emptyToUndefined(process.env.AI_BASE_URL),
    AI_API_KEY: emptyToUndefined(process.env.AI_API_KEY),
    AI_MODEL_DEFAULT: emptyToUndefined(process.env.AI_MODEL_DEFAULT),
    AI_MODEL_FAST: emptyToUndefined(process.env.AI_MODEL_FAST),
    AI_MODEL_SMART: emptyToUndefined(process.env.AI_MODEL_SMART),
    AI_TIMEOUT_MS: emptyToUndefined(process.env.AI_TIMEOUT_MS),
    AI_MAX_TOKENS: emptyToUndefined(process.env.AI_MAX_TOKENS),
  })

  if (!parsed.success) {
    const invalidFields = parsed.error.issues
      .map((issue) => issue.path.join('.') || 'env')
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .join(', ')

    throw new Error(
      `Configuração de IA inválida ou incompleta (${invalidFields}). Verifique as variáveis de ambiente AI_* no servidor.`
    )
  }

  const env = parsed.data

  cachedConfig = {
    baseURL: env.AI_BASE_URL,
    apiKey: env.AI_API_KEY,
    models: {
      default: env.AI_MODEL_DEFAULT,
      fast: env.AI_MODEL_FAST,
      smart: env.AI_MODEL_SMART,
    },
    timeoutMs: env.AI_TIMEOUT_MS,
    maxTokens: env.AI_MAX_TOKENS,
  }

  return cachedConfig
}

export function getSafeAiConfigSummary(): SafeAiConfigSummary {
  const config = getAiConfig()
  return {
    baseURL: config.baseURL,
    models: { ...config.models },
    timeoutMs: config.timeoutMs,
    maxTokens: config.maxTokens,
    hasApiKey: config.apiKey.length > 0,
  }
}

export function resetAiConfigCache(): void {
  cachedConfig = null
}
