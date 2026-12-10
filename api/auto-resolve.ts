import { runAutoResolve, type AutoResolveEnv, type AutoResolveRequest } from '../server/autoResolve.js'

interface Req {
  method?: string
  body?: unknown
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
    const result = await runAutoResolve(process.env as AutoResolveEnv, statusOnly ? { status: true } : req.method === 'POST' ? toRequest(req.body) : {})
    return res.status(result.status).json(result.body)
  } catch {
    return res.status(500).json({ ok: false, error: 'Unexpected server error' })
  }
}
