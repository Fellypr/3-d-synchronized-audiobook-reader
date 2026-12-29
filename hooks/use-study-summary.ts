'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type StudySummaryStatus = 'idle' | 'loading' | 'ready' | 'error'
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

export interface UseStudySummaryOptions {
  bookId: string
  bookTitle: string
  getRecentExcerpt: () => {
    excerpt: string
    scopeTitle: string
    estimatedReadMinutes: number
  }
  getChapterExcerpt: (chapterId: string) => {
    excerpt: string
    scopeTitle: string
    estimatedReadMinutes: number
  } | null
}

export interface UseStudySummaryReturn {
  status: StudySummaryStatus
  summary: StudySummaryData | null
  error: string | null
  selectedChapterId: string | null
  setSelectedChapterId: (chapterId: string | null) => void
  generateRecentSummary: (skipCache?: boolean) => Promise<void>
  generateChapterSummary: (chapterId?: string, skipCache?: boolean) => Promise<void>
  reset: () => void
}

const MIN_EXCERPT_CHARS = 60
const MAX_EXCERPT_CHARS = 4500

export function useStudySummary(
  options: UseStudySummaryOptions
): UseStudySummaryReturn {
  const { bookId, bookTitle, getRecentExcerpt, getChapterExcerpt } = options

  const [status, setStatus] = useState<StudySummaryStatus>('idle')
  const [summary, setSummary] = useState<StudySummaryData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null)

  const abortControllerRef = useRef<AbortController | null>(null)
  const getRecentExcerptRef = useRef(getRecentExcerpt)
  const getChapterExcerptRef = useRef(getChapterExcerpt)
  const selectedChapterIdRef = useRef(selectedChapterId)

  getRecentExcerptRef.current = getRecentExcerpt
  getChapterExcerptRef.current = getChapterExcerpt
  selectedChapterIdRef.current = selectedChapterId

  const reset = useCallback(() => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setStatus('idle')
    setSummary(null)
    setError(null)
  }, [])

  const requestSummary = useCallback(
    async (payload: {
      sourceMode: StudySummarySourceMode
      scopeTitle: string
      excerpt: string
      estimatedReadMinutes: number
      skipCache?: boolean
    }) => {
      const cleanedExcerpt = payload.excerpt.replace(/\s+/g, ' ').trim()
      if (cleanedExcerpt.length < MIN_EXCERPT_CHARS) {
        setError(
          payload.sourceMode === 'chapter'
            ? 'Este capítulo não possui texto suficiente para gerar o resumo.'
            : 'Leia um pouco mais do livro antes de gerar o resumo inteligente.'
        )
        setStatus('error')
        return
      }

      abortControllerRef.current?.abort()
      const controller = new AbortController()
      abortControllerRef.current = controller

      setStatus('loading')
      setError(null)

      try {
        const response = await fetch('/api/ai/summary', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            bookId,
            bookTitle: bookTitle.slice(0, 200),
            sourceMode: payload.sourceMode,
            scopeTitle: payload.scopeTitle.slice(0, 200),
            excerpt: cleanedExcerpt.slice(0, MAX_EXCERPT_CHARS),
            estimatedReadMinutes: payload.estimatedReadMinutes,
            skipCache: Boolean(payload.skipCache),
          }),
          signal: controller.signal,
        })

        const data = (await response.json().catch(() => ({}))) as {
          summary?: StudySummaryData
          cached?: boolean
          error?: string
        }

        if (!response.ok || !data.summary) {
          throw new Error(
            data.error ||
              'Não foi possível gerar o resumo inteligente agora. Tente novamente.'
          )
        }

        setSummary({
          ...data.summary,
          cached: data.cached ?? data.summary.cached,
        })
        setStatus('ready')
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Erro ao conectar com o Tutor de IA.'
        setError(message)
        setStatus('error')
      }
    },
    [bookId, bookTitle]
  )

  const generateRecentSummary = useCallback(
    async (skipCache?: boolean) => {
      const recent = getRecentExcerptRef.current()
      await requestSummary({
        sourceMode: 'recent',
        scopeTitle: recent.scopeTitle || 'Leitura recente',
        excerpt: recent.excerpt || '',
        estimatedReadMinutes: recent.estimatedReadMinutes,
        skipCache,
      })
    },
    [requestSummary]
  )

  const generateChapterSummary = useCallback(
    async (chapterId?: string, skipCache?: boolean) => {
      const targetChapterId = chapterId ?? selectedChapterIdRef.current
      if (chapterId !== undefined) {
        setSelectedChapterId(chapterId)
      }

      if (!targetChapterId) {
        setError('Selecione um capítulo para gerar o resumo inteligente.')
        setStatus('error')
        return
      }

      const chapterData = getChapterExcerptRef.current(targetChapterId)
      if (!chapterData) {
        setError('Não foi possível encontrar o conteúdo deste capítulo.')
        setStatus('error')
        return
      }

      await requestSummary({
        sourceMode: 'chapter',
        scopeTitle: chapterData.scopeTitle || 'Capítulo selecionado',
        excerpt: chapterData.excerpt || '',
        estimatedReadMinutes: chapterData.estimatedReadMinutes,
        skipCache,
      })
    },
    [requestSummary]
  )

  useEffect(() => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setStatus('idle')
    setSummary(null)
    setError(null)
    setSelectedChapterId(null)
  }, [bookId])

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  return {
    status,
    summary,
    error,
    selectedChapterId,
    setSelectedChapterId,
    generateRecentSummary,
    generateChapterSummary,
    reset,
  }
}
