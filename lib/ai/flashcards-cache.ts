import { createHash } from 'crypto'
import { normalizeExplainKeyPart } from './explain-cache'

export type StudyFlashcardsSourceMode = 'recent' | 'chapters'

export interface StudyFlashcardItem {
  id: string
  question: string
  answer: string
}

export interface StudyFlashcardsData {
  sourceMode: StudyFlashcardsSourceMode
  scopeTitle: string
  bookTitle: string
  cards: StudyFlashcardItem[]
  cached?: boolean
  createdAt?: number
}

export const AI_FLASHCARDS_LIMITS = {
  minExcerptChars: 60,
  maxExcerptChars: 4500,
  minCards: 3,
  maxCards: 5,
  defaultCards: 3,
  maxOutputTokens: 900,
  serverCacheMaxEntries: 200,
  serverCacheTtlMs: 12 * 60 * 60 * 1000,
} as const

export interface FlashcardsCacheKeyInput {
  bookId: string
  sourceMode: StudyFlashcardsSourceMode
  scopeTitle?: string | null
  cardCount: number
  excerpt: string
}

interface StoredFlashcardsCacheEntry {
  deck: StudyFlashcardsData
  expiresAt: number
}

const serverFlashcardsCache = new Map<string, StoredFlashcardsCacheEntry>()

function safeNormalizeKeyPart(value?: string | null): string {
  if (!value) return ''
  if (typeof normalizeExplainKeyPart === 'function') {
    return normalizeExplainKeyPart(value)
  }
  return value.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
}

export function buildFlashcardsCacheKey(input: FlashcardsCacheKeyInput): string {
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
  return `${book}::${input.sourceMode}::${input.cardCount}::${scope}::${fingerprint}`
}

export function getFlashcardsCache(key: string): StudyFlashcardsData | null {
  if (!key) return null

  const stored = serverFlashcardsCache.get(key)
  if (!stored) return null

  if (Date.now() > stored.expiresAt) {
    serverFlashcardsCache.delete(key)
    return null
  }

  serverFlashcardsCache.delete(key)
  serverFlashcardsCache.set(key, stored)
  return stored.deck
}

export function setFlashcardsCache(
  key: string,
  deck: StudyFlashcardsData
): void {
  if (!key) return

  const maxEntries = AI_FLASHCARDS_LIMITS.serverCacheMaxEntries
  const ttlMs = AI_FLASHCARDS_LIMITS.serverCacheTtlMs
  const now = Date.now()

  if (serverFlashcardsCache.has(key)) {
    serverFlashcardsCache.delete(key)
  } else if (serverFlashcardsCache.size >= maxEntries) {
    for (const [entryKey, entry] of serverFlashcardsCache) {
      if (now > entry.expiresAt) {
        serverFlashcardsCache.delete(entryKey)
      }
    }
    while (serverFlashcardsCache.size >= maxEntries) {
      const oldestKey = serverFlashcardsCache.keys().next().value
      if (oldestKey === undefined) break
      serverFlashcardsCache.delete(oldestKey)
    }
  }

  serverFlashcardsCache.set(key, {
    deck,
    expiresAt: now + ttlMs,
  })
}

export function clearFlashcardsCache(): void {
  serverFlashcardsCache.clear()
}
