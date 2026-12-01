import { getZerionWallet } from '../server/zerion.js'

// Minimal shapes of a Vercel function request and response, so no extra package is needed.
interface Req {
  query: Record<string, string | string[] | undefined>
}
interface Res {
  status(code: number): Res
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

/** GET /api/zerion-wallet?address=0x... returns { configured, balances, transactions }. */
export default async function handler(req: Req, res: Res) {
  const raw = req.query.address
  const address = Array.isArray(raw) ? raw[0] : raw
  const result = await getZerionWallet(address, process.env)
  res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=60')
  res.status(result.status).json(result.body)
}
