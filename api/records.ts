import { listRecords } from '../server/records.js'

interface Res {
  status(code: number): Res
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

/** What the resolver saw for each market it decided: both source prices, their times, the reference and the outcome. */
export default async function handler(_req: unknown, res: Res) {
  res.setHeader('Cache-Control', 'public, s-maxage=20')
  return res.status(200).json(await listRecords(process.env))
}
