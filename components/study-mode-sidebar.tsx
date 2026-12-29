'use client'

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, ChevronDown, ChevronLeft, Loader2, RotateCw, X, XCircle } from 'lucide-react'
import type {
  StudyQuestionCount,
  StudyQuizData,
  StudyQuizStatus,
} from '@/hooks/use-study-quiz'
import type {
  StudySummaryData,
  StudySummaryStatus,
} from '@/hooks/use-study-summary'
import type {
  StudyFlashcardItem,
  StudyFlashcardsData,
  StudyFlashcardsStatus,
} from '@/hooks/use-study-flashcards'

export interface StudyModeSidebarProps {
  open: boolean
  onClose: () => void
  onGenerateQuestions?: (skipCache?: boolean, chapterIdOverride?: string | null) => void
  onSelectSummary?: () => void
  onSelectFlashcards?: () => void
  onSelectMindMap?: () => void
  isGenerating?: boolean
  status?: StudyQuizStatus
  questionCount?: StudyQuestionCount
  onSelectQuestionCount?: (count: StudyQuestionCount) => void
  quiz?: StudyQuizData | null
  currentIndex?: number
  answers?: Record<number, number>
  score?: number
  error?: string | null
  onSelectAnswer?: (optionIndex: number) => void
  onNextQuestion?: () => void
  availableChapters?: Array<{ id: string; title: string }>
  selectedChapterId?: string | null
  onSelectChapter?: (chapterId: string | null) => void
  // Smart Summary (Figma 184:303 & 193:300)
  summaryStatus?: StudySummaryStatus
  summaryData?: StudySummaryData | null
  summaryError?: string | null
  summarySelectedChapterId?: string | null
  onSelectSummaryChapter?: (chapterId: string | null) => void
  onGenerateRecentSummary?: (skipCache?: boolean) => void
  onGenerateChapterSummary?: (chapterId?: string, skipCache?: boolean) => void
  onResetSummary?: () => void
  recentReadingContext?: string
  // Smart Flashcards (Figma 184:368, 195:307 & 195:314)
  flashcardsStatus?: StudyFlashcardsStatus
  flashcardsDeck?: StudyFlashcardsData | null
  flashcardsHasSavedDeck?: boolean
  flashcardsError?: string | null
  flashcardsSelectedChapterIds?: string[]
  onToggleFlashcardsChapter?: (chapterId: string) => void
  flashcardsCurrentCard?: StudyFlashcardItem | null
  flashcardsCurrentNumber?: number
  flashcardsTotalCards?: number
  flashcardsIsCompleted?: boolean
  onGenerateRecentFlashcards?: (skipCache?: boolean) => void
  onGenerateChaptersFlashcards?: (chapterIds?: string[], skipCache?: boolean) => void
  onReviewSavedFlashcards?: () => boolean
  onFlashcardReviewAgain?: () => void
  onFlashcardKnown?: () => void
  onRestartFlashcardsReview?: () => void
}

type StudySidebarView =
  | 'menu'
  | 'questions'
  | 'summary-setup'
  | 'summary-result'
  | 'flashcards-setup'
  | 'flashcards-chapters'
  | 'flashcards-review'

function splitChapterLabel(title: string, index: number): { caption: string; heading: string } {
  const match = title.match(/^(cap[ií]tulo\s+\d+)\s*[—–:\-·]\s*(.+)$/i)
  if (match) {
    return { caption: match[1].trim(), heading: match[2].trim() }
  }
  return { caption: `Capítulo ${index + 1}`, heading: title }
}

function formatSelectedChaptersList(
  chapters: Array<{ id: string; title: string }>,
  selectedIds: string[]
): string {
  const selected = chapters.filter((ch) => selectedIds.includes(ch.id))
  if (selected.length === 0) return 'Nenhum capítulo selecionado ainda.'
  const labels = selected.map((ch) => ch.title.replace(/\s*[—–-]\s*/, ' · '))
  if (labels.length === 1) return labels[0]
  if (labels.length === 2) return `${labels[0]} e ${labels[1]}`
  return `${labels.slice(0, -1).join(', ')} e ${labels[labels.length - 1]}`
}

const ASSET_BASE = '/icons/study-mode'
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const
const QUESTION_COUNTS: StudyQuestionCount[] = [3, 4, 5]

function StudyMenuHeaderIcon() {
  return (
    <span
      className="bg-[#0b1015] border border-[#252d35] border-solid flex items-center justify-center overflow-clip relative rounded-[10px] shrink-0 size-[46px]"
      aria-hidden="true"
    >
      <img
        alt=""
        src={`${ASSET_BASE}/header-book.svg`}
        className="block size-[18px] shrink-0"
      />
    </span>
  )
}

function QuestionsCardIcon() {
  return (
    <span className="relative block shrink-0 size-[18px]" aria-hidden="true">
      <span className="absolute left-0 top-0 overflow-clip size-[18px]">
        <span className="absolute inset-[17.5%_41.66%_10.62%_15.84%]">
          <span className="absolute inset-[-5.22%_-8.82%_0_-8.83%]">
            <img
              alt=""
              className="block max-w-none size-full"
              src={`${ASSET_BASE}/question-mark.svg`}
            />
          </span>
        </span>
        <span className="absolute inset-[9.58%_8.75%_63.75%_67.08%]">
          <span className="absolute inset-[-14.06%_-15.53%_-14.06%_-15.51%]">
            <img
              alt=""
              className="block max-w-none size-full"
              src={`${ASSET_BASE}/ai-sparkle.svg`}
            />
          </span>
        </span>
      </span>
    </span>
  )
}

function TutorQuestionsIcon() {
  return (
    <span
      className="bg-[#0b1015] border border-[#252d35] border-solid flex items-center justify-center overflow-clip relative rounded-[10px] shrink-0 size-[46px]"
      aria-hidden="true"
    >
      <span className="relative shrink-0 size-[17px]">
        <span className="absolute left-0 top-0 overflow-clip size-[17px]">
          <span className="absolute inset-[17.5%_41.66%_10.62%_15.84%]">
            <span className="absolute inset-[-5.22%_-8.82%_0_-8.82%]">
              <img
                alt=""
                className="block max-w-none size-full"
                src={`${ASSET_BASE}/question-mark.svg`}
              />
            </span>
          </span>
          <span className="absolute inset-[9.58%_8.75%_63.75%_67.08%]">
            <span className="absolute inset-[-14.06%_-15.52%]">
              <img
                alt=""
                className="block max-w-none size-full"
                src={`${ASSET_BASE}/ai-sparkle.svg`}
              />
            </span>
          </span>
        </span>
      </span>
    </span>
  )
}

export function StudyModeSidebar({
  open,
  onClose,
  onGenerateQuestions,
  onSelectSummary,
  onSelectFlashcards,
  onSelectMindMap,
  isGenerating = false,
  status = 'idle',
  questionCount = 3,
  onSelectQuestionCount,
  quiz = null,
  currentIndex = 0,
  answers = {},
  score = 0,
  error = null,
  onSelectAnswer,
  onNextQuestion,
  availableChapters,
  selectedChapterId = null,
  onSelectChapter,
  summaryStatus = 'idle',
  summaryData = null,
  summaryError = null,
  summarySelectedChapterId = null,
  onSelectSummaryChapter,
  onGenerateRecentSummary,
  onGenerateChapterSummary,
  recentReadingContext,
  flashcardsStatus = 'idle',
  flashcardsDeck = null,
  flashcardsHasSavedDeck = false,
  flashcardsError = null,
  flashcardsSelectedChapterIds = [],
  onToggleFlashcardsChapter,
  flashcardsCurrentCard = null,
  flashcardsCurrentNumber = 1,
  flashcardsTotalCards = 0,
  flashcardsIsCompleted = false,
  onGenerateRecentFlashcards,
  onGenerateChaptersFlashcards,
  onReviewSavedFlashcards,
  onFlashcardReviewAgain,
  onFlashcardKnown,
  onRestartFlashcardsReview,
}: StudyModeSidebarProps) {
  const effectiveStatus: StudyQuizStatus = isGenerating ? 'loading' : status
  const [activeView, setActiveView] = useState<StudySidebarView>('menu')
  const [comingSoonTool, setComingSoonTool] = useState<string | null>(null)
  const [summaryTrigger, setSummaryTrigger] = useState<'recent' | 'chapter' | null>(null)
  const awaitingSummaryRef = useRef(false)
  const prevSummaryStatusRef = useRef<StudySummaryStatus>(summaryStatus)
  const prevSummaryDataRef = useRef<StudySummaryData | null>(summaryData)
  const [flashcardsTrigger, setFlashcardsTrigger] = useState<'recent' | 'chapters' | null>(null)
  const [isFlashcardFlipped, setIsFlashcardFlipped] = useState(false)
  const awaitingFlashcardsRef = useRef(false)
  const prevFlashcardsStatusRef = useRef<StudyFlashcardsStatus>(flashcardsStatus)
  const prevFlashcardsDeckRef = useRef<StudyFlashcardsData | null>(flashcardsDeck)

  // Reseta o lado do cartão para "Pergunta" sempre que muda o cartão ou o conjunto
  useEffect(() => {
    setIsFlashcardFlipped(false)
  }, [flashcardsCurrentCard?.id, flashcardsCurrentNumber, flashcardsDeck, activeView])

  useEffect(() => {
    if (!open) return
    setComingSoonTool(null)
    awaitingSummaryRef.current = false
    awaitingFlashcardsRef.current = false
    if (effectiveStatus !== 'idle') {
      setActiveView('questions')
    } else if (summaryStatus === 'ready' && summaryData) {
      setActiveView('summary-result')
    } else if (summaryStatus === 'loading') {
      setActiveView('summary-setup')
    } else if (flashcardsStatus === 'ready' && flashcardsDeck) {
      setActiveView('flashcards-review')
    } else if (flashcardsStatus === 'loading') {
      setActiveView('flashcards-setup')
    } else {
      setActiveView('menu')
    }
    // Only decide initial view when the sidebar opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Auto-transition to 'summary-result' when summary finishes generating
  useEffect(() => {
    const transitionedToReady =
      summaryStatus === 'ready' &&
      Boolean(summaryData) &&
      (awaitingSummaryRef.current ||
        prevSummaryStatusRef.current === 'loading' ||
        prevSummaryDataRef.current !== summaryData)

    if (activeView === 'summary-setup' && transitionedToReady) {
      awaitingSummaryRef.current = false
      setSummaryTrigger(null)
      setActiveView('summary-result')
    } else if (summaryStatus === 'error') {
      awaitingSummaryRef.current = false
      setSummaryTrigger(null)
    }

    prevSummaryStatusRef.current = summaryStatus
    prevSummaryDataRef.current = summaryData
  }, [activeView, summaryData, summaryStatus])

  // Auto-transition to 'flashcards-review' when flashcards finish generating
  useEffect(() => {
    const transitionedToReady =
      flashcardsStatus === 'ready' &&
      Boolean(flashcardsDeck) &&
      (awaitingFlashcardsRef.current ||
        prevFlashcardsStatusRef.current === 'loading' ||
        prevFlashcardsDeckRef.current !== flashcardsDeck)

    if (
      (activeView === 'flashcards-setup' || activeView === 'flashcards-chapters') &&
      transitionedToReady
    ) {
      awaitingFlashcardsRef.current = false
      setFlashcardsTrigger(null)
      setActiveView('flashcards-review')
    } else if (flashcardsStatus === 'error') {
      awaitingFlashcardsRef.current = false
      setFlashcardsTrigger(null)
    }

    prevFlashcardsStatusRef.current = flashcardsStatus
    prevFlashcardsDeckRef.current = flashcardsDeck
  }, [activeView, flashcardsDeck, flashcardsStatus])

  useEffect(() => {
    if (!comingSoonTool) return
    const timer = window.setTimeout(() => setComingSoonTool(null), 2400)
    return () => window.clearTimeout(timer)
  }, [comingSoonTool])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  const currentQuestion = quiz?.questions[currentIndex] ?? null
  const selectedOption = answers[currentIndex]
  const isAnswered = selectedOption !== undefined
  const totalQuestions = quiz?.questions.length ?? questionCount
  const isLastQuestion = currentIndex + 1 >= totalQuestions
  const showMenu = activeView === 'menu'
  const isSummarySetup = activeView === 'summary-setup'
  const isSummaryResult = activeView === 'summary-result'
  const isSummaryView = isSummarySetup || isSummaryResult
  const isSummaryLoading = summaryStatus === 'loading'
  const isFlashcardsSetup = activeView === 'flashcards-setup'
  const isFlashcardsChapters = activeView === 'flashcards-chapters'
  const isFlashcardsReview = activeView === 'flashcards-review'
  const isFlashcardsView = isFlashcardsSetup || isFlashcardsChapters || isFlashcardsReview
  const isFlashcardsLoading = flashcardsStatus === 'loading'

  const handleTriggerRecentFlashcards = () => {
    if (isFlashcardsLoading) return
    setComingSoonTool(null)
    setFlashcardsTrigger('recent')
    awaitingFlashcardsRef.current = true
    onGenerateRecentFlashcards?.(false)
  }

  const handleTriggerChaptersFlashcards = () => {
    if (isFlashcardsLoading || flashcardsSelectedChapterIds.length === 0) return
    setComingSoonTool(null)
    setFlashcardsTrigger('chapters')
    awaitingFlashcardsRef.current = true
    onGenerateChaptersFlashcards?.(flashcardsSelectedChapterIds, false)
  }

  const handleOpenSavedFlashcards = () => {
    if (isFlashcardsLoading) return
    setComingSoonTool(null)
    const opened = onReviewSavedFlashcards?.()
    if (opened) {
      setActiveView('flashcards-review')
    }
  }

  const handleSelectFutureTool = (label: string, callback?: () => void) => {
    if (callback) {
      callback()
      return
    }
    setComingSoonTool(label)
  }

  const handleTriggerRecentSummary = () => {
    if (isSummaryLoading) return
    setComingSoonTool(null)
    setSummaryTrigger('recent')
    awaitingSummaryRef.current = true
    onGenerateRecentSummary?.(false)
  }

  const handleTriggerChapterSummary = () => {
    if (isSummaryLoading || !summarySelectedChapterId) return
    setComingSoonTool(null)
    setSummaryTrigger('chapter')
    awaitingSummaryRef.current = true
    onGenerateChapterSummary?.(summarySelectedChapterId, false)
  }

  const handleGenerateQuestionsFromSummary = () => {
    const targetChapterId =
      summaryData?.sourceMode === 'chapter' && summarySelectedChapterId
        ? summarySelectedChapterId
        : null
    onSelectChapter?.(targetChapterId)
    setComingSoonTool(null)
    setActiveView('questions')
    onGenerateQuestions?.(false, targetChapterId)
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[100] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Tutor IA · Modo Estudo"
        >
          {/* Backdrop */}
          <motion.div
            key="study-mode-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0b1015]/65 backdrop-blur-[2px]"
          />

          {/* Sidebar fixa ocupando 100vh sobrepondo tudo */}
          <motion.aside
            key="study-mode-panel"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-[101] flex h-screen h-dvh w-full max-w-[454px] flex-col items-start overflow-hidden border-l border-[#252d35] border-solid bg-[#0b1015] shadow-[-16px_0_48px_rgba(0,0,0,0.65)] sm:rounded-l-[16px]"
          >
            {/* Cabeçalho do Tutor IA */}
            <div className="relative flex w-full shrink-0 items-center gap-[12px] bg-[#10171f] px-[20px] py-[20px] sm:gap-[14px] sm:px-[32px] sm:py-[24px]">
              {activeView === 'questions' && (
                <button
                  type="button"
                  onClick={() => setActiveView('menu')}
                  aria-label="Voltar às ferramentas de estudo"
                  title="Voltar"
                  className="flex size-9 shrink-0 items-center justify-center rounded-[9px] border border-[#252d35] bg-[#0b1015] text-[#f4f1eb] transition-colors hover:bg-[#121a23] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
                >
                  <ChevronLeft className="size-4" />
                </button>
              )}

              {activeView === 'questions' ? <TutorQuestionsIcon /> : <StudyMenuHeaderIcon />}

              <div className="flex min-w-0 flex-1 flex-col gap-px not-italic text-[#f4f1eb]">
                <p className="w-full break-words font-label text-[16px] font-semibold leading-[24px]">
                  Tutor IA
                </p>
                <p
                  className={`w-full break-words font-label text-[13px] font-medium leading-[20px] ${
                    showMenu || isSummaryView || isFlashcardsView
                      ? 'text-[#f4f1eb]'
                      : 'text-[#9fa7b5]'
                  }`}
                >
                  {isSummaryResult
                    ? 'Resumo inteligente'
                    : isFlashcardsChapters || isFlashcardsReview
                      ? 'Flashcards inteligentes'
                      : showMenu || isSummarySetup || isFlashcardsSetup
                        ? 'Ferramentas de estudo'
                        : 'Verificação de aprendizado'}
                </p>
              </div>

              {(isSummaryView || isFlashcardsView) && (
                <button
                  type="button"
                  onClick={() => {
                    awaitingSummaryRef.current = false
                    awaitingFlashcardsRef.current = false
                    setComingSoonTool(null)
                    if (isSummaryResult) {
                      setActiveView('summary-setup')
                    } else if (isFlashcardsChapters || isFlashcardsReview) {
                      setActiveView('flashcards-setup')
                    } else {
                      setActiveView('menu')
                    }
                  }}
                  className="flex min-h-[44px] shrink-0 items-center justify-center rounded-[8px] border border-solid border-[#252d35] bg-[#0b1015] px-[14px] font-label text-[13px] font-medium text-[#f4f1eb] transition-colors hover:bg-[#121a23] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
                >
                  Voltar
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar Modo Estudo"
                title="Fechar"
                className="flex size-9 shrink-0 items-center justify-center rounded-[9px] border border-[#252d35] bg-[#0b1015] text-[#f4f1eb] transition-colors hover:bg-[#121a23] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
              >
                <X className="size-4" />
              </button>

              <div
                aria-hidden="true"
                className="absolute bottom-0 left-0 right-0 h-px bg-[#252d35]"
              />
            </div>

            {/* Corpo da Sidebar */}
            {showMenu ? (
              <>
                {/* Menu de estudo (Figma 173:813) */}
                <div className="flex min-h-0 w-full flex-1 flex-col gap-[28px] overflow-y-auto px-[24px] py-[28px] sm:px-[32px] sm:py-[34px]">
                  {/* Abertura do menu */}
                  <div className="flex w-full shrink-0 flex-col items-start gap-[14px]">
                    <div className="relative size-[52px] shrink-0">
                      <img
                        alt="Ilustração da Auditeca"
                        src={`${ASSET_BASE}/auditeca-illustration.png`}
                        className="pointer-events-none size-full object-contain"
                      />
                    </div>

                    <div className="flex w-full flex-col items-start gap-[6px] text-left text-[#f4f1eb]">
                      <h2 className="w-full break-words font-section text-[17px] font-semibold leading-[40px] sm:text-[25px] sm:leading-[50px]">
                        Como quer estudar?
                      </h2>
                      <p className="w-full break-words font-label text-[12px] font-normal leading-[22px] not-italic text-[#f4f1eb]">
                        Escolha uma ferramenta para entender ou revisar sua leitura.
                      </p>
                    </div>
                  </div>

                  {/* Ferramentas disponíveis */}
                  <div className="flex w-full shrink-0 flex-col items-start gap-[12px]">
                    <button
                      type="button"
                      onClick={() => {
                        setComingSoonTool(null)
                        onSelectSummary?.()
                        setActiveView('summary-setup')
                      }}
                      className="flex min-h-[95px] w-full shrink-0 items-center gap-[14px] rounded-[11px] border border-solid border-[#252d35] bg-[#10171f] px-[16px] py-[14px] text-left transition-colors hover:border-[#e09f4c]/45 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
                    >
                      <span
                        className="flex size-[34px] shrink-0 items-center justify-center rounded-[8px] bg-[#0b1015]"
                        aria-hidden="true"
                      >
                        <img
                          alt=""
                          src={`${ASSET_BASE}/summary-chapter.svg`}
                          className="block size-[18px] shrink-0"
                        />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-[3px] text-left text-[#f4f1eb]">
                        <span className="w-full break-words font-label text-[15px] font-semibold leading-[24px]">
                          Resumo inteligente por capítulo
                        </span>
                        <span className="w-full break-words font-label text-[12px] font-normal leading-[22px]">
                          Revise os principais acontecimentos, conceitos, personagens ou argumentos.
                        </span>
                      </span>
                      <img
                        alt=""
                        aria-hidden="true"
                        src={`${ASSET_BASE}/chevron-right.svg`}
                        className="block size-[16px] shrink-0"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setComingSoonTool(null)
                        onSelectFlashcards?.()
                        setActiveView('flashcards-setup')
                      }}
                      className="flex min-h-[95px] w-full shrink-0 items-center gap-[14px] rounded-[11px] border border-solid border-[#252d35] bg-[#10171f] px-[16px] py-[14px] text-left transition-colors hover:border-[#e09f4c]/45 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
                    >
                      <span
                        className="flex size-[34px] shrink-0 items-center justify-center rounded-[8px] bg-[#0b1015]"
                        aria-hidden="true"
                      >
                        <img
                          alt=""
                          src={`${ASSET_BASE}/flashcards.svg`}
                          className="block size-[18px] shrink-0"
                        />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-[3px] text-left text-[#f4f1eb]">
                        <span className="w-full break-words font-label text-[15px] font-semibold leading-[24px]">
                          Flashcards automáticos
                        </span>
                        <span className="w-full break-words font-label text-[12px] font-normal leading-[22px]">
                          Pratique com cartões de pergunta e resposta sobre os conceitos do livro.
                        </span>
                      </span>
                      <img
                        alt=""
                        aria-hidden="true"
                        src={`${ASSET_BASE}/chevron-right.svg`}
                        className="block size-[16px] shrink-0"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleSelectFutureTool('Mapa mental automático', onSelectMindMap)
                      }
                      className="flex min-h-[95px] w-full shrink-0 items-center gap-[14px] rounded-[11px] border border-solid border-[#252d35] bg-[#10171f] px-[16px] py-[14px] text-left transition-colors hover:border-[#e09f4c]/45 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
                    >
                      <span
                        className="flex size-[34px] shrink-0 items-center justify-center rounded-[8px] bg-[#0b1015]"
                        aria-hidden="true"
                      >
                        <img
                          alt=""
                          src={`${ASSET_BASE}/mind-map.svg`}
                          className="block size-[18px] shrink-0"
                        />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-[3px] text-left text-[#f4f1eb]">
                        <span className="w-full break-words font-label text-[15px] font-semibold leading-[24px]">
                          Mapa mental automático
                        </span>
                        <span className="w-full break-words font-label text-[12px] font-normal leading-[22px]">
                          Visualize os conceitos do capítulo e as conexões entre eles.
                        </span>
                      </span>
                      <img
                        alt=""
                        aria-hidden="true"
                        src={`${ASSET_BASE}/chevron-right.svg`}
                        className="block size-[16px] shrink-0"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setComingSoonTool(null)
                        setActiveView('questions')
                      }}
                      className="flex min-h-[101px] w-full shrink-0 items-center gap-[14px] rounded-[11px] border border-solid border-[#252d35] bg-[#10171f] px-[16px] py-[14px] text-left transition-colors hover:border-[#e09f4c]/45 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
                    >
                      <span
                        className="flex size-[34px] shrink-0 items-center justify-center rounded-[8px] bg-[#0b1015]"
                        aria-hidden="true"
                      >
                        <QuestionsCardIcon />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-[3px] text-left text-[#f4f1eb]">
                        <span className="w-full break-words font-label text-[15px] font-semibold leading-[24px]">
                          Gerar perguntas
                        </span>
                        <span className="w-full break-words font-label text-[12px] font-normal leading-[22px]">
                          Crie perguntas sobre o capítulo para testar o que você aprendeu.
                        </span>
                      </span>
                      <img
                        alt=""
                        aria-hidden="true"
                        src={`${ASSET_BASE}/chevron-right.svg`}
                        className="block size-[16px] shrink-0"
                      />
                    </button>
                  </div>

                  {comingSoonTool && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="w-full rounded-[10px] border border-[#252d35] bg-[#10171f] px-4 py-2.5 text-center font-label text-[13px] text-[#e09f4c]"
                    >
                      {comingSoonTool} · Em breve disponível
                    </div>
                  )}
                </div>

                {/* Rodapé da tela inicial */}
                <div className="flex w-full shrink-0 flex-col items-start bg-[#10171f]">
                  <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
                </div>
              </>
            ) : isSummarySetup || (isSummaryResult && !summaryData) ? (
              <>
                {/* Resumo Inteligente - Configuração (Figma 184:303) */}
                <div className="flex min-h-0 w-full flex-1 flex-col gap-[22px] overflow-y-auto px-[24px] py-[26px] sm:px-[32px] sm:py-[28px]">
                  {/* Abertura */}
                  <div className="flex w-full shrink-0 flex-col items-start gap-[6px] text-left text-[#f4f1eb]">
                    <h2 className="w-full break-words font-section text-[30px] font-semibold leading-[36px] sm:text-[34px] sm:leading-[40px]">
                      Resumo inteligente
                    </h2>
                    <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                      Escolha o conteúdo que deseja revisar.
                    </p>
                  </div>

                  {summaryStatus === 'error' && summaryError && (
                    <div
                      role="alert"
                      className="w-full shrink-0 rounded-[10px] border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-left"
                    >
                      <p className="font-label text-[13px] leading-[20px] text-rose-200">
                        {summaryError}
                      </p>
                    </div>
                  )}

                  {/* Card 1: Minha leitura recente */}
                  <section className="flex w-full shrink-0 flex-col gap-[14px] rounded-[12px] border border-solid border-[#252d35] bg-[#10171f] p-[20px]">
                    <div className="flex w-full items-start justify-between gap-[10px]">
                      <h3 className="min-w-0 flex-1 break-words font-section text-[22px] font-semibold leading-[28px] text-[#f4f1eb] sm:text-[24px] sm:leading-[30px]">
                        Minha leitura recente
                      </h3>
                      <span className="shrink-0 rounded-[6px] bg-[#0b1015] px-[9px] py-[4px] font-label text-[12px] font-medium leading-[16px] text-[#e09f4c]">
                        Recomendado
                      </span>
                    </div>

                    <p className="w-full break-words font-label text-[13px] font-normal leading-[20px] text-[#cfd6e2]">
                      Resuma o conteúdo desde sua última revisão ou leitura.
                    </p>

                    <div className="w-full rounded-[6px] bg-[#0b1015] px-[11px] py-[9px] font-label text-[13px] font-medium leading-[19px] text-[#f4f1eb]">
                      {recentReadingContext || 'Leitura atual em andamento'}
                    </div>

                    <button
                      type="button"
                      disabled={isSummaryLoading}
                      onClick={handleTriggerRecentSummary}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[8px] bg-[#e09f4c] px-4 font-label text-[13px] font-medium text-[#0b1015] transition-opacity hover:opacity-95 active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60 disabled:opacity-60"
                    >
                      {isSummaryLoading && summaryTrigger !== 'chapter' ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          <span>Gerando resumo…</span>
                        </>
                      ) : (
                        <span>Resumir minha leitura</span>
                      )}
                    </button>
                  </section>

                  {/* Card 2: Escolher capítulo */}
                  <section className="flex w-full shrink-0 flex-col gap-[14px] rounded-[12px] border border-solid border-[#252d35] bg-[#10171f] p-[20px]">
                    <div className="flex w-full flex-col gap-[4px]">
                      <h3 className="w-full break-words font-section text-[22px] font-semibold leading-[28px] text-[#f4f1eb] sm:text-[24px] sm:leading-[30px]">
                        Escolher capítulo
                      </h3>
                      <p className="w-full break-words font-label text-[13px] font-normal leading-[20px] text-[#cfd6e2]">
                        Selecione qualquer capítulo disponível no livro.
                      </p>
                    </div>

                    {availableChapters && availableChapters.length > 0 ? (
                      <div
                        role="radiogroup"
                        aria-label="Capítulos disponíveis para resumo"
                        className="flex max-h-[220px] w-full flex-col gap-[8px] overflow-y-auto pr-0.5"
                      >
                        {availableChapters.map((chapter) => {
                          const isSelected = summarySelectedChapterId === chapter.id
                          return (
                            <button
                              key={chapter.id}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              disabled={isSummaryLoading}
                              onClick={() => onSelectSummaryChapter?.(chapter.id)}
                              className={`flex min-h-[44px] w-full shrink-0 items-center gap-[11px] rounded-[8px] border border-solid bg-[#0b1015] px-[12px] py-[10px] text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c] disabled:opacity-60 ${
                                isSelected
                                  ? 'border-[#e09f4c]'
                                  : 'border-[#252d35] hover:border-[#e09f4c]/45'
                              }`}
                            >
                              {isSelected ? (
                                <span
                                  aria-hidden="true"
                                  className="flex size-[14px] shrink-0 items-center justify-center rounded-full border-[1.25px] border-[#e09f4c]"
                                >
                                  <span className="size-[7px] rounded-full bg-[#e09f4c]" />
                                </span>
                              ) : (
                                <img
                                  alt=""
                                  aria-hidden="true"
                                  src={`${ASSET_BASE}/radio-unselected.svg`}
                                  className="block size-[14px] shrink-0"
                                />
                              )}
                              <span className="min-w-0 flex-1 break-words font-label text-[13px] font-medium leading-[19px] text-[#f4f1eb]">
                                {chapter.title}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="w-full rounded-[8px] border border-solid border-[#252d35] bg-[#0b1015] px-[12px] py-[12px] font-label text-[13px] leading-[19px] text-[#9fa7b5]">
                        Nenhum capítulo disponível ainda. Avance na leitura ou use “Minha leitura recente”.
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!summarySelectedChapterId || isSummaryLoading}
                      onClick={handleTriggerChapterSummary}
                      className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[8px] px-4 font-label text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60 ${
                        summarySelectedChapterId
                          ? 'bg-[#e09f4c] text-[#0b1015] hover:opacity-95 active:opacity-90 disabled:opacity-60'
                          : 'cursor-not-allowed bg-[#252d35] text-[#f4f1eb] opacity-85'
                      }`}
                    >
                      {isSummaryLoading && summaryTrigger === 'chapter' ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          <span>Gerando resumo…</span>
                        </>
                      ) : (
                        <span>Resumir capítulo</span>
                      )}
                    </button>
                  </section>
                </div>

                <div className="flex w-full shrink-0 flex-col items-start bg-[#10171f]">
                  <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
                </div>
              </>
            ) : isSummaryResult && summaryData ? (
              <>
                {/* Resumo Inteligente - Resultado Estruturado (Figma 193:300) */}
                <div className="flex min-h-0 w-full flex-1 flex-col gap-[18px] overflow-y-auto px-[24px] pb-[30px] pt-[26px] sm:px-[32px]">
                  {/* Bloco de origem */}
                  <div className="flex w-full shrink-0 flex-col gap-[6px]">
                    <span className="font-label text-[13px] font-medium leading-[18px] text-[#e09f4c]">
                      Resumo inteligente
                    </span>
                    <h2 className="w-full break-words font-section text-[24px] font-semibold leading-[30px] text-[#f4f1eb] sm:text-[26px] sm:leading-[32px]">
                      {summaryData.scopeTitle}
                    </h2>
                    <p className="font-label text-[13px] font-medium leading-[19px] text-[#9fa7b5]">
                      {summaryData.bookTitle} · {summaryData.estimatedReadMinutes}{' '}
                      {summaryData.estimatedReadMinutes === 1 ? 'minuto' : 'minutos'} de leitura
                    </p>
                  </div>

                  <div aria-hidden="true" className="h-px w-full shrink-0 bg-[#252d35]" />

                  {/* 1. Resumo geral */}
                  <section className="flex w-full shrink-0 flex-col gap-[8px] rounded-[11px] border border-solid border-[#252d35] bg-[#10171f] px-[18px] py-[16px]">
                    <h3 className="font-section text-[18px] font-semibold leading-[24px] text-[#f4f1eb]">
                      1. Resumo geral
                    </h3>
                    <p className="font-label text-[14px] font-normal leading-[22px] text-[#f4f1eb]">
                      {summaryData.generalSummary}
                    </p>
                  </section>

                  {/* 2. Principais pontos */}
                  {summaryData.keyPoints.length > 0 && (
                    <section className="flex w-full shrink-0 flex-col gap-[10px]">
                      <h3 className="font-section text-[18px] font-semibold leading-[24px] text-[#f4f1eb]">
                        2. Principais pontos
                      </h3>
                      <ul className="flex w-full flex-col gap-[8px]">
                        {summaryData.keyPoints.map((point, idx) => (
                          <li key={idx} className="flex items-start gap-[10px]">
                            <span
                              aria-hidden="true"
                              className="shrink-0 font-label text-[15px] leading-[22px] text-[#e09f4c]"
                            >
                              •
                            </span>
                            <span className="min-w-0 flex-1 break-words font-label text-[14px] font-normal leading-[22px] text-[#f4f1eb]">
                              {point}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {/* 3. Conceitos importantes */}
                  {summaryData.importantConcepts.length > 0 && (
                    <section className="flex w-full shrink-0 flex-col gap-[10px]">
                      <h3 className="font-section text-[18px] font-semibold leading-[24px] text-[#f4f1eb]">
                        3. Conceitos importantes
                      </h3>
                      <div className="flex w-full flex-col">
                        {summaryData.importantConcepts.map((concept, idx) => (
                          <div key={`${concept.title}-${idx}`} className="flex flex-col">
                            {idx > 0 && (
                              <div aria-hidden="true" className="my-[12px] h-px w-full bg-[#252d35]" />
                            )}
                            <h4 className="break-words font-label text-[16px] font-semibold leading-[22px] text-[#f4f1eb]">
                              {concept.title}
                            </h4>
                            <p className="mt-[4px] break-words font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                              {concept.description}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* 4. O que você precisa lembrar */}
                  <section className="flex w-full shrink-0 flex-col gap-[4px] rounded-[11px] border border-solid border-[#252d35] bg-[#121a23] px-[18px] py-[16px]">
                    <h3 className="font-label text-[16px] font-semibold leading-[22px] text-[#e09f4c]">
                      4. O que você precisa lembrar
                    </h3>
                    <p className="break-words font-label text-[14px] font-normal leading-[22px] text-[#f4f1eb]">
                      {summaryData.mustRemember}
                    </p>
                  </section>
                </div>

                {/* Rodapé fixo com CTAs */}
                <div className="flex w-full shrink-0 flex-col gap-[10px] border-t border-solid border-[#252d35] bg-[#10171f] px-[24px] py-[20px] sm:px-[32px] sm:py-[22px]">
                  {comingSoonTool && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="w-full rounded-[8px] border border-[#252d35] bg-[#0b1015] px-3 py-2 text-center font-label text-[12px] text-[#e09f4c]"
                    >
                      {comingSoonTool} · Em breve disponível
                    </div>
                  )}
                  <div className="flex w-full gap-[12px]">
                    <button
                      type="button"
                      onClick={() => {
                        setComingSoonTool(null)
                        onSelectFlashcards?.()
                        setActiveView('flashcards-setup')
                      }}
                      className="flex min-h-[48px] flex-1 items-center justify-center rounded-[8px] border border-solid border-[#252d35] bg-[#0b1015] px-3 font-label text-[13px] font-medium text-[#f4f1eb] transition-colors hover:bg-[#121a23] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
                    >
                      Gerar flashcards
                    </button>
                    <button
                      type="button"
                      onClick={handleGenerateQuestionsFromSummary}
                      className="flex min-h-[48px] flex-1 items-center justify-center rounded-[8px] bg-[#e09f4c] px-3 font-label text-[13px] font-medium text-[#0b1015] transition-opacity hover:opacity-95 active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60"
                    >
                      Gerar perguntas
                    </button>
                  </div>
                </div>
              </>
            ) : isFlashcardsSetup || (isFlashcardsReview && !flashcardsDeck) ? (
              <>
                {/* Flashcards Inteligentes - Escolha (Figma 184:368) */}
                <div className="flex min-h-0 w-full flex-1 flex-col gap-[20px] overflow-y-auto px-[24px] py-[26px] sm:px-[32px] sm:py-[28px]">
                  <div className="flex w-full shrink-0 flex-col items-start gap-[4px] text-left text-[#f4f1eb]">
                    <h2 className="w-full break-words font-section text-[30px] font-semibold leading-[36px] sm:text-[34px] sm:leading-[40px]">
                      Flashcards inteligentes
                    </h2>
                    <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                      Transforme sua leitura em cartões de aprendizagem.
                    </p>
                  </div>

                  {flashcardsStatus === 'error' && flashcardsError && (
                    <div
                      role="alert"
                      className="w-full shrink-0 rounded-[10px] border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-left"
                    >
                      <p className="font-label text-[13px] leading-[20px] text-rose-200">
                        {flashcardsError}
                      </p>
                    </div>
                  )}

                  {/* Card 1: Conteúdo da minha leitura */}
                  <section className="flex w-full shrink-0 flex-col gap-[14px] rounded-[12px] border border-solid border-[#252d35] bg-[#10171f] p-[20px]">
                    <h3 className="w-full break-words font-section text-[22px] font-semibold leading-[28px] text-[#f4f1eb] sm:text-[24px] sm:leading-[30px]">
                      Conteúdo da minha leitura
                    </h3>
                    <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                      Gere cartões com base nos capítulos e trechos que você já leu.
                    </p>

                    <div className="flex w-full items-center gap-[10px] rounded-[6px] bg-[#0b1015] px-[11px] py-[9px]">
                      <p className="min-w-0 flex-1 break-words font-label text-[13px] font-medium leading-[20px] text-[#f4f1eb]">
                        {recentReadingContext || 'Leitura atual em andamento'}
                      </p>
                      <span className="shrink-0 rounded-[6px] bg-[#0b1015] px-[9px] py-[4px] font-label text-[12px] font-normal leading-[18px] text-[#e09f4c]">
                        Recomendado
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isFlashcardsLoading}
                      onClick={handleTriggerRecentFlashcards}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[8px] bg-[#e09f4c] px-[14px] py-[9px] font-label text-[13px] font-medium text-[#0b1015] transition-opacity hover:opacity-95 active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60 disabled:opacity-60"
                    >
                      {isFlashcardsLoading && flashcardsTrigger !== 'chapters' ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          <span>Gerando flashcards…</span>
                        </>
                      ) : (
                        <span>Gerar flashcards</span>
                      )}
                    </button>
                  </section>

                  {/* Card 2: Escolher capítulos */}
                  <section className="flex w-full shrink-0 flex-col gap-[14px] rounded-[12px] border border-solid border-[#252d35] bg-[#10171f] p-[20px]">
                    <div className="flex w-full flex-col gap-[4px]">
                      <h3 className="w-full break-words font-section text-[22px] font-semibold leading-[28px] text-[#f4f1eb] sm:text-[24px] sm:leading-[30px]">
                        Escolher capítulos
                      </h3>
                      <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                        Selecione capítulos específicos para criar seus cartões.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isFlashcardsLoading}
                      onClick={() => {
                        setComingSoonTool(null)
                        setActiveView('flashcards-chapters')
                      }}
                      className="flex min-h-[48px] w-full items-center justify-center rounded-[8px] border border-solid border-[#252d35] bg-[#0b1015] px-[14px] py-[9px] font-label text-[13px] font-medium text-[#f4f1eb] transition-colors hover:border-[#e09f4c]/45 hover:bg-[#121a23] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c] disabled:opacity-60"
                    >
                      Selecionar capítulos
                    </button>
                  </section>

                  {/* Card 3: Revisar meus flashcards */}
                  <section className="flex w-full shrink-0 flex-col gap-[14px] rounded-[12px] border border-solid border-[#252d35] bg-[#10171f] p-[20px]">
                    <div className="flex w-full flex-col gap-[4px]">
                      <h3 className="w-full break-words font-section text-[22px] font-semibold leading-[28px] text-[#f4f1eb] sm:text-[24px] sm:leading-[30px]">
                        Revisar meus flashcards
                      </h3>
                      <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                        Continue estudando com cartões que você já criou anteriormente.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isFlashcardsLoading}
                      onClick={handleOpenSavedFlashcards}
                      className={`flex min-h-[48px] w-full items-center justify-center rounded-[8px] border border-solid border-[#252d35] bg-[#0b1015] px-[14px] py-[9px] font-label text-[13px] font-medium text-[#f4f1eb] transition-colors hover:border-[#e09f4c]/45 hover:bg-[#121a23] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c] disabled:opacity-60 ${
                        !flashcardsHasSavedDeck ? 'opacity-80' : ''
                      }`}
                    >
                      Revisar flashcards
                    </button>
                  </section>
                </div>

                <div className="flex w-full shrink-0 flex-col items-start bg-[#10171f]">
                  <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
                </div>
              </>
            ) : isFlashcardsChapters ? (
              <>
                {/* Flashcards Inteligentes - Selecionar Capítulos (Figma 195:307) */}
                <div className="flex min-h-0 w-full flex-1 flex-col gap-[24px] overflow-y-auto px-[24px] py-[26px] sm:px-[32px] sm:py-[28px]">
                  <div className="flex w-full shrink-0 flex-col items-start gap-[8px] text-left">
                    <span className="font-label text-[13px] font-medium leading-[20px] text-[#e09f4c]">
                      Flashcards inteligentes
                    </span>
                    <h2 className="w-full break-words font-section text-[30px] font-semibold leading-[36px] text-[#f4f1eb] sm:text-[34px] sm:leading-[40px]">
                      Selecionar capítulos
                    </h2>
                    <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                      Escolha um ou mais capítulos para gerar seus flashcards.
                    </p>
                  </div>

                  {flashcardsStatus === 'error' && flashcardsError && (
                    <div
                      role="alert"
                      className="w-full shrink-0 rounded-[10px] border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-left"
                    >
                      <p className="font-label text-[13px] leading-[20px] text-rose-200">
                        {flashcardsError}
                      </p>
                    </div>
                  )}

                  <div className="flex w-full shrink-0 flex-col gap-[12px]">
                    <h3 className="w-full break-words font-section text-[22px] font-semibold leading-[28px] text-[#f4f1eb] sm:text-[24px] sm:leading-[30px]">
                      Capítulos do livro
                    </h3>

                    {availableChapters && availableChapters.length > 0 ? (
                      <div className="flex w-full flex-col gap-[12px]">
                        {availableChapters.map((chapter, idx) => {
                          const isSelected = flashcardsSelectedChapterIds.includes(chapter.id)
                          const { caption, heading } = splitChapterLabel(chapter.title, idx)
                          return (
                            <button
                              key={chapter.id}
                              type="button"
                              role="checkbox"
                              aria-checked={isSelected}
                              disabled={isFlashcardsLoading}
                              onClick={() => onToggleFlashcardsChapter?.(chapter.id)}
                              className={`flex min-h-[82px] w-full shrink-0 items-center gap-[14px] rounded-[10px] border border-solid px-[18px] py-[16px] text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c] disabled:opacity-60 ${
                                isSelected
                                  ? 'border-[#e09f4c] bg-[#121a23]'
                                  : 'border-[#252d35] bg-[#10171f] hover:border-[#e09f4c]/45'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`flex size-[22px] shrink-0 items-center justify-center rounded-[5px] border border-solid border-[#e09f4c] font-label text-[13px] font-medium leading-[20px] ${
                                  isSelected
                                    ? 'bg-[#e09f4c] text-[#0b1015]'
                                    : 'bg-[#0b1015] text-transparent'
                                }`}
                              >
                                ✓
                              </span>
                              <span className="flex min-w-0 flex-1 flex-col gap-[2px] text-[#f4f1eb]">
                                <span className="w-full break-words font-label text-[12px] font-normal leading-[18px] text-[#cfd6e2]">
                                  {caption}
                                </span>
                                <span className="w-full break-words font-label text-[16px] font-semibold leading-[24px]">
                                  {heading}
                                </span>
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="w-full rounded-[10px] border border-solid border-[#252d35] bg-[#10171f] px-[18px] py-[16px] font-label text-[13px] leading-[20px] text-[#9fa7b5]">
                        Nenhum capítulo disponível ainda. Avance na leitura ou volte e use “Conteúdo da minha leitura”.
                      </div>
                    )}
                  </div>

                  {/* Seleção atual */}
                  <div className="flex w-full shrink-0 flex-col gap-[4px] rounded-[12px] border border-solid border-[#252d35] bg-[#10171f] px-[20px] py-[18px] text-[#f4f1eb]">
                    <p className="font-label text-[16px] font-semibold leading-[24px]">
                      {flashcardsSelectedChapterIds.length === 0
                        ? 'Nenhum capítulo selecionado'
                        : flashcardsSelectedChapterIds.length === 1
                          ? '1 capítulo selecionado'
                          : `${flashcardsSelectedChapterIds.length} capítulos selecionados`}
                    </p>
                    <p className="font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                      {formatSelectedChaptersList(
                        availableChapters ?? [],
                        flashcardsSelectedChapterIds
                      )}
                    </p>
                  </div>
                </div>

                {/* Rodapé fixo: Gerar flashcards */}
                <div className="flex w-full shrink-0 border-t border-solid border-[#252d35] bg-[#10171f] px-[24px] py-[20px] sm:px-[32px] sm:py-[22px]">
                  <button
                    type="button"
                    disabled={flashcardsSelectedChapterIds.length === 0 || isFlashcardsLoading}
                    onClick={handleTriggerChaptersFlashcards}
                    className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[8px] px-[14px] py-[10px] font-label text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60 ${
                      flashcardsSelectedChapterIds.length > 0
                        ? 'bg-[#e09f4c] text-[#0b1015] hover:opacity-95 active:opacity-90 disabled:opacity-60'
                        : 'cursor-not-allowed bg-[#252d35] text-[#f4f1eb] opacity-85'
                    }`}
                  >
                    {isFlashcardsLoading && flashcardsTrigger === 'chapters' ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        <span>Gerando flashcards…</span>
                      </>
                    ) : (
                      <span>Gerar flashcards</span>
                    )}
                  </button>
                </div>
              </>
            ) : isFlashcardsReview && flashcardsDeck ? (
              <>
                {/* Flashcards Inteligentes - Revisão (Figma 195:314) */}
                <div className="flex min-h-0 w-full flex-1 flex-col gap-[24px] overflow-y-auto px-[24px] py-[26px] sm:px-[32px] sm:py-[28px]">
                  {/* Introdução */}
                  <div className="flex w-full shrink-0 flex-col items-start gap-[8px] text-left">
                    <span className="font-label text-[13px] font-medium leading-[20px] text-[#e09f4c]">
                      Flashcards inteligentes
                    </span>
                    <h2 className="w-full break-words font-section text-[30px] font-semibold leading-[36px] text-[#f4f1eb] sm:text-[34px] sm:leading-[40px]">
                      Revisar flashcards
                    </h2>
                    <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                      {flashcardsDeck.scopeTitle}
                    </p>
                  </div>

                  {/* Progresso da revisão */}
                  <div className="flex w-full shrink-0 flex-col gap-[8px]">
                    <p className="font-label text-[13px] font-medium leading-[20px] text-[#e09f4c]">
                      {flashcardsIsCompleted
                        ? `Revisão concluída (${flashcardsTotalCards} de ${flashcardsTotalCards})`
                        : `Cartão ${flashcardsCurrentNumber} de ${flashcardsTotalCards}`}
                    </p>
                    <div className="flex w-full gap-[5px]">
                      {Array.from({ length: Math.max(1, flashcardsTotalCards) }).map((_, idx) => {
                        const isFilled = flashcardsIsCompleted || idx < flashcardsCurrentNumber
                        return (
                          <div
                            key={idx}
                            className={`h-[4px] flex-1 transition-colors ${
                              isFilled ? 'bg-[#e09f4c]' : 'bg-[#252d35]'
                            }`}
                          />
                        )
                      })}
                    </div>
                  </div>

                  {flashcardsIsCompleted || !flashcardsCurrentCard ? (
                    <section className="flex w-full shrink-0 flex-col gap-[13px] rounded-[12px] border border-solid border-[#252d35] bg-[#121a23] p-[24px]">
                      <span className="font-label text-[13px] font-medium leading-[20px] text-[#e09f4c]">
                        Sessão finalizada
                      </span>
                      <h3 className="font-section text-[24px] font-semibold leading-[32px] text-[#f4f1eb]">
                        Você revisou todos os cartões!
                      </h3>
                      <p className="font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                        Todos os {flashcardsTotalCards} flashcards deste conjunto foram marcados como dominados. Você pode reiniciar a revisão ou gerar novos cartões.
                      </p>
                    </section>
                  ) : (
                    <>
                      {/* Cartão 3D com giro para revelar a resposta */}
                      <div
                        className="w-full shrink-0"
                        style={{ perspective: 1200 }}
                      >
                        <motion.div
                          role="button"
                          tabIndex={0}
                          aria-pressed={isFlashcardFlipped}
                          aria-label={
                            isFlashcardFlipped
                              ? 'Cartão virado com resposta revelada. Clique para voltar à pergunta.'
                              : 'Cartão com pergunta. Clique para virar e mostrar a resposta.'
                          }
                          onClick={() => setIsFlashcardFlipped((prev) => !prev)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              setIsFlashcardFlipped((prev) => !prev)
                            }
                          }}
                          animate={{ rotateY: isFlashcardFlipped ? 180 : 0 }}
                          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                          style={{ transformStyle: 'preserve-3d' }}
                          className="relative grid w-full cursor-pointer select-none rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/70"
                        >
                          {/* Frente: apenas a pergunta */}
                          <section
                            style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
                            className="col-start-1 row-start-1 flex h-auto w-full flex-col justify-between gap-[16px] rounded-[12px] border border-solid border-[#252d35] bg-[#121a23] p-[24px] transition-colors hover:border-[#e09f4c]/45"
                          >
                            <div className="flex flex-col gap-[13px]">
                              <p className="font-label text-[13px] font-medium leading-[20px] text-[#e09f4c]">
                                Pergunta
                              </p>
                              <h3 className="w-full break-words font-section text-[24px] font-semibold leading-[32px] text-[#f4f1eb] sm:text-[26px] sm:leading-[34px]">
                                {flashcardsCurrentCard.question}
                              </h3>
                            </div>
                          </section>

                          {/* Verso: pergunta + resposta revelada (Figma 195:314) */}
                          <section
                            style={{
                              backfaceVisibility: 'hidden',
                              WebkitBackfaceVisibility: 'hidden',
                              transform: 'rotateY(180deg)',
                            }}
                            className="col-start-1 row-start-1 flex min-h-[210px] w-full flex-col gap-[13px] rounded-[12px] border border-solid border-[#e09f4c]/40 bg-[#121a23] p-[24px]"
                          >
                            <p className="font-label text-[13px] font-medium leading-[20px] text-[#e09f4c]">
                              Pergunta
                            </p>
                            <h3 className="w-full break-words font-section text-[22px] font-semibold leading-[30px] text-[#f4f1eb] sm:text-[24px] sm:leading-[32px]">
                              {flashcardsCurrentCard.question}
                            </h3>
                            <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
                            <p className="font-label text-[13px] font-medium leading-[20px] text-[#e09f4c]">
                              Resposta revelada
                            </p>
                            <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] text-[#f4f1eb]">
                              {flashcardsCurrentCard.answer}
                            </p>
                          </section>
                        </motion.div>
                      </div>

                      {/* Orientação de revisão */}
                      <div className="flex w-full shrink-0 flex-col gap-[5px] text-[#f4f1eb]">
                        {isFlashcardFlipped ? (
                          <>
                            <p className="font-label text-[16px] font-semibold leading-[24px]">
                              Você lembrou da resposta?
                            </p>
                            <p className="font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                              Use Revisar de novo se quiser praticar este cartão mais uma vez.
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="font-label text-[16px] font-semibold leading-[24px]">
                              Pense na resposta primeiro
                            </p>
                            <p className="font-label text-[14px] font-normal leading-[22px] text-[#cfd6e2]">
                              Clique no cartão ou no botão abaixo para girar e conferir a resposta.
                            </p>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Rodapé fixo: Ações de estudo */}
                <div className="flex w-full shrink-0 gap-[12px] border-t border-solid border-[#252d35] bg-[#10171f] px-[24px] py-[20px] sm:px-[32px] sm:py-[22px]">
                  {flashcardsIsCompleted || !flashcardsCurrentCard ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsFlashcardFlipped(false)
                          onRestartFlashcardsReview?.()
                        }}
                        className="flex min-h-[48px] flex-1 items-center justify-center rounded-[8px] border border-solid border-[#252d35] bg-[#0b1015] px-[14px] py-[10px] font-label text-[13px] font-medium text-[#f4f1eb] transition-colors hover:bg-[#121a23] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
                      >
                        Revisar novamente
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveView('flashcards-setup')}
                        className="flex min-h-[48px] flex-1 items-center justify-center rounded-[8px] bg-[#e09f4c] px-[14px] py-[10px] font-label text-[13px] font-medium text-[#0b1015] transition-opacity hover:opacity-95 active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60"
                      >
                        Novos flashcards
                      </button>
                    </>
                  ) : !isFlashcardFlipped ? (
                    <button
                      type="button"
                      onClick={() => setIsFlashcardFlipped(true)}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[8px] bg-[#e09f4c] px-[14px] py-[10px] font-label text-[13px] font-medium text-[#0b1015] transition-opacity hover:opacity-95 active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60"
                    >
                      <RotateCw className="size-4" aria-hidden="true" />
                      <span>Mostrar resposta</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsFlashcardFlipped(false)
                          onFlashcardReviewAgain?.()
                        }}
                        className="flex min-h-[48px] flex-1 items-center justify-center rounded-[8px] border border-solid border-[#252d35] bg-[#0b1015] px-[14px] py-[10px] font-label text-[13px] font-medium text-[#f4f1eb] transition-colors hover:bg-[#121a23] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c]"
                      >
                        Revisar de novo
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsFlashcardFlipped(false)
                          onFlashcardKnown?.()
                        }}
                        className="flex min-h-[48px] flex-1 items-center justify-center rounded-[8px] bg-[#e09f4c] px-[14px] py-[10px] font-label text-[13px] font-medium text-[#0b1015] transition-opacity hover:opacity-95 active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60"
                      >
                        Já sei
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : effectiveStatus === 'quiz' && currentQuestion ? (
              <>
                <div className="flex min-h-0 w-full flex-1 flex-col gap-5 overflow-y-auto px-[20px] py-[24px] sm:px-[32px]">
                  {/* Barra de progresso e tópico */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-[#e09f4c]">
                        Pergunta {currentIndex + 1} de {totalQuestions}
                      </span>
                      {quiz?.topic && (
                        <span className="max-w-[60%] truncate text-[#9fa7b5]" title={quiz.topic}>
                          {quiz.topic}
                        </span>
                      )}
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#161f29]">
                      <div
                        className="h-full rounded-full bg-[#e09f4c] transition-all duration-300"
                        style={{ width: `${((currentIndex + 1) / totalQuestions) * 100}%` }}
                      />
                    </div>
                  </div>

                  {/* Enunciado */}
                  <h2 className="font-section text-[18px] font-semibold leading-[26px] text-[#f4f1eb]">
                    {currentQuestion.question}
                  </h2>

                  {/* Alternativas A-D */}
                  <div className="flex flex-col gap-2.5">
                    {currentQuestion.options.map((optionText, optIdx) => {
                      const isThisSelected = selectedOption === optIdx
                      const isThisCorrect = currentQuestion.correctIndex === optIdx

                      let optionStyle =
                        'border-[#252d35] bg-[#10171f] text-[#f4f1eb] hover:border-[#e09f4c]/50 hover:bg-[#141d27]'
                      if (isAnswered) {
                        if (isThisCorrect) {
                          optionStyle =
                            'border-emerald-500/60 bg-emerald-500/12 text-[#f4f1eb]'
                        } else if (isThisSelected) {
                          optionStyle =
                            'border-rose-500/60 bg-rose-500/12 text-[#f4f1eb]'
                        } else {
                          optionStyle =
                            'border-[#252d35]/60 bg-[#0e141b] text-[#8e9aa9] opacity-70'
                        }
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={isAnswered}
                          onClick={() => onSelectAnswer?.(optIdx)}
                          className={`flex w-full items-start gap-3 rounded-[12px] border px-3.5 py-3 text-left transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e09f4c] disabled:cursor-default ${optionStyle}`}
                        >
                          <span
                            className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[7px] border text-xs font-semibold ${
                              isAnswered && isThisCorrect
                                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                                : isAnswered && isThisSelected
                                  ? 'border-rose-400/50 bg-rose-500/20 text-rose-300'
                                  : 'border-[#252d35] bg-[#0b1015] text-[#e09f4c]'
                            }`}
                          >
                            {OPTION_LETTERS[optIdx]}
                          </span>
                          <span className="min-w-0 flex-1 font-label text-[14px] leading-[21px]">
                            {optionText}
                          </span>
                          {isAnswered && isThisCorrect && (
                            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                          )}
                          {isAnswered && isThisSelected && !isThisCorrect && (
                            <XCircle className="mt-0.5 size-4 shrink-0 text-rose-400" />
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {/* Explicação instantânea do Tutor (0 tokens extras) */}
                  {isAnswered && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className="rounded-[12px] border border-[#252d35] bg-[#121a23] p-4"
                    >
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#e09f4c]">
                        {selectedOption === currentQuestion.correctIndex
                          ? 'Correto!'
                          : 'Explicação do Tutor'}
                      </p>
                      <p className="font-label text-[13px] leading-[20px] text-[#e5e1d8]">
                        {currentQuestion.explanation}
                      </p>
                    </motion.div>
                  )}
                </div>

                {/* Rodapé com botão Próxima / Ver Resultado */}
                <div className="flex w-full shrink-0 flex-col bg-[#10171f]">
                  <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
                  <div className="px-[20px] py-[16px] sm:px-[32px]">
                    <button
                      type="button"
                      disabled={!isAnswered}
                      onClick={onNextQuestion}
                      className="flex min-h-[48px] w-full items-center justify-center rounded-[10px] border border-black bg-[#e09f4c] px-4 font-label text-[15px] font-semibold text-[#121a23] transition-opacity hover:opacity-95 disabled:opacity-40"
                    >
                      {isLastQuestion ? 'Ver Resultado' : 'Próxima Pergunta'}
                    </button>
                  </div>
                </div>
              </>
            ) : effectiveStatus === 'summary' && quiz ? (
              <>
                <div className="flex min-h-0 w-full flex-1 flex-col gap-5 overflow-y-auto px-[20px] py-[24px] sm:px-[32px]">
                  {/* Placar */}
                  <div className="flex flex-col items-center gap-2 rounded-[14px] border border-[#252d35] bg-[#10171f] px-5 py-6 text-center">
                    <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#e09f4c]">
                      Revisão concluída
                    </span>
                    <p className="font-section text-[34px] font-bold leading-none text-[#f4f1eb]">
                      {score} / {quiz.questions.length}
                    </p>
                    <p className="font-label text-[13px] text-[#9fa7b5]">
                      {score === quiz.questions.length
                        ? 'Excelente retenção do trecho lido!'
                        : score >= Math.ceil(quiz.questions.length / 2)
                          ? 'Bom progresso! Vale revisar os detalhes abaixo.'
                          : 'Boa prática! Reveja os pontos principais abaixo.'}
                    </p>
                  </div>

                  {/* Lista resumida das questões */}
                  <div className="flex flex-col gap-2.5">
                    {quiz.questions.map((q, idx) => {
                      const userChoice = answers[idx]
                      const isRight = userChoice === q.correctIndex
                      return (
                        <div
                          key={q.id}
                          className="rounded-[12px] border border-[#252d35] bg-[#10171f] p-3.5"
                        >
                          <div className="flex items-start gap-2.5">
                            {isRight ? (
                              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                            ) : (
                              <XCircle className="mt-0.5 size-4 shrink-0 text-rose-400" />
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="font-label text-[13px] font-medium leading-[19px] text-[#f4f1eb]">
                                {idx + 1}. {q.question}
                              </p>
                              {!isRight && (
                                <p className="font-label text-[12px] text-emerald-300/90">
                                  Resposta correta: {q.options[q.correctIndex]}
                                </p>
                              )}
                              <p className="font-label text-[12px] leading-[18px] text-[#9fa7b5]">
                                {q.explanation}
                              </p>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Rodapé do resultado */}
                <div className="flex w-full shrink-0 flex-col bg-[#10171f]">
                  <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
                  <div className="flex flex-col gap-2.5 px-[20px] py-[16px] sm:px-[32px]">
                    <button
                      type="button"
                      onClick={() => onGenerateQuestions?.(true)}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] border border-black bg-[#e09f4c] px-4 font-label text-[15px] font-semibold text-[#121a23] transition-opacity hover:opacity-95"
                    >
                      <RotateCw className="size-4" />
                      <span>Gerar Novas Perguntas</span>
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="flex min-h-[42px] w-full items-center justify-center rounded-[10px] border border-[#252d35] bg-[#0b1015] px-4 font-label text-[14px] font-medium text-[#f4f1eb] transition-colors hover:bg-[#121a23]"
                    >
                      Voltar à Leitura
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Boas-vindas / Carregando / Erro */}
                <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-[24px] overflow-y-auto px-[24px] py-[24px] sm:px-[32px]">
                  <div className="relative size-[136px] shrink-0">
                    <img
                      alt="Ilustração da Auditeca"
                      src={`${ASSET_BASE}/auditeca-illustration.png`}
                      className="pointer-events-none size-full object-contain"
                    />
                  </div>

                  <div className="flex w-full max-w-[390px] flex-col items-center gap-[10px] text-center text-[#f4f1eb]">
                    <h2 className="w-full break-words font-section text-[24px] font-semibold leading-[32px] sm:text-[28px] sm:leading-[36px]">
                      Vamos revisar o capítulo?
                    </h2>
                    <p className="w-full break-words font-label text-[14px] font-normal leading-[22px] not-italic text-[#cfd6e2]">
                      Responda a {questionCount} perguntas sobre o que você acabou de ler.
                    </p>
                  </div>

                  {/* Seletor de capítulo já lido (anti-spoiler) */}
                  {availableChapters && availableChapters.length > 0 && onSelectChapter && (
                    <div className="flex w-full max-w-[390px] flex-col gap-1.5 text-left">
                      <label
                        htmlFor="study-chapter-select"
                        className="font-label text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9fa7b5]"
                      >
                        Foco da revisão
                      </label>
                      <div className="relative">
                        <select
                          id="study-chapter-select"
                          disabled={effectiveStatus === 'loading'}
                          value={selectedChapterId ?? ''}
                          onChange={(e) => onSelectChapter(e.target.value ? e.target.value : null)}
                          className="w-full appearance-none rounded-[10px] border border-[#252d35] bg-[#10171f] py-2.5 pl-3.5 pr-9 font-label text-[13px] font-medium text-[#f4f1eb] outline-none transition-colors hover:border-[#e09f4c]/50 focus:border-[#e09f4c] focus:ring-1 focus:ring-[#e09f4c] disabled:opacity-60"
                        >
                          <option value="" className="bg-[#10171f] text-[#f4f1eb]">
                            Trecho atual
                          </option>
                          {availableChapters.map((ch) => (
                            <option
                              key={ch.id}
                              value={ch.id}
                              className="bg-[#10171f] text-[#f4f1eb]"
                            >
                              {ch.title}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#e09f4c]"
                        />
                      </div>
                    </div>
                  )}

                  {/* Seletor discreto de 3 a 5 perguntas */}
                  {onSelectQuestionCount && (
                    <div
                      className="flex items-center gap-1.5 rounded-[10px] border border-[#252d35] bg-[#10171f] p-1"
                      role="group"
                      aria-label="Quantidade de perguntas"
                    >
                      {QUESTION_COUNTS.map((count) => {
                        const selected = questionCount === count
                        return (
                          <button
                            key={count}
                            type="button"
                            disabled={effectiveStatus === 'loading'}
                            onClick={() => onSelectQuestionCount(count)}
                            aria-pressed={selected}
                            className={`rounded-[7px] px-3 py-1.5 font-label text-xs font-semibold transition-colors ${
                              selected
                                ? 'bg-[#e09f4c] text-[#121a23]'
                                : 'text-[#9fa7b5] hover:text-[#f4f1eb]'
                            }`}
                          >
                            {count} perguntas
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {effectiveStatus === 'error' && error && (
                    <div className="w-full rounded-[10px] border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-center">
                      <p className="font-label text-[13px] leading-[20px] text-rose-200">
                        {error}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={effectiveStatus === 'loading'}
                    onClick={() => onGenerateQuestions?.(false)}
                    className="flex min-h-[52px] w-full shrink-0 items-center justify-center rounded-[10px] border border-solid border-black bg-[#e09f4c] px-4 transition-opacity hover:opacity-95 active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e09f4c]/60 disabled:opacity-60"
                  >
                    <span className="font-label text-[16px] font-semibold leading-[24px] not-italic text-[#121a23] whitespace-nowrap">
                      {effectiveStatus === 'loading'
                        ? 'Gerando Perguntas…'
                        : effectiveStatus === 'error'
                          ? 'Tentar Novamente'
                          : 'Gerar as Perguntas'}
                    </span>
                  </button>
                </div>

                {/* Rodapé da tela inicial */}
                <div className="flex w-full shrink-0 flex-col items-start bg-[#10171f]">
                  <div aria-hidden="true" className="h-px w-full bg-[#252d35]" />
                </div>
              </>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}

export default StudyModeSidebar
