import { NextResponse } from 'next/server'
import { generateText } from 'ai'
import { z } from 'zod'
import { AI_QUIZ_LIMITS } from '@/lib/ai/config'
import {
  AiError,
  buildQuizCacheKey,
  buildStudyQuizPrompt,
  checkAiRateLimit,
  getAiConfig,
  getAiModel,
  getQuizCache,
  mapAiError,
  requireAiUser,
  setQuizCache,
  type StudyQuizData,
} from '@/lib/ai'

export const runtime = 'nodejs'

const QUIZ_LIMITS = {
  minQuestions: AI_QUIZ_LIMITS?.minQuestions ?? 3,
  maxQuestions: AI_QUIZ_LIMITS?.maxQuestions ?? 5,
  defaultQuestions: AI_QUIZ_LIMITS?.defaultQuestions ?? 3,
  minExcerptChars: AI_QUIZ_LIMITS?.minExcerptChars ?? 80,
  maxExcerptChars: AI_QUIZ_LIMITS?.maxExcerptChars ?? 2400,
  maxOutputTokens: AI_QUIZ_LIMITS?.maxOutputTokens ?? 750,
} as const

const quizRequestSchema = z.object({
  readExcerpt: z
    .string()
    .trim()
    .min(
      QUIZ_LIMITS.minExcerptChars,
      'Leia um pouco mais do capítulo antes de gerar perguntas de revisão.'
    )
    .max(
      QUIZ_LIMITS.maxExcerptChars,
      `O trecho enviado deve ter no máximo ${QUIZ_LIMITS.maxExcerptChars} caracteres.`
    ),
  questionCount: z
    .number()
    .int()
    .min(QUIZ_LIMITS.minQuestions)
    .max(QUIZ_LIMITS.maxQuestions)
    .optional()
    .default(QUIZ_LIMITS.defaultQuestions),
  bookTitle: z.string().trim().max(200).nullish(),
  chapter: z.string().trim().max(200).nullish(),
  highlights: z.array(z.string().trim().min(1).max(160)).max(3).nullish(),
  skipCache: z.boolean().optional(),
})

const quizQuestionResponseSchema = z.object({
  id: z.string().trim().min(1).max(32).optional(),
  question: z.string().trim().min(5).max(260),
  options: z.tuple([
    z.string().trim().min(1).max(180),
    z.string().trim().min(1).max(180),
    z.string().trim().min(1).max(180),
    z.string().trim().min(1).max(180),
  ]),
  correctIndex: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  explanation: z.string().trim().min(5).max(300),
})

const quizResponseSchema = z.object({
  topic: z.string().trim().min(1).max(120).optional(),
  questions: z
    .array(quizQuestionResponseSchema)
    .min(1)
    .max(QUIZ_LIMITS.maxQuestions),
})

function parseStudyQuiz(rawText: string, fallbackTopic: string): StudyQuizData | null {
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
    const validated = quizResponseSchema.safeParse(parsedJson)
    if (!validated.success) return null

    return {
      topic: validated.data.topic || fallbackTopic,
      questions: validated.data.questions.map((q, idx) => ({
        id: q.id || `q${idx + 1}`,
        question: q.question,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
      })),
    }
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

    const parsed = quizRequestSchema.parse(rawBody)
    const cacheKey = buildQuizCacheKey({
      bookTitle: parsed.bookTitle,
      chapter: parsed.chapter,
      questionCount: parsed.questionCount,
      readExcerpt: parsed.readExcerpt,
    })

    if (!parsed.skipCache) {
      const cachedQuiz = getQuizCache(cacheKey)
      if (cachedQuiz) {
        return NextResponse.json(
          { quiz: cachedQuiz, cached: true },
          { headers: { 'Cache-Control': 'no-store' } }
        )
      }
    }

    const config = getAiConfig()
    const { system, prompt } = buildStudyQuizPrompt({
      bookTitle: parsed.bookTitle,
      chapter: parsed.chapter,
      readExcerpt: parsed.readExcerpt,
      questionCount: parsed.questionCount,
      highlights: parsed.highlights,
    })

    const result = await generateText({
      model: getAiModel('smart'),
      system,
      prompt,
      temperature: 0.4,
      maxOutputTokens: Math.min(config.maxTokens, QUIZ_LIMITS.maxOutputTokens),
      abortSignal: AbortSignal.timeout(config.timeoutMs),
    })

    const fallbackTopic = parsed.chapter || parsed.bookTitle || 'Revisão da leitura'
    const quiz = parseStudyQuiz(result.text, fallbackTopic)
    if (!quiz) {
      throw new AiError(
        'Não foi possível estruturar as perguntas agora. Tente gerar novamente.',
        502,
        'UPSTREAM_UNAVAILABLE'
      )
    }

    setQuizCache(cacheKey, quiz)

    return NextResponse.json(
      { quiz, cached: false },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err) {
    console.error('[api/ai/quiz][POST]', err)
    const mapped = mapAiError(err)
    return NextResponse.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.status }
    )
  }
}
