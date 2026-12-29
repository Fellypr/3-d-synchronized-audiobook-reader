'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileAudio,
  FileJson,
  FileText,
  Home,
  List,
  LogOut,
  Minus,
  Pencil,
  Plus,
  Settings2,
  X,
} from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { mapPdfDocumentToWords, type PageWordRange, type WordPosition } from '@/lib/books/pdf-sync'
import { buildOutlineFromMapChapters, extractBookOutline } from '@/lib/books/outline'
import {
  extractRangeAnchor,
  extractTextAnchor,
  findActiveChapterAndSection,
  resolveBookmarkRange,
  resolveBookmarkWordIndex,
} from '@/lib/books/bookmark-anchor'
import type { BookIndexItem, BookMapChapter } from '@/types/book-index'
import {
  getCategoryConfig,
  type BookmarkCategoryId,
  type BookmarkItem,
  type UpdateBookmarkPayload,
} from '@/types/bookmark'
import { BookIndexSidebar } from '@/components/book-index/book-index-sidebar'
import { HighlighterToolbar } from '@/components/bookmarks/highlighter-toolbar'
import { BookmarkDetailModal } from '@/components/bookmarks/bookmark-detail-modal'
import { PdfPageSheet, type PageHighlightRange } from '@/components/reader-dashboard/pdf-page-sheet'
import { TraditionalPlayer } from '@/components/audio-player/traditional-player'
import { CompactPlayer } from '@/components/audio-player/compact-player'
import { FocusPlayer } from '@/components/audio-player/focus-player'
import { useAudioPlayerController } from '@/hooks/use-audio-player-controller'
import { useFullscreen } from '@/hooks/use-fullscreen'
import { useTextSelection, type TextSelectionState } from '@/hooks/use-text-selection'
import { useTutorExplain } from '@/hooks/use-tutor-explain'
import { useStudyQuiz } from '@/hooks/use-study-quiz'
import { useStudySummary } from '@/hooks/use-study-summary'
import { useStudyFlashcards } from '@/hooks/use-study-flashcards'
import { SelectionTranslatorPopover } from '@/components/reader/selection-translator-popover'
import { StudyModeSidebar } from '@/components/study-mode-sidebar'
import type { AudioPlayerState, PlayerMode } from '@/types/audio-player'

type Word = { p: string; i: number; f: number }

const PLAYER_MODE_STORAGE_KEY = 'auditeca_player_mode_preference'
const TIME_UI_THROTTLE_MS = 160

const demoText = ``

function makeWords(text: string): Word[] {
  return text.match(/\S+(?:\n\n|\n)?/g)?.map((p, i) => ({ p, i: i * 0.72, f: i * 0.72 + 0.58 })) ?? []
}

function findWord(words: Word[], time: number) {
  let lo = 0,
    hi = words.length - 1,
    answer = 0
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (words[mid].i <= time) {
      answer = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return answer
}

function storageKey(prefix: string, bookName: string) {
  return `${prefix}_${bookName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')}`
}

function extractMapChapters(payload: unknown, totalWords: number): BookMapChapter[] {
  if (!payload || Array.isArray(payload) || typeof payload !== 'object') return []
  const rawChapters = (payload as { chapters?: unknown }).chapters
  if (!Array.isArray(rawChapters) || rawChapters.length === 0) return []

  const maxWordIndex = Math.max(0, totalWords - 1)
  const valid = rawChapters
    .filter((item): item is Record<string, unknown> => {
      if (!item || typeof item !== 'object') return false
      const rec = item as Record<string, unknown>
      return (
        typeof rec.title === 'string' &&
        rec.title.trim().length > 0 &&
        typeof rec.wordIndex === 'number' &&
        Number.isFinite(rec.wordIndex)
      )
    })
    .map((rec, idx) => {
      const wordIndex = Math.max(0, Math.min(maxWordIndex, Math.floor(rec.wordIndex as number)))
      const rawEnd =
        typeof rec.endWordIndex === 'number' && Number.isFinite(rec.endWordIndex)
          ? Math.max(wordIndex, Math.min(maxWordIndex, Math.floor(rec.endWordIndex)))
          : null
      const startTime =
        typeof rec.startTime === 'number' && Number.isFinite(rec.startTime) ? rec.startTime : 0
      const page =
        typeof rec.page === 'number' && Number.isFinite(rec.page) ? Math.floor(rec.page) : null
      const source: 'outline' | 'heading' | undefined =
        rec.source === 'outline' || rec.source === 'heading' ? rec.source : undefined

      return {
        id:
          typeof rec.id === 'string' && rec.id.trim().length > 0
            ? rec.id.trim()
            : `ch-${idx + 1}`,
        title: (rec.title as string).trim(),
        wordIndex,
        endWordIndex: rawEnd ?? maxWordIndex,
        startTime,
        page,
        source,
        _hasExplicitEnd: rawEnd !== null,
      }
    })
    .sort((a, b) => a.wordIndex - b.wordIndex)

  return valid.map((ch, idx) => {
    const next = valid[idx + 1]
    const computedEnd = ch._hasExplicitEnd
      ? ch.endWordIndex
      : next
        ? Math.max(ch.wordIndex, next.wordIndex - 1)
        : maxWordIndex
    return {
      id: ch.id,
      title: ch.title,
      wordIndex: ch.wordIndex,
      endWordIndex: computedEnd,
      startTime: ch.startTime,
      page: ch.page,
      source: ch.source,
    }
  })
}

export function AudiobookReader({ userName, bookId }: { userName?: string; bookId?: string }) {
  const router = useRouter()
  const [words, setWords] = useState<Word[]>(() => makeWords(demoText))
  const [title, setTitle] = useState('Entendendo Algoritmos')
  const [active, setActive] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [audioDuration, setAudioDuration] = useState<number | null>(null)
  const [speed, setSpeed] = useState(1)
  const [fontSize, setFontSize] = useState(19)
  const [lineHeight, setLineHeight] = useState(1.7)
  const [font, setFont] = useState('Arial')
  const [theme, setThemeState] = useState<'sepia' | 'light' | 'night'>('sepia')
  const [highlight, setHighlight] = useState('blue')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [indexOpen, setIndexOpen] = useState(false)
  const [mapChapters, setMapChapters] = useState<BookMapChapter[]>([])
  const [outlineItems, setOutlineItems] = useState<BookIndexItem[]>([])
  const [selectedStudyChapterId, setSelectedStudyChapterId] = useState<string | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [bookmarked, setBookmarked] = useState(false)
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([])
  const [isSavingBookmark, setIsSavingBookmark] = useState(false)
  const [bookmarkFeedback, setBookmarkFeedback] = useState<string | null>(null)
  const [isDeletingBookmarkId, setIsDeletingBookmarkId] = useState<string | null>(null)
  const [activePen, setActivePen] = useState<BookmarkCategoryId | null>(null)
  const [highlighterOpen, setHighlighterOpen] = useState(false)
  const [studyModeOpen, setStudyModeOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [focusToolbarOpen, setFocusToolbarOpen] = useState(false)
  const [focusPlayerOpen, setFocusPlayerOpen] = useState(false)
  const [focusControlsHovered, setFocusControlsHovered] = useState(false)
  const [focusControlsDimmed, setFocusControlsDimmed] = useState(false)
  const { isFullscreen, enter: enterFullscreen, exit: exitFullscreen } = useFullscreen()
  const wasFullscreenRef = useRef(false)
  const [dragRange, setDragRange] = useState<{ start: number; end: number } | null>(null)
  const dragRangeRef = useRef<{ start: number; end: number } | null>(null)
  dragRangeRef.current = dragRange
  const [selectedBookmarkForModal, setSelectedBookmarkForModal] = useState<BookmarkItem | null>(null)
  const [page, setPage] = useState(0)
  const [flip, setFlip] = useState(0)
  const [flipDirection, setFlipDirection] = useState<1 | -1>(1)
  const [mobileManualSide, setMobileManualSide] = useState<'left' | 'right' | null>(null)
  const [mobileAutoPausedOnImage, setMobileAutoPausedOnImage] = useState(false)
  const mobileAutoPausedOnImageRef = useRef(false)
  mobileAutoPausedOnImageRef.current = mobileAutoPausedOnImage
  const [isPageTurning, setIsPageTurning] = useState(false)
  const [swipeOffset, setSwipeOffset] = useState(0)
  const swipeStartRef = useRef<{ x: number; y: number; active: boolean; lockedHorizontal: boolean } | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null)
  const [pdfPageRanges, setPdfPageRanges] = useState<PageWordRange[]>([])
  const [pdfWordPositions, setPdfWordPositions] = useState<Map<number, WordPosition[]>>(new Map())
  const [viewMode, setViewMode] = useState<'sheet' | 'text'>('sheet')
  const [pdfZoom, setPdfZoom] = useState<number>(1.0)
  const [audioReady, setAudioReady] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [resumePrompt, setResumePrompt] = useState<number | null>(null)
  const [restoreTime, setRestoreTime] = useState<number | null>(null)
  const [playerMode, setPlayerModeState] = useState<PlayerMode>('classic')

  const audioRef = useRef<HTMLAudioElement>(null)
  const readingAreaRef = useRef<HTMLDivElement>(null)
  const pendingAudioRef = useRef<File | null>(null)
  const pendingJsonRef = useRef<File | null>(null)
  const rafRef = useRef<number | null>(null)
  const activeRef = useRef(active)
  activeRef.current = active
  const pageRef = useRef(page)
  pageRef.current = page
  const playingRef = useRef(playing)
  playingRef.current = playing
  const mobileManualSideRef = useRef(mobileManualSide)
  mobileManualSideRef.current = mobileManualSide
  const timeRef = useRef(time)
  const lastUiTimeRef = useRef(time)
  const lastTimeUiUpdateRef = useRef(0)
  const lastTickWallTimeRef = useRef<number | null>(null)
  const lastPageSyncWordRef = useRef(-1)
  const restoredBookRef = useRef<string | null>(null)
  const storageHydratedRef = useRef(false)
  const listenedSecondsRef = useRef(0)
  const listenedSecondsMeasuredRef = useRef(false)
  const playbackSampleRef = useRef<{ position: number; wallTime: number } | null>(null)
  const durationSavedRef = useRef<string | null>(null)
  const lastProgressSaveRef = useRef(0)

  // Initialize and persist playerMode in localStorage
  useEffect(() => {
    try {
      const savedMode = localStorage.getItem(PLAYER_MODE_STORAGE_KEY)
      if (savedMode === 'compact' || savedMode === 'classic') {
        setPlayerModeState(savedMode)
      }
    } catch {}
  }, [])

  const setPlayerMode = useCallback((mode: PlayerMode) => {
    setPlayerModeState(mode)
    try {
      localStorage.setItem(PLAYER_MODE_STORAGE_KEY, mode)
    } catch {}
  }, [])

  const bookKey = useMemo(() => storageKey('book', title), [title])
  const progressKey = useMemo(() => storageKey('audiobook_progress', title), [title])
  const settingsKey = useMemo(() => storageKey('audiobook_settings', title), [title])
  const listenedSecondsKey = useMemo(() => storageKey('audiobook_listened_seconds', title), [title])

  const isSheetMode = Boolean(pdfDoc && viewMode === 'sheet')
  const wordsPerPage = Math.max(34, Math.round(58 - (fontSize - 16) * 1.6 - (lineHeight - 1.5) * 10))
  const pages = useMemo(() => {
    const result: Word[][] = []
    for (let i = 0; i < words.length; i += wordsPerPage) result.push(words.slice(i, i + wordsPerPage))
    return result
  }, [words, wordsPerPage])

  const totalPages = isSheetMode && pdfDoc ? pdfDoc.numPages : pages.length

  const totalSpreads = useMemo(() => {
    if (isSheetMode && pdfDoc) {
      return Math.max(1, Math.ceil(pdfDoc.numPages / 2))
    }
    return Math.max(1, Math.ceil(pages.length / 2))
  }, [isSheetMode, pdfDoc, pages.length])

  const spreadStart = page * wordsPerPage * 2
  const currentSpread = [
    words.slice(spreadStart, spreadStart + wordsPerPage),
    words.slice(spreadStart + wordsPerPage, spreadStart + wordsPerPage * 2),
  ]
  const duration = audioDuration ?? Math.max(1, (words.at(-1)?.f ?? 1) + 0.5)

  // Extract or generate Outline whenever mapChapters, PDF, or totalPages changes
  useEffect(() => {
    let cancelled = false
    async function loadOutline() {
      if (mapChapters.length > 0) {
        const mapped = buildOutlineFromMapChapters(mapChapters, pdfPageRanges, wordsPerPage)
        if (!cancelled) {
          setOutlineItems(mapped)
        }
        return
      }
      const result = await extractBookOutline(pdfDoc, totalPages)
      if (!cancelled) {
        setOutlineItems(result.items)
      }
    }
    void loadOutline()
    return () => {
      cancelled = true
    }
  }, [mapChapters, pdfDoc, pdfPageRanges, totalPages, wordsPerPage])

  const activeMapChapter = useMemo(() => {
    if (mapChapters.length === 0) return null
    const exact = mapChapters.find((ch) => active >= ch.wordIndex && active <= ch.endWordIndex)
    if (exact) return exact
    let candidate: BookMapChapter | null = null
    for (const ch of mapChapters) {
      if (ch.wordIndex <= active) {
        candidate = ch
      } else {
        break
      }
    }
    return candidate ?? mapChapters[0] ?? null
  }, [active, mapChapters])

  const activeChapterTitle = useMemo(() => {
    if (activeMapChapter?.title?.trim()) {
      return activeMapChapter.title.trim()
    }
    const currentPageNum = page * 2 + 1
    const { chapter, section } = findActiveChapterAndSection(outlineItems, currentPageNum)
    return section || chapter || 'Leitura'
  }, [activeMapChapter, outlineItems, page])

  // Identify whether the currently active spoken word is on the right side page
  const isMobileRightPage = useMemo(() => {
    if (mobileManualSide !== null) {
      return mobileManualSide === 'right'
    }
    if (isSheetMode && pdfDoc && pdfPageRanges.length > 0) {
      const range = pdfPageRanges.find((r) => active >= r.startWordIndex && active <= r.endWordIndex)
      if (range) {
        return range.pageNumber % 2 === 0
      }
    }
    const rightSpreadStart = page * wordsPerPage * 2 + wordsPerPage
    return active >= rightSpreadStart
  }, [active, isSheetMode, mobileManualSide, pdfDoc, pdfPageRanges, page, wordsPerPage])

  const currentMobilePageNum = isMobileRightPage ? Math.min(page * 2 + 2, totalPages) : page * 2 + 1
  const currentMobilePageNumRef = useRef(currentMobilePageNum)
  currentMobilePageNumRef.current = currentMobilePageNum
  const isCurrentMobileImageOnly =
    isSheetMode && pdfDoc
      ? (pdfPageRanges.find((r) => r.pageNumber === currentMobilePageNum)?.startWordIndex ?? 0) < 0
      : false

  const syncReaderToTime = useCallback(
    (nextTime: number) => {
      if (!Number.isFinite(nextTime) || nextTime < 0) return
      if (mobileManualSideRef.current !== null) {
        mobileManualSideRef.current = null
        setMobileManualSide(null)
      }
      const index = findWord(words, nextTime)
      timeRef.current = nextTime
      lastUiTimeRef.current = nextTime
      lastTimeUiUpdateRef.current = performance.now()
      setTime(nextTime)
      if (index !== activeRef.current) {
        activeRef.current = index
        setActive(index)
      }
      let targetSpread: number
      if (pdfDoc && viewMode === 'sheet' && pdfPageRanges.length > 0) {
        const range = pdfPageRanges.find((r) => index >= r.startWordIndex && index <= r.endWordIndex)
        const targetPageNum = range
          ? range.pageNumber
          : Math.min(pdfDoc.numPages, Math.floor((index / Math.max(1, words.length)) * pdfDoc.numPages) + 1)
        targetSpread = Math.min(totalSpreads - 1, Math.floor((targetPageNum - 1) / 2))
      } else {
        targetSpread = Math.min(totalSpreads - 1, Math.floor(index / (wordsPerPage * 2)))
      }
      if (targetSpread !== pageRef.current) {
        pageRef.current = targetSpread
        setPage(targetSpread)
      }
    },
    [pdfDoc, pdfPageRanges, totalSpreads, viewMode, words, wordsPerPage]
  )

  const tick = useCallback(() => {
    const now = performance.now()
    const audio = audioRef.current
    let next: number
    if (audio && audioUrl) {
      next = audio.currentTime
    } else {
      const elapsedSec =
        lastTickWallTimeRef.current !== null
          ? Math.min(0.25, Math.max(0, (now - lastTickWallTimeRef.current) / 1000))
          : 0
      next = Math.min(duration, timeRef.current + elapsedSec * speed)
    }
    lastTickWallTimeRef.current = now
    timeRef.current = next

    const index = findWord(words, next)
    const wordChanged = index !== activeRef.current
    if (wordChanged) {
      activeRef.current = index
      setActive(index)
    }

    if (
      now - lastTimeUiUpdateRef.current >= TIME_UI_THROTTLE_MS &&
      Math.abs(next - lastUiTimeRef.current) >= 0.001
    ) {
      lastTimeUiUpdateRef.current = now
      lastUiTimeRef.current = next
      setTime(next)
    }

    const needsPageCheck = wordChanged || lastPageSyncWordRef.current !== index
    if (needsPageCheck) {
      lastPageSyncWordRef.current = index
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768
      if (isMobile && playingRef.current && pdfDoc && viewMode === 'sheet' && pdfPageRanges.length > 0) {
        const currentMobilePage = currentMobilePageNumRef.current
        const range = pdfPageRanges.find((r) => index >= r.startWordIndex && index <= r.endWordIndex)
        const targetPageNum = range?.pageNumber ?? currentMobilePage
        if (targetPageNum > currentMobilePage + 1) {
          const nextSinglePage = currentMobilePage + 1
          const nextPageRange = pdfPageRanges.find((r) => r.pageNumber === nextSinglePage)
          if (nextPageRange && nextPageRange.startWordIndex < 0) {
            audioRef.current?.pause()
            playingRef.current = false
            lastTimeUiUpdateRef.current = now
            lastUiTimeRef.current = next
            setTime(next)
            setPlaying(false)
            setMobileAutoPausedOnImage(true)
            const imageSpread = Math.max(0, Math.min(totalSpreads - 1, Math.floor((nextSinglePage - 1) / 2)))
            setFlipDirection(1)
            pageRef.current = imageSpread
            setPage(imageSpread)
            setFlip((value) => value + 1)
            const side: 'left' | 'right' = nextSinglePage % 2 === 0 ? 'right' : 'left'
            mobileManualSideRef.current = side
            setMobileManualSide(side)
            return
          }
        }
      }
    }

    if (playingRef.current && mobileManualSideRef.current !== null) {
      mobileManualSideRef.current = null
      setMobileManualSide(null)
    }

    if (needsPageCheck) {
      let nextPage: number
      if (pdfDoc && viewMode === 'sheet' && pdfPageRanges.length > 0) {
        const range = pdfPageRanges.find((r) => index >= r.startWordIndex && index <= r.endWordIndex)
        const targetPageNum = range
          ? range.pageNumber
          : Math.min(pdfDoc.numPages, Math.floor((index / Math.max(1, words.length)) * pdfDoc.numPages) + 1)
        nextPage = Math.min(totalSpreads - 1, Math.floor((targetPageNum - 1) / 2))
      } else {
        nextPage = Math.min(totalSpreads - 1, Math.floor(index / (wordsPerPage * 2)))
      }
      if (nextPage !== pageRef.current) {
        pageRef.current = nextPage
        setPage(nextPage)
        setFlip((value) => value + 1)
      }
    }

    if (playingRef.current) {
      rafRef.current = requestAnimationFrame(tick)
    }
  }, [audioUrl, duration, pdfDoc, pdfPageRanges, speed, totalSpreads, viewMode, words, wordsPerPage])

  useEffect(() => {
    playingRef.current = playing
    if (!playing) {
      lastTickWallTimeRef.current = null
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      return
    }

    lastTickWallTimeRef.current = performance.now()
    lastPageSyncWordRef.current = -1
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [playing, tick])

  useEffect(() => {
    if (!pdfUrl) {
      setPdfDoc(null)
      setPdfPageRanges([])
      setPdfWordPositions(new Map())
      return
    }

    let cancelled = false
    async function loadPdf() {
      try {
        const pdfjsLib = await import('pdfjs-dist')
        if (typeof window !== 'undefined') {
          pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
        }

        const doc = await pdfjsLib.getDocument(pdfUrl!).promise
        if (cancelled) return
        setPdfDoc(doc)

        if (words.length > 0) {
          const syncToMappedRanges = (ranges: PageWordRange[]) => {
            if (mobileAutoPausedOnImageRef.current) return
            const activeIdx = activeRef.current
            const matchedRange = ranges.find(
              (r) => activeIdx >= r.startWordIndex && activeIdx <= r.endWordIndex
            )
            if (!matchedRange) return
            const targetSpread = Math.max(
              0,
              Math.min(Math.ceil(doc.numPages / 2) - 1, Math.floor((matchedRange.pageNumber - 1) / 2))
            )
            if (targetSpread !== pageRef.current) {
              pageRef.current = targetSpread
              setPage(targetSpread)
            }
            if (mobileManualSideRef.current !== null) {
              mobileManualSideRef.current = null
              setMobileManualSide(null)
            }
          }

          const { pageRanges, pageWordPositions } = await mapPdfDocumentToWords(doc, words, {
            onPartialUpdate: (partial) => {
              if (cancelled) return
              setPdfPageRanges(partial.pageRanges)
              setPdfWordPositions(partial.pageWordPositions)
              syncToMappedRanges(partial.pageRanges)
            },
          })
          if (!cancelled) {
            setPdfPageRanges(pageRanges)
            setPdfWordPositions(pageWordPositions)
            syncToMappedRanges(pageRanges)
          }
        }
      } catch (err) {
        console.warn('[audiobook-reader] Falha ao carregar PDF original:', err)
      }
    }

    void loadPdf()
    return () => {
      cancelled = true
    }
  }, [pdfUrl, words])

  useEffect(() => {
    let cancelled = false
    fetch(bookId ? `/api/books?id=${encodeURIComponent(bookId)}` : '/api/books')
      .then((response) => (response.ok ? response.json() : null))
      .then(async (payload) => {
        const savedBook = payload?.book as {
          name?: string
          audioUrl?: string
          jsonUrl?: string
          pdfUrl?: string | null
          coverUrl?: string | null
        } | null
        if (cancelled || !savedBook?.audioUrl) {
          setIsLoading(false)
          return
        }

        const savedName = savedBook.name || 'Audiobook'
        setTitle(savedName)
        setAudioUrl(savedBook.audioUrl)
        if (savedBook.coverUrl) setCoverUrl(savedBook.coverUrl)
        if (savedBook.pdfUrl) setPdfUrl(savedBook.pdfUrl)

        try {
          const progressPath = bookId
            ? `/api/progress?bookId=${encodeURIComponent(bookId)}`
            : `/api/progress?bookName=${encodeURIComponent(savedName)}`
          const progressResponse = await fetch(progressPath)
          if (progressResponse.ok) {
            const progressPayload = (await progressResponse.json()) as {
              currentTime?: number
              listenedSeconds?: number | null
              durationSeconds?: number | null
            }
            const savedTime = Number(progressPayload.currentTime)
            if (Number.isFinite(savedTime) && savedTime > 0) setRestoreTime(savedTime)
            if (Number.isFinite(progressPayload.durationSeconds) && Number(progressPayload.durationSeconds) > 0) {
              setAudioDuration(Number(progressPayload.durationSeconds))
            }
            const savedListening = progressPayload.listenedSeconds
            if (typeof savedListening === 'number' && Number.isFinite(savedListening) && savedListening >= 0) {
              listenedSecondsRef.current = savedListening
              listenedSecondsMeasuredRef.current = true
            }
          }
        } catch {}

        if (!savedBook.jsonUrl) {
          setIsLoading(false)
          return
        }
        try {
          const jsonResponse = await fetch(savedBook.jsonUrl, { cache: 'no-store' })
          if (!jsonResponse.ok) throw new Error(`Map request failed: ${jsonResponse.status}`)
          const jsonPayload = (await jsonResponse.json()) as
            | Word[]
            | { words?: Word[]; chapters?: BookMapChapter[] }
          const savedWords = Array.isArray(jsonPayload) ? jsonPayload : jsonPayload?.words
          if (!Array.isArray(savedWords) || !savedWords[0]?.p || cancelled) return
          setWords(savedWords)
          setMapChapters(extractMapChapters(jsonPayload, savedWords.length))
          setSelectedStudyChapterId(null)
        } catch {
        } finally {
          if (!cancelled) setIsLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [bookId])

  useEffect(() => {
    if (restoredBookRef.current === bookKey) return
    restoredBookRef.current = bookKey
    try {
      const savedProgress = Number(localStorage.getItem(progressKey))
      storageHydratedRef.current = true
      const savedSettings = JSON.parse(localStorage.getItem(settingsKey) || '{}') as {
        theme?: string
        fontSize?: number
        font?: string
        speed?: number
        pdfZoom?: number
      }
      const savedListeningValue = localStorage.getItem(listenedSecondsKey)
      if (savedListeningValue !== null) {
        const savedListening = Number(savedListeningValue)
        if (Number.isFinite(savedListening) && savedListening >= 0) {
          listenedSecondsRef.current = Math.max(savedListening, listenedSecondsRef.current)
          listenedSecondsMeasuredRef.current = true
        }
      }
      if (savedSettings.theme === 'sepia' || savedSettings.theme === 'light' || savedSettings.theme === 'night') {
        setThemeState(savedSettings.theme)
      }
      if (typeof savedSettings.fontSize === 'number') setFontSize(Math.min(30, Math.max(16, savedSettings.fontSize)))
      if (typeof savedSettings.font === 'string') setFont(savedSettings.font)
      if (typeof savedSettings.speed === 'number') setSpeed(savedSettings.speed)
      if (typeof savedSettings.pdfZoom === 'number') setPdfZoom(savedSettings.pdfZoom)
      if (savedProgress > 0 && savedProgress < duration) setResumePrompt(savedProgress)
    } catch {}
  }, [bookKey, duration, listenedSecondsKey, progressKey, settingsKey])

  useEffect(() => {
    if (!storageHydratedRef.current) return
    try {
      localStorage.setItem(progressKey, String(time))
    } catch {}
  }, [progressKey, time])

  useEffect(() => {
    if (!storageHydratedRef.current) return
    try {
      localStorage.setItem(settingsKey, JSON.stringify({ theme, fontSize, font, speed, pdfZoom }))
    } catch {}
  }, [font, fontSize, pdfZoom, settingsKey, speed, theme])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !audioUrl) {
      setAudioReady(false)
      return
    }

    audio.playbackRate = speed
    setPlaying(false)
    audio.load()
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA && Number.isFinite(audio.duration) && audio.duration > 0) {
      setAudioReady(true)
    }
  }, [audioUrl, speed])

  useEffect(() => {
    const audio = audioRef.current
    const mediaDuration = audio?.duration ?? 0
    if (
      !audio ||
      !audioReady ||
      restoreTime === null ||
      !Number.isFinite(restoreTime) ||
      !Number.isFinite(mediaDuration) ||
      mediaDuration <= 0
    )
      return

    const nextTime = Math.min(Math.max(0, restoreTime), Math.max(0, mediaDuration - 0.05))
    if (!Number.isFinite(nextTime)) return
    audio.currentTime = nextTime
    syncReaderToTime(nextTime)
  }, [audioReady, restoreTime, syncReaderToTime])

  function setTheme(nextTheme: 'sepia' | 'light' | 'night') {
    setThemeState(nextTheme)
  }

  const saveProgress = useCallback(
    (nextTime: number) => {
      const safeTime = Math.max(0, audioDuration ? Math.min(nextTime, audioDuration) : nextTime)
      timeRef.current = safeTime
      lastUiTimeRef.current = safeTime
      lastTimeUiUpdateRef.current = performance.now()
      setTime(safeTime)
      try {
        localStorage.setItem(progressKey, String(safeTime))
        localStorage.setItem(listenedSecondsKey, String(listenedSecondsRef.current))
      } catch {}
      if (listenedSecondsMeasuredRef.current) {
        try {
          localStorage.setItem(listenedSecondsKey, String(listenedSecondsRef.current))
        } catch {}
      }
      const body = {
        ...(bookId ? { bookId } : { bookName: title }),
        currentTime: safeTime,
        ...(listenedSecondsMeasuredRef.current ? { listenedSeconds: listenedSecondsRef.current } : {}),
      }
      void fetch('/api/progress', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).catch(() => {})
    },
    [audioDuration, bookId, listenedSecondsKey, progressKey, title]
  )

  function handleGoHome() {
    const audio = audioRef.current
    if (audio && !audio.paused) {
      audio.pause()
    }
    const currentTime = audio?.currentTime ?? timeRef.current
    saveProgress(currentTime)
    router.push('/')
  }

  function recordListeningTime(audio: HTMLAudioElement, force = false) {
    const now = performance.now()
    const sample = playbackSampleRef.current
    if (sample) {
      const elapsed = (now - sample.wallTime) / 1000
      const mediaDelta = audio.currentTime - sample.position
      const elapsedFromPosition = mediaDelta / Math.max(audio.playbackRate, 0.25)
      if (elapsed > 0 && elapsed <= 15 && elapsedFromPosition > 0) {
        const confirmedSeconds = Math.min(elapsed, elapsedFromPosition)
        listenedSecondsRef.current += confirmedSeconds
        listenedSecondsMeasuredRef.current = true
      }
    }
    playbackSampleRef.current = !audio.paused || force ? { position: audio.currentTime, wallTime: now } : null
  }

  function persistAudioDuration(seconds: number) {
    if (!bookId || !Number.isFinite(seconds) || seconds <= 0) return
    const key = `${bookId}:${seconds}`
    if (durationSavedRef.current === key) return
    durationSavedRef.current = key
    void fetch('/api/books', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookId, durationSeconds: seconds }),
    }).catch(() => {
      durationSavedRef.current = null
    })
  }

  function seek(index: number, options?: { preservePause?: boolean; forcePlay?: boolean }) {
    if (!options?.preservePause) {
      mobileManualSideRef.current = null
      setMobileManualSide(null)
      setMobileAutoPausedOnImage(false)
    }
    const next = words[index]?.i ?? 0
    const wasPlaying = playing && !(audioRef.current?.paused ?? true)
    playbackSampleRef.current = null
    timeRef.current = next
    lastUiTimeRef.current = next
    lastTimeUiUpdateRef.current = performance.now()
    if (audioRef.current) {
      audioRef.current.currentTime = next
      if (audioUrl && (options?.forcePlay || !options?.preservePause || wasPlaying)) {
        void audioRef.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
      } else {
        setTime(next)
      }
    } else {
      setTime(next)
    }
    saveProgress(next)
    activeRef.current = index
    setActive(index)
  }

  const navigate = useCallback(
    (nextPage: number) => {
      const next = Math.max(0, Math.min(totalSpreads - 1, nextPage))
      setMobileManualSide(null)
      setFlipDirection(next >= page ? 1 : -1)
      setPage(next)
      setFlip((value) => value + 1)
      if (pdfDoc && viewMode === 'sheet' && pdfPageRanges.length > 0) {
        const leftPageNum = next * 2 + 1
        const rightPageNum = next * 2 + 2
        const range =
          pdfPageRanges.find((r) => r.pageNumber === leftPageNum && r.startWordIndex >= 0) ??
          pdfPageRanges.find((r) => r.pageNumber === rightPageNum && r.startWordIndex >= 0)
        if (range && words[range.startWordIndex]) {
          seek(range.startWordIndex, { preservePause: true })
        }
        return
      }
      const index = next * wordsPerPage * 2
      if (words[index]) seek(index, { preservePause: true })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page, pdfDoc, pdfPageRanges, playing, totalSpreads, viewMode, words, wordsPerPage]
  )

  const navigateByViewport = useCallback(
    (direction: 1 | -1) => {
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768
      if (!isMobile) {
        setFlipDirection(direction)
        navigate(page + direction)
        return
      }

      const currentSinglePage = isMobileRightPage ? page * 2 + 2 : page * 2 + 1
      const targetSinglePage = Math.max(1, Math.min(totalPages, currentSinglePage + direction))
      if (targetSinglePage === currentSinglePage) return

      const targetSpread = Math.max(0, Math.min(totalSpreads - 1, Math.floor((targetSinglePage - 1) / 2)))
      setFlipDirection(direction)
      setPage(targetSpread)
      setFlip((value) => value + 1)
      setMobileManualSide(targetSinglePage % 2 === 0 ? 'right' : 'left')

      if (pdfDoc && viewMode === 'sheet' && pdfPageRanges.length > 0) {
        const range = pdfPageRanges.find(
          (r) => r.pageNumber === targetSinglePage && r.startWordIndex >= 0
        )
        if (range && words[range.startWordIndex]) {
          const shouldResumeFromImage = mobileAutoPausedOnImageRef.current
          setMobileAutoPausedOnImage(false)
          seek(range.startWordIndex, shouldResumeFromImage ? { forcePlay: true } : { preservePause: true })
        } else {
          // Image-only page on mobile: pause audio if currently playing and stay on the illustration
          if (playing && !(audioRef.current?.paused ?? true)) {
            audioRef.current?.pause()
            setPlaying(false)
            setMobileAutoPausedOnImage(true)
          }
        }
        return
      }
      const index = (targetSinglePage - 1) * wordsPerPage
      if (words[index]) {
        const shouldResumeFromImage = mobileAutoPausedOnImageRef.current
        setMobileAutoPausedOnImage(false)
        seek(index, shouldResumeFromImage ? { forcePlay: true } : { preservePause: true })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isMobileRightPage, navigate, page, pdfDoc, pdfPageRanges, playing, totalPages, totalSpreads, viewMode, words, wordsPerPage]
  )

  const handleSelectPageFromIndex = useCallback(
    (pageNumber: number, wordIndex?: number) => {
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768

      if (typeof wordIndex === 'number' && Number.isFinite(wordIndex) && words.length > 0) {
        const targetWordIndex = Math.max(0, Math.min(words.length - 1, Math.floor(wordIndex)))
        let resolvedPage = pageNumber

        if (pdfDoc && viewMode === 'sheet' && pdfPageRanges.length > 0) {
          const matchedRange = pdfPageRanges.find(
            (r) =>
              r.startWordIndex >= 0 &&
              targetWordIndex >= r.startWordIndex &&
              targetWordIndex <= r.endWordIndex
          )
          if (matchedRange) {
            resolvedPage = matchedRange.pageNumber
          }
        } else if (wordsPerPage > 0) {
          resolvedPage = Math.floor(targetWordIndex / wordsPerPage) + 1
        }

        const targetSpread = Math.max(
          0,
          Math.min(totalSpreads - 1, Math.floor((resolvedPage - 1) / 2))
        )
        setFlipDirection(targetSpread >= page ? 1 : -1)
        pageRef.current = targetSpread
        setPage(targetSpread)
        setFlip((value) => value + 1)

        if (isMobile) {
          const side: 'left' | 'right' = resolvedPage % 2 === 0 ? 'right' : 'left'
          mobileManualSideRef.current = side
          setMobileManualSide(side)
        } else {
          mobileManualSideRef.current = null
          setMobileManualSide(null)
        }

        seek(targetWordIndex, { preservePause: true })
        if (isMobile) {
          setIndexOpen(false)
        }
        return
      }

      const targetSpread = Math.max(0, Math.min(totalSpreads - 1, Math.floor((pageNumber - 1) / 2)))
      if (isMobile) {
        setFlipDirection(targetSpread >= page ? 1 : -1)
        setPage(targetSpread)
        setFlip((value) => value + 1)
        setMobileManualSide(pageNumber % 2 === 0 ? 'right' : 'left')
        if (pdfDoc && viewMode === 'sheet' && pdfPageRanges.length > 0) {
          const range = pdfPageRanges.find(
            (r) => r.pageNumber === pageNumber && r.startWordIndex >= 0
          )
          if (range && words[range.startWordIndex]) {
            seek(range.startWordIndex, { preservePause: true })
          }
        }
      } else {
        navigate(targetSpread)
      }
      if (isMobile) {
        setIndexOpen(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate, page, pdfDoc, pdfPageRanges, totalSpreads, viewMode, words, wordsPerPage]
  )

  // Carregar marcadores salvos do livro
  useEffect(() => {
    let cancelled = false
    async function loadBookmarks() {
      if (!bookId && !title) return
      try {
        const params = new URLSearchParams()
        if (bookId) params.set('bookId', bookId)
        if (title) params.set('bookName', title)
        const res = await fetch(`/api/bookmarks?${params.toString()}`)
        if (!res.ok) return
        const data = (await res.json()) as BookmarkItem[]
        if (!cancelled && Array.isArray(data)) {
          setBookmarks(data)
        }
      } catch {
        // Silencioso em caso de rede instável
      }
    }
    void loadBookmarks()
    return () => {
      cancelled = true
    }
  }, [bookId, title])

  const handleSaveBookmark = useCallback(async () => {
    if (isSavingBookmark) return
    setIsSavingBookmark(true)
    try {
      const currentPage = page * 2 + 1
      const { chapter, section } = findActiveChapterAndSection(outlineItems, currentPage)
      const { selectedText, textPrefix, textSuffix } = extractTextAnchor(words, active)

      const res = await fetch('/api/bookmarks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bookId: bookId ?? null,
          bookName: title,
          chapter,
          section,
          pageNumber: currentPage,
          wordIndex: active,
          selectedText: selectedText || `Página ${currentPage}`,
          textPrefix,
          textSuffix,
          audioTimeSeconds: audioUrl ? timeRef.current : null,
        }),
      })

      if (res.ok) {
        const created = (await res.json()) as BookmarkItem
        setBookmarks((prev) => [created, ...prev])
        setBookmarked(true)
        setBookmarkFeedback(chapter ? `Salvo em ${chapter}` : `Salvo · pág. ${currentPage}`)
        setTimeout(() => {
          setBookmarkFeedback(null)
          setBookmarked(false)
        }, 2500)
      }
    } finally {
      setIsSavingBookmark(false)
    }
  }, [active, audioUrl, bookId, isSavingBookmark, outlineItems, page, title, words])

  const handleSelectBookmark = useCallback(
    (bookmark: BookmarkItem) => {
      const targetWordIndex = resolveBookmarkWordIndex(words, bookmark)
      const targetAudioTime =
        bookmark.audioTimeSeconds != null ? bookmark.audioTimeSeconds : (words[targetWordIndex]?.i ?? 0)

      if (audioRef.current && audioUrl) {
        audioRef.current.currentTime = targetAudioTime
      }
      timeRef.current = targetAudioTime
      lastUiTimeRef.current = targetAudioTime
      lastTimeUiUpdateRef.current = performance.now()
      setTime(targetAudioTime)
      activeRef.current = targetWordIndex
      setActive(targetWordIndex)

      // Recalcula a página/spread atual com base na âncora ou fallback
      let targetPage = bookmark.pageNumber ?? 1
      if (pdfDoc && viewMode === 'sheet' && pdfPageRanges.length > 0) {
        const foundRange = pdfPageRanges.find(
          (r) => targetWordIndex >= r.startWordIndex && targetWordIndex <= r.endWordIndex
        )
        if (foundRange) targetPage = foundRange.pageNumber
      } else if (wordsPerPage > 0) {
        targetPage = Math.floor(targetWordIndex / wordsPerPage) + 1
      }

      const targetSpread = Math.max(0, Math.min(totalSpreads - 1, Math.floor((targetPage - 1) / 2)))
      setFlip(targetSpread > page ? 1 : -1)
      pageRef.current = targetSpread
      setPage(targetSpread)

      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        const targetSide: 'left' | 'right' = targetPage % 2 === 0 ? 'right' : 'left'
        mobileManualSideRef.current = targetSide
        setMobileManualSide(targetSide)
        setIndexOpen(false)
      }
    },
    [audioUrl, page, pdfDoc, pdfPageRanges, totalSpreads, viewMode, words, wordsPerPage]
  )

  const handleDeleteBookmark = useCallback(async (id: string) => {
    setIsDeletingBookmarkId(id)
    try {
      const res = await fetch(`/api/bookmarks?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        setBookmarks((prev) => prev.filter((b) => b.id !== id))
      }
    } finally {
      setIsDeletingBookmarkId(null)
    }
  }, [])

  const handleUpdateBookmark = useCallback(async (payload: UpdateBookmarkPayload) => {
    const res = await fetch('/api/bookmarks', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (res.ok) {
      const updated = (await res.json()) as BookmarkItem
      setBookmarks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
      setSelectedBookmarkForModal((prev) => (prev?.id === updated.id ? updated : prev))
    }
  }, [])

  const handleCreateRangeHighlight = useCallback(
    async (startIdx: number, endIdx: number, categoryId: BookmarkCategoryId) => {
      const minIdx = Math.min(startIdx, endIdx)
      const maxIdx = Math.max(startIdx, endIdx)
      const cat = getCategoryConfig(categoryId)
      let currentPage = page * 2 + 1
      if (pdfDoc && viewMode === 'sheet' && pdfPageRanges.length > 0) {
        const foundRange = pdfPageRanges.find(
          (r) => minIdx >= r.startWordIndex && minIdx <= r.endWordIndex
        )
        if (foundRange) {
          currentPage = foundRange.pageNumber
        }
      } else if (wordsPerPage > 0) {
        currentPage = Math.floor(minIdx / wordsPerPage) + 1
      }
      const { chapter, section } = findActiveChapterAndSection(outlineItems, currentPage)
      const { selectedText, textPrefix, textSuffix } = extractRangeAnchor(words, minIdx, maxIdx)

      if (!selectedText) return

      const autoTitle =
        selectedText.length > 42 ? `${selectedText.slice(0, 42).trim()}...` : selectedText

      const res = await fetch('/api/bookmarks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bookId: bookId ?? null,
          bookName: title,
          chapter,
          section,
          pageNumber: currentPage,
          wordIndex: minIdx,
          endWordIndex: maxIdx,
          title: autoTitle,
          category: cat.id,
          color: cat.color,
          selectedText,
          textPrefix,
          textSuffix,
          audioTimeSeconds: audioUrl ? timeRef.current : null,
        }),
      })

      if (res.ok) {
        const created = (await res.json()) as BookmarkItem
        setBookmarks((prev) => [created, ...prev])
        setBookmarkFeedback(`${cat.label} salvo`)
        setTimeout(() => setBookmarkFeedback(null), 2200)
      }
    },
    [audioUrl, bookId, outlineItems, page, pdfDoc, pdfPageRanges, title, viewMode, words, wordsPerPage]
  )

  const isDraggingHighlight = dragRange !== null

  useEffect(() => {
    if (!isDraggingHighlight || !activePen) return

    const handlePointerMove = (e: PointerEvent) => {
      const target = document.elementFromPoint(e.clientX, e.clientY)
      const wordEl = target?.closest<HTMLElement>('[data-word-index]')
      if (!wordEl) return
      const rawIdx = wordEl.dataset.wordIndex
      if (rawIdx == null) return
      const wordIdx = Number(rawIdx)
      if (!Number.isFinite(wordIdx)) return
      setDragRange((prev) => {
        if (!prev || prev.end === wordIdx) return prev
        return { ...prev, end: wordIdx }
      })
    }

    const handlePointerUp = () => {
      const current = dragRangeRef.current
      setDragRange(null)
      if (current) {
        void handleCreateRangeHighlight(current.start, current.end, activePen)
      }
    }

    const handlePointerCancel = () => {
      setDragRange(null)
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerCancel)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerCancel)
    }
  }, [activePen, handleCreateRangeHighlight, isDraggingHighlight])

  const highlightRanges = useMemo<PageHighlightRange[]>(() => {
    return bookmarks.map((bm) => {
      const { start, end } = resolveBookmarkRange(words, bm)
      const color = bm.color || getCategoryConfig(bm.category).color
      return { start, end, color }
    })
  }, [bookmarks, words])

  // Auto-scroll active word into view in text mode while playing (especially helpful on mobile)
  useEffect(() => {
    if (isSheetMode || !playing) return
    const el = document.querySelector<HTMLElement>('[data-active-word="true"]')
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [active, isSheetMode, playing])

  const activePenColor = activePen ? getCategoryConfig(activePen).color : null

  const { selection: textSelection, clearSelection: clearTextSelection } = useTextSelection({
    containerRef: readingAreaRef,
    disabled: Boolean(activePen),
    minLength: 4,
  })

  const {
    isExplaining,
    tutorData,
    tutorRawText,
    tutorError,
    explain: explainSelection,
    reset: resetTutorExplain,
  } = useTutorExplain()

  const handleCloseTextSelection = useCallback(() => {
    resetTutorExplain()
    clearTextSelection()
  }, [clearTextSelection, resetTutorExplain])

  useEffect(() => {
    resetTutorExplain()
  }, [textSelection?.text, resetTutorExplain])

  useEffect(() => {
    handleCloseTextSelection()
  }, [page, viewMode, handleCloseTextSelection])

  const buildSelectionContext = useCallback(
    (selectedText: string) => {
      const MAX_CONTEXT_CHARS = 600
      const trimmedSelection = selectedText.trim()
      const wordCount = trimmedSelection ? trimmedSelection.split(/\s+/).length : 0
      const windowRadius = wordCount <= 3 ? 18 : trimmedSelection.length > 180 ? 15 : 30

      let surroundingContext = ''
      if (words.length > 0) {
        const rawStart = textSelection?.wordRange?.start ?? active
        const rawEnd = textSelection?.wordRange?.end ?? active
        const startIdx = Math.max(0, Math.min(rawStart, rawEnd))
        const endIdx = Math.min(words.length - 1, Math.max(rawStart, rawEnd))
        const windowStart = Math.max(0, startIdx - windowRadius)
        const windowEnd = Math.min(words.length - 1, endIdx + windowRadius)

        const joinWords = (slice: Word[]) =>
          slice
            .map((w) => w.p.replace(/\s+/g, ' ').trim())
            .filter(Boolean)
            .join(' ')

        const beforeText = joinWords(words.slice(windowStart, Math.max(windowStart, startIdx)))
        const coreText = joinWords(words.slice(startIdx, endIdx + 1))
        const afterText = joinWords(words.slice(endIdx + 1, windowEnd + 1))

        let trimmedBefore = beforeText
        if (windowStart > 0 && trimmedBefore) {
          const firstBoundary = trimmedBefore.search(/[.!?]\s+/)
          if (firstBoundary !== -1) {
            trimmedBefore = trimmedBefore.slice(firstBoundary + 1).trimStart()
          } else if (/[.!?]$/.test(trimmedBefore)) {
            trimmedBefore = ''
          }
        }

        let trimmedAfter = afterText
        if (windowEnd < words.length - 1 && trimmedAfter) {
          const lastBoundaryMatch = trimmedAfter.match(/^([\s\S]*[.!?])(?:\s+|$)/)
          if (lastBoundaryMatch) {
            trimmedAfter = lastBoundaryMatch[1].trimEnd()
          } else if (/[.!?]$/.test(coreText)) {
            trimmedAfter = ''
          }
        }

        surroundingContext = [trimmedBefore, coreText, trimmedAfter].filter(Boolean).join(' ')

        if (surroundingContext.length > MAX_CONTEXT_CHARS) {
          if (coreText.length >= MAX_CONTEXT_CHARS) {
            surroundingContext = coreText.slice(0, MAX_CONTEXT_CHARS)
          } else {
            const remaining = MAX_CONTEXT_CHARS - coreText.length - 2
            const halfBudget = Math.max(0, Math.floor(remaining / 2))
            const beforeBudget = Math.min(
              trimmedBefore.length,
              halfBudget + Math.max(0, halfBudget - trimmedAfter.length)
            )
            const afterBudget = Math.min(trimmedAfter.length, remaining - beforeBudget)

            let cappedBefore =
              beforeBudget > 0 ? trimmedBefore.slice(trimmedBefore.length - beforeBudget).trimStart() : ''
            if (cappedBefore.length < trimmedBefore.length && cappedBefore) {
              const firstSpace = cappedBefore.indexOf(' ')
              if (firstSpace !== -1) cappedBefore = cappedBefore.slice(firstSpace + 1)
            }

            let cappedAfter = afterBudget > 0 ? trimmedAfter.slice(0, afterBudget).trimEnd() : ''
            if (cappedAfter.length < trimmedAfter.length && cappedAfter) {
              const lastSpace = cappedAfter.lastIndexOf(' ')
              if (lastSpace !== -1) cappedAfter = cappedAfter.slice(0, lastSpace)
            }

            surroundingContext = [cappedBefore, coreText, cappedAfter]
              .filter(Boolean)
              .join(' ')
              .slice(0, MAX_CONTEXT_CHARS)
          }
        }
      }

      const currentPageNum = page * 2 + 1
      const { chapter, section } = findActiveChapterAndSection(outlineItems, currentPageNum)
      return {
        surroundingContext: surroundingContext || null,
        bookTitle: title || null,
        chapter: section || chapter || null,
      }
    },
    [active, outlineItems, page, textSelection?.wordRange, title, words]
  )

  const handleExplainSelection = useCallback(
    (selectedText: string, skipCache = false) => {
      const ctx = buildSelectionContext(selectedText)
      void explainSelection(
        {
          selectedText,
          surroundingContext: ctx.surroundingContext,
          bookTitle: ctx.bookTitle,
          chapter: ctx.chapter,
        },
        { skipCache }
      )
    },
    [buildSelectionContext, explainSelection]
  )

  const {
    status: studyQuizStatus,
    isGenerating: isGeneratingQuiz,
    questionCount: studyQuestionCount,
    setQuestionCount: setStudyQuestionCount,
    quiz: studyQuiz,
    currentIndex: studyQuizIndex,
    answers: studyQuizAnswers,
    score: studyQuizScore,
    error: studyQuizError,
    generateQuiz: generateStudyQuiz,
    selectAnswer: selectStudyQuizAnswer,
    nextQuestion: nextStudyQuizQuestion,
    resetQuiz: resetStudyQuiz,
  } = useStudyQuiz()

  // Anti-spoiler boundary: never include words beyond what the user has read/viewed
  const readUpToIndex = useMemo(() => {
    if (words.length === 0) return 0
    const currentPageNum = page * 2 + 1
    let pageEndIdx = Math.min(words.length - 1, (page + 1) * wordsPerPage * 2 - 1)
    if (pdfDoc && viewMode === 'sheet' && pdfPageRanges.length > 0) {
      const leftRange = pdfPageRanges.find(
        (r) => r.pageNumber === currentPageNum && r.endWordIndex >= 0
      )
      const rightRange = pdfPageRanges.find(
        (r) => r.pageNumber === currentPageNum + 1 && r.endWordIndex >= 0
      )
      const visibleEnd = rightRange?.endWordIndex ?? leftRange?.endWordIndex
      if (typeof visibleEnd === 'number' && visibleEnd >= 0) {
        pageEndIdx = Math.min(words.length - 1, visibleEnd)
      }
    }

    return Math.min(
      words.length - 1,
      active > 25 ? active : Math.max(active, pageEndIdx)
    )
  }, [active, page, pdfDoc, pdfPageRanges, viewMode, words.length, wordsPerPage])

  // Only expose chapters that the user has already reached (zero spoilers)
  const availableStudyChapters = useMemo(() => {
    if (mapChapters.length === 0 || words.length === 0) return []
    return mapChapters
      .filter((ch) => ch.wordIndex <= readUpToIndex)
      .map((ch) => ({ id: ch.id, title: ch.title }))
  }, [mapChapters, readUpToIndex, words.length])

  useEffect(() => {
    if (
      selectedStudyChapterId &&
      !availableStudyChapters.some((ch) => ch.id === selectedStudyChapterId)
    ) {
      setSelectedStudyChapterId(null)
    }
  }, [availableStudyChapters, selectedStudyChapterId])

  const buildReadExcerptForQuiz = useCallback(
    (targetChapterId?: string | null) => {
      if (words.length === 0) {
        return { readExcerpt: '', bookTitle: title || null, chapter: null, highlights: [] as string[] }
      }

      const currentPageNum = page * 2 + 1
      const { chapter, section } = findActiveChapterAndSection(outlineItems, currentPageNum)

      const targetChapter = targetChapterId
        ? mapChapters.find((ch) => ch.id === targetChapterId && ch.wordIndex <= readUpToIndex) ?? null
        : null

      const currentRealChapter =
        !targetChapter && mapChapters.length > 0
          ? mapChapters.find(
              (ch) =>
                active >= ch.wordIndex &&
                active <= ch.endWordIndex &&
                ch.wordIndex <= readUpToIndex
            ) ?? null
          : null

      let sliceStart: number
      let sliceEnd: number
      let chapterLabel: string | null

      if (targetChapter) {
        sliceStart = Math.max(0, targetChapter.wordIndex)
        sliceEnd = Math.max(sliceStart, Math.min(targetChapter.endWordIndex, readUpToIndex))
        chapterLabel = targetChapter.title
      } else if (currentRealChapter) {
        sliceStart = Math.max(0, currentRealChapter.wordIndex)
        sliceEnd = Math.max(sliceStart, Math.min(currentRealChapter.endWordIndex, readUpToIndex))
        chapterLabel = currentRealChapter.title
      } else {
        sliceStart = Math.max(0, readUpToIndex - 420)
        sliceEnd = readUpToIndex
        chapterLabel = section || chapter || null
      }

      let excerpt = words
        .slice(sliceStart, sliceEnd + 1)
        .map((w) => w.p.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join(' ')

      // Trim leading broken sentence fragment cleanly only when slicing mid-text
      if (!targetChapter && !currentRealChapter && sliceStart > 0) {
        const firstSentenceBreak = excerpt.search(/[.!?]\s+/)
        if (firstSentenceBreak !== -1 && firstSentenceBreak < excerpt.length * 0.35) {
          excerpt = excerpt.slice(firstSentenceBreak + 1).trim()
        }
      }

      if (excerpt.length > 2400) {
        if (targetChapter) {
          excerpt = excerpt.slice(0, 2400).trim()
          const lastSentenceBreak = Math.max(
            excerpt.lastIndexOf('. '),
            excerpt.lastIndexOf('! '),
            excerpt.lastIndexOf('? ')
          )
          if (lastSentenceBreak > 1600) {
            excerpt = excerpt.slice(0, lastSentenceBreak + 1).trim()
          }
        } else {
          excerpt = excerpt.slice(excerpt.length - 2400).trim()
          const cleanStart = excerpt.search(/[.!?]\s+/)
          if (cleanStart !== -1 && cleanStart < 400) {
            excerpt = excerpt.slice(cleanStart + 1).trim()
          }
        }
      }

      const recentHighlights = bookmarks
        .filter(
          (bm) =>
            bm.wordIndex >= sliceStart &&
            bm.wordIndex <= sliceEnd &&
            bm.selectedText?.trim()
        )
        .slice(0, 3)
        .map((bm) => bm.selectedText.trim().slice(0, 140))

      return {
        readExcerpt: excerpt,
        bookTitle: title || null,
        chapter: chapterLabel,
        highlights: recentHighlights,
      }
    },
    [active, bookmarks, mapChapters, outlineItems, page, readUpToIndex, title, words]
  )

  const handleGenerateStudyQuestions = useCallback(
    (skipCache = false, chapterIdOverride?: string | null) => {
      const effectiveChapterId =
        chapterIdOverride !== undefined ? chapterIdOverride : selectedStudyChapterId
      const payload = buildReadExcerptForQuiz(effectiveChapterId)
      void generateStudyQuiz(
        {
          readExcerpt: payload.readExcerpt,
          bookTitle: payload.bookTitle,
          chapter: payload.chapter,
          highlights: payload.highlights,
          questionCount: studyQuestionCount,
        },
        { skipCache }
      )
    },
    [buildReadExcerptForQuiz, generateStudyQuiz, selectedStudyChapterId, studyQuestionCount]
  )

  const getRecentSummaryExcerpt = useCallback(() => {
    const MAX_SUMMARY_CHARS = 4200
    if (words.length === 0) {
      return {
        excerpt: '',
        scopeTitle: activeChapterTitle || 'Minha leitura recente',
        estimatedReadMinutes: 1,
      }
    }

    const currentPageNum = page * 2 + 1
    const { chapter, section } = findActiveChapterAndSection(outlineItems, currentPageNum)
    const currentRealChapter =
      mapChapters.length > 0
        ? mapChapters.find(
            (ch) =>
              active >= ch.wordIndex &&
              active <= ch.endWordIndex &&
              ch.wordIndex <= readUpToIndex
          ) ?? null
        : null

    let sliceStart: number
    let sliceEnd: number
    let scopeTitle: string

    if (currentRealChapter) {
      sliceStart = Math.max(0, currentRealChapter.wordIndex)
      sliceEnd = Math.max(sliceStart, Math.min(currentRealChapter.endWordIndex, readUpToIndex))
      scopeTitle = currentRealChapter.title
    } else {
      sliceStart = Math.max(0, readUpToIndex - 700)
      sliceEnd = readUpToIndex
      scopeTitle = section || chapter || activeChapterTitle || 'Minha leitura recente'
    }

    const wordSlice = words.slice(sliceStart, sliceEnd + 1)
    let excerpt = wordSlice
      .map((w) => w.p.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' ')

    if (!currentRealChapter && sliceStart > 0) {
      const firstSentenceBreak = excerpt.search(/[.!?]\s+/)
      if (firstSentenceBreak !== -1 && firstSentenceBreak < excerpt.length * 0.35) {
        excerpt = excerpt.slice(firstSentenceBreak + 1).trim()
      }
    }

    if (excerpt.length > MAX_SUMMARY_CHARS) {
      excerpt = excerpt.slice(excerpt.length - MAX_SUMMARY_CHARS).trim()
      const cleanStart = excerpt.search(/[.!?]\s+/)
      if (cleanStart !== -1 && cleanStart < 450) {
        excerpt = excerpt.slice(cleanStart + 1).trim()
      }
    }

    const estimatedReadMinutes = Math.max(1, Math.round(wordSlice.length / 200))
    return { excerpt, scopeTitle, estimatedReadMinutes }
  }, [active, activeChapterTitle, mapChapters, outlineItems, page, readUpToIndex, words])

  const getChapterSummaryExcerpt = useCallback(
    (chapterId: string) => {
      const MAX_SUMMARY_CHARS = 4500
      if (words.length === 0) return null
      const targetChapter =
        mapChapters.find((ch) => ch.id === chapterId && ch.wordIndex <= readUpToIndex) ?? null
      if (!targetChapter) return null

      const sliceStart = Math.max(0, targetChapter.wordIndex)
      const sliceEnd = Math.max(sliceStart, Math.min(targetChapter.endWordIndex, readUpToIndex))
      const wordSlice = words.slice(sliceStart, sliceEnd + 1)

      let excerpt = wordSlice
        .map((w) => w.p.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join(' ')

      if (excerpt.length > MAX_SUMMARY_CHARS) {
        excerpt = excerpt.slice(0, MAX_SUMMARY_CHARS).trim()
        const lastSentenceBreak = Math.max(
          excerpt.lastIndexOf('. '),
          excerpt.lastIndexOf('! '),
          excerpt.lastIndexOf('? ')
        )
        if (lastSentenceBreak > 2800) {
          excerpt = excerpt.slice(0, lastSentenceBreak + 1).trim()
        }
      }

      const estimatedReadMinutes = Math.max(1, Math.round(wordSlice.length / 200))
      return {
        excerpt,
        scopeTitle: targetChapter.title,
        estimatedReadMinutes,
      }
    },
    [mapChapters, readUpToIndex, words]
  )

  const {
    status: studySummaryStatus,
    summary: studySummary,
    error: studySummaryError,
    selectedChapterId: studySummaryChapterId,
    setSelectedChapterId: setStudySummaryChapterId,
    generateRecentSummary: generateStudyRecentSummary,
    generateChapterSummary: generateStudyChapterSummary,
    reset: resetStudySummary,
  } = useStudySummary({
    bookId: bookId || bookKey,
    bookTitle: title,
    getRecentExcerpt: getRecentSummaryExcerpt,
    getChapterExcerpt: getChapterSummaryExcerpt,
  })

  useEffect(() => {
    if (
      studySummaryChapterId &&
      !availableStudyChapters.some((ch) => ch.id === studySummaryChapterId)
    ) {
      setStudySummaryChapterId(null)
    }
  }, [availableStudyChapters, setStudySummaryChapterId, studySummaryChapterId])

  const getChaptersFlashcardsExcerpt = useCallback(
    (chapterIds: string[]) => {
      const MAX_FLASHCARDS_CHARS = 4500
      if (words.length === 0 || chapterIds.length === 0) return null

      const selected = mapChapters.filter(
        (ch) => chapterIds.includes(ch.id) && ch.wordIndex <= readUpToIndex
      )
      if (selected.length === 0) return null

      const perChapterBudget = Math.max(
        600,
        Math.floor(MAX_FLASHCARDS_CHARS / selected.length)
      )
      const chunks: string[] = []
      for (const ch of selected) {
        const sliceStart = Math.max(0, ch.wordIndex)
        const sliceEnd = Math.max(sliceStart, Math.min(ch.endWordIndex, readUpToIndex))
        const text = words
          .slice(sliceStart, sliceEnd + 1)
          .map((w) => w.p.replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join(' ')
        if (text) {
          chunks.push(`[${ch.title}] ${text.slice(0, perChapterBudget)}`)
        }
      }

      const excerpt = chunks.join('\n\n').slice(0, MAX_FLASHCARDS_CHARS).trim()
      if (!excerpt) return null

      const scopeTitle =
        selected.length === 1
          ? selected[0].title
          : selected.length === 2
            ? `${selected[0].title} e ${selected[1].title}`
            : `${selected[0].title} + ${selected.length - 1} capítulos`

      return { excerpt, scopeTitle }
    },
    [mapChapters, readUpToIndex, words]
  )

  const {
    status: studyFlashcardsStatus,
    deck: studyFlashcardsDeck,
    hasSavedDeck: studyFlashcardsHasSavedDeck,
    error: studyFlashcardsError,
    selectedChapterIds: studyFlashcardsChapterIds,
    toggleChapterId: toggleStudyFlashcardsChapter,
    setSelectedChapterIds: setStudyFlashcardsChapterIds,
    currentCard: studyFlashcardsCurrentCard,
    currentCardNumber: studyFlashcardsCurrentNumber,
    totalCards: studyFlashcardsTotalCards,
    isCompleted: studyFlashcardsIsCompleted,
    generateRecentFlashcards: generateStudyRecentFlashcards,
    generateChaptersFlashcards: generateStudyChaptersFlashcards,
    reviewSavedDeck: reviewSavedStudyFlashcards,
    markCardReviewAgain: markStudyFlashcardReviewAgain,
    markCardKnown: markStudyFlashcardKnown,
    restartReview: restartStudyFlashcardsReview,
  } = useStudyFlashcards({
    bookId: bookId || bookKey,
    bookTitle: title,
    getRecentExcerpt: getRecentSummaryExcerpt,
    getChaptersExcerpt: getChaptersFlashcardsExcerpt,
  })

  useEffect(() => {
    setStudyFlashcardsChapterIds((prev) =>
      prev.filter((id) => availableStudyChapters.some((ch) => ch.id === id))
    )
  }, [availableStudyChapters, setStudyFlashcardsChapterIds])

  const recentReadingContext = useMemo(() => {
    const currentPageNum = page * 2 + 1
    const listenedSecs = listenedSecondsRef.current > 0 ? listenedSecondsRef.current : time
    const minutesRead =
      listenedSecs >= 30
        ? Math.max(1, Math.round(listenedSecs / 60))
        : readUpToIndex > 0
          ? Math.max(1, Math.round(readUpToIndex / 200))
          : null

    const parts = [
      activeChapterTitle || null,
      totalPages > 0 ? `Página ${currentPageNum}` : null,
      minutesRead !== null ? `${minutesRead} min lidos` : null,
    ].filter(Boolean)

    return parts.length > 0 ? parts.join(' · ') : 'Leitura atual em andamento'
  }, [activeChapterTitle, page, readUpToIndex, time, totalPages])

  const handleCloseStudyMode = useCallback(() => {
    setStudyModeOpen(false)
    if (studyQuizStatus === 'error') {
      resetStudyQuiz()
    }
    if (studySummaryStatus === 'error') {
      resetStudySummary()
    }
  }, [resetStudyQuiz, resetStudySummary, studyQuizStatus, studySummaryStatus])

  const handleApplySelectionHighlight = useCallback(
    (sel: TextSelectionState, categoryId: BookmarkCategoryId) => {
      if (!sel.wordRange) return
      void handleCreateRangeHighlight(sel.wordRange.start, sel.wordRange.end, categoryId)
    },
    [handleCreateRangeHighlight]
  )

  const handleSelectPen = useCallback(
    (categoryId: BookmarkCategoryId | null) => {
      setActivePen(categoryId)
      if (focusMode && categoryId !== null) {
        setHighlighterOpen(false)
        setFocusToolbarOpen(false)
      }
    },
    [focusMode]
  )

  const enterFocusMode = useCallback(() => {
    // Must run synchronously within the click gesture for the browser to allow fullscreen
    void enterFullscreen()
    setHighlighterOpen(false)
    setFocusToolbarOpen(false)
    setFocusPlayerOpen(false)
    setFocusControlsHovered(false)
    setFocusControlsDimmed(false)
    setFocusMode(true)
  }, [enterFullscreen])

  const exitFocusMode = useCallback(() => {
    void exitFullscreen()
    setFocusMode(false)
    setFocusToolbarOpen(false)
    setFocusPlayerOpen(false)
    setFocusControlsHovered(false)
    setFocusControlsDimmed(false)
    setHighlighterOpen(false)
  }, [exitFullscreen])

  // Keep Focus Mode in sync when the user leaves fullscreen via browser (Esc / F11)
  useEffect(() => {
    if (isFullscreen) {
      wasFullscreenRef.current = true
    } else if (wasFullscreenRef.current) {
      wasFullscreenRef.current = false
      if (focusMode) exitFocusMode()
    }
  }, [exitFocusMode, focusMode, isFullscreen])

  // Leave fullscreen if the reader unmounts (e.g. navigating back to the library)
  useEffect(() => {
    return () => {
      void exitFullscreen()
    }
  }, [exitFullscreen])

  // Dim Focus Mode floating handles after 3 seconds while audio is playing
  useEffect(() => {
    if (!focusMode || !playing || focusControlsHovered || focusToolbarOpen || highlighterOpen) {
      setFocusControlsDimmed(false)
      return
    }
    const timer = setTimeout(() => {
      setFocusControlsDimmed(true)
    }, 3000)
    return () => clearTimeout(timer)
  }, [focusControlsHovered, focusMode, focusToolbarOpen, highlighterOpen, playing])

  // Trigger 3D realistic turning leaf overlay whenever flip increments
  useEffect(() => {
    if (flip === 0) return
    setIsPageTurning(true)
    const timer = setTimeout(() => {
      setIsPageTurning(false)
    }, 580)
    return () => clearTimeout(timer)
  }, [flip])

  useEffect(() => {
    if (!focusMode) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (highlighterOpen) {
          setHighlighterOpen(false)
        } else if (focusToolbarOpen) {
          setFocusToolbarOpen(false)
        } else {
          exitFocusMode()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [exitFocusMode, focusMode, focusToolbarOpen, highlighterOpen])

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!focusMode || activePenColor) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      swipeStartRef.current = { x: e.clientX, y: e.clientY, active: true, lockedHorizontal: false }
      setSwipeOffset(0)
    },
    [activePenColor, focusMode]
  )

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const st = swipeStartRef.current
      if (!st || !st.active || !focusMode || activePenColor) return
      const dx = e.clientX - st.x
      const dy = e.clientY - st.y

      if (!st.lockedHorizontal) {
        if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
          st.active = false
          setSwipeOffset(0)
          return
        }
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          st.lockedHorizontal = true
        }
      }

      if (st.lockedHorizontal) {
        setSwipeOffset(Math.max(-140, Math.min(140, dx)))
      }
    },
    [activePenColor, focusMode]
  )

  const handleStagePointerEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const st = swipeStartRef.current
      swipeStartRef.current = null
      if (!st || !st.active || !focusMode || activePenColor) {
        setSwipeOffset(0)
        return
      }
      const dx = e.clientX - st.x
      const dy = e.clientY - st.y
      setSwipeOffset(0)

      if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        navigateByViewport(dx < 0 ? 1 : -1)
      }
    },
    [activePenColor, focusMode, navigateByViewport]
  )

  const audioControllerActions = useAudioPlayerController({
    audioRef,
    audioUrl,
    time,
    duration,
    audioDuration,
    speed,
    setSpeed,
    playing,
    setPlaying,
    setTime,
    saveProgress,
    syncReaderToTime,
    navigate,
    playerMode,
    setPlayerMode,
  })

  const audioPlayerState: AudioPlayerState = useMemo(
    () => ({
      time,
      duration,
      playing,
      speed,
      page,
      totalPages,
      totalSpreads,
      title,
      coverUrl,
      audioUrl,
      isAudioReady: audioReady,
    }),
    [audioReady, audioUrl, coverUrl, duration, page, playing, speed, time, title, totalPages, totalSpreads]
  )

  async function persistBook(audio: File, json: File) {
    const name = json.name.replace(/\.json$/i, '')
    setIsLoading(true)
    const formData = new FormData()
    formData.append('audio', audio)
    formData.append('json', json)
    formData.append('name', name)
    const response = await fetch('/api/books', { method: 'POST', body: formData })
    if (!response.ok) throw new Error('Book upload failed')
    const payload = await response.json()
    setAudioUrl(payload.book.audioUrl)
    setTitle(payload.book.name)
    setUploadOpen(false)
  }

  async function loadJson(file: File) {
    const parsed = JSON.parse(await file.text()) as
      | Word[]
      | { words?: Word[]; chapters?: BookMapChapter[] }
    const parsedWords = Array.isArray(parsed) ? parsed : parsed?.words
    if (Array.isArray(parsedWords) && parsedWords[0]?.p) {
      setWords(parsedWords)
      setMapChapters(extractMapChapters(parsed, parsedWords.length))
      setSelectedStudyChapterId(null)
      setTitle(file.name.replace(/\.json$/i, ''))
      pageRef.current = 0
      activeRef.current = 0
      timeRef.current = 0
      lastUiTimeRef.current = 0
      lastTimeUiUpdateRef.current = performance.now()
      setPage(0)
      setActive(0)
      setTime(0)
    }
  }

  function selectAudio(file: File) {
    pendingAudioRef.current = file
    if (pendingJsonRef.current) void persistBook(file, pendingJsonRef.current).catch(() => {})
  }

  async function selectJson(file: File) {
    pendingJsonRef.current = file
    await loadJson(file)
    if (pendingAudioRef.current) await persistBook(pendingAudioRef.current, file)
  }

  function loadDemo() {
    setWords(makeWords(demoText))
    setMapChapters([])
    setSelectedStudyChapterId(null)
    setTitle('Entendendo Algoritmos')
    pageRef.current = 0
    activeRef.current = 0
    timeRef.current = 0
    lastUiTimeRef.current = 0
    lastTimeUiUpdateRef.current = performance.now()
    setPage(0)
    setActive(0)
    setTime(0)
    setUploadOpen(false)
  }

  const textColors = theme === 'night' ? 'text-[#ece7dd]' : 'text-[#24211c]'
  const pageBg = theme === 'night' ? 'bg-[#141519]' : theme === 'light' ? 'bg-[#fcfaf5]' : 'bg-[#f3e6d0]'

  function handleAudioLoadedMetadata(event: React.SyntheticEvent<HTMLAudioElement>) {
    const audio = event.currentTarget
    const mediaDuration = audio.duration
    if (!Number.isFinite(mediaDuration) || mediaDuration <= 0) return
    setAudioDuration(mediaDuration)
    setAudioReady(true)
    audio.playbackRate = speed
    persistAudioDuration(mediaDuration)
    const saved = restoreTime ?? Number(localStorage.getItem(progressKey) || 0)
    if (Number.isFinite(saved) && saved > 0) {
      const nextTime = Math.min(saved, Math.max(0, mediaDuration - 0.05))
      audio.currentTime = nextTime
      syncReaderToTime(nextTime)
    }
  }

  function handleAudioTimeUpdate(event: React.SyntheticEvent<HTMLAudioElement>) {
    const audio = event.currentTarget
    const nextTime = audio.currentTime
    if (!Number.isFinite(nextTime)) return

    const isRafDriving =
      !audio.paused &&
      playingRef.current &&
      rafRef.current !== null &&
      (typeof document === 'undefined' || !document.hidden)
    if (!isRafDriving) {
      syncReaderToTime(nextTime)
    }
    if (audio.paused) return

    recordListeningTime(audio)
    const now = performance.now()
    if (now - lastProgressSaveRef.current >= 15_000) {
      lastProgressSaveRef.current = now
      saveProgress(nextTime)
    }
  }

  function handleAudioPause(event: React.SyntheticEvent<HTMLAudioElement>) {
    const audio = event.currentTarget
    recordListeningTime(audio)
    playbackSampleRef.current = null
    const pausedTime = audio.currentTime
    const index = findWord(words, pausedTime)
    if (index !== activeRef.current) {
      activeRef.current = index
      setActive(index)
    }
    saveProgress(pausedTime)
    setPlaying(false)
  }

  function handleAudioEnd(event: React.SyntheticEvent<HTMLAudioElement>) {
    const audio = event.currentTarget
    recordListeningTime(audio)
    playbackSampleRef.current = null
    const endTime = Number.isFinite(audio.duration) ? audio.duration : audio.currentTime
    const index = findWord(words, endTime)
    if (index !== activeRef.current) {
      activeRef.current = index
      setActive(index)
    }
    saveProgress(endTime)
    setPlaying(false)
  }

  function handleAudioPlay(event: React.SyntheticEvent<HTMLAudioElement>) {
    const audio = event.currentTarget
    playbackSampleRef.current = { position: audio.currentTime, wallTime: performance.now() }
    setPlaying(true)
  }

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-[#0a0c0f] text-[#f2efe9] antialiased selection:bg-[#e09f4c]/30 selection:text-white">
      {/* Ambient Warm Spotlight over the Reading Desk */}
      <div className="pointer-events-none fixed inset-0 z-0 book-ambient-glow" />
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(224,159,76,0.12),transparent_70%)]" />
      <div className="pointer-events-none fixed inset-0 z-0 bg-[linear-gradient(to_bottom,transparent_0%,rgba(5,6,8,0.7)_100%)]" />

      {/* Loading Overlay */}
      <AnimatePresence>
        {isLoading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-6 backdrop-blur-md"
            role="status"
            aria-live="polite"
            aria-label="Carregando livro"
          >
            <div className="flex min-w-[210px] flex-col items-center gap-4 rounded-2xl border border-white/15 bg-[#12161f]/95 px-8 py-7 text-center shadow-2xl">
              <div
                className="size-10 animate-spin rounded-full border-[3px] border-amber-500/20 border-t-amber-400"
                aria-hidden="true"
              />
              <div>
                <p className="font-serif font-semibold text-[#f5f2eb]">Carregando audiolivro</p>
                <p className="mt-1 text-xs text-[#9aa6b6]">Preparando áudio e sincronização</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        preload="metadata"
        onLoadedMetadata={handleAudioLoadedMetadata}
        onTimeUpdate={handleAudioTimeUpdate}
        onSeeking={() => {
          playbackSampleRef.current = null
        }}
        onSeeked={(event) => {
          if (!event.currentTarget.paused) {
            playbackSampleRef.current = { position: event.currentTarget.currentTime, wallTime: performance.now() }
          }
        }}
        onPause={handleAudioPause}
        onPlay={handleAudioPlay}
        onEnded={handleAudioEnd}
      />

      {/* Resume Prompt Modal */}
      <AnimatePresence>
        {resumePrompt !== null && (
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.96 }}
            className="fixed left-1/2 top-20 z-50 w-[calc(100%-32px)] max-w-md -translate-x-1/2 rounded-2xl border border-white/15 bg-[#141820]/95 p-5 shadow-2xl backdrop-blur-xl"
          >
            <p className="font-serif text-base font-semibold text-[#f5f2eb]">Continuar de onde parou?</p>
            <p className="mt-1 text-sm text-[#9aa6b6]">
              Você estava em {Math.floor(resumePrompt / 60)}:{String(Math.floor(resumePrompt % 60)).padStart(2, '0')}.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => {
                  const audio = audioRef.current
                  const mediaDuration = audio?.duration ?? 0
                  const nextTime =
                    Number.isFinite(mediaDuration) && mediaDuration > 0
                      ? Math.min(resumePrompt, Math.max(0, mediaDuration - 0.05))
                      : resumePrompt
                  if (audio && Number.isFinite(nextTime)) audio.currentTime = nextTime
                  syncReaderToTime(nextTime)
                  setRestoreTime(nextTime)
                  setResumePrompt(null)
                }}
                className="flex-1 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0b1117] transition-colors"
              >
                Sim, continuar
              </button>
              <button
                onClick={() => {
                  saveProgress(0)
                  setResumePrompt(null)
                  pageRef.current = 0
                  activeRef.current = 0
                  timeRef.current = 0
                  lastUiTimeRef.current = 0
                  lastTimeUiUpdateRef.current = performance.now()
                  setTime(0)
                  setActive(0)
                  setPage(0)
                }}
                className="rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2 text-sm text-[#d0d7e0] transition-colors"
              >
                Do início
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar do Índice do Livro & Marcadores */}
      <BookIndexSidebar
        isOpen={indexOpen}
        onClose={() => setIndexOpen(false)}
        items={outlineItems}
        currentPage={page * 2 + 1}
        currentSpreadPage={Math.min(page * 2 + 2, totalPages)}
        activeWordIndex={active}
        totalPages={totalPages}
        onSelectPage={handleSelectPageFromIndex}
        bookmarks={bookmarks}
        onSelectBookmark={(bm) => setSelectedBookmarkForModal(bm)}
        onDeleteBookmark={handleDeleteBookmark}
        isDeletingBookmarkId={isDeletingBookmarkId}
      />

      {/* Modal Compacto Arrastável do Marcador */}
      <BookmarkDetailModal
        bookmark={selectedBookmarkForModal}
        onClose={() => setSelectedBookmarkForModal(null)}
        onGoToBookmark={handleSelectBookmark}
        onUpdateBookmark={handleUpdateBookmark}
        onDeleteBookmark={handleDeleteBookmark}
      />

      {/* Popover Flutuante de Opções por Seleção (window.getSelection) */}
      <SelectionTranslatorPopover
        selection={textSelection}
        onClose={handleCloseTextSelection}
        activePen={activePen}
        onSelectPen={handleSelectPen}
        onApplyHighlight={handleApplySelectionHighlight}
        onExplain={(selectedText) => handleExplainSelection(selectedText, false)}
        isExplaining={isExplaining}
        tutorData={tutorData}
        tutorRawText={tutorRawText}
        tutorError={tutorError}
        onRetryExplain={(selectedText) => handleExplainSelection(selectedText, true)}
      />

      {/* Sidebar Fixa do Modo Estudo (100vh sobrepondo tudo) */}
      <StudyModeSidebar
        open={studyModeOpen}
        onClose={handleCloseStudyMode}
        onGenerateQuestions={handleGenerateStudyQuestions}
        isGenerating={isGeneratingQuiz}
        status={studyQuizStatus}
        questionCount={studyQuestionCount}
        onSelectQuestionCount={setStudyQuestionCount}
        quiz={studyQuiz}
        currentIndex={studyQuizIndex}
        answers={studyQuizAnswers}
        score={studyQuizScore}
        error={studyQuizError}
        onSelectAnswer={selectStudyQuizAnswer}
        onNextQuestion={nextStudyQuizQuestion}
        availableChapters={availableStudyChapters}
        selectedChapterId={selectedStudyChapterId}
        onSelectChapter={setSelectedStudyChapterId}
        summaryStatus={studySummaryStatus}
        summaryData={studySummary}
        summaryError={studySummaryError}
        summarySelectedChapterId={studySummaryChapterId}
        onSelectSummaryChapter={setStudySummaryChapterId}
        onGenerateRecentSummary={generateStudyRecentSummary}
        onGenerateChapterSummary={generateStudyChapterSummary}
        onResetSummary={resetStudySummary}
        recentReadingContext={recentReadingContext}
        flashcardsStatus={studyFlashcardsStatus}
        flashcardsDeck={studyFlashcardsDeck}
        flashcardsHasSavedDeck={studyFlashcardsHasSavedDeck}
        flashcardsError={studyFlashcardsError}
        flashcardsSelectedChapterIds={studyFlashcardsChapterIds}
        onToggleFlashcardsChapter={toggleStudyFlashcardsChapter}
        flashcardsCurrentCard={studyFlashcardsCurrentCard}
        flashcardsCurrentNumber={studyFlashcardsCurrentNumber}
        flashcardsTotalCards={studyFlashcardsTotalCards}
        flashcardsIsCompleted={studyFlashcardsIsCompleted}
        onGenerateRecentFlashcards={generateStudyRecentFlashcards}
        onGenerateChaptersFlashcards={generateStudyChaptersFlashcards}
        onReviewSavedFlashcards={reviewSavedStudyFlashcards}
        onFlashcardReviewAgain={markStudyFlashcardReviewAgain}
        onFlashcardKnown={markStudyFlashcardKnown}
        onRestartFlashcardsReview={restartStudyFlashcardsReview}
      />

      {/* Refined Header */}
      {!focusMode && (
        <header className="sticky top-0 z-30 flex h-16 md:h-20 items-center justify-between border-b border-white/10 bg-[#0d1015]/85 px-4 backdrop-blur-xl md:px-8">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 pr-2">
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={title}
              className="size-8 sm:size-10 shrink-0 rounded-lg object-cover border border-white/15 shadow-md shadow-black/40 ring-1 ring-amber-500/20"
              onError={() => setCoverUrl(null)}
            />
          ) : (
            <div className="flex size-8 sm:size-10 shrink-0 items-center justify-center rounded-lg bg-[#19222d] p-1.5 border border-white/10 shadow-md">
              <img
                src="/logo.png"
                alt={title}
                className="size-full object-contain"
              />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-400/70 truncate">
              Leitor Sincronizado
            </p>
            <h1
              className="font-serif text-sm sm:text-base md:text-lg font-semibold text-[#f5f2eb] truncate max-w-[150px] xs:max-w-[210px] sm:max-w-xs md:max-w-md lg:max-w-lg leading-tight"
              title={title}
            >
              {title}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <span className="hidden text-xs text-[#9aa6b6] lg:inline max-w-[120px] truncate">{userName}</span>
          
          {/* Botão de alternar Índice do Livro */}
          <button
            type="button"
            onClick={() => setIndexOpen(!indexOpen)}
            aria-expanded={indexOpen}
            aria-controls="book-index-sidebar"
            className={`flex size-9 sm:size-auto items-center justify-center gap-1.5 rounded-full border sm:px-3 sm:py-1.5 text-xs font-medium transition-all ${
              indexOpen
                ? 'border-amber-500/40 bg-amber-500/20 text-amber-300 shadow-xs'
                : 'border-white/10 bg-white/5 text-[#d0d7e0] hover:bg-white/10'
            }`}
            title="Índice de capítulos e seções"
            aria-label="Índice do Livro"
          >
            <List className="size-4 sm:size-3.5" />
            <span className="hidden sm:inline">Índice</span>
          </button>

          {pdfDoc && (
            <button
              onClick={() => setViewMode(viewMode === 'sheet' ? 'text' : 'sheet')}
              className={`flex size-9 sm:size-auto items-center justify-center gap-1.5 rounded-full border sm:px-3 sm:py-1.5 text-xs font-medium transition-all ${
                viewMode === 'sheet'
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 font-semibold shadow-xs'
                  : 'border-white/10 bg-white/5 text-[#d0d7e0] hover:bg-white/10'
              }`}
              title={viewMode === 'sheet' ? 'Alternar para texto corrido ajustável' : 'Exibir folha real do PDF'}
              aria-label={viewMode === 'sheet' ? 'Folha Real' : 'Texto'}
            >
              <FileText className="size-4 sm:size-3.5" />
              <span className="hidden sm:inline">{viewMode === 'sheet' ? 'Folha Real' : 'Texto'}</span>
            </button>
          )}
          <button
            onClick={handleGoHome}
            className="flex size-9 sm:size-auto items-center justify-center gap-1.5 rounded-full border border-white/10 bg-white/5 sm:px-3.5 sm:py-2 text-xs sm:text-sm font-medium text-[#f0ede6] hover:bg-white/10 hover:border-white/20 transition-all"
            aria-label="Voltar à biblioteca"
            title="Salvar e voltar ao menu"
          >
            <Home className="size-4" />
            <span className="hidden sm:inline">Biblioteca</span>
          </button>
          <button
            onClick={() => setSettingsOpen(!settingsOpen)}
            className={`flex size-9 sm:size-auto items-center justify-center gap-1.5 rounded-full border sm:px-3.5 sm:py-2 text-xs sm:text-sm font-medium transition-all ${
              settingsOpen
                ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                : 'border-white/10 bg-white/5 text-[#f0ede6] hover:bg-white/10 hover:border-white/20'
            }`}
            aria-label="Ajustes de leitura"
          >
            <span className="hidden sm:inline font-serif font-bold text-xs sm:text-sm">Aa</span>
            <span className="hidden md:inline">Ajustes</span>
            <Settings2 className="size-4" />
          </button>
        </div>
      </header>
      )}

      {/* Reading Settings Drawer (Bottom Sheet on Mobile, Popover on Desktop) */}
      <AnimatePresence>
        {settingsOpen && (
          <>
            {/* Mobile backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSettingsOpen(false)}
              className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs md:hidden"
            />

            <motion.section
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-3xl border-t border-white/15 bg-[#12161f] p-5 shadow-2xl safe-area-bottom md:fixed md:right-8 md:top-20 md:bottom-auto md:w-[320px] md:rounded-2xl md:border md:border-white/10"
            >
              {/* Drag handle for mobile */}
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 md:hidden" />

              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-serif text-sm font-semibold text-[#f5f2eb]">Ajustes de Leitura</h2>
                <button
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-full p-1 text-[#9aa6b6] hover:bg-white/10 hover:text-white"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* Estilo do Reprodutor */}
              <div className="mb-4">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-amber-400/80">
                  Estilo do Reprodutor
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setPlayerMode('classic')}
                    className={`rounded-xl border p-2 text-xs font-medium transition-all ${
                      playerMode === 'classic'
                        ? 'border-amber-500/40 bg-amber-500/20 text-amber-300 font-semibold'
                        : 'border-white/10 bg-white/5 text-[#c8d0dc] hover:bg-white/10'
                    }`}
                  >
                    🎛️ Tradicional
                  </button>
                  <button
                    onClick={() => setPlayerMode('compact')}
                    className={`rounded-xl border p-2 text-xs font-medium transition-all ${
                      playerMode === 'compact'
                        ? 'border-amber-500/40 bg-amber-500/20 text-amber-300 font-semibold'
                        : 'border-white/10 bg-white/5 text-[#c8d0dc] hover:bg-white/10'
                    }`}
                  >
                    ✨ Compacto (Figma)
                  </button>
                </div>
              </div>

              {pdfDoc && (
                <div className="mb-4">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-amber-400/80">
                    Modo de visualização
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setViewMode('sheet')}
                      className={`rounded-xl border p-2 text-xs font-medium transition-all ${
                        viewMode === 'sheet'
                          ? 'border-amber-500/40 bg-amber-500/20 text-amber-300 font-semibold'
                          : 'border-white/10 bg-white/5 text-[#c8d0dc] hover:bg-white/10'
                      }`}
                    >
                      📖 Folha Real (PDF)
                    </button>
                    <button
                      onClick={() => setViewMode('text')}
                      className={`rounded-xl border p-2 text-xs font-medium transition-all ${
                        viewMode === 'text'
                          ? 'border-amber-500/40 bg-amber-500/20 text-amber-300 font-semibold'
                          : 'border-white/10 bg-white/5 text-[#c8d0dc] hover:bg-white/10'
                      }`}
                    >
                      📝 Texto Corrido
                    </button>
                  </div>
                </div>
              )}

              {pdfDoc && viewMode === 'sheet' && (
                <div className="mb-4">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-amber-400/80">
                    Preenchimento da Folha
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      [1.0, 'Original'],
                      [1.12, 'Preenchido'],
                      [1.25, 'Ampliado'],
                    ].map(([val, label]) => (
                      <button
                        key={String(val)}
                        onClick={() => setPdfZoom(Number(val))}
                        className={`rounded-xl border p-2 text-xs transition-all ${
                          pdfZoom === val
                            ? 'border-amber-500/50 bg-amber-500/20 text-amber-300 font-semibold'
                            : 'border-white/10 bg-white/5 text-[#c8d0dc] hover:bg-white/10'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <label className="mb-3 block text-[10px] font-semibold uppercase tracking-wider text-amber-400/80">
                Tipografia
                <select
                  value={font}
                  onChange={(e) => setFont(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#1a202c] p-2 text-xs text-[#f5f2eb] outline-none focus:border-amber-500/40"
                >
                  <option value="Arial">Arial (Sans)</option>
                  <option value="Georgia">Georgia (Serif)</option>
                  <option value="Verdana">Verdana (Legível)</option>
                  <option value="Monospace">Monospace</option>
                </select>
              </label>

              <div className="mb-3.5 flex items-center justify-between">
                <span className="text-xs text-[#d0d7e0]">Tamanho da fonte · {fontSize}px</span>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setFontSize((v) => Math.max(16, v - 1))}
                    className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-white hover:bg-white/10"
                  >
                    <Minus className="size-3" />
                  </button>
                  <button
                    onClick={() => setFontSize((v) => Math.min(30, v + 1))}
                    className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-white hover:bg-white/10"
                  >
                    <Plus className="size-3" />
                  </button>
                </div>
              </div>

              <div className="mb-3.5">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-amber-400/80">Tema da Página</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ['sepia', 'Âmbar Sepia'],
                    ['light', 'Papel Claro'],
                    ['night', 'Dark Velvet'],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => setTheme(id as 'sepia' | 'light' | 'night')}
                      className={`rounded-xl border p-2 text-xs transition-all ${
                        theme === id
                          ? 'border-amber-500/50 bg-amber-500/20 text-amber-300 font-semibold'
                          : 'border-white/10 bg-white/5 text-[#c8d0dc] hover:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-amber-400/80">Destaque de Palavras</p>
                <select
                  value={highlight}
                  onChange={(e) => setHighlight(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#1a202c] p-2 text-xs text-[#f5f2eb] outline-none focus:border-amber-500/40"
                >
                  <option value="blue">Realce azul / âmbar brilhante</option>
                  <option value="underline">Apenas sublinhado suave</option>
                  <option value="focus">Modo Foco / Karaokê</option>
                </select>
              </div>
            </motion.section>
          </>
        )}
      </AnimatePresence>

      {/* Main Reading Canvas */}
      <div
        className={
          focusMode
            ? 'fixed inset-0 z-30 flex flex-col overflow-hidden bg-[#0b1117]'
            : 'relative z-10 mx-auto flex max-w-[1300px] flex-col px-3.5 pb-36 pt-4 sm:px-6 sm:pt-6 md:px-10 md:pt-8'
        }
      >
        {/* Subheader info & Modo Foco, Pencil Palette & Bookmark */}
        {!focusMode && (
          <div className="mb-3.5 sm:mb-5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p
                  className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.2em] text-amber-400/80 truncate"
                  title={activeChapterTitle}
                >
                  {activeChapterTitle}
                </p>
                <p className="mt-0.5 text-[11px] sm:text-xs text-[#9fa7b5] truncate">
                  {Math.round((active / Math.max(1, words.length - 1)) * 100)}% concluído · {words.length.toLocaleString('pt-BR')} palavras
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={enterFocusMode}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-white/10 transition-all"
                  aria-label="Ativar modo foco"
                  title="Ativar modo foco"
                >
                  Modo foco
                </button>

                <div className="group relative">
                  <button
                    type="button"
                    onClick={() => setStudyModeOpen(true)}
                    aria-label="Modo Estudo"
                    aria-expanded={studyModeOpen}
                    className={`relative flex size-9 sm:size-10 items-center justify-center rounded-full border transition-all ${
                      studyModeOpen
                        ? 'border-[#e09f4c]/40 bg-[#e09f4c]/20 shadow-md shadow-amber-500/10'
                        : 'border-[#ffffff1a] bg-[#ffffff0d] hover:bg-white/10'
                    }`}
                  >
                    <img
                      src="/icons/study-mode/study-mode-icon.svg"
                      alt=""
                      aria-hidden="true"
                      className="block size-[18px] max-w-none"
                    />
                  </button>
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute left-1/2 top-full z-40 mt-2 -translate-x-1/2 -translate-y-1 whitespace-nowrap rounded-[8px] border border-[#252d35] bg-[#10171f] px-2.5 py-1 font-label text-[12px] font-medium leading-[18px] text-[#f4f1eb] opacity-0 shadow-[0_4px_12px_rgba(11,16,21,0.55)] transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100"
                  >
                    Modo Estudo
                  </span>
                </div>

              <button
                type="button"
                onClick={() => void handleSaveBookmark()}
                disabled={isSavingBookmark}
                className={`flex size-9 sm:size-10 items-center justify-center rounded-full border transition-all disabled:opacity-50 ${
                  bookmarked
                    ? 'border-amber-500/40 bg-amber-500/20 text-amber-300 shadow-md shadow-amber-500/10'
                    : 'border-white/10 bg-white/5 text-[#c8d0dc] hover:bg-white/10'
                }`}
                aria-label="Salvar marcador no ponto atual"
                title="Salvar marcador no ponto atual"
              >
                {bookmarked ? (
                  <BookmarkCheck className="size-4 sm:size-5 fill-amber-400 text-amber-400" />
                ) : (
                  <Bookmark className="size-4 sm:size-5" />
                )}
              </button>
            </div>
          </div>

          <AnimatePresence>
            {(highlighterOpen || activePen || bookmarkFeedback) && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="flex flex-wrap items-center justify-end gap-2"
              >
                {bookmarkFeedback && (
                  <span className="text-xs font-medium text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 rounded-full animate-in fade-in">
                    {bookmarkFeedback}
                  </span>
                )}
                {(highlighterOpen || activePen) && (
                  <HighlighterToolbar activePen={activePen} onSelectPen={setActivePen} />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        )}

        {/* 3D Realistic Book Stage (Full-bleed when Focus Mode is active) */}
        <div
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerEnd}
          onPointerCancel={handleStagePointerEnd}
          style={
            focusMode && swipeOffset !== 0
              ? { transform: `translateX(${swipeOffset * 0.28}px)` }
              : undefined
          }
          className={
            focusMode
              ? `relative flex-1 h-full w-full overflow-hidden transition-transform duration-75 ${
                  activePenColor
                    ? 'touch-none select-none'
                    : 'touch-pan-y cursor-grab active:cursor-grabbing select-none'
                }`
              : 'relative mx-auto w-full max-w-[1240px] [perspective:1800px]'
          }
        >
          {/* Ambient Table Contact Shadow */}
          {!focusMode && (
            <div className="pointer-events-none absolute -inset-x-6 bottom-[-22px] h-14 rounded-[50%] bg-black/80 blur-2xl opacity-90" />
          )}

          {/* Satin Ribbon Bookmark Hanging from Top Spine (Desktop Center, Mobile Left Fold) */}
          {!focusMode && (
            <div className="pointer-events-none absolute top-0 left-2.5 z-30 md:left-1/2 md:-translate-x-1/2">
              <div className="book-ribbon-3d h-16 w-4 md:h-20 md:w-4" />
            </div>
          )}

          {/* Hardcover Casing & Multi-layered Fore-edge Page Stack (Figma 117:434) */}
          <div
            className={
              focusMode
                ? 'relative h-full w-full'
                : 'relative book-3d-hardcover rounded-r-xl rounded-l-[4px] md:rounded-xl pl-0 pr-3.5 pb-2.5 pt-1 md:px-4 md:py-3'
            }
          >
            {/* Left Fore-edge Page Stack (Desktop Open Book) */}
            {!focusMode && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-3 left-1.5 z-10 hidden w-2.5 rounded-l-[2px] md:block ${
                  theme === 'night' ? 'book-fore-edge-night' : 'book-fore-edge-left'
                }`}
              />
            )}

            {/* Right Fore-edge Page Stack (Desktop Open Book & Mobile Folded Book) */}
            {!focusMode && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-1.5 right-1 z-10 w-2.5 rounded-r-[2px] md:inset-y-3 md:right-1.5 ${
                  theme === 'night' ? 'book-fore-edge-night' : 'book-fore-edge-right'
                }`}
              />
            )}

            {/* Folded Book Left Spine Shadow (Mobile) */}
            {!focusMode && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 z-20 w-10 book-folded-spine-mobile md:hidden"
              />
            )}

            {/* 3D Spine Gutter Depression (Desktop) */}
            <div className="pointer-events-none absolute inset-y-0 left-1/2 z-20 hidden w-14 -translate-x-1/2 book-spine-shadow-3d md:block" />

            {/* Book Body (Spread on Desktop, Active Single Page on Mobile) */}
            <div
              ref={readingAreaRef}
              className={
                focusMode
                  ? 'relative grid h-full w-full grid-cols-1 overflow-y-auto [perspective:2000px] md:grid-cols-2 md:gap-[2px]'
                  : 'relative grid min-h-[540px] sm:min-h-[640px] md:min-h-[760px] grid-cols-1 overflow-hidden rounded-r-[4px] md:rounded-[3px] [perspective:2000px] md:grid-cols-2 md:gap-[1px]'
              }
            >
              {/* Realistic 3D Page-Turn Leaf Overlay (Desktop Spread & Mobile Single Page) */}
              {isPageTurning && (
                <>
                  {/* Desktop 2-page spread turning sheet anchored at center spine */}
                  <motion.div
                    key={`turn-desktop-${flip}`}
                    aria-hidden="true"
                    initial={{ rotateY: 0 }}
                    animate={{ rotateY: flipDirection === 1 ? -180 : 180 }}
                    transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
                    style={{
                      transformStyle: 'preserve-3d',
                      transformOrigin: flipDirection === 1 ? 'left center' : 'right center',
                    }}
                    className={`pointer-events-none absolute inset-y-0 z-30 hidden w-1/2 md:block ${
                      flipDirection === 1 ? 'left-1/2' : 'left-0'
                    }`}
                  >
                    {/* Front face of turning sheet */}
                    <div
                      style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
                      className={`absolute inset-0 overflow-hidden ${pageBg} ${
                        flipDirection === 1 ? 'rounded-r-[3px]' : 'rounded-l-[3px]'
                      } shadow-[0_12px_36px_rgba(0,0,0,0.32)]`}
                    >
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            flipDirection === 1
                              ? 'linear-gradient(to right, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.08) 18%, rgba(0,0,0,0.06) 65%, rgba(0,0,0,0.22) 100%)'
                              : 'linear-gradient(to left, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.08) 18%, rgba(0,0,0,0.06) 65%, rgba(0,0,0,0.22) 100%)',
                        }}
                      />
                    </div>

                    {/* Back face of turning sheet */}
                    <div
                      style={{
                        transform: 'rotateY(180deg)',
                        backfaceVisibility: 'hidden',
                        WebkitBackfaceVisibility: 'hidden',
                      }}
                      className={`absolute inset-0 overflow-hidden ${pageBg} ${
                        flipDirection === 1 ? 'rounded-l-[3px]' : 'rounded-r-[3px]'
                      } shadow-[0_12px_36px_rgba(0,0,0,0.32)]`}
                    >
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            flipDirection === 1
                              ? 'linear-gradient(to left, rgba(0,0,0,0.24) 0%, rgba(255,255,255,0.06) 20%, rgba(0,0,0,0.08) 100%)'
                              : 'linear-gradient(to right, rgba(0,0,0,0.24) 0%, rgba(255,255,255,0.06) 20%, rgba(0,0,0,0.08) 100%)',
                        }}
                      />
                    </div>
                  </motion.div>

                  {/* Subtle shadow cast onto the newly revealed page */}
                  <motion.div
                    key={`turn-shadow-${flip}`}
                    aria-hidden="true"
                    initial={{ opacity: 0.36 }}
                    animate={{ opacity: 0 }}
                    transition={{ duration: 0.56, ease: 'easeOut' }}
                    className="pointer-events-none absolute inset-0 z-20 hidden bg-gradient-to-r from-black/25 via-black/15 to-transparent md:block"
                  />

                  {/* Mobile single-page realistic paper curl */}
                  <motion.div
                    key={`turn-mobile-${flip}`}
                    aria-hidden="true"
                    initial={{
                      rotateY: flipDirection === 1 ? 0 : -105,
                      opacity: 0.95,
                    }}
                    animate={{
                      rotateY: flipDirection === 1 ? -115 : 0,
                      opacity: 0,
                    }}
                    transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1] }}
                    style={{
                      transformStyle: 'preserve-3d',
                      transformOrigin: 'left center',
                    }}
                    className={`pointer-events-none absolute inset-0 z-30 overflow-hidden ${pageBg} shadow-2xl md:hidden`}
                  >
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(to right, rgba(0,0,0,0.26) 0%, rgba(255,255,255,0.08) 16%, rgba(0,0,0,0.14) 100%)',
                      }}
                    />
                  </motion.div>
                </>
              )}

              <AnimatePresence mode="wait">
                <motion.div
                  key={`${flip}-${viewMode}`}
                  initial={{ opacity: 0.85 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.25, ease: 'easeOut' }}
                  className="contents"
                >
                  {isSheetMode && pdfDoc ? (
                    <>
                      <PdfPageSheet
                        pdfDoc={pdfDoc}
                        pageNumber={page * 2 + 1}
                        activeWordIndex={active}
                        wordPositions={pdfWordPositions.get(page * 2 + 1) ?? []}
                        onWordClick={seek}
                        theme={theme}
                        highlight={highlight}
                        side="left"
                        isMobileActive={!isMobileRightPage}
                        zoom={pdfZoom}
                        highlights={highlightRanges}
                        dragRange={dragRange}
                        activePenColor={activePenColor}
                        onWordPointerDown={(idx) => setDragRange({ start: idx, end: idx })}
                        onWordPointerEnter={(idx) =>
                          setDragRange((prev) => (prev ? { ...prev, end: idx } : null))
                        }
                      />
                      <PdfPageSheet
                        pdfDoc={pdfDoc}
                        pageNumber={page * 2 + 2}
                        activeWordIndex={active}
                        wordPositions={pdfWordPositions.get(page * 2 + 2) ?? []}
                        onWordClick={seek}
                        theme={theme}
                        highlight={highlight}
                        side="right"
                        isMobileActive={isMobileRightPage}
                        zoom={pdfZoom}
                        highlights={highlightRanges}
                        dragRange={dragRange}
                        activePenColor={activePenColor}
                        onWordPointerDown={(idx) => setDragRange({ start: idx, end: idx })}
                        onWordPointerEnter={(idx) =>
                          setDragRange((prev) => (prev ? { ...prev, end: idx } : null))
                        }
                      />
                    </>
                  ) : (
                    currentSpread.map((side, sideIndex) => {
                      const isRight = sideIndex === 1
                      const isMobileVisible = isRight ? isMobileRightPage : !isMobileRightPage
                      return (
                        <article
                          key={sideIndex}
                          className={`relative ${
                            focusMode
                              ? 'min-h-full pb-16 sm:pb-12'
                              : 'min-h-[540px] sm:min-h-[640px] md:min-h-[760px]'
                          } overflow-hidden p-5 sm:p-8 md:p-12 ${pageBg} ${
                            isRight
                              ? 'book-page-curve-right rounded-r-[2px] md:pl-12'
                              : 'book-page-curve-left rounded-l-[2px] md:pr-12'
                          } ${isMobileVisible ? 'block' : 'hidden md:block'}`}
                          style={{ fontFamily: font === 'Monospace' ? 'monospace' : font, fontSize, lineHeight }}
                        >
                          {/* Sombra suave interna da encadernação */}
                          <div
                            className={`pointer-events-none absolute bottom-0 ${
                              sideIndex === 0 ? 'right-0 bg-gradient-to-l' : 'left-0 bg-gradient-to-r'
                            } top-0 w-6 from-black/15 to-transparent opacity-70`}
                          />

                          <div className={`${textColors} ${activePen ? 'select-none touch-none cursor-crosshair' : 'select-text'} leading-relaxed`}>
                            {side.map((word, wordSideIdx) => {
                              const index = words.indexOf(word)
                              const isActive = index === active
                              const dimmed = highlight === 'focus' && active !== index
                              const getMarkerColorForIndex = (idx: number): string | null => {
                                if (
                                  dragRange !== null &&
                                  idx >= Math.min(dragRange.start, dragRange.end) &&
                                  idx <= Math.max(dragRange.start, dragRange.end)
                                ) {
                                  return activePenColor
                                }
                                return (
                                  highlightRanges.find((h) => idx >= h.start && idx <= h.end)
                                    ?.color ?? null
                                )
                              }
                              const markerColor = getMarkerColorForIndex(index)
                              const prevWord = wordSideIdx > 0 ? side[wordSideIdx - 1] : null
                              const nextWord =
                                wordSideIdx + 1 < side.length ? side[wordSideIdx + 1] : null
                              const prevMarkerColor =
                                prevWord && !prevWord.p.includes('\n')
                                  ? getMarkerColorForIndex(words.indexOf(prevWord))
                                  : null
                              const nextMarkerColor =
                                nextWord && !word.p.includes('\n')
                                  ? getMarkerColorForIndex(words.indexOf(nextWord))
                                  : null
                              const hasMarker = Boolean(markerColor && !isActive)
                              const connectsPrev = hasMarker && prevMarkerColor === markerColor
                              const connectsNext = hasMarker && nextMarkerColor === markerColor
                              const roundedClass = !hasMarker
                                ? 'rounded-[3px]'
                                : connectsPrev && connectsNext
                                  ? 'rounded-none'
                                  : connectsPrev
                                    ? 'rounded-r-[3px]'
                                    : connectsNext
                                      ? 'rounded-l-[3px]'
                                      : 'rounded-[3px]'

                              return (
                                <span
                                  key={index}
                                  className={
                                    word.p.includes('\n\n')
                                      ? 'mb-[0.9em] block'
                                      : word.p.includes('\n')
                                      ? 'after:content-["\\A"] after:whitespace-pre'
                                      : ''
                                  }
                                >
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    data-word-index={index}
                                    data-active-word={isActive ? 'true' : undefined}
                                    onPointerDown={(e) => {
                                      if (activePenColor) {
                                        e.preventDefault()
                                        setDragRange({ start: index, end: index })
                                      }
                                    }}
                                    onPointerEnter={() => {
                                      if (activePenColor) {
                                        setDragRange((prev) => (prev ? { ...prev, end: index } : null))
                                      }
                                    }}
                                    onClick={() => {
                                      if (activePenColor) return
                                      if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) {
                                        return
                                      }
                                      seek(index)
                                    }}
                                    onKeyDown={(e) => {
                                      if ((e.key === 'Enter' || e.key === ' ') && !activePenColor) {
                                        e.preventDefault()
                                        seek(index)
                                      }
                                    }}
                                    style={
                                      hasMarker && markerColor
                                        ? {
                                            backgroundColor: `${markerColor}4D`,
                                            boxDecorationBreak: 'clone',
                                            WebkitBoxDecorationBreak: 'clone',
                                          }
                                        : undefined
                                    }
                                    className={`${
                                      connectsNext ? 'pr-[0.22em]' : 'mr-[0.22em]'
                                    } inline ${roundedClass} py-[0.06em] text-left transition-all duration-150 ${
                                      activePenColor ? 'cursor-crosshair select-none' : 'cursor-text select-text'
                                    } ${
                                      dimmed ? 'opacity-35' : ''
                                    } ${
                                      isActive
                                        ? highlight === 'underline'
                                          ? 'border-b-[3px] border-amber-500 font-bold text-amber-600 dark:text-amber-400'
                                          : 'bg-amber-500/25 ring-2 ring-amber-400/50 font-bold text-amber-950 dark:text-amber-200 shadow-xs'
                                        : 'hover:bg-amber-500/10'
                                    }`}
                                    aria-label={`Pular para ${word.p.replace(/\n/g, '')}`}
                                  >
                                    {word.p.replace(/\n/g, '')}
                                    {connectsNext && !word.p.includes('\n\n') ? ' ' : null}
                                  </span>
                                  {connectsNext || word.p.includes('\n\n') ? null : ' '}
                                </span>
                              )
                            })}
                          </div>

                          <div
                            className={`absolute bottom-3 sm:bottom-4 ${
                              sideIndex === 0 ? 'left-6 sm:left-8' : 'right-6 sm:right-8'
                            } text-[10px] sm:text-[11px] font-medium ${
                              theme === 'night' ? 'text-white/30' : 'text-black/30'
                            }`}
                          >
                            {page * 2 + sideIndex + 1}
                          </div>
                        </article>
                      )
                    })
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Page Switcher Bar */}
        {!focusMode && (
          <div className="mx-auto mt-3 sm:mt-5 mb-2 flex w-full max-w-[1120px] items-center justify-between text-xs text-[#9aa6b6]">
            <button
              onClick={() => navigateByViewport(-1)}
              disabled={page === 0 && !isMobileRightPage}
              className="flex items-center gap-1 rounded-full px-3 py-1.5 sm:px-4 sm:py-2 border border-white/10 bg-white/5 hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronLeft className="size-4" />
              <span>Anterior</span>
            </button>

            <span className="font-medium text-amber-400/90 text-[11px] sm:text-xs">
              <span className="hidden sm:inline">Páginas {page * 2 + 1}–{Math.min(page * 2 + 2, totalPages)} de {totalPages}</span>
              <span className="sm:hidden">
                Página {currentMobilePageNum} de {totalPages}{isCurrentMobileImageOnly ? ' · Ilustração' : ''}
              </span>
            </span>

            <button
              onClick={() => navigateByViewport(1)}
              disabled={page >= totalSpreads - 1 && (isMobileRightPage || page * 2 + 1 >= totalPages)}
              className="flex items-center gap-1 rounded-full px-3 py-1.5 sm:px-4 sm:py-2 border border-white/10 bg-white/5 hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <span>Próxima</span>
              <ChevronRight className="size-4" />
            </button>
          </div>
        )}
      </div>

      {/* Focus Mode: Discreet Page Indicator */}
      {focusMode && (
        <div
          className={`pointer-events-none fixed bottom-2.5 left-1/2 z-40 -translate-x-1/2 rounded-full border border-white/10 bg-[#0d1117]/75 px-3 py-1 text-[11px] font-medium text-[#f4f1eb]/80 backdrop-blur-md transition-opacity duration-500 ${
            dragRange !== null
              ? 'opacity-0'
              : focusControlsDimmed
              ? 'opacity-20'
              : 'opacity-100'
          }`}
        >
          <span className="hidden md:inline">
            Páginas {page * 2 + 1}–{Math.min(page * 2 + 2, totalPages)} de {totalPages}
          </span>
          <span className="md:hidden">
            Página {currentMobilePageNum} de {totalPages}{isCurrentMobileImageOnly ? ' · Ilustração' : ''}
          </span>
        </div>
      )}

      {/* Focus Mode: Expandable Left-Edge Action Dock (Figma 81:2295 & 85:573) */}
      {focusMode && (
        <div
          onPointerEnter={(e) => {
            if (e.pointerType === 'mouse') setFocusControlsHovered(true)
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setFocusControlsHovered(false)
          }}
          onPointerDown={() => setFocusControlsDimmed(false)}
          className={`fixed left-0 top-[24%] z-50 flex flex-col items-start gap-2 transition-opacity duration-500 ${
            dragRange !== null
              ? 'pointer-events-none opacity-0'
              : focusControlsDimmed
              ? 'opacity-20 hover:opacity-100'
              : 'opacity-100'
          }`}
        >
          <div className="flex items-center rounded-r-full border border-l-0 border-white/15 bg-[#0d1117]/95 shadow-2xl backdrop-blur-xl">
            {focusToolbarOpen ? (
              <div className="flex items-center gap-1.5 py-2 pl-3 pr-2">
                <button
                  type="button"
                  onClick={() => setHighlighterOpen((prev) => !prev)}
                  aria-expanded={highlighterOpen}
                  aria-label="Abrir paleta de marcações"
                  title="Paleta de marcações"
                  className={`relative flex size-9 items-center justify-center rounded-full border transition-all ${
                    highlighterOpen || activePen
                      ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                      : 'border-white/10 bg-white/5 text-[#d0d7e0] hover:bg-white/10'
                  }`}
                >
                  <Pencil
                    className="size-4"
                    style={activePenColor ? { color: activePenColor } : undefined}
                  />
                  {activePenColor && (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-[#0d1117]"
                      style={{ backgroundColor: activePenColor }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleSaveBookmark()}
                  disabled={isSavingBookmark}
                  aria-label="Salvar marcador no ponto atual"
                  title="Salvar marcador"
                  className={`flex size-9 items-center justify-center rounded-full border transition-all disabled:opacity-50 ${
                    bookmarked
                      ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                      : 'border-white/10 bg-white/5 text-[#d0d7e0] hover:bg-white/10'
                  }`}
                >
                  {bookmarked ? (
                    <BookmarkCheck className="size-4 fill-amber-400 text-amber-400" />
                  ) : (
                    <Bookmark className="size-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setIndexOpen((prev) => !prev)}
                  aria-label="Índice do Livro"
                  title="Índice do Livro"
                  className={`flex size-9 items-center justify-center rounded-full border transition-all ${
                    indexOpen
                      ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                      : 'border-white/10 bg-white/5 text-[#d0d7e0] hover:bg-white/10'
                  }`}
                >
                  <List className="size-4" />
                </button>

                <button
                  type="button"
                  onClick={handleGoHome}
                  aria-label="Voltar à biblioteca"
                  title="Biblioteca"
                  className="flex size-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#d0d7e0] hover:bg-white/10 transition-all"
                >
                  <Home className="size-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setSettingsOpen((prev) => !prev)}
                  aria-label="Ajustes de leitura"
                  title="Ajustes de leitura"
                  className={`flex size-9 items-center justify-center rounded-full border transition-all ${
                    settingsOpen
                      ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                      : 'border-white/10 bg-white/5 text-[#d0d7e0] hover:bg-white/10'
                  }`}
                >
                  <Settings2 className="size-4" />
                </button>

                <button
                  type="button"
                  onClick={exitFocusMode}
                  aria-label={isFullscreen ? 'Sair do modo foco e da tela cheia' : 'Sair do modo foco'}
                  title={isFullscreen ? 'Sair do modo foco e da tela cheia (Esc)' : 'Sair do modo foco'}
                  className="flex size-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#f4f1eb] hover:bg-white/15 transition-all"
                >
                  <LogOut className="size-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFocusToolbarOpen(false)
                    setHighlighterOpen(false)
                  }}
                  aria-label="Recolher barra do modo foco"
                  title="Recolher"
                  className="flex size-8 items-center justify-center rounded-full text-[#9fa7b5] hover:bg-white/10 hover:text-white transition-all"
                >
                  <ChevronLeft className="size-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setFocusToolbarOpen(true)}
                aria-label="Expandir ações do modo foco"
                title={activePenColor ? 'Ações do modo foco (caneta ativa)' : 'Ações do modo foco'}
                className="relative flex items-center justify-center py-3 pl-1.5 pr-2 text-[#d0d7e0] hover:text-white transition-colors"
              >
                <ChevronRight className="size-4" />
                {activePenColor && (
                  <span
                    className="absolute right-1 top-1.5 size-2 rounded-full ring-2 ring-[#0d1117]"
                    style={{ backgroundColor: activePenColor }}
                  />
                )}
              </button>
            )}
          </div>

          <AnimatePresence>
            {focusToolbarOpen && (highlighterOpen || bookmarkFeedback) && (
              <motion.div
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.16 }}
                className="ml-2 flex max-w-[calc(100vw-1rem)] flex-col items-start gap-2"
              >
                {bookmarkFeedback && (
                  <span className="text-xs font-medium text-amber-300 bg-[#0d1117]/95 border border-amber-500/30 px-2.5 py-1 rounded-full shadow-lg">
                    {bookmarkFeedback}
                  </span>
                )}
                {highlighterOpen && (
                  <HighlighterToolbar activePen={activePen} onSelectPen={handleSelectPen} />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Focus Mode: Bottom-Right Expandable Player Handle */}
      {focusMode && !focusPlayerOpen && (
        <button
          type="button"
          onPointerEnter={(e) => {
            if (e.pointerType === 'mouse') setFocusControlsHovered(true)
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setFocusControlsHovered(false)
          }}
          onPointerDown={() => setFocusControlsDimmed(false)}
          onClick={() => setFocusPlayerOpen(true)}
          aria-label="Mostrar reprodutor de áudio"
          title="Mostrar reprodutor"
          className={`fixed bottom-0 right-4 z-50 flex items-center justify-center rounded-t-xl border border-b-0 border-white/15 bg-[#0d1117]/95 px-4 py-1.5 text-[#d0d7e0] shadow-xl backdrop-blur-md hover:text-white transition-all duration-500 ${
            dragRange !== null
              ? 'pointer-events-none opacity-0'
              : focusControlsDimmed
              ? 'opacity-20 hover:opacity-100'
              : 'opacity-100'
          }`}
        >
          <ChevronUp className="size-4" />
        </button>
      )}

      {/* Alternância entre Reprodutor do Modo Foco, Tradicional e Compacto */}
      <AnimatePresence mode="wait">
        {focusMode ? (
          focusPlayerOpen ? (
            <FocusPlayer
              key="focus-player"
              state={audioPlayerState}
              actions={audioControllerActions}
              subtitle={
                activeMapChapter?.title?.trim() ||
                findActiveChapterAndSection(outlineItems, page * 2 + 1).section ||
                findActiveChapterAndSection(outlineItems, page * 2 + 1).chapter ||
                `Página ${page * 2 + 1} de ${totalPages}`
              }
              onCollapse={() => setFocusPlayerOpen(false)}
            />
          ) : null
        ) : playerMode === 'compact' ? (
          <CompactPlayer
            key="compact"
            state={audioPlayerState}
            actions={audioControllerActions}
          />
        ) : (
          <TraditionalPlayer
            key="classic"
            state={audioPlayerState}
            actions={audioControllerActions}
          />
        )}
      </AnimatePresence>

      {/* Upload Modal (fallback / legacy support) */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <section className="w-full max-w-md rounded-2xl border border-white/15 bg-[#12161f] p-6 shadow-2xl text-[#f5f2eb]">
            <div className="mb-6 flex items-start justify-between">
              <div>
                <h2 className="font-serif text-lg font-semibold">Carregar Audiobook</h2>
                <p className="mt-1 text-xs text-[#9aa6b6]">Áudio sincronizado com timestamps de palavras.</p>
              </div>
              <button onClick={() => setUploadOpen(false)} className="text-[#9aa6b6] hover:text-white">
                <X className="size-5" />
              </button>
            </div>
            <div className="grid gap-3">
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/20 p-4 hover:bg-white/5 transition-colors">
                <FileAudio className="size-5 text-amber-400" />
                <span className="flex-1 text-sm">
                  Arquivo de áudio <small className="block text-[#9aa6b6]">MP3, WAV, M4A</small>
                </span>
                <input
                  type="file"
                  accept="audio/*"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) selectAudio(file)
                  }}
                />
              </label>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/20 p-4 hover:bg-white/5 transition-colors">
                <FileJson className="size-5 text-amber-400" />
                <span className="flex-1 text-sm">
                  Limites das palavras <small className="block text-[#9aa6b6]">JSON com p, i, f</small>
                </span>
                <input
                  type="file"
                  accept="application/json,.json"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) selectJson(file).catch(() => {})
                  }}
                />
              </label>
            </div>
            <button
              onClick={loadDemo}
              className="mt-5 w-full rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-3 text-sm font-semibold text-[#0b1117] transition-colors"
            >
              Carregar demonstração
            </button>
          </section>
        </div>
      )}
    </main>
  )
}
