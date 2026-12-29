import { createHash } from 'crypto'
import { normalizeExplainKeyPart } from './explain-cache'

export type StudySummarySourceMode = 'recent' | 'chapter'

export interface StudySummaryConcept {
  title: string
  description: string
}

export interface StudySummaryData {
  sourceMode: StudySummarySourceMode
  scopeTitle: string
  bookTitle: string
  estimatedReadMinutes: number
  generalSummary: string
  keyPoints: string[]
  importantConcepts: StudySummaryConcept[]
  mustRemember: string
  cached?: boolean
}

export const AI_SUMMARY_LIMITS = {
  minExcerptChars: 60,
  maxExcerptChars: 4500,
  maxOutputTokens: 900,
  serverCacheMaxEntries: 200,
  serverCacheTtlMs: 12 * 60 * 60 * 1000,
} as const

export interface SummaryCacheKeyInput {
  bookId: string
  sourceMode: StudySummarySourceMode
  scopeTitle?: string | null
  excerpt: string
}

interface StoredSummaryCacheEntry {
  summary: StudySummaryData
  expiresAt: number
}

const serverSummaryCache = new Map<string, StoredSummaryCacheEntry>()

function safeNormalizeKeyPart(value?: string | null): string {
  if (!value) return ''
  if (typeof normalizeExplainKeyPart === 'function') {
    return normalizeExplainKeyPart(value)
  }
  return value.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
}

export function buildSummaryCacheKey(input: SummaryCacheKeyInput): string {
  const book = safeNormalizeKeyPart(input.bookId)
  const scope = safeNormalizeKeyPart(input.scopeTitle)
  const excerptNorm = input.excerpt
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
  const fingerprint = createHash('sha256')
    .update(excerptNorm)
    .digest('hex')
    .slice(0, 16)
  return `${book}::${input.sourceMode}::${scope}::${fingerprint}`
}

export function getSummaryCache(key: string): StudySummaryData | null {
  if (!key) return null

  const stored = serverSummaryCache.get(key)
  if (!stored) return null

  if (Date.now() > stored.expiresAt) {
    serverSummaryCache.delete(key)
    return null
  }

  // Refresh LRU recency
  serverSummaryCache.delete(key)
  serverSummaryCache.set(key, stored)
  return stored.summary
}

export function setSummaryCache(key: string, summary: StudySummaryData): void {
  if (!key) return

  const maxEntries = AI_SUMMARY_LIMITS.serverCacheMaxEntries
  const ttlMs = AI_SUMMARY_LIMITS.serverCacheTtlMs
  const now = Date.now()

  if (serverSummaryCache.has(key)) {
    serverSummaryCache.delete(key)
  } else if (serverSummaryCache.size >= maxEntries) {
    for (const [entryKey, entry] of serverSummaryCache) {
      if (now > entry.expiresAt) {
        serverSummaryCache.delete(entryKey)
      }
    }
    while (serverSummaryCache.size >= maxEntries) {
      const oldestKey = serverSummaryCache.keys().next().value
      if (oldestKey === undefined) break
      serverSummaryCache.delete(oldestKey)
    }
  }

  serverSummaryCache.set(key, {
    summary,
    expiresAt: now + ttlMs,
  })
}

export function clearSummaryCache(): void {
  serverSummaryCache.clear()
}
