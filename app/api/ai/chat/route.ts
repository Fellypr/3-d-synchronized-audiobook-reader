import { NextResponse } from 'next/server'
import { streamText } from 'ai'
import { z } from 'zod'
import {
  AiError,
  buildReaderTutorPrompt,
  checkAiRateLimit,
  getAiConfig,
  getAiModel,
  mapAiError,
  requireAiUser,
} from '@/lib/ai'

export const runtime = 'nodejs'

const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z
    .string()
    .trim()
    .min(1, 'A mensagem não pode estar vazia.')
    .max(2000, 'Cada mensagem deve ter no máximo 2000 caracteres.'),
})

const bookContextSchema = z.object({
  bookTitle: z.string().trim().max(200).nullish(),
  chapter: z.string().trim().max(200).nullish(),
  pageNumber: z.number().int().positive().max(100000).nullish(),
  pageExcerpt: z.string().trim().max(4000).nullish(),
})

const chatRequestSchema = z.object({
  messages: z
    .array(chatMessageSchema)
    .min(1, 'Envie ao menos uma mensagem.')
    .max(20, 'O histórico da conversa deve ter no máximo 20 mensagens.'),
  bookContext: bookContextSchema.nullish(),
})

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

    const parsed = chatRequestSchema.parse(rawBody)
    const config = getAiConfig()
    const system = buildReaderTutorPrompt(parsed.bookContext ?? undefined)

    const result = streamText({
      model: getAiModel('smart'),
      system,
      messages: parsed.messages,
      maxOutputTokens: config.maxTokens,
      abortSignal: AbortSignal.timeout(config.timeoutMs),
    })

    return result.toTextStreamResponse({
      headers: {
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('[api/ai/chat][POST]', err)
    const mapped = mapAiError(err)
    return NextResponse.json(
      { error: mapped.message, code: mapped.code },
      { status: mapped.status }
    )
  }
}
