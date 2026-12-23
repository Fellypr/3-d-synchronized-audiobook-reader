import { NextResponse } from 'next/server'
import { generateText } from 'ai'
import { z } from 'zod'
import {
  AiError,
  buildExplainSelectionPrompt,
  checkAiRateLimit,
  getAiConfig,
  getAiModel,
  mapAiError,
  requireAiUser,
} from '@/lib/ai'

export const runtime = 'nodejs'

const explainRequestSchema = z.object({
  selectedText: z
    .string()
    .trim()
    .min(1, 'Selecione um trecho para explicar.')
    .max(600, 'O trecho selecionado deve ter no máximo 600 caracteres.'),
  surroundingContext: z
    .string()
    .trim()
    .max(2000, 'O contexto ao redor deve ter no máximo 2000 caracteres.')
    .nullish(),
  bookTitle: z.string().trim().max(200).nullish(),
  chapter: z.string().trim().max(200).nullish(),
})

const tutorExplanationSchema = z.object({
  headline: z.string().trim().min(1).max(240).optional(),
  intro: z.string().trim().min(1).max(360).optional(),
  bullets: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(70).optional(),
        text: z.string().trim().min(1).max(260),
      })
    )
    .max(4)
    .optional(),
  conclusion: z.string().trim().min(1).max(300).optional(),
})

export type TutorExplanationPayload = z.infer<typeof tutorExplanationSchema>

function parseTutorExplanation(rawText: string): TutorExplanationPayload | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  const firstBrace = cleaned.indexOf('{')
  const lastBrace = cleaned.lastIndexOf('}')
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    return null
  }

  try {
    const parsedJson: unknown = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1))
    const validated = tutorExplanationSchema.safeParse(parsedJson)
    if (!validated.success) return null

    const data = validated.data
    const hasContent = Boolean(
      data.headline || data.intro || (data.bullets && data.bullets.length > 0) || data.conclusion
    )
    return hasContent ? data : null
  } catch {
    return null
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAiUser()

    const rateLimit = checkAiRateLimit(user.id)
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: 'Muitas solicitações no momento. Aguarde alguns segundos e tente novamente.',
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

    const parsed = explainRequestSchema.parse(rawBody)
    const config = getAiConfig()
    const { system, prompt } = buildExplainSelectionPrompt({
      selectedText: parsed.selectedText,
      surroundingContext: parsed.surroundingContext,
      bookTitle: parsed.bookTitle,
      chapter: parsed.chapter,
    })

    const result = await generateText({
      model: getAiModel('fast'),
      system,
      prompt,
      temperature: 0.3,
      maxOutputTokens: Math.min(config.maxTokens, 450),
      abortSignal: AbortSignal.timeout(config.timeoutMs),
    })

    const rawText = result.text.trim()
    if (!rawText) {
      throw new AiError(
        'A IA não retornou uma explicação para este trecho. Tente novamente.',
        502,
        'UPSTREAM_UNAVAILABLE'
      )
    }

    const data = parseTutorExplanation(rawText)

    return NextResponse.json(
      {
        data,
        rawText: data ? null : rawText,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    )
  } catch (err) {
    console.error('[api/ai/explain][POST]', err)
    const mapped = mapAiError(err)
    return NextResponse.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.status }
    )
  }
}
