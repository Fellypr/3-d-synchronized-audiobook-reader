import { createHash } from 'crypto'
import { AI_QUIZ_LIMITS } from './config'
import { normalizeExplainKeyPart } from './explain-cache'

export interface StudyQuizQuestion {
  id: string
  question: string
  options: [string, string, string, string]
  correctIndex: 0 | 1 | 2 | 3
  explanation: string
}

export interface StudyQuizData {
  topic: string
  questions: StudyQuizQuestion[]
}

export interface QuizCacheKeyInput {
  bookTitle?: string | null
  chapter?: string | null
  questionCount: number
  readExcerpt: string
}

interface StoredQuizCacheEntry {
  quiz: StudyQuizData
  expiresAt: number
}

const serverQuizCache = new Map<string, StoredQuizCacheEntry>()

export function buildQuizCacheKey(input: QuizCacheKeyInput): string {
  const book = normalizeExplainKeyPart(input.bookTitle)
  const chapter = normalizeExplainKeyPart(input.chapter)
  const excerptNorm = input.readExcerpt.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
  const fingerprint = createHash('sha256').update(excerptNorm).digest('hex').slice(0, 16)
  return `${book}::${chapter}::${input.questionCount}::${fingerprint}`
}

export function getQuizCache(key: string): StudyQuizData | null {
  const stored = serverQuizCache.get(key)
  if (!stored) return null

  if (Date.now() > stored.expiresAt) {
    serverQuizCache.delete(key)
    return null
  }

  // Refresh LRU recency
  serverQuizCache.delete(key)
  serverQuizCache.set(key, stored)
  return stored.quiz
}

export function setQuizCache(key: string, quiz: StudyQuizData): void {
  const maxEntries = AI_QUIZ_LIMITS?.serverCacheMaxEntries ?? 200
  const ttlMs = AI_QUIZ_LIMITS?.serverCacheTtlMs ?? 12 * 60 * 60 * 1000
  const now = Date.now()
  if (serverQuizCache.has(key)) {
    serverQuizCache.delete(key)
  } else if (serverQuizCache.size >= maxEntries) {
    for (const [entryKey, entry] of serverQuizCache) {
      if (now > entry.expiresAt) {
        serverQuizCache.delete(entryKey)
      }
    }
    while (serverQuizCache.size >= maxEntries) {
      const oldestKey = serverQuizCache.keys().next().value
      if (oldestKey === undefined) break
      serverQuizCache.delete(oldestKey)
    }
  }

  serverQuizCache.set(key, {
    quiz,
    expiresAt: now + ttlMs,
  })
}

export function clearQuizCache(): void {
  serverQuizCache.clear()
}
