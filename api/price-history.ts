import { getHistoricalUsd } from '../server/prices.js'

// Minimal shapes of a Vercel function request and response, so no extra package is needed.
interface Req {
  query: Record<string, string | string[] | undefined>
}
interface Res {
  status(code: number): Res
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/** GET /api/price-history?id=bitcoin&date=02-12-2026 returns { usd } and lets the CDN keep past prices forever. */
export default async function handler(req: Req, res: Res) {
  const result = await getHistoricalUsd(first(req.query.id), first(req.query.date), process.env)
  res.setHeader('Cache-Control', result.cache)
  res.status(result.status).json(result.body)
}
