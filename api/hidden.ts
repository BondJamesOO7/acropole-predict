import { changeHidden, listHidden, type HideRequest } from '../server/hidden.js'

// Minimal shapes of a Vercel function request and response, so no extra package is needed.
interface Req {
  method?: string
  body?: unknown
}
interface Res {
  status(code: number): Res
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

/** GET /api/hidden lists the hidden markets. POST /api/hidden hides or shows one, with a signature from the admin wallet. */
export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method === 'POST') {
    const body = typeof req.body === 'string' ? (JSON.parse(req.body) as HideRequest) : ((req.body ?? {}) as HideRequest)
    const result = await changeHidden(body, process.env)
    res.status(result.status).json(result.body)
    return
  }
  const result = await listHidden(process.env)
  res.status(result.status).json(result.body)
}
