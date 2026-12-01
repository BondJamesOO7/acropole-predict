import { dripTestUsdc, getFaucetStatus } from '../server/faucet.js'

// Minimal shapes of a Vercel function request and response, so no extra package is needed.
interface Req {
  method?: string
  query: Record<string, string | string[] | undefined>
  headers: Record<string, string | string[] | undefined>
}
interface Res {
  status(code: number): Res
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/** GET /api/faucet tells whether the automatic faucet is on. POST /api/faucet?address=0x... sends test USDC. */
export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method === 'POST') {
    const ip = first(req.headers['x-forwarded-for'])?.split(',')[0]?.trim() ?? 'unknown'
    const result = await dripTestUsdc(first(req.query.address), ip, process.env)
    res.status(result.status).json(result.body)
    return
  }
  res.status(200).json(getFaucetStatus(process.env))
}
