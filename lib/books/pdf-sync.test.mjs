import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mapPdfDocumentToWords,
  normalize,
  sortTokensInReadingOrder,
} from './pdf-sync.ts'

function createMockPdfDoc(pages) {
  const pageWidth = 600
  const pageHeight = 800

  const mockPages = pages.map((lines) => ({
    getViewport: () => ({
      width: pageWidth,
      height: pageHeight,
      convertToViewportPoint: (x, y) => [x, pageHeight - y],
    }),
    getTextContent: async () => ({
      items: lines.map((line) => {
        const fontHeight = line.fontHeight ?? 12
        const left = ((line.leftPercent ?? 10) / 100) * pageWidth
        const top = (line.topPercent / 100) * pageHeight
        const width = ((line.widthPercent ?? 80) / 100) * pageWidth
        // Invert convertToViewportPoint(tx, ty + fontHeight * 0.92) -> top = pageHeight - (ty + fontHeight * 0.92)
        const ty = pageHeight - top - fontHeight * 0.92
        return {
          str: line.text,
          transform: [fontHeight, 0, 0, fontHeight, left, ty],
          width,
          height: fontHeight,
        }
      }),
    }),
  }))

  return {
    numPages: pages.length,
    getPage: async (pageNum) => mockPages[pageNum - 1],
  }
}

function makeWords(tokens, startSec = 0) {
  return tokens.map((p, idx) => ({
    p,
    i: Number((startSec + idx * 0.35).toFixed(3)),
    f: Number((startSec + (idx + 1) * 0.35).toFixed(3)),
  }))
}

function makeProseParagraph(pageId, wordCount) {
  const vocab = [
    'sistema',
    'arquitetura',
    'projeto',
    'pragmatico',
    'modulo',
    'estrutura',
    'desempenho',
    'validacao',
    'contrato',
    'interface',
    'algoritmo',
    'memoria',
    'concorrencia',
    'refatoracao',
    'automacao',
  ]
  const out = []
  for (let i = 0; i < wordCount; i++) {
    out.push(`${vocab[(i * 7 + pageId * 3) % vocab.length]}p${pageId}w${i}`)
  }
  return out
}

function linesFromTokens(tokens, startTop = 18, lineStep = 3.5, perLine = 10) {
  const lines = []
  for (let i = 0; i < tokens.length; i += perLine) {
    lines.push({
      text: tokens.slice(i, i + perLine).join(' '),
      topPercent: startTop + Math.floor(i / perLine) * lineStep,
    })
  }
  return lines
}

function assertMonotonicNonOverlapping(ranges) {
  let prevStart = -1
  let prevEnd = -1
  for (const r of ranges) {
    if (r.startWordIndex < 0) {
      assert.equal(r.endWordIndex, -1)
      continue
    }
    assert.ok(r.startWordIndex <= r.endWordIndex, `page ${r.pageNumber} start > end`)
    assert.ok(r.startWordIndex > prevStart, `page ${r.pageNumber} start moved backward`)
    assert.ok(r.startWordIndex > prevEnd, `page ${r.pageNumber} overlaps previous page`)
    prevStart = r.startWordIndex
    prevEnd = r.endWordIndex
  }
}

test('handles audioTokens.length > words.length (legacy multi-word entries) without drift failure', async () => {
  const numPages = 12
  const pageWordLists = Array.from({ length: numPages }, (_, p) => makeProseParagraph(p + 1, 60))
  const pdfDoc = createMockPdfDoc(pageWordLists.map((toks) => linesFromTokens(toks)))

  // Pack 3 words per Word entry -> audioTokens = 720, words = 240 (diff +480 >> old 150 tolerance)
  const packed = []
  const flat = pageWordLists.flat()
  for (let i = 0; i < flat.length; i += 3) {
    packed.push(flat.slice(i, i + 3).join(' '))
  }
  const words = makeWords(packed)

  const { pageRanges, pageWordPositions } = await mapPdfDocumentToWords(pdfDoc, words)
  assertMonotonicNonOverlapping(pageRanges)
  assert.equal(pageRanges.length, numPages)

  for (let p = 0; p < numPages; p++) {
    const r = pageRanges[p]
    assert.ok(r.startWordIndex >= 0, `page ${p + 1} should be anchored`)
    assert.equal(r.startWordIndex, p * 20, `page ${p + 1} expected exact wordIndex start`)
    const positions = pageWordPositions.get(p + 1) ?? []
    assert.ok(positions.length >= 55, `page ${p + 1} should highlight almost all tokens`)
  }
})

test('handles audioTokens.length < words.length (standalone punctuation entries) past 150-token diff', async () => {
  const numPages = 12
  const pageWordLists = Array.from({ length: numPages }, (_, p) => makeProseParagraph(p + 1, 45))
  const pdfDoc = createMockPdfDoc(pageWordLists.map((toks) => linesFromTokens(toks)))

  // Insert a standalone punctuation entry after every word -> wordIndex - audioTokenIdx grows to +540
  const rawEntries = []
  for (const pageToks of pageWordLists) {
    for (const tok of pageToks) {
      rawEntries.push(tok)
      rawEntries.push('—')
    }
  }
  const words = makeWords(rawEntries)

  const { pageRanges, pageWordPositions } = await mapPdfDocumentToWords(pdfDoc, words)
  assertMonotonicNonOverlapping(pageRanges)

  for (let p = 0; p < numPages; p++) {
    const r = pageRanges[p]
    assert.equal(r.startWordIndex, p * 90, `page ${p + 1} must stay anchored despite punctuation drift`)
    assert.ok((pageWordPositions.get(p + 1) ?? []).length >= 40)
  }
})

test('ignores running headers/footers and does not cascade backward on missing audio pages', async () => {
  const numPages = 10
  const pageWordLists = Array.from({ length: numPages }, (_, p) => makeProseParagraph(p + 1, 50))

  // Build PDF pages with repeating running headers + page numbers at top (y=7%)
  const pdfPages = pageWordLists.map((toks, p) => {
    const pageNum = p + 1
    const header =
      pageNum % 2 === 0
        ? `${pageNum} O P ROGRAMADOR P RAGMÁTICO`
        : `C APÍTULO 4 P ARANOIA P RAGMÁTICA ${pageNum}`
    return [{ text: header, topPercent: 7 }, ...linesFromTokens(toks, 16)]
  })

  // Audio omits page 6 completely (simulating missing chunk like Pragmatico P133 / P198),
  // while keeping running headers in audio on the present pages.
  const audioStream = []
  for (let p = 0; p < numPages; p++) {
    if (p === 5) continue // Page 6 missing from audio
    const pageNum = p + 1
    if (pageNum % 2 === 0) {
      audioStream.push(`${pageNum}`, 'O', 'P', 'ROGRAMADOR', 'PRAGMÁTICO')
    } else {
      audioStream.push('CAPÍTULO', '4', 'PARANOIA', 'PRAGMÁTICA', `${pageNum}`)
    }
    audioStream.push(...pageWordLists[p])
  }

  const { pageRanges } = await mapPdfDocumentToWords(createMockPdfDoc(pdfPages), makeWords(audioStream))
  assertMonotonicNonOverlapping(pageRanges)

  // Page 6 must remain unanchored rather than matching an earlier page's running header
  assert.equal(pageRanges[5].startWordIndex, -1)
  assert.equal(pageRanges[5].endWordIndex, -1)

  // Page 5 must NOT freeze through the end of the book; Pages 7..10 must all anchor cleanly
  assert.ok(pageRanges[4].endWordIndex < pageRanges[6].startWordIndex)
  for (const p of [1, 2, 3, 4, 5, 7, 8, 9, 10]) {
    assert.ok(pageRanges[p - 1].startWordIndex >= 0, `page ${p} should be anchored`)
  }
})

test('anchors correctly and highlights both blocks when a top-of-page diagram is read at end of page (P127 scenario)', async () => {
  const p1Body = makeProseParagraph(1, 70)
  const p2Diagram = Array.from({ length: 35 }, (_, i) => `structDiagramField${i}`)
  const p2Body = makeProseParagraph(2, 90)
  const p3Body = makeProseParagraph(3, 70)

  const pdfPages = [
    linesFromTokens(p1Body, 14),
    [...linesFromTokens(p2Diagram, 12, 2.5, 7), ...linesFromTokens(p2Body, 32, 3.5, 10)],
    linesFromTokens(p3Body, 14),
  ]

  // Audio reads P1 -> P2 body -> P2 diagram (at end of P2!) -> P3
  const audioStream = [...p1Body, ...p2Body, ...p2Diagram, ...p3Body]
  const words = makeWords(audioStream)

  const { pageRanges, pageWordPositions } = await mapPdfDocumentToWords(createMockPdfDoc(pdfPages), words)
  assertMonotonicNonOverlapping(pageRanges)

  // P2 should start right after P1 (at index 70), NOT delayed until p2Diagram (index 160)!
  assert.equal(pageRanges[0].startWordIndex, 0)
  assert.equal(pageRanges[0].endWordIndex, 69)
  assert.equal(pageRanges[1].startWordIndex, 70)
  assert.equal(pageRanges[1].endWordIndex, 194)
  assert.equal(pageRanges[2].startWordIndex, 195)

  // Intra-page resync must match BOTH the main prose AND the reordered top diagram on P2
  const p2Pos = pageWordPositions.get(2) ?? []
  const matchedBodyWord = p2Pos.some((pos) => pos.wordIndex === 100)
  const matchedDiagramWord = p2Pos.some((pos) => pos.wordIndex === 175)
  assert.ok(matchedBodyWord, 'P2 body prose should be highlighted')
  assert.ok(matchedDiagramWord, 'P2 reordered top diagram should also be highlighted via resync')
})

test('resyncs intra-page highlights when top half of page is missing from audio (P199 scenario)', async () => {
  const p1 = makeProseParagraph(1, 60)
  const p2MissingTop = makeProseParagraph(20, 50)
  const p2SpokenBottom = makeProseParagraph(21, 50)
  const p3 = makeProseParagraph(3, 60)

  const pdfPages = [
    linesFromTokens(p1, 14),
    linesFromTokens([...p2MissingTop, ...p2SpokenBottom], 14),
    linesFromTokens(p3, 14),
  ]

  const audioStream = [...p1, ...p2SpokenBottom, ...p3]
  const { pageRanges, pageWordPositions } = await mapPdfDocumentToWords(
    createMockPdfDoc(pdfPages),
    makeWords(audioStream)
  )
  assertMonotonicNonOverlapping(pageRanges)

  assert.equal(pageRanges[1].startWordIndex, 60)
  assert.equal(pageRanges[1].endWordIndex, 109)

  const p2Pos = pageWordPositions.get(2) ?? []
  // All 50 spoken bottom words should match, and the 50 missing top tokens should NOT all pile onto wordIndex 60
  const assignedToFirstWord = p2Pos.filter((pos) => pos.wordIndex === 60).length
  assert.ok(p2Pos.length >= 45 && p2Pos.length <= 60, `unexpected position count ${p2Pos.length}`)
  assert.ok(assignedToFirstWord <= 6, `too many missing prefix tokens clamped to wordIndex 60: ${assignedToFirstWord}`)
})

test('lookahead guard blocks a TOC / cross-reference page from jumping far ahead past real pages', async () => {
  const pages = Array.from({ length: 14 }, (_, p) => makeProseParagraph(p + 1, 240))
  // Page 2 is a TOC excerpt quoting lines from Page 13 (~2800+ tokens ahead) that was skipped in audio
  const tocPage = [...pages[12].slice(0, 35)]
  const pdfPages = [
    linesFromTokens(pages[0], 14, 2.5, 12),
    linesFromTokens(tocPage, 14, 2.5, 12),
    ...pages.slice(1).map((toks) => linesFromTokens(toks, 14, 2.5, 12)),
  ]
  const audioStream = pages.flat()

  const { pageRanges } = await mapPdfDocumentToWords(createMockPdfDoc(pdfPages), makeWords(audioStream))
  assertMonotonicNonOverlapping(pageRanges)

  // Page 2 (TOC) must be left unanchored instead of jumping to Page 13 and stranding Pages 3..14
  assert.equal(pageRanges[1].startWordIndex, -1)
  for (let p = 3; p <= pdfPages.length; p++) {
    assert.ok(pageRanges[p - 1].startWordIndex >= 0, `page ${p} should anchor cleanly after TOC rejection`)
  }
})

test('weak-cluster lookahead guard rejects a missing page with short-jump cross-reference matches (P337 vs P339 scenario)', async () => {
  const p1 = makeProseParagraph(1, 200)
  const p4 = makeProseParagraph(4, 220)
  const p5 = makeProseParagraph(5, 200)

  // Missing page P2 has 220 tokens of its own (absent from audio), EXCEPT two 5-word cross-referenced
  // phrases that coincidentally match late P4 (~180 tokens after P1) and early P5 at similar delta.
  const p2 = makeProseParagraph(2, 220)
  p2.splice(100, 5, ...p4.slice(180, 185))
  p2.splice(160, 5, ...p5.slice(25, 30))

  // Missing page P3 is also absent from audio
  const p3 = makeProseParagraph(3, 220)

  const pdfPages = [p1, p2, p3, p4, p5].map((toks) => linesFromTokens(toks, 14, 2.5, 12))
  const audioStream = [...p1, ...p4, ...p5]

  const { pageRanges, pageWordPositions } = await mapPdfDocumentToWords(
    createMockPdfDoc(pdfPages),
    makeWords(audioStream)
  )
  assertMonotonicNonOverlapping(pageRanges)

  // Missing P2 and P3 must stay unanchored; real P4 and P5 must anchor cleanly right after P1
  assert.equal(pageRanges[0].startWordIndex, 0)
  assert.equal(pageRanges[0].endWordIndex, p1.length - 1)
  assert.equal(pageRanges[1].startWordIndex, -1)
  assert.equal(pageRanges[2].startWordIndex, -1)
  assert.equal(pageRanges[3].startWordIndex, p1.length)
  assert.equal(pageRanges[3].endWordIndex, p1.length + p4.length - 1)
  assert.equal(pageRanges[4].startWordIndex, p1.length + p4.length)
  assert.ok((pageWordPositions.get(4) ?? []).length >= 200)
  assert.ok((pageWordPositions.get(5) ?? []).length >= 180)
})

test('handles legacy split-hyphen audio without chopping page starts', async () => {
  // Simulates older audiobooks where line-break hyphens remained split across tokens in the audio map
  const makeSplitPage = (p) => {
    const lines = []
    const audio = []
    for (let row = 0; row < 14; row++) {
      const wA = `termo${p}r${row}a`
      const wB = `valor${p}r${row}b`
      const wC = `bloco${p}r${row}c`
      const splitHead = `compila${p}r${row}-`
      const splitTail = `cao${p}r${row}`
      lines.push({ text: `${wA} ${wB} ${wC} ${splitHead}`, topPercent: 12 + row * 5 })
      lines.push({ text: `${splitTail} final${p}r${row}`, topPercent: 14.5 + row * 5 })
      audio.push(wA, wB, wC, splitHead, splitTail, `final${p}r${row}`)
    }
    return { lines, audio }
  }

  const p1 = makeSplitPage(1)
  const p2 = makeSplitPage(2)
  const p3 = makeSplitPage(3)

  const { pageRanges } = await mapPdfDocumentToWords(
    createMockPdfDoc([p1.lines, p2.lines, p3.lines]),
    makeWords([...p1.audio, ...p2.audio, ...p3.audio])
  )
  assertMonotonicNonOverlapping(pageRanges)
  assert.equal(pageRanges[0].startWordIndex, 0)
  assert.equal(pageRanges[1].startWordIndex, p1.audio.length)
  assert.equal(pageRanges[2].startWordIndex, p1.audio.length + p2.audio.length)
})

test('handles blank pages, hyphenated words, two-column reading order, and onPartialUpdate', async () => {
  // 1. Two-column sort regression check
  const twoColTokens = [
    { text: 'Title', norm: normalize('Title'), leftPercent: 40, topPercent: 5, widthPercent: 20, heightPercent: 2 },
    { text: 'L1', norm: normalize('L1'), leftPercent: 10, topPercent: 20, widthPercent: 10, heightPercent: 2 },
    { text: 'R1', norm: normalize('R1'), leftPercent: 60, topPercent: 20, widthPercent: 10, heightPercent: 2 },
    { text: 'L2', norm: normalize('L2'), leftPercent: 10, topPercent: 25, widthPercent: 10, heightPercent: 2 },
    { text: 'R2', norm: normalize('R2'), leftPercent: 60, topPercent: 25, widthPercent: 10, heightPercent: 2 },
    { text: 'L3', norm: normalize('L3'), leftPercent: 10, topPercent: 30, widthPercent: 10, heightPercent: 2 },
    { text: 'R3', norm: normalize('R3'), leftPercent: 60, topPercent: 30, widthPercent: 10, heightPercent: 2 },
    { text: 'L4', norm: normalize('L4'), leftPercent: 10, topPercent: 35, widthPercent: 10, heightPercent: 2 },
    { text: 'R4', norm: normalize('R4'), leftPercent: 60, topPercent: 35, widthPercent: 10, heightPercent: 2 },
  ]
  const ordered = sortTokensInReadingOrder(twoColTokens).map((t) => t.text)
  assert.deepEqual(ordered, ['Title', 'L1', 'L2', 'L3', 'L4', 'R1', 'R2', 'R3', 'R4'])

  // 2. Blank page + line-break hyphenation + onPartialUpdate over 26 pages
  const pdfPages = []
  const audioStream = []
  for (let p = 1; p <= 26; p++) {
    if (p === 5) {
      pdfPages.push([]) // blank image page
      continue
    }
    const base = makeProseParagraph(p, 20)
    // Add a line-break hyphenated word at start of each page
    pdfPages.push([
      { text: 'desenvolvi-', topPercent: 14 },
      { text: `mento ${base.slice(0, 10).join(' ')}`, topPercent: 17 },
      { text: base.slice(10).join(' '), topPercent: 21 },
    ])
    audioStream.push('desenvolvimento', ...base)
  }

  let partialCalls = 0
  const { pageRanges } = await mapPdfDocumentToWords(createMockPdfDoc(pdfPages), makeWords(audioStream), {
    onPartialUpdate: (partial) => {
      partialCalls++
      assert.ok(partial.pageRanges.length > 0)
    },
  })

  assertMonotonicNonOverlapping(pageRanges)
  assert.equal(pageRanges[4].startWordIndex, -1)
  assert.equal(pageRanges[4].endWordIndex, -1)
  assert.ok(partialCalls >= 1, 'onPartialUpdate should fire for >24 pages')
})
