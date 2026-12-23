import { NextResponse } from 'next/server'

const MAX_TEXT_LENGTH = 500
const MAX_CACHE_ENTRIES = 200

const translationCache = new Map<string, string>()

function getCachedTranslation(key: string): string | undefined {
  const value = translationCache.get(key)
  if (value !== undefined) {
    // Refresh LRU order
    translationCache.delete(key)
    translationCache.set(key, value)
  }
  return value
}

function setCachedTranslation(key: string, value: string) {
  if (translationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = translationCache.keys().next().value
    if (oldestKey) translationCache.delete(oldestKey)
  }
  translationCache.set(key, value)
}

async function translateWithMyMemory(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string | null> {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`${sourceLang}|${targetLang}`)}`
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) return null

  const data = (await res.json()) as {
    responseStatus?: number
    responseData?: { translatedText?: string }
  }
  const translated = data?.responseData?.translatedText?.trim()
  if (!translated || translated.toUpperCase().includes('MYMEMORY WARNING')) {
    return null
  }
  return translated
}

async function translateWithGoogleFallback(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string | null> {
  const tl = targetLang.toLowerCase().startsWith('pt') ? 'pt' : targetLang
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) return null

  const data = (await res.json()) as unknown
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null

  const segments = (data[0] as unknown[])
    .map((segment) => (Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : ''))
    .join('')
    .trim()

  return segments || null
}

export async function POST(request: Request) {
  try {
    let body: { text?: unknown; sourceLang?: unknown; targetLang?: unknown }
    try {
      body = (await request.json()) as typeof body
    } catch {
      return NextResponse.json({ error: 'Corpo da requisição inválido.' }, { status: 400 })
    }

    const rawText = typeof body.text === 'string' ? body.text : ''
    const normalizedText = rawText.replace(/\s+/g, ' ').trim()

    if (!normalizedText) {
      return NextResponse.json({ error: 'Selecione uma palavra ou frase para traduzir.' }, { status: 400 })
    }

    if (normalizedText.length > MAX_TEXT_LENGTH) {
      return NextResponse.json(
        { error: `Selecione no máximo ${MAX_TEXT_LENGTH} caracteres por vez.` },
        { status: 400 }
      )
    }

    const sourceLang = typeof body.sourceLang === 'string' && body.sourceLang.trim() ? body.sourceLang.trim() : 'en'
    const targetLang =
      typeof body.targetLang === 'string' && body.targetLang.trim() ? body.targetLang.trim() : 'pt-BR'

    const cacheKey = `${sourceLang}|${targetLang}|${normalizedText.toLowerCase()}`
    const cached = getCachedTranslation(cacheKey)
    if (cached) {
      return NextResponse.json({
        original: normalizedText,
        translated: cached,
        sourceLang,
        targetLang,
        cached: true,
      })
    }

    let translated: string | null = null
    try {
      translated = await translateWithGoogleFallback(normalizedText, sourceLang, targetLang)
    } catch {
      translated = null
    }

    if (!translated) {
      try {
        translated = await translateWithMyMemory(normalizedText, sourceLang, targetLang)
      } catch {
        translated = null
      }
    }

    if (!translated) {
      return NextResponse.json(
        { error: 'Não foi possível traduzir agora. Tente novamente em instantes.' },
        { status: 502 }
      )
    }

    setCachedTranslation(cacheKey, translated)

    return NextResponse.json({
      original: normalizedText,
      translated,
      sourceLang,
      targetLang,
      cached: false,
    })
  } catch (err) {
    console.error('[api/translate][POST]', err)
    return NextResponse.json({ error: 'Erro interno ao traduzir o texto.' }, { status: 500 })
  }
}
