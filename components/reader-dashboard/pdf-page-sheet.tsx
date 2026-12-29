'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { WordPosition } from '@/lib/books/pdf-sync'
import { buildContinuousHighlightRects } from '@/lib/books/highlight-rects'

export type PageHighlightRange = {
  start: number
  end: number
  color: string
}

type PdfPageSheetProps = {
  pdfDoc: PDFDocumentProxy
  pageNumber: number
  activeWordIndex: number
  wordPositions?: WordPosition[]
  onWordClick: (wordIndex: number) => void
  theme: 'sepia' | 'light' | 'night'
  highlight: string
  side: 'left' | 'right'
  isMobileActive?: boolean
  zoom?: number
  highlights?: PageHighlightRange[]
  dragRange?: { start: number; end: number } | null
  activePenColor?: string | null
  onWordPointerDown?: (wordIndex: number) => void
  onWordPointerEnter?: (wordIndex: number) => void
}

export function PdfPageSheet({
  pdfDoc,
  pageNumber,
  activeWordIndex,
  wordPositions = [],
  onWordClick,
  theme,
  highlight,
  side,
  isMobileActive,
  zoom = 1.12,
  highlights = [],
  dragRange = null,
  activePenColor = null,
  onWordPointerDown,
  onWordPointerEnter,
}: PdfPageSheetProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [loading, setLoading] = useState(true)
  const [pageDimensions, setPageDimensions] = useState<{ width: number; height: number } | null>(null)
  const [resizeCount, setResizeCount] = useState(0)

  const isOutOfRange = pageNumber < 1 || pageNumber > pdfDoc.numPages

  const continuousHighlightRects = useMemo(
    () =>
      buildContinuousHighlightRects(
        wordPositions,
        highlights,
        dragRange,
        activePenColor
      ),
    [wordPositions, highlights, dragRange, activePenColor]
  )

  // Re-render when container dimensions change
  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return

    let timeoutId: NodeJS.Timeout
    const observer = new ResizeObserver(() => {
      clearTimeout(timeoutId)
      timeoutId = setTimeout(() => {
        setResizeCount((c) => c + 1)
      }, 150)
    })
    observer.observe(container)
    return () => {
      clearTimeout(timeoutId)
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    if (isOutOfRange) {
      setLoading(false)
      return
    }

    let isCancelled = false
    let currentRenderTask: any = null

    async function renderPage() {
      try {
        setLoading(true)
        const page = await pdfDoc.getPage(pageNumber)
        if (isCancelled) return

        const unscaledViewport = page.getViewport({ scale: 1.0 })
        const canvas = canvasRef.current
        const container = containerRef.current
        if (!canvas || !container) return

        // Compute scale so the PDF fills the sheet without ever cutting off text.
        // Skip rendering if hidden on mobile (clientWidth/Height === 0) to avoid desktop 540x720 fallback.
        const containerWidth = container.clientWidth
        const containerHeight = container.clientHeight
        if (containerWidth === 0 || containerHeight === 0) {
          return
        }

        const baseScale = Math.min(
          containerWidth / unscaledViewport.width,
          containerHeight / unscaledViewport.height
        )
        const zoomFactor = Math.max(0.85, Math.min(1.5, zoom || 1.0))
        const scale = baseScale * zoomFactor
        const viewport = page.getViewport({ scale })

        const displayWidth = Math.floor(viewport.width)
        const displayHeight = Math.floor(viewport.height)
        setPageDimensions({ width: displayWidth, height: displayHeight })

        // HiDPI support for ultra-sharp text and illustrations
        const pixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1
        canvas.width = Math.floor(displayWidth * pixelRatio)
        canvas.height = Math.floor(displayHeight * pixelRatio)
        canvas.style.width = `${displayWidth}px`
        canvas.style.height = `${displayHeight}px`

        const context = canvas.getContext('2d')
        if (!context) return

        // Always fill canvas with pure white so mix-blend-multiply (sepia/light)
        // makes the PDF page background 100% transparent and seamlessly inherits the book paper color
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, canvas.width, canvas.height)

        context.imageSmoothingEnabled = true
        context.imageSmoothingQuality = 'high'
        context.scale(pixelRatio, pixelRatio)

        const renderContext = {
          canvasContext: context,
          viewport,
        }

        currentRenderTask = page.render(renderContext)
        await currentRenderTask.promise

        if (!isCancelled) {
          setLoading(false)
        }
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException' && !isCancelled) {
          console.error(`[PdfPageSheet] Error rendering page ${pageNumber}:`, err)
          setLoading(false)
        }
      }
    }

    renderPage()

    return () => {
      isCancelled = true
      if (currentRenderTask) {
        try {
          currentRenderTask.cancel()
        } catch {}
      }
    }
  }, [pdfDoc, pageNumber, isMobileActive, isOutOfRange, resizeCount, theme, zoom])

  // Theme filters applied directly to the canvas so illustrations fit the book theme
  const canvasThemeFilter =
    theme === 'night'
      ? 'invert(0.92) hue-rotate(180deg) brightness(0.92) contrast(0.95)'
      : theme === 'sepia'
      ? 'contrast(1.03)'
      : 'none'

  const canvasBlendClass = theme === 'night' ? 'mix-blend-screen' : 'mix-blend-multiply'

  const pageBg =
    theme === 'night' ? 'bg-[#141519]' : theme === 'light' ? 'bg-[#fcfaf5]' : 'bg-[#f3e6d0]'

  const curveClass =
    side === 'left'
      ? 'book-page-curve-right md:book-page-curve-left rounded-r-[3px] md:rounded-r-none md:rounded-l-[3px]'
      : 'book-page-curve-right rounded-r-[3px]'

  const mobileVisibilityClass =
    isMobileActive !== undefined
      ? isMobileActive
        ? 'block'
        : 'hidden md:block'
      : side === 'left'
      ? 'block'
      : 'hidden md:block'

  if (isOutOfRange) {
    return (
      <article
        className={`relative flex h-full w-full items-center justify-center p-8 ${pageBg} ${curveClass} ${mobileVisibilityClass}`}
      >
        <span className="text-xs uppercase tracking-widest text-black/30 dark:text-white/20 font-serif">
          Fim do Livro
        </span>
      </article>
    )
  }

  return (
    <article
      ref={containerRef}
      className={`relative min-h-[540px] sm:min-h-[640px] md:min-h-[760px] h-full w-full overflow-hidden flex items-center justify-center ${pageBg} ${curveClass} ${mobileVisibilityClass}`}
    >
      {/* Sombra suave interna da lombada na borda interna da folha */}
      <div
        className={`pointer-events-none absolute bottom-0 ${
          side === 'left' ? 'right-0 bg-gradient-to-l' : 'left-0 bg-gradient-to-r'
        } top-0 z-20 w-6 from-black/15 to-transparent opacity-70`}
      />

      {/* Loading placeholder */}
      {loading && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/10 backdrop-blur-[2px]">
          <div className="size-8 animate-spin rounded-full border-2 border-amber-500/30 border-t-amber-500" />
        </div>
      )}

      {/* Conteúdo visual da folha real com preenchimento total e ilustrações */}
      <div
        className="relative flex items-center justify-center shrink-0 transition-transform duration-200"
        style={{
          width: pageDimensions ? `${pageDimensions.width}px` : '100%',
          height: pageDimensions ? `${pageDimensions.height}px` : '100%',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            width: pageDimensions ? `${pageDimensions.width}px` : '100%',
            height: pageDimensions ? `${pageDimensions.height}px` : '100%',
            filter: canvasThemeFilter,
          }}
          className={`block transition-[filter] duration-200 ${canvasBlendClass}`}
        />

        {/* Camada 1 (fundo): faixas contínuas de marca-texto por linha */}
        {continuousHighlightRects.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            {continuousHighlightRects.map((rect) => (
              <div
                key={rect.key}
                className="absolute"
                style={{
                  left: `${rect.leftPercent}%`,
                  top: `${rect.topPercent}%`,
                  width: `${rect.widthPercent}%`,
                  height: `${rect.heightPercent}%`,
                  backgroundColor:
                    theme === 'night' ? `${rect.color}45` : `${rect.color}55`,
                  borderRadius: '3px',
                  mixBlendMode: theme === 'night' ? 'screen' : 'multiply',
                }}
              />
            ))}
          </div>
        )}

        {/* Camada 2 (interativa): sincronização de palavras, seleção e cliques sobre o Canvas */}
        <div
          className={`absolute inset-0 overflow-hidden ${
            activePenColor ? 'select-none touch-none' : 'select-text'
          }`}
        >
          {wordPositions.map((pos, posIdx) => {
            const isActive = pos.wordIndex === activeWordIndex

            let highlightClasses = ''
            if (isActive) {
              if (highlight === 'underline') {
                highlightClasses =
                  'border-b-[3px] border-amber-500 bg-amber-500/15 ring-1 ring-amber-500/30'
              } else if (highlight === 'focus') {
                highlightClasses =
                  'bg-amber-500/35 ring-2 ring-amber-400 shadow-lg scale-105 z-10'
              } else {
                // blue default
                highlightClasses =
                  'bg-sky-500/25 ring-2 ring-sky-400/50 rounded-sm shadow-sm'
              }
            }

            return (
              <span
                key={`${pos.wordIndex}-${posIdx}`}
                role="button"
                tabIndex={0}
                data-word-index={pos.wordIndex}
                onPointerDown={(e) => {
                  if (activePenColor && onWordPointerDown) {
                    e.preventDefault()
                    onWordPointerDown(pos.wordIndex)
                  }
                }}
                onPointerEnter={() => {
                  if (activePenColor && onWordPointerEnter) {
                    onWordPointerEnter(pos.wordIndex)
                  }
                }}
                onClick={() => {
                  if (activePenColor) return
                  if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) {
                    return
                  }
                  onWordClick(pos.wordIndex)
                }}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !activePenColor) {
                    e.preventDefault()
                    onWordClick(pos.wordIndex)
                  }
                }}
                title={pos.text}
                className={`absolute block overflow-hidden whitespace-pre leading-none text-transparent selection:bg-amber-400/35 selection:text-transparent transition-all duration-100 ${
                  activePenColor
                    ? 'cursor-crosshair select-none'
                    : 'cursor-text select-text hover:bg-amber-500/15'
                } ${highlightClasses}`}
                style={{
                  left: `${pos.leftPercent}%`,
                  top: `${pos.topPercent}%`,
                  width: `${pos.widthPercent}%`,
                  height: `${pos.heightPercent}%`,
                }}
                aria-label={`Pular áudio para: ${pos.text}`}
              >
                {pos.text}{' '}
              </span>
            )
          })}
        </div>
      </div>
    </article>
  )
}
