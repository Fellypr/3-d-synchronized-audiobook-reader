'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { TutorExplanationData } from '@/components/tutor-explanation-card'

export interface ExplainSelectionInput {
  selectedText: string
  surroundingContext?: string | null
  bookTitle?: string | null
  chapter?: string | null
}

interface CachedExplanation {
  data: TutorExplanationData | null
  rawText: string | null
}

const MAX_CACHE_ENTRIES = 100
const explanationCache = new Map<string, CachedExplanation>()

function normalizeKeyPart(value?: string | null): string {
  if (!value) return ''
  return value
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '')
    .toLowerCase()
}

function buildCacheKey(input: ExplainSelectionInput): string {
  const text = normalizeKeyPart(input.selectedText)
  const book = normalizeKeyPart(input.bookTitle)
  const chapter = normalizeKeyPart(input.chapter)
  return `${book}|${chapter}|${text}`
}

function getCached(key: string): CachedExplanation | undefined {
  const entry = explanationCache.get(key)
  if (entry) {
    explanationCache.delete(key)
    explanationCache.set(key, entry)
  }
  return entry
}

function setCached(key: string, value: CachedExplanation) {
  if (explanationCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = explanationCache.keys().next().value
    if (oldest) explanationCache.delete(oldest)
  }
  explanationCache.set(key, value)
}

export function useTutorExplain() {
  const [isExplaining, setIsExplaining] = useState(false)
  const [tutorData, setTutorData] = useState<TutorExplanationData | null>(null)
  const [tutorRawText, setTutorRawText] = useState<string | null>(null)
  const [tutorError, setTutorError] = useState<string | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)

  const reset = useCallback(() => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setIsExplaining(false)
    setTutorData(null)
    setTutorRawText(null)
    setTutorError(null)
  }, [])

  const explain = useCallback(async (input: ExplainSelectionInput, options?: { skipCache?: boolean }) => {
    const selectedText = input.selectedText.replace(/\s+/g, ' ').trim()
    if (!selectedText) return

    const cacheKey = buildCacheKey({ ...input, selectedText })
    if (!options?.skipCache) {
      const cached = getCached(cacheKey)
      if (cached) {
        setTutorError(null)
        setTutorData(cached.data)
        setTutorRawText(cached.rawText)
        setIsExplaining(false)
        return
      }
    }

    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller

    setIsExplaining(true)
    setTutorError(null)
    setTutorData(null)
    setTutorRawText(null)

    try {
      const response = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          selectedText: selectedText.slice(0, 350),
          surroundingContext: input.surroundingContext?.slice(0, 600) ?? null,
          bookTitle: input.bookTitle?.slice(0, 200) ?? null,
          chapter: input.chapter?.slice(0, 200) ?? null,
          skipCache: Boolean(options?.skipCache),
        }),
        signal: controller.signal,
      })

      const payload = (await response.json().catch(() => ({}))) as {
        data?: TutorExplanationData | null
        rawText?: string | null
        error?: string
      }

      if (!response.ok || (!payload.data && !payload.rawText)) {
        throw new Error(payload.error || 'Não foi possível gerar a explicação agora. Tente novamente.')
      }

      const result: CachedExplanation = {
        data: payload.data ?? null,
        rawText: payload.rawText ?? null,
      }
      setCached(cacheKey, result)
      setTutorData(result.data)
      setTutorRawText(result.rawText)
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return
      }
      const message =
        err instanceof Error ? err.message : 'Erro ao conectar com o Tutor de IA.'
      setTutorError(message)
    } finally {
      if (abortControllerRef.current === controller) {
        setIsExplaining(false)
      }
    }
  }, [])

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  return {
    isExplaining,
    tutorData,
    tutorRawText,
    tutorError,
    explain,
    reset,
  }
}
