'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Copy, Languages, RotateCw, X } from 'lucide-react'
import { AiOptionsBar } from '@/components/ai-options-bar'
import { HighlighterToolbar } from '@/components/bookmarks/highlighter-toolbar'
import {
  TutorExplanationCard,
  type TutorExplanationData,
} from '@/components/tutor-explanation-card'
import type { TextSelectionState } from '@/hooks/use-text-selection'
import { useTranslation } from '@/hooks/use-translation'
import type { BookmarkCategoryId } from '@/types/bookmark'

interface SelectionTranslatorPopoverProps {
  selection: TextSelectionState | null
  onClose: () => void
  activePen?: BookmarkCategoryId | null
  onSelectPen?: (categoryId: BookmarkCategoryId | null) => void
  onApplyHighlight?: (selection: TextSelectionState, categoryId: BookmarkCategoryId) => void | Promise<void>
  onExplain?: (selectedText: string) => void
  isExplaining?: boolean
  tutorData?: TutorExplanationData | null
  tutorRawText?: string | null
  tutorError?: string | null
  onRetryExplain?: (selectedText: string) => void
  onCreateQuestions?: (selectedText: string) => void
}

type PopoverMode = 'bar' | 'highlight' | 'translate' | 'tutor'

const VIEWPORT_PADDING = 12
const SIDE_GAP = 14
const DESKTOP_BREAKPOINT = 640
const DESKTOP_BAR_WIDTH = 396
const MOBILE_BAR_WIDTH = 304
const HIGHLIGHTER_MAX_WIDTH = 520
const TUTOR_CARD_MAX_WIDTH = 340
const TUTOR_ESTIMATED_HEIGHT = 270
const CARD_MAX_WIDTH = 340

export function SelectionTranslatorPopover({
  selection,
  onClose,
  activePen = null,
  onSelectPen,
  onApplyHighlight,
  onExplain,
  isExplaining = false,
  tutorData = null,
  tutorRawText = null,
  tutorError = null,
  onRetryExplain,
  onCreateQuestions,
}: SelectionTranslatorPopoverProps) {
  const [mode, setMode] = useState<PopoverMode>('bar')
  const [copied, setCopied] = useState(false)
  const dragConstraintsRef = useRef<HTMLDivElement>(null)
  const { status, translatedText, error, translate, reset } = useTranslation()

  // Reset popover back to options bar whenever the selected text changes
  useEffect(() => {
    setMode('bar')
    setCopied(false)
    reset()
  }, [selection?.text, reset])

  // Keep options bar visible ("Explicando…") while generating, then switch smoothly to Tutor card
  useEffect(() => {
    if (isExplaining) {
      setMode('bar')
    } else if (tutorData || tutorRawText || tutorError) {
      setMode('tutor')
    }
  }, [isExplaining, tutorData, tutorRawText, tutorError])

  const position = useMemo(() => {
    if (!selection || typeof window === 'undefined') return null

    const vw = window.innerWidth
    const vh = window.innerHeight
    const isDesktop = vw >= DESKTOP_BREAKPOINT
    const maxViewportWidth = vw - VIEWPORT_PADDING * 2
    const barWidth = isDesktop
      ? DESKTOP_BAR_WIDTH
      : Math.min(MOBILE_BAR_WIDTH, maxViewportWidth)
    const popoverWidth =
      mode === 'translate'
        ? Math.min(CARD_MAX_WIDTH, maxViewportWidth)
        : mode === 'tutor'
          ? Math.min(TUTOR_CARD_MAX_WIDTH, maxViewportWidth)
          : mode === 'highlight'
            ? Math.min(HIGHLIGHTER_MAX_WIDTH, maxViewportWidth)
            : barWidth
    const halfWidth = popoverWidth / 2
    const centerX = selection.rect.left + selection.rect.width / 2
    const clampedLeft = Math.max(
      VIEWPORT_PADDING,
      Math.min(vw - popoverWidth - VIEWPORT_PADDING, centerX - halfWidth)
    )

    if (mode === 'tutor') {
      const spaceRight = vw - selection.rect.right - VIEWPORT_PADDING
      const spaceLeft = selection.rect.left - VIEWPORT_PADDING
      const alignedTop = Math.max(
        VIEWPORT_PADDING,
        Math.min(vh - TUTOR_ESTIMATED_HEIGHT - VIEWPORT_PADDING, selection.rect.top - 10)
      )

      // Prefer appearing right beside the highlighted text (right side, then left side)
      if (spaceRight >= popoverWidth + SIDE_GAP) {
        return {
          left: selection.rect.right + SIDE_GAP,
          top: alignedTop,
          placeBelow: true,
          side: 'right' as const,
          width: popoverWidth,
          maxWidth: maxViewportWidth,
        }
      }

      if (spaceLeft >= popoverWidth + SIDE_GAP) {
        return {
          left: selection.rect.left - popoverWidth - SIDE_GAP,
          top: alignedTop,
          placeBelow: true,
          side: 'left' as const,
          width: popoverWidth,
          maxWidth: maxViewportWidth,
        }
      }

      // Narrow screen fallback: stay attached directly below/above the highlighted text
      const spaceBelow = vh - selection.rect.bottom - VIEWPORT_PADDING
      const placeBelow = spaceBelow >= 200 || selection.rect.top < TUTOR_ESTIMATED_HEIGHT + 24
      const top = placeBelow
        ? Math.min(
            selection.rect.bottom + 10,
            Math.max(VIEWPORT_PADDING, vh - TUTOR_ESTIMATED_HEIGHT - VIEWPORT_PADDING)
          )
        : Math.max(VIEWPORT_PADDING, selection.rect.top - TUTOR_ESTIMATED_HEIGHT - 10)

      return {
        left: clampedLeft,
        top,
        placeBelow,
        side: 'vertical' as const,
        width: popoverWidth,
        maxWidth: maxViewportWidth,
      }
    }

    const minSpaceAbove =
      mode === 'translate'
        ? 210
        : mode === 'highlight'
          ? 110
          : isDesktop
            ? 76
            : 142
    const placeBelow = selection.rect.top < minSpaceAbove
    const top = placeBelow ? selection.rect.bottom + 12 : selection.rect.top - 12

    return {
      left: clampedLeft,
      top,
      placeBelow,
      side: 'vertical' as const,
      width: mode === 'translate' ? popoverWidth : undefined,
      maxWidth: mode === 'highlight' ? maxViewportWidth : undefined,
    }
  }, [mode, selection])

  const handleHighlightClick = () => {
    setMode('highlight')
  }

  const handleSelectPenFromBar = (categoryId: BookmarkCategoryId | null) => {
    if (categoryId !== null && selection && onApplyHighlight && selection.wordRange) {
      void onApplyHighlight(selection, categoryId)
      onClose()
      return
    }
    onSelectPen?.(categoryId)
    if (categoryId !== null) {
      onClose()
    }
  }

  const handleTranslateClick = () => {
    if (!selection) return
    setMode('translate')
    void translate(selection.text)
  }

  const handleCopy = async () => {
    if (!translatedText || typeof navigator === 'undefined' || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(translatedText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {}
  }

  return (
    <>
      <div
        ref={dragConstraintsRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-3 z-[69]"
      />
      <AnimatePresence>
        {selection && position && (
          mode === 'tutor' ? (
            <motion.div
              key={`tutor-draggable-${selection.text.slice(0, 24)}`}
              data-translator-popover="true"
              role="dialog"
              aria-label="Explicação do Tutor"
              drag
              dragConstraints={dragConstraintsRef}
              dragMomentum={false}
              dragElastic={0.06}
              whileDrag={{ scale: 1.01 }}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              style={{
                position: 'fixed',
                left: `${position.left}px`,
                top: `${position.top}px`,
                width: position.width ? `${position.width}px` : undefined,
                maxWidth: position.maxWidth ? `${position.maxWidth}px` : undefined,
              }}
              className="z-[70] cursor-grab select-none touch-none active:cursor-grabbing"
            >
              <TutorExplanationCard
                data={tutorData}
                rawText={tutorRawText}
                error={tutorError}
                onRetry={onRetryExplain ? () => onRetryExplain(selection.text) : undefined}
                onClose={onClose}
              />
            </motion.div>
          ) : (
            <motion.div
              key="selection-popover-anchor"
              data-translator-popover="true"
              role="dialog"
              aria-label={
                mode === 'translate'
                  ? 'Tradução do trecho selecionado'
                  : mode === 'highlight'
                    ? 'Paleta de marcações'
                    : 'Barra de opções de IA'
              }
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              style={{
                position: 'fixed',
                left: `${position.left}px`,
                top: `${position.top}px`,
                width: position.width ? `${position.width}px` : undefined,
                maxWidth: position.maxWidth ? `${position.maxWidth}px` : undefined,
                transform: position.placeBelow ? 'translateY(0)' : 'translateY(-100%)',
              }}
              className="z-[70]"
            >
              <AnimatePresence mode="wait">
                {mode === 'bar' ? (
                  <motion.div
                    key="ai-options-bar"
                    initial={{ opacity: 0, y: position.placeBelow ? -8 : 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: position.placeBelow ? -6 : 6, scale: 0.96 }}
                    transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <AiOptionsBar
                      isExplaining={isExplaining}
                      onHighlight={handleHighlightClick}
                      onExplain={() => onExplain?.(selection.text)}
                      onTranslate={handleTranslateClick}
                      onCreateQuestions={() => onCreateQuestions?.(selection.text)}
                    />
                  </motion.div>
                ) : mode === 'highlight' ? (
              <motion.div
                key="highlighter-toolbar"
                initial={{ opacity: 0, y: position.placeBelow ? -8 : 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: position.placeBelow ? -6 : 6, scale: 0.96 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                onMouseDown={(e) => e.preventDefault()}
              >
                <HighlighterToolbar
                  activePen={activePen}
                  onSelectPen={handleSelectPenFromBar}
                />
              </motion.div>
            ) : (
              <motion.div
                key="translate-card"
                initial={{ opacity: 0, y: position.placeBelow ? -8 : 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="relative overflow-hidden rounded-2xl border border-amber-400/25 bg-[#10141c]/96 text-[#f5f2eb] shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl"
              >
                {/* Header */}
                <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <Languages className="size-3.5 text-amber-400" />
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-300/90">
                      Inglês → Português
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {status === 'success' && translatedText && (
                      <button
                        type="button"
                        onClick={() => void handleCopy()}
                        title={copied ? 'Tradução copiada' : 'Copiar tradução'}
                        aria-label={copied ? 'Tradução copiada' : 'Copiar tradução'}
                        className="flex size-7 items-center justify-center rounded-lg text-[#9aa6b6] transition-colors hover:bg-white/10 hover:text-white"
                      >
                        {copied ? (
                          <Check className="size-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={onClose}
                      title="Fechar tradução (Esc)"
                      aria-label="Fechar tradução"
                      className="flex size-7 items-center justify-center rounded-lg text-[#9aa6b6] transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                </div>

                {/* Body */}
                <div className="space-y-3 p-3.5">
                  {/* Original quote */}
                  <div>
                    <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[#8e9aa9]">
                      Original
                    </p>
                    <p className="line-clamp-3 font-serif text-[13px] italic leading-snug text-[#cfd6e2]">
                      &ldquo;{selection.text}&rdquo;
                    </p>
                  </div>

                  {/* Subtle amber divider */}
                  <div className="h-px bg-gradient-to-r from-amber-400/35 via-white/10 to-transparent" />

                  {/* Translated result */}
                  <div>
                    <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-amber-400/80">
                      Tradução
                    </p>

                    {status === 'loading' && (
                      <div className="space-y-2 py-1" role="status" aria-live="polite">
                        <div className="h-3.5 w-11/12 animate-pulse rounded bg-white/10" />
                        <div className="h-3.5 w-3/4 animate-pulse rounded bg-white/10" />
                      </div>
                    )}

                    {status === 'success' && translatedText && (
                      <p className="text-[14px] font-medium leading-relaxed text-[#faf7f2]">
                        {translatedText}
                      </p>
                    )}

                    {status === 'error' && (
                      <div className="flex flex-col gap-2">
                        <p className="text-xs leading-relaxed text-rose-300/90">
                          {error || 'Não foi possível traduzir este trecho.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => void translate(selection.text)}
                          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/25"
                        >
                          <RotateCw className="size-3" />
                          <span>Tentar novamente</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
              </AnimatePresence>
            </motion.div>
          )
        )}
      </AnimatePresence>
    </>
  )
}
