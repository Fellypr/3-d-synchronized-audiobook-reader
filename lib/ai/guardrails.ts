import { headers } from 'next/headers'
import { ZodError } from 'zod'
import { auth } from '@/lib/auth'

export type AiErrorCode =
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'VALIDATION_ERROR'
  | 'CONFIG_ERROR'
  | 'UPSTREAM_AUTH_ERROR'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE'
  | 'BAD_REQUEST'
  | 'INTERNAL_ERROR'

export interface MappedAiError {
  status: number
  code: AiErrorCode
  message: string
}

export interface AiRateLimitResult {
  allowed: boolean
  remaining: number
  limit: number
  resetAt: number
  retryAfterSeconds: number
}

export interface AiAuthenticatedUser {
  id: string
  email?: string | null
  name?: string | null
  image?: string | null
}

export class AiError extends Error {
  readonly status: number
  readonly code: AiErrorCode

  constructor(message: string, status = 500, code: AiErrorCode = 'INTERNAL_ERROR') {
    super(message)
    this.name = 'AiError'
    this.status = status
    this.code = code
  }
}

const RATE_LIMIT_WINDOW_MS = 60_000
const MAX_TRACKED_USERS = 10_000
const rateLimitBuckets = new Map<string, number[]>()

function pruneStaleBuckets(now: number): void {
  if (rateLimitBuckets.size < MAX_TRACKED_USERS) return
  const cutoff = now - RATE_LIMIT_WINDOW_MS
  for (const [key, timestamps] of rateLimitBuckets.entries()) {
    const recent = timestamps.filter((ts) => ts > cutoff)
    if (recent.length === 0) {
      rateLimitBuckets.delete(key)
    } else {
      rateLimitBuckets.set(key, recent)
    }
  }
}

/**
 * Exige um usuário autenticado via Better Auth (mesmo padrão das rotas da API).
 * Lança AiError(401, 'UNAUTHORIZED') caso não haja sessão ativa.
 */
export async function requireAiUser(): Promise<AiAuthenticatedUser> {
  const session = await auth.api.getSession({ headers: await headers() })
  const user = session?.user ?? null

  if (!user) {
    throw new AiError(
      'Não autorizado. Faça login para utilizar os recursos de IA.',
      401,
      'UNAUTHORIZED'
    )
  }

  return user
}

/**
 * Rate limiter em memória com janela deslizante de 1 minuto por usuário.
 */
export function checkAiRateLimit(
  userId: string,
  limitPerMinute = 20
): AiRateLimitResult {
  const safeLimit = Math.max(1, Math.floor(limitPerMinute))
  const now = Date.now()
  const cutoff = now - RATE_LIMIT_WINDOW_MS

  pruneStaleBuckets(now)

  const existing = rateLimitBuckets.get(userId) ?? []
  const recent = existing.filter((ts) => ts > cutoff)

  if (recent.length >= safeLimit) {
    const oldestInWindow = recent[0] ?? now
    const resetAt = oldestInWindow + RATE_LIMIT_WINDOW_MS
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000))
    rateLimitBuckets.set(userId, recent)

    return {
      allowed: false,
      remaining: 0,
      limit: safeLimit,
      resetAt,
      retryAfterSeconds,
    }
  }

  recent.push(now)
  rateLimitBuckets.set(userId, recent)

  const oldestInWindow = recent[0] ?? now
  const resetAt = oldestInWindow + RATE_LIMIT_WINDOW_MS

  return {
    allowed: true,
    remaining: Math.max(0, safeLimit - recent.length),
    limit: safeLimit,
    resetAt,
    retryAfterSeconds: 0,
  }
}

/**
 * Normaliza e trunca texto preservando o limite máximo de caracteres.
 */
export function truncateText(text: string, maxChars: number): string {
  if (maxChars <= 0) return ''
  const normalized = text.trim()
  if (normalized.length <= maxChars) return normalized
  if (maxChars === 1) return '…'
  return `${normalized.slice(0, maxChars - 1).trimEnd()}…`
}

function extractErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null
  const record = err as Record<string, unknown>
  if (typeof record.statusCode === 'number') return record.statusCode
  if (typeof record.status === 'number') return record.status
  if (record.cause && typeof record.cause === 'object') {
    const cause = record.cause as Record<string, unknown>
    if (typeof cause.statusCode === 'number') return cause.statusCode
    if (typeof cause.status === 'number') return cause.status
  }
  return null
}

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const record = err as Record<string, unknown>
  const name = typeof record.name === 'string' ? record.name : ''
  const code = typeof record.code === 'string' ? record.code : ''
  const message = typeof record.message === 'string' ? record.message.toLowerCase() : ''

  if (name === 'AbortError' || name === 'TimeoutError') return true
  if (code === 'ABORT_ERR' || code === 'ETIMEDOUT' || code === 'UND_ERR_HEADERS_TIMEOUT') {
    return true
  }
  if (message.includes('timed out') || message.includes('timeout')) return true

  if (record.cause) return isTimeoutError(record.cause)
  return false
}

function isNetworkUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const record = err as Record<string, unknown>
  const code = typeof record.code === 'string' ? record.code : ''
  const message = typeof record.message === 'string' ? record.message.toLowerCase() : ''

  if (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ENOTFOUND' ||
    code === 'EHOSTUNREACH'
  ) {
    return true
  }
  if (message.includes('fetch failed') || message.includes('network')) return true

  if (record.cause) return isNetworkUnavailableError(record.cause)
  return false
}

/**
 * Converte qualquer erro interno ou do provedor de IA em uma resposta HTTP segura
 * em português, sem vazar chaves, URLs ou detalhes internos.
 */
export function mapAiError(err: unknown): MappedAiError {
  if (err instanceof AiError) {
    return {
      status: err.status,
      code: err.code,
      message: err.message,
    }
  }

  if (err instanceof ZodError) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Os dados enviados são inválidos. Verifique os campos e tente novamente.',
    }
  }

  if (isTimeoutError(err)) {
    return {
      status: 504,
      code: 'UPSTREAM_TIMEOUT',
      message: 'O serviço de IA demorou demais para responder. Tente novamente em instantes.',
    }
  }

  const upstreamStatus = extractErrorStatus(err)
  if (upstreamStatus === 401 || upstreamStatus === 403) {
    return {
      status: 502,
      code: 'UPSTREAM_AUTH_ERROR',
      message: 'Falha de autenticação com o serviço de IA. Tente novamente mais tarde.',
    }
  }

  if (upstreamStatus === 429) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Muitas solicitações no momento. Aguarde alguns segundos e tente novamente.',
    }
  }

  if (upstreamStatus === 400 || upstreamStatus === 422) {
    return {
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Não foi possível processar o conteúdo enviado.',
    }
  }

  if (
    (upstreamStatus !== null && upstreamStatus >= 500) ||
    isNetworkUnavailableError(err)
  ) {
    return {
      status: 503,
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'O serviço de IA está temporariamente indisponível. Tente novamente em breve.',
    }
  }

  if (
    err instanceof Error &&
    err.message.includes('Configuração de IA inválida')
  ) {
    return {
      status: 500,
      code: 'CONFIG_ERROR',
      message: 'O serviço de IA não está configurado corretamente no servidor.',
    }
  }

  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Erro interno ao processar a solicitação de IA.',
  }
}
