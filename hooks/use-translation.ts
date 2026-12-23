'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type TranslationStatus = 'idle' | 'loading' | 'success' | 'error'

const MAX_CLIENT_CACHE = 200
const clientTranslationCache = new Map<string, string>()

function getCached(key: string): string | undefined {
  return clientTranslationCache.get(key)
}

function setCached(key: string, value: string) {
  if (clientTranslationCache.size >= MAX_CLIENT_CACHE) {
    const oldest = clientTranslationCache.keys().next().value
    if (oldest) clientTranslationCache.delete(oldest)
  }
  clientTranslationCache.set(key, value)
}

export function useTranslation() {
  const [status, setStatus] = useState<TranslationStatus>('idle')
  const [translatedText, setTranslatedText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)

  const reset = useCallback(() => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setStatus('idle')
    setTranslatedText(null)
    setError(null)
  }, [])

  const translate = useCallback(async (text: string) => {
    const normalized = text.replace(/\s+/g, ' ').trim()
    if (!normalized) return

    const cacheKey = normalized.toLowerCase()
    const cached = getCached(cacheKey)
    if (cached) {
      setError(null)
      setTranslatedText(cached)
      setStatus('success')
      return
    }

    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller

    setStatus('loading')
    setError(null)
    setTranslatedText(null)

    try {
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: normalized,
          sourceLang: 'en',
          targetLang: 'pt-BR',
        }),
        signal: controller.signal,
      })

      const payload = (await response.json()) as { translated?: string; error?: string }
      if (!response.ok || !payload.translated) {
        throw new Error(payload.error || 'Não foi possível traduzir este trecho.')
      }

      setCached(cacheKey, payload.translated)
      setTranslatedText(payload.translated)
      setStatus('success')
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return
      }
      const message = err instanceof Error ? err.message : 'Erro ao conectar com o serviço de tradução.'
      setError(message)
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  return {
    status,
    translatedText,
    error,
    translate,
    reset,
  }
}
