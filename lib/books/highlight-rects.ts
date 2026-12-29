import type { WordPosition } from '@/lib/books/pdf-sync'

export interface HighlightRangeInput {
  start: number
  end: number
  color: string
}

export interface ContinuousHighlightRect {
  key: string
  leftPercent: number
  topPercent: number
  widthPercent: number
  heightPercent: number
  color: string
}

const SAME_LINE_TOLERANCE_RATIO = 0.65
const MAX_COLUMN_GAP_PERCENT = 18
const HORIZONTAL_EDGE_PAD_PERCENT = 0.15

/**
 * Merges per-word PDF bounding boxes belonging to each highlight range into
 * continuous per-line rectangles (eliminating whitespace gaps between words
 * and bridging short unaligned words on the same visual line).
 */
export function buildContinuousHighlightRects(
  wordPositions: WordPosition[],
  highlights: HighlightRangeInput[],
  dragRange?: { start: number; end: number } | null,
  activePenColor?: string | null
): ContinuousHighlightRect[] {
  if (!wordPositions || wordPositions.length === 0) return []

  const effectiveRanges: Array<{
    id: string
    start: number
    end: number
    color: string
  }> = []

  for (let i = 0; i < highlights.length; i++) {
    const h = highlights[i]
    if (!h?.color) continue
    effectiveRanges.push({
      id: `hl-${i}-${h.start}-${h.end}`,
      start: Math.min(h.start, h.end),
      end: Math.max(h.start, h.end),
      color: h.color,
    })
  }

  if (dragRange && activePenColor) {
    effectiveRanges.push({
      id: `drag-${dragRange.start}-${dragRange.end}`,
      start: Math.min(dragRange.start, dragRange.end),
      end: Math.max(dragRange.start, dragRange.end),
      color: activePenColor,
    })
  }

  if (effectiveRanges.length === 0) return []

  const rects: ContinuousHighlightRect[] = []

  for (const range of effectiveRanges) {
    const matched = wordPositions
      .filter(
        (pos) =>
          pos.wordIndex >= range.start &&
          pos.wordIndex <= range.end &&
          pos.widthPercent > 0 &&
          pos.heightPercent > 0
      )
      .sort((a, b) => {
        const aCenter = a.topPercent + a.heightPercent / 2
        const bCenter = b.topPercent + b.heightPercent / 2
        const tol = Math.max(a.heightPercent, b.heightPercent) * SAME_LINE_TOLERANCE_RATIO
        if (Math.abs(aCenter - bCenter) <= tol) {
          return a.leftPercent - b.leftPercent
        }
        return a.topPercent - b.topPercent
      })

    if (matched.length === 0) continue

    const lineGroups: WordPosition[][] = []

    for (const pos of matched) {
      const posCenter = pos.topPercent + pos.heightPercent / 2
      const currentGroup = lineGroups[lineGroups.length - 1]

      if (!currentGroup) {
        lineGroups.push([pos])
        continue
      }

      // Compute running line metrics for vertical alignment & column gutter check
      let sumCenter = 0
      let maxHeight = 0
      let maxRight = 0
      for (const item of currentGroup) {
        sumCenter += item.topPercent + item.heightPercent / 2
        if (item.heightPercent > maxHeight) maxHeight = item.heightPercent
        const right = item.leftPercent + item.widthPercent
        if (right > maxRight) maxRight = right
      }
      const avgCenter = sumCenter / currentGroup.length
      const verticalTolerance = Math.max(maxHeight, pos.heightPercent) * SAME_LINE_TOLERANCE_RATIO
      const sameVisualLine = Math.abs(posCenter - avgCenter) <= verticalTolerance
      const horizontalGap = pos.leftPercent - maxRight
      const sameColumn = horizontalGap <= MAX_COLUMN_GAP_PERCENT

      if (sameVisualLine && sameColumn) {
        currentGroup.push(pos)
      } else {
        lineGroups.push([pos])
      }
    }

    for (let lineIdx = 0; lineIdx < lineGroups.length; lineIdx++) {
      const group = lineGroups[lineIdx]
      let minLeft = Infinity
      let maxRight = -Infinity
      let minTop = Infinity
      let maxBottom = -Infinity

      for (const item of group) {
        if (item.leftPercent < minLeft) minLeft = item.leftPercent
        const right = item.leftPercent + item.widthPercent
        if (right > maxRight) maxRight = right
        if (item.topPercent < minTop) minTop = item.topPercent
        const bottom = item.topPercent + item.heightPercent
        if (bottom > maxBottom) maxBottom = bottom
      }

      const paddedLeft = Math.max(0, minLeft - HORIZONTAL_EDGE_PAD_PERCENT)
      const paddedRight = Math.min(100, maxRight + HORIZONTAL_EDGE_PAD_PERCENT)
      const widthPercent = Math.max(0, paddedRight - paddedLeft)
      const heightPercent = Math.max(0, maxBottom - minTop)

      if (widthPercent <= 0 || heightPercent <= 0) continue

      rects.push({
        key: `${range.id}-line-${lineIdx}`,
        leftPercent: paddedLeft,
        topPercent: minTop,
        widthPercent,
        heightPercent,
        color: range.color,
      })
    }
  }

  return rects
}
