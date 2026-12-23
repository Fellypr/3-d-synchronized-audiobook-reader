import { NextResponse } from 'next/server'
import { checkAiGatewayHealth, mapAiError } from '@/lib/ai'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const health = await checkAiGatewayHealth()

    const payload = {
      ok: health.ok,
      configured: health.configured,
      models: health.availableModels,
      hasDefaultModel: health.hasDefaultModel,
      latencyMs: health.latencyMs,
      ...(health.error ? { error: health.error } : {}),
    }

    return NextResponse.json(payload, {
      status: health.ok ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('[api/ai/health][GET]', err)
    const mapped = mapAiError(err)
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        models: [],
        hasDefaultModel: false,
        latencyMs: 0,
        error: mapped.message,
        code: mapped.code,
      },
      {
        status: mapped.status >= 500 ? 503 : mapped.status,
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    )
  }
}
