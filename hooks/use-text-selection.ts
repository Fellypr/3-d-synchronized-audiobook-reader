'use client'

import { useCallback, useEffect, useState } from 'react'

export type SelectionRect = {
  top: number
  left: number
  right: number
  bottom: number
  width: number
  height: number
}

export type TextSelectionState = {
  text: string
  rect: SelectionRect
  wordRange: { start: number; end: number } | null
}

interface UseTextSelectionOptions {
  containerRef: React.RefObject<HTMLElement | null>
  disabled?: boolean
  minLength?: number
  maxLength?: number
}

const POPOVER_SELECTOR = '[data-translator-popover="true"]'

function isNodeInsideContainer(node: Node | null, container: HTMLElement): boolean {
  if (!node) return false
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  return element ? container.contains(element) : false
}

function getRangeViewportRect(range: Range): SelectionRect | null {
  let rect = range.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) {
    const firstClientRect = range.getClientRects()[0]
    if (!firstClientRect) return null
    rect = firstClientRect
  }
  if (rect.width === 0 && rect.height === 0) return null

  return {
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  }
}

function getWordIndexFromNode(node: Node | null): number | null {
  if (!node) return null
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  const wordEl = element?.closest<HTMLElement>('[data-word-index]')
  if (!wordEl) return null
  const rawIdx = wordEl.dataset.wordIndex
  if (rawIdx == null) return null
  const idx = Number(rawIdx)
  return Number.isFinite(idx) ? idx : null
}

function extractRangeWordBounds(range: Range): { start: number; end: number } | null {
  const root = range.commonAncestorContainer
  if (root.nodeType === Node.TEXT_NODE) {
    const raw = root.textContent ?? ''
    const chunk = raw.slice(range.startOffset, range.endOffset).trim()
    if (!chunk) return null
    const idx = getWordIndexFromNode(root)
    return idx !== null ? { start: idx, end: idx } : null
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let minIdx: number | null = null
  let maxIdx: number | null = null

  let current = walker.nextNode()
  while (current) {
    if (range.intersectsNode(current)) {
      let chunk = current.textContent ?? ''
      if (current === range.startContainer && current === range.endContainer) {
        chunk = chunk.slice(range.startOffset, range.endOffset)
      } else if (current === range.startContainer) {
        chunk = chunk.slice(range.startOffset)
      } else if (current === range.endContainer) {
        chunk = chunk.slice(0, range.endOffset)
      }

      if (chunk.trim().length > 0) {
        const idx = getWordIndexFromNode(current)
        if (idx !== null) {
          minIdx = minIdx === null ? idx : Math.min(minIdx, idx)
          maxIdx = maxIdx === null ? idx : Math.max(maxIdx, idx)
        }
      }
    }
    current = walker.nextNode()
  }

  if (minIdx !== null && maxIdx !== null) {
    return { start: minIdx, end: maxIdx }
  }

  const startIdx = getWordIndexFromNode(range.startContainer)
  const endIdx = getWordIndexFromNode(range.endContainer)
  if (startIdx !== null && endIdx !== null) {
    return { start: Math.min(startIdx, endIdx), end: Math.max(startIdx, endIdx) }
  }
  if (startIdx !== null) return { start: startIdx, end: startIdx }
  if (endIdx !== null) return { start: endIdx, end: endIdx }
  return null
}

function extractRangeText(range: Range, nativeSelection: Selection): string {
  const root = range.commonAncestorContainer
  if (root.nodeType === Node.TEXT_NODE) {
    const raw = root.textContent ?? ''
    return raw.slice(range.startOffset, range.endOffset).replace(/\s+/g, ' ').trim()
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const parts: string[] = []
  let lastWordElement: Element | null = null

  let current = walker.nextNode()
  while (current) {
    if (range.intersectsNode(current)) {
      let chunk = current.textContent ?? ''
      if (current === range.startContainer && current === range.endContainer) {
        chunk = chunk.slice(range.startOffset, range.endOffset)
      } else if (current === range.startContainer) {
        chunk = chunk.slice(range.startOffset)
      } else if (current === range.endContainer) {
        chunk = chunk.slice(0, range.endOffset)
      }

      if (chunk.length > 0) {
        const wordEl = current.parentElement?.closest('[data-word-index]') ?? null
        const prev = parts.at(-1)
        const needsSpace =
          prev !== undefined &&
          wordEl !== null &&
          lastWordElement !== null &&
          wordEl !== lastWordElement &&
          !/\s$/.test(prev) &&
          !/^\s/.test(chunk)

        if (needsSpace) {
          parts.push(' ')
        }
        parts.push(chunk)
        if (wordEl) {
          lastWordElement = wordEl
        }
      }
    }
    current = walker.nextNode()
  }

  const reconstructed = parts.join('').replace(/\s+/g, ' ').trim()
  return reconstructed || nativeSelection.toString().replace(/\s+/g, ' ').trim()
}

export function useTextSelection({
  containerRef,
  disabled = false,
  minLength = 1,
  maxLength = 500,
}: UseTextSelectionOptions) {
  const [selection, setSelection] = useState<TextSelectionState | null>(null)

  const clearSelection = useCallback(() => {
    setSelection(null)
    if (typeof window !== 'undefined') {
      try {
        window.getSelection()?.removeAllRanges()
      } catch {}
    }
  }, [])

  const readSelection = useCallback(() => {
    if (disabled || typeof window === 'undefined') {
      setSelection(null)
      return
    }

    const container = containerRef.current
    if (!container) return

    const nativeSelection = window.getSelection()
    if (!nativeSelection || nativeSelection.isCollapsed || nativeSelection.rangeCount === 0) {
      setSelection(null)
      return
    }

    const range = nativeSelection.getRangeAt(0)
    const insideContainer =
      isNodeInsideContainer(range.commonAncestorContainer, container) ||
      (isNodeInsideContainer(nativeSelection.anchorNode, container) &&
        isNodeInsideContainer(nativeSelection.focusNode, container))

    if (!insideContainer) {
      return
    }

    const normalizedText = extractRangeText(range, nativeSelection)
    if (!normalizedText || normalizedText.length < minLength || !/\p{L}/u.test(normalizedText)) {
      setSelection(null)
      return
    }

    const text = normalizedText.length > maxLength ? normalizedText.slice(0, maxLength).trim() : normalizedText
    const rect = getRangeViewportRect(range)
    if (!rect) {
      setSelection(null)
      return
    }

    const wordRange = extractRangeWordBounds(range)
    setSelection({ text, rect, wordRange })
  }, [containerRef, disabled, minLength, maxLength])

  useEffect(() => {
    if (disabled) {
      setSelection(null)
    }
  }, [disabled])

  useEffect(() => {
    if (disabled) return

    const isInsidePopover = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest(POPOVER_SELECTOR))

    const handleSelectionEnd = (event: Event) => {
      if (isInsidePopover(event.target)) return
      // Defer one tick so the browser finalizes the selection range after pointer/touch release
      window.setTimeout(readSelection, 10)
    }

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        clearSelection()
        return
      }
      if (event.shiftKey || event.key.startsWith('Arrow')) {
        window.setTimeout(readSelection, 10)
      }
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (isInsidePopover(event.target)) return
      setSelection(null)
    }

    const handleScrollOrResize = () => {
      setSelection((prev) => {
        if (!prev) return null
        const nativeSelection = window.getSelection()
        if (!nativeSelection || nativeSelection.isCollapsed || nativeSelection.rangeCount === 0) {
          return prev
        }
        const nextRect = getRangeViewportRect(nativeSelection.getRangeAt(0))
        return nextRect ? { ...prev, rect: nextRect } : prev
      })
    }

    document.addEventListener('mouseup', handleSelectionEnd)
    document.addEventListener('touchend', handleSelectionEnd)
    document.addEventListener('keyup', handleKeyUp)
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('scroll', handleScrollOrResize, true)
    window.addEventListener('resize', handleScrollOrResize)

    return () => {
      document.removeEventListener('mouseup', handleSelectionEnd)
      document.removeEventListener('touchend', handleSelectionEnd)
      document.removeEventListener('keyup', handleKeyUp)
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('scroll', handleScrollOrResize, true)
      window.removeEventListener('resize', handleScrollOrResize)
    }
  }, [clearSelection, disabled, readSelection])

  return { selection, clearSelection }
}
