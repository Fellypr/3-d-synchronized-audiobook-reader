'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'

export type StudyFlashcardsStatus = 'idle' | 'loading' | 'ready' | 'error'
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

export interface UseStudyFlashcardsOptions {
  bookId: string
  bookTitle: string
  getRecentExcerpt: () => {
    excerpt: string
    scopeTitle: string
  }
  getChaptersExcerpt: (chapterIds: string[]) => {
    excerpt: string
    scopeTitle: string
  } | null
}

export interface UseStudyFlashcardsReturn {
  status: StudyFlashcardsStatus
  deck: StudyFlashcardsData | null
  hasSavedDeck: boolean
  error: string | null
  selectedChapterIds: string[]
  toggleChapterId: (chapterId: string) => void
  setSelectedChapterIds: Dispatch<SetStateAction<string[]>>
  currentCard: StudyFlashcardItem | null
  currentCardNumber: number
  totalCards: number
  masteredIds: string[]
  isCompleted: boolean
  generateRecentFlashcards: (skipCache?: boolean) => Promise<void>
  generateChaptersFlashcards: (
    chapterIds?: string[],
    skipCache?: boolean
  ) => Promise<void>
  reviewSavedDeck: () => boolean
  markCardReviewAgain: () => void
  markCardKnown: () => void
  restartReview: () => void
  reset: () => void
}

const MIN_EXCERPT_CHARS = 60
const MAX_EXCERPT_CHARS = 4500

function getStorageKey(bookId: string): string {
  return `auditeca_study_flashcards_v1:${bookId}`
}

function loadSavedDeck(bookId: string): StudyFlashcardsData | null {
  if (typeof window === 'undefined' || !bookId) return null
  try {
    const raw = window.localStorage.getItem(getStorageKey(bookId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as StudyFlashcardsData
    if (
      parsed &&
      Array.isArray(parsed.cards) &&
      parsed.cards.length > 0 &&
      typeof parsed.scopeTitle === 'string'
    ) {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

function saveDeck(bookId: string, deck: StudyFlashcardsData): void {
  if (typeof window === 'undefined' || !bookId) return
  try {
    window.localStorage.setItem(getStorageKey(bookId), JSON.stringify(deck))
  } catch {
    // Ignore quota/private-mode storage failures
  }
}

export function useStudyFlashcards(
  options: UseStudyFlashcardsOptions
): UseStudyFlashcardsReturn {
  const { bookId, bookTitle, getRecentExcerpt, getChaptersExcerpt } = options

  const [status, setStatus] = useState<StudyFlashcardsStatus>('idle')
  const [deck, setDeck] = useState<StudyFlashcardsData | null>(null)
  const [savedDeck, setSavedDeck] = useState<StudyFlashcardsData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([])
  const [reviewQueue, setReviewQueue] = useState<StudyFlashcardItem[]>([])
  const [masteredIds, setMasteredIds] = useState<string[]>([])

  const abortControllerRef = useRef<AbortController | null>(null)
  const getRecentExcerptRef = useRef(getRecentExcerpt)
  const getChaptersExcerptRef = useRef(getChaptersExcerpt)
  const selectedChapterIdsRef = useRef(selectedChapterIds)

  getRecentExcerptRef.current = getRecentExcerpt
  getChaptersExcerptRef.current = getChaptersExcerpt
  selectedChapterIdsRef.current = selectedChapterIds

  const startDeckReview = useCallback((nextDeck: StudyFlashcardsData) => {
    setDeck(nextDeck)
    setReviewQueue([...nextDeck.cards])
    setMasteredIds([])
    setError(null)
    setStatus('ready')
  }, [])

  const toggleChapterId = useCallback((chapterId: string) => {
    setSelectedChapterIds((prev) =>
      prev.includes(chapterId)
        ? prev.filter((id) => id !== chapterId)
        : [...prev, chapterId]
    )
  }, [])

  const requestFlashcards = useCallback(
    async (payload: {
      sourceMode: StudyFlashcardsSourceMode
      scopeTitle: string
      excerpt: string
      cardCount?: number
      skipCache?: boolean
    }) => {
      const cleanedExcerpt = payload.excerpt.replace(/\s+/g, ' ').trim()
      if (cleanedExcerpt.length < MIN_EXCERPT_CHARS) {
        setError(
          payload.sourceMode === 'chapters'
            ? 'Os capítulos selecionados não possuem texto suficiente para gerar flashcards.'
            : 'Leia um pouco mais do livro antes de gerar flashcards inteligentes.'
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
        const response = await fetch('/api/ai/flashcards', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            bookId,
            bookTitle: bookTitle.slice(0, 200),
            sourceMode: payload.sourceMode,
            scopeTitle: payload.scopeTitle.slice(0, 200),
            excerpt: cleanedExcerpt.slice(0, MAX_EXCERPT_CHARS),
            cardCount: payload.cardCount ?? 3,
            skipCache: Boolean(payload.skipCache),
          }),
          signal: controller.signal,
        })

        const data = (await response.json().catch(() => ({}))) as {
          deck?: StudyFlashcardsData
          cached?: boolean
          error?: string
        }

        if (!response.ok || !data.deck || data.deck.cards.length === 0) {
          throw new Error(
            data.error ||
              'Não foi possível gerar os flashcards agora. Tente novamente.'
          )
        }

        const nextDeck: StudyFlashcardsData = {
          ...data.deck,
          cached: data.cached ?? data.deck.cached,
        }
        saveDeck(bookId, nextDeck)
        setSavedDeck(nextDeck)
        startDeckReview(nextDeck)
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
    [bookId, bookTitle, startDeckReview]
  )

  const generateRecentFlashcards = useCallback(
    async (skipCache?: boolean) => {
      const recent = getRecentExcerptRef.current()
      await requestFlashcards({
        sourceMode: 'recent',
        scopeTitle: recent.scopeTitle || 'Conteúdo da minha leitura',
        excerpt: recent.excerpt || '',
        cardCount: 3,
        skipCache,
      })
    },
    [requestFlashcards]
  )

  const generateChaptersFlashcards = useCallback(
    async (chapterIds?: string[], skipCache?: boolean) => {
      const targetIds = chapterIds ?? selectedChapterIdsRef.current
      if (chapterIds !== undefined) {
        setSelectedChapterIds(chapterIds)
      }

      if (!targetIds || targetIds.length === 0) {
        setError('Selecione pelo menos um capítulo para gerar seus flashcards.')
        setStatus('error')
        return
      }

      const chaptersData = getChaptersExcerptRef.current(targetIds)
      if (!chaptersData) {
        setError('Não foi possível encontrar o conteúdo dos capítulos selecionados.')
        setStatus('error')
        return
      }

      await requestFlashcards({
        sourceMode: 'chapters',
        scopeTitle: chaptersData.scopeTitle || 'Capítulos selecionados',
        excerpt: chaptersData.excerpt || '',
        cardCount: Math.min(5, Math.max(3, targetIds.length + 2)),
        skipCache,
      })
    },
    [requestFlashcards]
  )

  const reviewSavedDeck = useCallback((): boolean => {
    const existing = deck ?? savedDeck ?? loadSavedDeck(bookId)
    if (!existing || existing.cards.length === 0) {
      setError('Você ainda não criou flashcards para este livro. Gere um conjunto acima!')
      setStatus('error')
      return false
    }
    startDeckReview(existing)
    return true
  }, [bookId, deck, savedDeck, startDeckReview])

  const markCardReviewAgain = useCallback(() => {
    setReviewQueue((prev) => {
      if (prev.length <= 1) return prev
      const [first, ...rest] = prev
      return [...rest, first]
    })
  }, [])

  const markCardKnown = useCallback(() => {
    setReviewQueue((prev) => {
      if (prev.length === 0) return prev
      const [first, ...rest] = prev
      setMasteredIds((ids) => (ids.includes(first.id) ? ids : [...ids, first.id]))
      return rest
    })
  }, [])

  const restartReview = useCallback(() => {
    if (!deck) return
    setReviewQueue([...deck.cards])
    setMasteredIds([])
  }, [deck])

  const reset = useCallback(() => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setStatus('idle')
    setError(null)
  }, [])

  useEffect(() => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setStatus('idle')
    setDeck(null)
    setError(null)
    setSelectedChapterIds([])
    setReviewQueue([])
    setMasteredIds([])
    setSavedDeck(loadSavedDeck(bookId))
  }, [bookId])

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  const totalCards = deck?.cards.length ?? 0
  const currentCard = reviewQueue[0] ?? null
  const isCompleted = status === 'ready' && totalCards > 0 && reviewQueue.length === 0
  const currentCardNumber = isCompleted
    ? totalCards
    : Math.min(totalCards, masteredIds.length + 1)

  return {
    status,
    deck,
    hasSavedDeck: Boolean(deck || savedDeck),
    error,
    selectedChapterIds,
    toggleChapterId,
    setSelectedChapterIds,
    currentCard,
    currentCardNumber,
    totalCards,
    masteredIds,
    isCompleted,
    generateRecentFlashcards,
    generateChaptersFlashcards,
    reviewSavedDeck,
    markCardReviewAgain,
    markCardKnown,
    restartReview,
    reset,
  }
}
