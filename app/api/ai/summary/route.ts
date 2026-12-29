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
import { buildStudySummaryMessages } from '@/lib/ai/prompts'
import {
  AI_SUMMARY_LIMITS,
  buildSummaryCacheKey,
  getSummaryCache,
  setSummaryCache,
  type StudySummaryConcept,
  type StudySummaryData,
  type StudySummarySourceMode,
} from '@/lib/ai/summary-cache'

export const runtime = 'nodejs'

const SUMMARY_LIMITS = {
  minExcerptChars: AI_SUMMARY_LIMITS?.minExcerptChars ?? 60,
  maxExcerptChars: AI_SUMMARY_LIMITS?.maxExcerptChars ?? 4500,
  maxOutputTokens: AI_SUMMARY_LIMITS?.maxOutputTokens ?? 900,
} as const

const summaryRequestSchema = z.object({
  bookId: z
    .string()
    .trim()
    .min(1, 'Identificador do livro é obrigatório.')
    .max(200),
  bookTitle: z.string().trim().max(200).optional().default(''),
  sourceMode: z.enum(['recent', 'chapter']),
  scopeTitle: z
    .string()
    .trim()
    .min(1, 'Título do escopo é obrigatório.')
    .max(200),
  excerpt: z
    .string()
    .trim()
    .min(
      SUMMARY_LIMITS.minExcerptChars,
      'Leia um pouco mais antes de gerar o resumo inteligente.'
    )
    .max(100_000, 'O trecho enviado é grande demais.'),
  estimatedReadMinutes: z.number().finite().min(0).max(1440).optional(),
  skipCache: z.boolean().optional(),
})

const summaryConceptSchema = z.union([
  z.object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(320),
  }),
  z.string().trim().min(1).max(320),
])

const summaryResponseSchema = z.object({
  generalSummary: z.string().trim().min(10).max(1200),
  keyPoints: z.array(z.string().trim().min(3).max(360)).min(1).max(8),
  importantConcepts: z.array(summaryConceptSchema).max(6).optional().default([]),
  mustRemember: z.string().trim().min(5).max(400).optional(),
})

interface SummaryMetadataContext {
  sourceMode: StudySummarySourceMode
  scopeTitle: string
  bookTitle: string
  estimatedReadMinutes: number
}

function estimateReadMinutes(text: string, provided?: number): number {
  if (typeof provided === 'number' && Number.isFinite(provided) && provided > 0) {
    return Math.max(1, Math.round(provided))
  }
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 200))
}

function normalizeConcepts(
  rawConcepts: Array<z.infer<typeof summaryConceptSchema>>
): StudySummaryConcept[] {
  const concepts: StudySummaryConcept[] = []
  for (const item of rawConcepts) {
    if (typeof item === 'string') {
      const sepIdx = item.indexOf(':')
      if (sepIdx > 0 && sepIdx < 60) {
        const title = item.slice(0, sepIdx).trim()
        const description = item.slice(sepIdx + 1).trim()
        if (title && description) {
          concepts.push({ title, description })
          continue
        }
      }
      concepts.push({
        title: truncateText(item, 48),
        description: item,
      })
    } else {
      concepts.push({
        title: item.title,
        description: item.description,
      })
    }
    if (concepts.length >= 4) break
  }
  return concepts
}

function extractFirstSentence(text: string): string {
  const trimmed = text.trim()
  const match = trimmed.match(/^[^.!?]+[.!?]/)
  return match ? match[0].trim() : truncateText(trimmed, 220)
}

function buildFallbackSummaryFromRawText(
  rawText: string,
  meta: SummaryMetadataContext
): StudySummaryData | null {
  const cleaned = rawText
    .replace(/^```(?:json|markdown|md)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  if (cleaned.length < 30) {
    return null
  }

  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const bulletLines = lines
    .filter((line) => /^[-*•\d+.)]\s+/.test(line))
    .map((line) => line.replace(/^[-*•\d+.)]\s+/, '').trim())
    .filter((line) => line.length >= 8)

  const proseLines = lines.filter(
    (line) =>
      !/^[-*•\d+.)]\s+/.test(line) &&
      !/^[{}\[\]",:]+$/.test(line) &&
      line.length >= 12
  )

  const generalSummary = truncateText(
    proseLines.slice(0, 3).join(' ') || cleaned,
    480
  )

  const keyPoints =
    bulletLines.length > 0
      ? bulletLines.slice(0, 5).map((item) => truncateText(item, 180))
      : generalSummary
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 12)
          .slice(0, 3)
          .map((s) => truncateText(s, 180))

  const safeKeyPoints =
    keyPoints.length > 0 ? keyPoints : [truncateText(generalSummary, 180)]

  return {
    sourceMode: meta.sourceMode,
    scopeTitle: meta.scopeTitle,
    bookTitle: meta.bookTitle,
    estimatedReadMinutes: meta.estimatedReadMinutes,
    generalSummary,
    keyPoints: safeKeyPoints,
    importantConcepts: [],
    mustRemember: extractFirstSentence(safeKeyPoints[0] || generalSummary),
  }
}

function parseStudySummary(
  rawText: string,
  meta: SummaryMetadataContext
): StudySummaryData | null {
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
      const validated = summaryResponseSchema.safeParse(parsedJson)
      if (validated.success) {
        const data = validated.data
        const keyPoints = data.keyPoints.slice(0, 5)
        const importantConcepts = normalizeConcepts(data.importantConcepts)
        const mustRemember =
          data.mustRemember ||
          extractFirstSentence(keyPoints[0] || data.generalSummary)

        return {
          sourceMode: meta.sourceMode,
          scopeTitle: meta.scopeTitle,
          bookTitle: meta.bookTitle,
          estimatedReadMinutes: meta.estimatedReadMinutes,
          generalSummary: data.generalSummary,
          keyPoints,
          importantConcepts,
          mustRemember,
        }
      }
    } catch {
      // Fall through to plain-text structured fallback
    }
  }

  return buildFallbackSummaryFromRawText(rawText, meta)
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

    const parsed = summaryRequestSchema.parse(rawBody)
    const normalizedExcerpt = truncateText(
      parsed.excerpt.replace(/\s+/g, ' ').trim(),
      SUMMARY_LIMITS.maxExcerptChars
    )

    if (normalizedExcerpt.length < SUMMARY_LIMITS.minExcerptChars) {
      throw new AiError(
        'Leia um pouco mais antes de gerar o resumo inteligente.',
        400,
        'VALIDATION_ERROR'
      )
    }

    const estimatedReadMinutes = estimateReadMinutes(
      parsed.excerpt,
      parsed.estimatedReadMinutes
    )
    const bookTitle = parsed.bookTitle || ''

    const cacheKey = buildSummaryCacheKey({
      bookId: parsed.bookId,
      sourceMode: parsed.sourceMode,
      scopeTitle: parsed.scopeTitle,
      excerpt: normalizedExcerpt,
    })

    if (!parsed.skipCache) {
      const cachedSummary = getSummaryCache(cacheKey)
      if (cachedSummary) {
        return NextResponse.json(
          {
            summary: { ...cachedSummary, cached: true },
            cached: true,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        )
      }
    }

    const config = getAiConfig()
    const { system, prompt } = buildStudySummaryMessages({
      bookTitle,
      sourceMode: parsed.sourceMode,
      scopeTitle: parsed.scopeTitle,
      excerpt: normalizedExcerpt,
      maxExcerptChars: SUMMARY_LIMITS.maxExcerptChars,
    })

    const result = await generateText({
      model: getAiModel('smart'),
      system,
      prompt,
      temperature: 0.3,
      maxOutputTokens: Math.min(config.maxTokens, SUMMARY_LIMITS.maxOutputTokens),
      abortSignal: AbortSignal.timeout(config.timeoutMs),
    })

    const summary = parseStudySummary(result.text, {
      sourceMode: parsed.sourceMode,
      scopeTitle: parsed.scopeTitle,
      bookTitle,
      estimatedReadMinutes,
    })

    if (!summary) {
      throw new AiError(
        'Não foi possível estruturar o resumo agora. Tente gerar novamente.',
        502,
        'UPSTREAM_UNAVAILABLE'
      )
    }

    setSummaryCache(cacheKey, summary)

    return NextResponse.json(
      {
        summary: { ...summary, cached: false },
        cached: false,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err) {
    console.error('[api/ai/summary][POST]', err)
    const mapped = mapAiError(err)
    return NextResponse.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.status }
    )
  }
}
