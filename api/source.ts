import { getSourceValue } from '../server/sources.js'

interface Req {
  query?: Record<string, string | string[] | undefined>
}
interface Res {
  status(code: number): Res
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

/** Official Nasdaq closes (Yahoo Finance) and US CPI / Fed funds target (FRED), for the browser and the resolver. */
export default async function handler(req: Req, res: Res) {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
  const q = req.query ?? {}
  const result = await getSourceValue({ type: first(q.type), ticker: first(q.ticker), day: first(q.day), month: first(q.month), ids: first(q.ids), base: first(q.base), quote: first(q.quote), t: first(q.t) })
  res.setHeader('Cache-Control', result.cache)
  return res.status(result.status).json(result.body)
}
