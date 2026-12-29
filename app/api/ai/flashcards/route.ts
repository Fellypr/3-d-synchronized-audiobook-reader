import { NextResponse } from 'next/server'
import { generateText } from 'ai'
import { z } from 'zod'
import { getAiConfig } from '@/lib/ai/config'
import { getAiModel } from '@/lib/ai/provider'
import {
  AiError,
  checkAiRateLimit,
  mapAiError,
  requireAiUser,
  truncateText,
} from '@/lib/ai/guardrails'
import { buildStudyFlashcardsMessages } from '@/lib/ai/prompts'
import {
  AI_FLASHCARDS_LIMITS,
  buildFlashcardsCacheKey,
  getFlashcardsCache,
  setFlashcardsCache,
  type StudyFlashcardItem,
  type StudyFlashcardsData,
  type StudyFlashcardsSourceMode,
} from '@/lib/ai/flashcards-cache'

export const runtime = 'nodejs'

const FLASHCARDS_LIMITS = {
  minExcerptChars: AI_FLASHCARDS_LIMITS?.minExcerptChars ?? 60,
  maxExcerptChars: AI_FLASHCARDS_LIMITS?.maxExcerptChars ?? 4500,
  minCards: AI_FLASHCARDS_LIMITS?.minCards ?? 3,
  maxCards: AI_FLASHCARDS_LIMITS?.maxCards ?? 5,
  defaultCards: AI_FLASHCARDS_LIMITS?.defaultCards ?? 3,
  maxOutputTokens: AI_FLASHCARDS_LIMITS?.maxOutputTokens ?? 900,
} as const

const flashcardsRequestSchema = z.object({
  bookId: z
    .string()
    .trim()
    .min(1, 'Identificador do livro é obrigatório.')
    .max(200),
  bookTitle: z.string().trim().max(200).optional().default(''),
  sourceMode: z.enum(['recent', 'chapters']),
  scopeTitle: z
    .string()
    .trim()
    .min(1, 'Título do escopo é obrigatório.')
    .max(200),
  excerpt: z
    .string()
    .trim()
    .min(
      FLASHCARDS_LIMITS.minExcerptChars,
      'Leia um pouco mais antes de gerar flashcards.'
    )
    .max(100_000, 'O trecho enviado é grande demais.'),
  cardCount: z
    .number()
    .int()
    .min(FLASHCARDS_LIMITS.minCards)
    .max(FLASHCARDS_LIMITS.maxCards)
    .optional(),
  skipCache: z.boolean().optional(),
})

const flashcardItemSchema = z.object({
  id: z.string().trim().min(1).max(40).optional(),
  question: z.string().trim().min(5).max(200),
  answer: z.string().trim().min(5).max(360),
})

const flashcardsResponseSchema = z.object({
  cards: z.array(flashcardItemSchema).min(1).max(8),
})

interface FlashcardsMetadataContext {
  sourceMode: StudyFlashcardsSourceMode
  scopeTitle: string
  bookTitle: string
  cardCount: number
}

function parseFlashcards(
  rawText: string,
  meta: FlashcardsMetadataContext
): StudyFlashcardsData | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  const firstBrace = cleaned.indexOf('{')
  const lastBrace = cleaned.lastIndexOf('}')

  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsedJson: unknown = JSON.parse(
        cleaned.slice(firstBrace, lastBrace + 1)
      )
      const validated = flashcardsResponseSchema.safeParse(parsedJson)
      if (validated.success) {
        const cards: StudyFlashcardItem[] = validated.data.cards
          .slice(0, meta.cardCount)
          .map((item, idx) => ({
            id: item.id || `fc-${idx + 1}`,
            question: truncateText(item.question, 180),
            answer: truncateText(item.answer, 320),
          }))

        if (cards.length > 0) {
          return {
            sourceMode: meta.sourceMode,
            scopeTitle: meta.scopeTitle,
            bookTitle: meta.bookTitle,
            cards,
            createdAt: Date.now(),
          }
        }
      }
    } catch {
      // Fall through to plain-text fallback
    }
  }

  // Fallback for "Pergunta: ... / Resposta: ..." plain text
  const qaPairs: StudyFlashcardItem[] = []
  const regex =
    /(?:pergunta|q\d*)[:\-]\s*([^\n]+)\s*\n\s*(?:resposta|r\d*)[:\-]\s*([^\n]+)/gi
  let match: RegExpExecArray | null
  while ((match = regex.exec(cleaned)) !== null && qaPairs.length < meta.cardCount) {
    const question = match[1]?.trim()
    const answer = match[2]?.trim()
    if (question && answer) {
      qaPairs.push({
        id: `fc-${qaPairs.length + 1}`,
        question: truncateText(question, 180),
        answer: truncateText(answer, 320),
      })
    }
  }

  if (qaPairs.length === 0) return null

  return {
    sourceMode: meta.sourceMode,
    scopeTitle: meta.scopeTitle,
    bookTitle: meta.bookTitle,
    cards: qaPairs,
    createdAt: Date.now(),
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAiUser()

    const rateLimit = checkAiRateLimit(user.id)
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error:
            'Muitas solicitações no momento. Aguarde alguns segundos e tente novamente.',
          code: 'RATE_LIMITED',
          retryAfterSeconds: rateLimit.retryAfterSeconds,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateLimit.retryAfterSeconds),
          },
        }
      )
    }

    let rawBody: unknown
    try {
      rawBody = await request.json()
    } catch {
      throw new AiError('Corpo da solicitação inválido.', 400, 'BAD_REQUEST')
    }

    const parsed = flashcardsRequestSchema.parse(rawBody)
    const cardCount = parsed.cardCount ?? FLASHCARDS_LIMITS.defaultCards
    const normalizedExcerpt = truncateText(
      parsed.excerpt.replace(/\s+/g, ' ').trim(),
      FLASHCARDS_LIMITS.maxExcerptChars
    )

    if (normalizedExcerpt.length < FLASHCARDS_LIMITS.minExcerptChars) {
      throw new AiError(
        'Leia um pouco mais antes de gerar flashcards.',
        400,
        'VALIDATION_ERROR'
      )
    }

    const bookTitle = parsed.bookTitle || ''
    const cacheKey = buildFlashcardsCacheKey({
      bookId: parsed.bookId,
      sourceMode: parsed.sourceMode,
      scopeTitle: parsed.scopeTitle,
      cardCount,
      excerpt: normalizedExcerpt,
    })

    if (!parsed.skipCache) {
      const cachedDeck = getFlashcardsCache(cacheKey)
      if (cachedDeck) {
        return NextResponse.json(
          {
            deck: { ...cachedDeck, cached: true },
            cached: true,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        )
      }
    }

    const config = getAiConfig()
    const { system, prompt } = buildStudyFlashcardsMessages({
      bookTitle,
      sourceMode: parsed.sourceMode,
      scopeTitle: parsed.scopeTitle,
      excerpt: normalizedExcerpt,
      cardCount,
      maxExcerptChars: FLASHCARDS_LIMITS.maxExcerptChars,
    })

    const result = await generateText({
      model: getAiModel('smart'),
      system,
      prompt,
      temperature: 0.35,
      maxOutputTokens: Math.min(config.maxTokens, FLASHCARDS_LIMITS.maxOutputTokens),
      abortSignal: AbortSignal.timeout(config.timeoutMs),
    })

    const deck = parseFlashcards(result.text, {
      sourceMode: parsed.sourceMode,
      scopeTitle: parsed.scopeTitle,
      bookTitle,
      cardCount,
    })

    if (!deck) {
      throw new AiError(
        'Não foi possível gerar os flashcards agora. Tente novamente.',
        502,
        'UPSTREAM_UNAVAILABLE'
      )
    }

    setFlashcardsCache(cacheKey, deck)

    return NextResponse.json(
      {
        deck: { ...deck, cached: false },
        cached: false,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err) {
    console.error('[api/ai/flashcards][POST]', err)
    const mapped = mapAiError(err)
    return NextResponse.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.status }
    )
  }
}
