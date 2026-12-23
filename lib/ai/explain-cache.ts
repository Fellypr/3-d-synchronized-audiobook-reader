import { AI_EXPLAIN_LIMITS } from './config'

export interface ExplainCacheKeyInput {
  bookTitle?: string | null
  chapter?: string | null
  selectedText: string
}

export interface ExplainCacheEntry {
  data: unknown | null
  rawText: string | null
}

interface InternalCacheRecord {
  value: ExplainCacheEntry
  expiresAt: number
}

const explainCache = new Map<string, InternalCacheRecord>()

/**
 * Normaliza partes da chave de cache de explicação:
 * Unicode NFC, colapsa espaços, remove pontuação/símbolos/aspas das pontas e converte para minúsculas.
 */
export function normalizeExplainKeyPart(value?: string | null): string {
  if (!value) return ''
  return value
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '')
    .toLowerCase()
}

export function buildExplainCacheKey(input: ExplainCacheKeyInput): string {
  return [
    normalizeExplainKeyPart(input.bookTitle),
    normalizeExplainKeyPart(input.chapter),
    normalizeExplainKeyPart(input.selectedText),
  ].join('::')
}

function pruneExpired(now: number): void {
  for (const [key, record] of explainCache) {
    if (now >= record.expiresAt) {
      explainCache.delete(key)
    }
  }
}

export function getExplainCache(key: string): ExplainCacheEntry | null {
  if (!key) return null

  const record = explainCache.get(key)
  if (!record) return null

  if (Date.now() >= record.expiresAt) {
    explainCache.delete(key)
    return null
  }

  // Refresh LRU recency
  explainCache.delete(key)
  explainCache.set(key, record)
  return record.value
}

export function setExplainCache(key: string, value: ExplainCacheEntry): void {
  if (!key) return

  const now = Date.now()

  if (explainCache.has(key)) {
    explainCache.delete(key)
  } else if (explainCache.size >= AI_EXPLAIN_LIMITS.serverCacheMaxEntries) {
    pruneExpired(now)
    while (explainCache.size >= AI_EXPLAIN_LIMITS.serverCacheMaxEntries) {
      const oldestKey = explainCache.keys().next().value
      if (oldestKey === undefined) break
      explainCache.delete(oldestKey)
    }
  }

  explainCache.set(key, {
    value,
    expiresAt: now + AI_EXPLAIN_LIMITS.serverCacheTtlMs,
  })
}

export function clearExplainCache(): void {
  explainCache.clear()
}

export function getExplainCacheSize(): number {
  pruneExpired(Date.now())
  return explainCache.size
}
