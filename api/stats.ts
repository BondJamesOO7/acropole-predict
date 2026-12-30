import { getStats, type StatsEnv } from '../server/stats.js'

interface Res {
  status(code: number): Res
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

/** Market, bet and bettor counts read from every event on the blockchain. Cached for five minutes. */
export default async function handler(_req: unknown, res: Res) {
  const result = await getStats(process.env as StatsEnv)
  res.setHeader('Cache-Control', result.status === 200 ? 'public, s-maxage=300, stale-while-revalidate=3600' : 'no-store')
  res.status(result.status).json(result.body)
}
