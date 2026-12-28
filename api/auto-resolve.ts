import { runAutoResolve, type AutoResolveEnv, type AutoResolveRequest } from '../server/autoResolve.js'

interface Req {
  method?: string
  body?: unknown
  headers?: Record<string, string | string[] | undefined>
  query?: Record<string, string | string[] | undefined>
}
interface Res {
  status(code: number): Res
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

function toRequest(body: unknown): AutoResolveRequest {
  const raw = (typeof body === 'object' && body !== null ? body : {}) as { version?: unknown; marketId?: unknown }
  return {
    version: typeof raw.version === 'number' ? raw.version : undefined,
    marketId: typeof raw.marketId === 'number' ? raw.marketId : undefined,
  }
}

/**
 * Records market results from the official source, two minutes after each result time.
 * POST with { version, marketId } resolves one market. A GET (the daily Vercel job) scans the latest markets as a backup.
 */
export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    const statusOnly = req.method !== 'POST' && (Array.isArray(req.query?.status) ? req.query?.status[0] : req.query?.status) === '1'
    // The daily job scans many markets, so it is the one call that is not open to everybody. Vercel sends the secret itself.
    const secret = process.env.CRON_SECRET
    const scan = req.method !== 'POST' && !statusOnly
    const sent = req.headers?.authorization
    if (secret && scan && sent !== `Bearer ${secret}`) return res.status(401).json({ ok: false, error: 'Not allowed.' })
    const result = await runAutoResolve(process.env as AutoResolveEnv, statusOnly ? { status: true } : req.method === 'POST' ? toRequest(req.body) : {})
    return res.status(result.status).json(result.body)
  } catch {
    return res.status(500).json({ ok: false, error: 'Unexpected server error' })
  }
}
