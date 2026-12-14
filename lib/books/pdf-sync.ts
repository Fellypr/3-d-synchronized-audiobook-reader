import type { PDFDocumentProxy } from 'pdfjs-dist'

export type Word = {
  p: string
  i: number
  f: number
}

export type PageWordRange = {
  pageNumber: number // 1-indexed
  startWordIndex: number
  endWordIndex: number
}

export type WordPosition = {
  wordIndex: number
  text: string
  // Percentage coordinates relative to page viewport (0 - 100)
  leftPercent: number
  topPercent: number
  widthPercent: number
  heightPercent: number
}

type AudioToken = {
  norm: string
  wordIndex: number
  text: string
}

export type PageTokenBox = {
  text: string
  norm: string
  leftPercent: number
  topPercent: number
  widthPercent: number
  heightPercent: number
}

/**
 * Normalizes text for matching by applying NFKD compatibility decomposition
 * (expanding PDF ligatures like ﬁ, ﬂ, ﬀ, ﬃ, ﬄ), stripping diacritics,
 * removing non-alphanumeric characters, and lowercasing.
 */
export function normalize(str: string): string {
  return (str || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

/**
 * Strict token matching that prevents short words ("a", "e", "o", "de")
 * from falsely matching inside longer words via .includes().
 */
function isTokenMatch(tokenNorm: string, audioNorm: string): boolean {
  if (!tokenNorm || !audioNorm) return false
  if (tokenNorm === audioNorm) return true

  // Only allow substring matching when both tokens are substantial (>= 5 chars)
  // and the shorter token covers at least 70% of the longer one.
  if (tokenNorm.length >= 5 && audioNorm.length >= 5) {
    const minLen = Math.min(tokenNorm.length, audioNorm.length)
    const maxLen = Math.max(tokenNorm.length, audioNorm.length)
    if (minLen / maxLen >= 0.7) {
      return tokenNorm.includes(audioNorm) || audioNorm.includes(tokenNorm)
    }
  }

  return false
}

/**
 * Single-column visual reading order (top-to-bottom, left-to-right),
 * grouping tokens on the same visual line within a 1.2% vertical tolerance.
 */
function sortSingleColumn(tokens: PageTokenBox[]): PageTokenBox[] {
  return [...tokens].sort((a, b) => {
    if (Math.abs(a.topPercent - b.topPercent) <= 1.2) {
      return a.leftPercent - b.leftPercent
    }
    return a.topPercent - b.topPercent
  })
}

type VisualLine = {
  top: number
  tokens: PageTokenBox[]
}

function groupIntoVisualLines(tokens: PageTokenBox[]): VisualLine[] {
  const byTop = [...tokens].sort((a, b) => a.topPercent - b.topPercent || a.leftPercent - b.leftPercent)
  const lines: VisualLine[] = []
  for (const token of byTop) {
    const last = lines[lines.length - 1]
    if (last && Math.abs(token.topPercent - last.top) <= 1.2) {
      last.tokens.push(token)
    } else {
      lines.push({ top: token.topPercent, tokens: [token] })
    }
  }
  return lines
}

function detectTwoColumnLayout(
  tokens: PageTokenBox[],
  lines: VisualLine[]
): { splitX: number; overlapStart: number; overlapEnd: number } | null {
  if (tokens.length < 8 || lines.length < 2) return null

  const candidates = [50, 49, 51, 48, 52]
  let best: {
    splitX: number
    overlapStart: number
    overlapEnd: number
    bodyCrossingCount: number
    totalCrossingCount: number
  } | null = null

  for (const splitX of candidates) {
    const gutterLeft = splitX - 1.25
    const gutterRight = splitX + 1.25

    const cleanLeft: PageTokenBox[] = []
    const cleanRight: PageTokenBox[] = []
    let totalCrossingCount = 0

    for (const line of lines) {
      let lineCrosses = false
      for (const t of line.tokens) {
        const right = Math.min(100, t.leftPercent + t.widthPercent)
        if (t.leftPercent < gutterRight && right > gutterLeft) {
          lineCrosses = true
          totalCrossingCount++
        }
      }
      if (lineCrosses) continue

      for (const t of line.tokens) {
        const right = Math.min(100, t.leftPercent + t.widthPercent)
        if (right <= gutterLeft) {
          cleanLeft.push(t)
        } else if (t.leftPercent >= gutterRight) {
          cleanRight.push(t)
        }
      }
    }

    const totalClean = cleanLeft.length + cleanRight.length
    if (cleanLeft.length < 4 || cleanRight.length < 4) continue
    if (totalClean < tokens.length * 0.5) continue
    if (cleanLeft.length < totalClean * 0.12 || cleanRight.length < totalClean * 0.12) continue

    let leftMinTop = Infinity
    let leftMaxTop = -Infinity
    let hasClearLeft = false
    for (const t of cleanLeft) {
      if (t.topPercent < leftMinTop) leftMinTop = t.topPercent
      if (t.topPercent > leftMaxTop) leftMaxTop = t.topPercent
      if (t.leftPercent < 48) hasClearLeft = true
    }

    let rightMinTop = Infinity
    let rightMaxTop = -Infinity
    let rightMinLeft = Infinity
    let rightMaxRight = -Infinity
    let rightNumericCount = 0
    let hasClearRight = false
    for (const t of cleanRight) {
      if (t.topPercent < rightMinTop) rightMinTop = t.topPercent
      if (t.topPercent > rightMaxTop) rightMaxTop = t.topPercent
      if (t.leftPercent < rightMinLeft) rightMinLeft = t.leftPercent
      const right = Math.min(100, t.leftPercent + t.widthPercent)
      if (right > rightMaxRight) rightMaxRight = right
      if (t.leftPercent > 52) hasClearRight = true
      if (/^\d+$/.test(t.norm)) rightNumericCount++
    }

    if (!hasClearLeft || !hasClearRight) continue

    // Guard against TOC page numbers or narrow right-margin annotations
    const rightSpan = rightMaxRight - rightMinLeft
    if (rightNumericCount / cleanRight.length > 0.7 && rightSpan < 10 && rightMinLeft > 72) continue
    if (rightSpan < 6 && rightMinLeft > 78) continue

    const overlapStart = Math.max(leftMinTop, rightMinTop)
    const overlapEnd = Math.min(leftMaxTop, rightMaxTop)
    if (overlapEnd - overlapStart < 4) continue

    let leftOverlapLines = 0
    let rightOverlapLines = 0
    let bodyTotalCount = 0
    let bodyCrossingCount = 0
    for (const line of lines) {
      if (line.top < overlapStart - 1.2 || line.top > overlapEnd + 1.2) continue
      let hasLeft = false
      let hasRight = false
      for (const t of line.tokens) {
        bodyTotalCount++
        const right = Math.min(100, t.leftPercent + t.widthPercent)
        if (t.leftPercent < gutterRight && right > gutterLeft) {
          bodyCrossingCount++
        } else if (right <= gutterLeft) {
          hasLeft = true
        } else if (t.leftPercent >= gutterRight) {
          hasRight = true
        }
      }
      if (hasLeft) leftOverlapLines++
      if (hasRight) rightOverlapLines++
    }

    if (leftOverlapLines < 2 || rightOverlapLines < 2) continue
    if (bodyCrossingCount / Math.max(1, bodyTotalCount) > 0.05) continue

    if (
      !best ||
      bodyCrossingCount < best.bodyCrossingCount ||
      (bodyCrossingCount === best.bodyCrossingCount && totalCrossingCount < best.totalCrossingCount)
    ) {
      best = {
        splitX,
        overlapStart,
        overlapEnd,
        bodyCrossingCount,
        totalCrossingCount,
      }
    }
  }

  return best ? { splitX: best.splitX, overlapStart: best.overlapStart, overlapEnd: best.overlapEnd } : null
}

/**
 * Sorts extracted PDF tokens in natural visual reading order.
 * Detects 2-column layouts with a clear center vertical gutter and reads
 * full-width headings -> left column top-to-bottom -> right column top-to-bottom -> full-width footers.
 * Keeps single-column pages identical to top-to-bottom, left-to-right sorting.
 */
export function sortTokensInReadingOrder(tokens: PageTokenBox[]): PageTokenBox[] {
  if (tokens.length < 8) {
    return sortSingleColumn(tokens)
  }

  const lines = groupIntoVisualLines(tokens)
  const layout = detectTwoColumnLayout(tokens, lines)
  if (!layout) {
    return sortSingleColumn(tokens)
  }

  const { splitX, overlapStart, overlapEnd } = layout
  const gutterLeft = splitX - 1.25
  const gutterRight = splitX + 1.25

  let topBandEnd = -Infinity
  let bottomBandStart = Infinity

  for (const line of lines) {
    const lineCrosses = line.tokens.some((t) => {
      const right = Math.min(100, t.leftPercent + t.widthPercent)
      return t.leftPercent < gutterRight && right > gutterLeft
    })
    if (!lineCrosses) continue

    if (line.top < overlapStart && line.top > topBandEnd) {
      topBandEnd = line.top
    } else if (line.top > overlapEnd && line.top < bottomBandStart) {
      bottomBandStart = line.top
    }
  }

  const topTokens: PageTokenBox[] = []
  const bodyLeft: PageTokenBox[] = []
  const bodyRight: PageTokenBox[] = []
  const bottomTokens: PageTokenBox[] = []

  for (const line of lines) {
    if (line.top <= topBandEnd) {
      topTokens.push(...line.tokens)
    } else if (line.top >= bottomBandStart) {
      bottomTokens.push(...line.tokens)
    } else {
      for (const t of line.tokens) {
        const centerX = t.leftPercent + t.widthPercent / 2
        if (centerX < splitX) {
          bodyLeft.push(t)
        } else {
          bodyRight.push(t)
        }
      }
    }
  }

  return [
    ...sortSingleColumn(topTokens),
    ...sortSingleColumn(bodyLeft),
    ...sortSingleColumn(bodyRight),
    ...sortSingleColumn(bottomTokens),
  ]
}

/**
 * Returns true when `curr` ends with a line-break hyphen (not a standalone dash)
 * and `next` continues on a subsequent visual line (`topPercent` increased).
 */
function isLineBreakHyphenPair(curr: PageTokenBox, next: PageTokenBox): boolean {
  if (!curr || !next) return false
  if (!/[\-\u2010\u00AD]$/.test(curr.text) || /[-—–]{2,}$/.test(curr.text)) return false
  if (!curr.norm || !next.norm) return false
  return next.topPercent > curr.topPercent + 0.5
}

function collapseHyphenatedTokensForAnchor(pageTokens: PageTokenBox[]): Array<{ norm: string }> {
  const collapsed: Array<{ norm: string }> = []
  for (let i = 0; i < pageTokens.length; i++) {
    const curr = pageTokens[i]
    const next = pageTokens[i + 1]
    if (next && isLineBreakHyphenPair(curr, next)) {
      const joinedNorm = normalize(curr.text.slice(0, -1) + next.text)
      if (joinedNorm) {
        collapsed.push({ norm: joinedNorm })
        i++
        continue
      }
    }
    collapsed.push({ norm: curr.norm })
  }
  return collapsed
}

function findAnchorInSequence(
  seq: Array<{ norm: string }>,
  audioTokens: AudioToken[],
  startSearchIdx: number,
  maxLookahead: number
): number {
  if (seq.length < 2 || audioTokens.length === 0) return -1

  const minSearch = Math.max(0, startSearchIdx - 150)
  const maxSearch = Math.min(audioTokens.length, startSearchIdx + maxLookahead)
  const sampleLimit = Math.min(80, seq.length)

  // 1. Try 4-gram anchor
  for (let pOffset = 0; pOffset <= sampleLimit - 4; pOffset++) {
    const t0 = seq[pOffset].norm
    const t1 = seq[pOffset + 1].norm
    const t2 = seq[pOffset + 2].norm
    const t3 = seq[pOffset + 3].norm
    if (!t0 || !t1 || !t2 || !t3) continue

    for (let i = minSearch; i < maxSearch - 3; i++) {
      if (
        audioTokens[i].norm === t0 &&
        audioTokens[i + 1].norm === t1 &&
        audioTokens[i + 2].norm === t2 &&
        audioTokens[i + 3].norm === t3
      ) {
        return audioTokens[Math.max(0, i - pOffset)].wordIndex
      }
    }
  }

  // 2. Try 3-gram anchor
  for (let pOffset = 0; pOffset <= sampleLimit - 3; pOffset++) {
    const t0 = seq[pOffset].norm
    const t1 = seq[pOffset + 1].norm
    const t2 = seq[pOffset + 2].norm
    if (!t0 || !t1 || !t2) continue

    for (let i = minSearch; i < maxSearch - 2; i++) {
      if (
        audioTokens[i].norm === t0 &&
        audioTokens[i + 1].norm === t1 &&
        audioTokens[i + 2].norm === t2
      ) {
        return audioTokens[Math.max(0, i - pOffset)].wordIndex
      }
    }
  }

  // 3. Try 2-gram anchor with distinctive words (length >= 4)
  for (let pOffset = 0; pOffset <= sampleLimit - 2; pOffset++) {
    const t0 = seq[pOffset].norm
    const t1 = seq[pOffset + 1].norm
    if (t0.length < 4 || t1.length < 4) continue

    for (let i = minSearch; i < maxSearch - 1; i++) {
      if (audioTokens[i].norm === t0 && audioTokens[i + 1].norm === t1) {
        return audioTokens[Math.max(0, i - pOffset)].wordIndex
      }
    }
  }

  return -1
}

/**
 * Finds the starting audio wordIndex for a page by searching for anchor sequences
 * of consecutive tokens (4-gram, then 3-gram, then 2-gram) in the audio stream.
 */
function findPageAnchor(
  pageTokens: PageTokenBox[],
  audioTokens: AudioToken[],
  startSearchIdx: number,
  maxLookahead = 4500
): number {
  if (pageTokens.length < 2 || audioTokens.length === 0) return -1

  const collapsed = collapseHyphenatedTokensForAnchor(pageTokens)
  const anchor = findAnchorInSequence(collapsed, audioTokens, startSearchIdx, maxLookahead)
  if (anchor >= 0 || collapsed.length === pageTokens.length) {
    return anchor
  }
  return findAnchorInSequence(pageTokens, audioTokens, startSearchIdx, maxLookahead)
}

/**
 * Scans each page of the PDF and maps the audio words to their corresponding PDF pages and positions.
 */
export async function mapPdfDocumentToWords(
  pdfDoc: PDFDocumentProxy,
  words: Word[],
  options?: {
    onPartialUpdate?: (partial: {
      pageRanges: PageWordRange[]
      pageWordPositions: Map<number, WordPosition[]>
    }) => void
  }
): Promise<{
  pageRanges: PageWordRange[]
  pageWordPositions: Map<number, WordPosition[]>
}> {
  const numPages = pdfDoc.numPages
  const pageRanges: PageWordRange[] = []
  const pageWordPositions = new Map<number, WordPosition[]>()

  if (words.length === 0 || numPages === 0) {
    return { pageRanges, pageWordPositions }
  }

  // Pre-tokenize audio words. Entries in `words` may contain multiple space-separated words.
  const audioTokens: AudioToken[] = []
  for (let i = 0; i < words.length; i++) {
    const parts = words[i].p.split(/\s+/).filter(Boolean)
    for (const part of parts) {
      const norm = normalize(part)
      if (norm) {
        audioTokens.push({ norm, wordIndex: i, text: part })
      }
    }
  }

  // Step 1: Extract all text items and bounding boxes from every page
  const pageData: Array<{
    pageNumber: number
    tokens: PageTokenBox[]
    anchorIndex: number
    hasOwnAnchor: boolean
  }> = []

  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    if (pageNum > 1 && pageNum % 12 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    const page = await pdfDoc.getPage(pageNum)
    const viewport = page.getViewport({ scale: 1.0 })
    const textContent = await page.getTextContent()

    const rawTokens: PageTokenBox[] = []

    for (const rawItem of textContent.items) {
      if (!('str' in rawItem) || !rawItem.str || !rawItem.str.trim()) continue

      const item = rawItem as {
        str: string
        transform: number[]
        width: number
        height: number
      }

      const tx = item.transform[4]
      const ty = item.transform[5]
      const fontHeight = Math.hypot(item.transform[2], item.transform[3]) || item.height || 12
      const [left, top] = viewport.convertToViewportPoint(tx, ty + fontHeight * 0.92)

      const strLen = Math.max(1, item.str.length)
      const parts = item.str.split(/\s+/).filter(Boolean)
      let searchFrom = 0

      for (let wIdx = 0; wIdx < parts.length; wIdx++) {
        const text = parts[wIdx]
        const norm = normalize(text)
        const charOffset = item.str.indexOf(text, searchFrom)
        const safeOffset = charOffset >= 0 ? charOffset : searchFrom
        searchFrom = safeOffset + text.length

        if (!norm) continue

        // Proportional horizontal offset and width based on character spans
        const partLeft = left + (safeOffset / strLen) * item.width
        const partWidth = Math.max(4, (text.length / strLen) * item.width)

        const leftPercent = Math.max(0, Math.min(100, (partLeft / viewport.width) * 100))
        const topPercent = Math.max(0, Math.min(100, (top / viewport.height) * 100))
        const widthPercent = Math.max(0.6, Math.min(100, (partWidth / viewport.width) * 100))
        const heightPercent = Math.max(0.8, Math.min(100, ((fontHeight * 1.15) / viewport.height) * 100))

        rawTokens.push({
          text,
          norm,
          leftPercent,
          topPercent,
          widthPercent,
          heightPercent,
        })
      }
    }

    pageData.push({
      pageNumber: pageNum,
      tokens: sortTokensInReadingOrder(rawTokens),
      anchorIndex: -1,
      hasOwnAnchor: false,
    })
  }

  // Step 2: Discover anchor wordIndex for each page in sequential order
  let lastAnchor = 0
  for (let i = 0; i < pageData.length; i++) {
    const anchor = findPageAnchor(pageData[i].tokens, audioTokens, lastAnchor)
    if (anchor >= 0) {
      pageData[i].anchorIndex = anchor
      pageData[i].hasOwnAnchor = pageData[i].tokens.length > 0
      lastAnchor = anchor
    }
  }

  // Step 3: Interpolate missing page anchors without collapsing the previous page
  for (let i = 0; i < pageData.length; i++) {
    if (pageData[i].anchorIndex < 0) {
      let prevKnown = 0
      for (let j = i - 1; j >= 0; j--) {
        if (pageData[j].anchorIndex >= 0) {
          prevKnown = pageData[j].anchorIndex
          break
        }
      }
      pageData[i].anchorIndex = prevKnown
    }
  }

  // Step 4: Establish definite page ranges and match individual word positions on each page
  for (let i = 0; i < pageData.length; i++) {
    const pageNum = pageData[i].pageNumber

    if (pageData[i].tokens.length === 0 || !pageData[i].hasOwnAnchor) {
      pageRanges.push({
        pageNumber: pageNum,
        startWordIndex: -1,
        endWordIndex: -1,
      })
      pageWordPositions.set(pageNum, [])
      continue
    }

    const startWordIndex = pageData[i].anchorIndex
    let endWordIndex = words.length - 1

    // End is right before the next page's distinct anchor
    for (let j = i + 1; j < pageData.length; j++) {
      if (pageData[j].anchorIndex > startWordIndex) {
        endWordIndex = pageData[j].anchorIndex - 1
        break
      }
    }

    pageRanges.push({
      pageNumber: pageNum,
      startWordIndex,
      endWordIndex: Math.max(startWordIndex, endWordIndex),
    })

    // Now map audio words in [startWordIndex, endWordIndex] to this page's token boxes
    const tokens = pageData[i].tokens
    const tokenToWordIndex = new Map<number, number>()
    let tokenCursor = 0

    for (let wIdx = startWordIndex; wIdx <= endWordIndex && wIdx < words.length; wIdx++) {
      const audioWord = words[wIdx]
      const parts = audioWord.p.split(/\s+/).filter(Boolean)

      for (const part of parts) {
        const normPart = normalize(part)
        if (!normPart) continue

        let matchedIdx = -1
        let matchedSpan = 1
        const searchStart = Math.max(0, tokenCursor - 1)
        const searchEnd = Math.min(tokens.length, tokenCursor + 12)

        // Pass 1: Prefer exact match (including joined line-break hyphenation pairs)
        for (let t = searchStart; t < searchEnd; t++) {
          if (tokenToWordIndex.has(t)) continue
          if (tokens[t].norm === normPart) {
            matchedIdx = t
            matchedSpan = 1
            break
          }
          if (
            t + 1 < tokens.length &&
            !tokenToWordIndex.has(t + 1) &&
            isLineBreakHyphenPair(tokens[t], tokens[t + 1])
          ) {
            const joinedNorm = normalize(tokens[t].text.slice(0, -1) + tokens[t + 1].text)
            if (joinedNorm === normPart) {
              matchedIdx = t
              matchedSpan = 2
              break
            }
          }
        }

        // Pass 2: Safe partial match for longer words (>= 5 chars), checking hyphenated pairs first
        if (matchedIdx < 0) {
          for (let t = searchStart; t < searchEnd; t++) {
            if (tokenToWordIndex.has(t)) continue
            if (
              t + 1 < tokens.length &&
              !tokenToWordIndex.has(t + 1) &&
              isLineBreakHyphenPair(tokens[t], tokens[t + 1])
            ) {
              const joinedNorm = normalize(tokens[t].text.slice(0, -1) + tokens[t + 1].text)
              if (isTokenMatch(joinedNorm, normPart)) {
                matchedIdx = t
                matchedSpan = 2
                break
              }
            }
            if (isTokenMatch(tokens[t].norm, normPart)) {
              matchedIdx = t
              matchedSpan = 1
              break
            }
          }
        }

        if (matchedIdx >= 0) {
          tokenToWordIndex.set(matchedIdx, wIdx)
          if (matchedSpan === 2) {
            tokenToWordIndex.set(matchedIdx + 1, wIdx)
          }
          tokenCursor = matchedIdx + matchedSpan
        }
      }
    }

    // Build ordered anchors and emit a WordPosition for every visible PDF token
    // so dragging a highlighter across any phrase never skips intermediate words.
    const matchedEntries = Array.from(tokenToWordIndex.entries()).sort((a, b) => a[0] - b[0])
    const positions: WordPosition[] = []

    if (matchedEntries.length > 0) {
      let anchorPtr = 0
      for (let t = 0; t < tokens.length; t++) {
        while (anchorPtr < matchedEntries.length && matchedEntries[anchorPtr][0] < t) {
          anchorPtr++
        }

        let resolvedWordIndex: number
        const directMatch = tokenToWordIndex.get(t)
        if (directMatch !== undefined) {
          resolvedWordIndex = directMatch
        } else {
          const prevAnchor = anchorPtr > 0 ? matchedEntries[anchorPtr - 1] : null
          const nextAnchor = anchorPtr < matchedEntries.length ? matchedEntries[anchorPtr] : null

          if (prevAnchor && nextAnchor) {
            const ratio = (t - prevAnchor[0]) / Math.max(1, nextAnchor[0] - prevAnchor[0])
            resolvedWordIndex = Math.round(prevAnchor[1] + ratio * (nextAnchor[1] - prevAnchor[1]))
          } else if (prevAnchor) {
            resolvedWordIndex = prevAnchor[1]
          } else {
            resolvedWordIndex = nextAnchor![1]
          }
        }

        const box = tokens[t]
        positions.push({
          wordIndex: resolvedWordIndex,
          text: box.text,
          leftPercent: box.leftPercent,
          topPercent: box.topPercent,
          widthPercent: box.widthPercent,
          heightPercent: box.heightPercent,
        })
      }
    }

    pageWordPositions.set(pageNum, positions)

    if (options?.onPartialUpdate && (i + 1) % 24 === 0 && i + 1 < pageData.length) {
      options.onPartialUpdate({
        pageRanges: [...pageRanges],
        pageWordPositions: new Map(pageWordPositions),
      })
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }

  return { pageRanges, pageWordPositions }
}
