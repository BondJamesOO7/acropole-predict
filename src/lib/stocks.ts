/** Nasdaq stocks that markets can be about. Their closing prices are read from Yahoo Finance. */
export const STOCKS = [
  { ticker: 'NVDA', name: 'Nvidia', color: '#76b900' },
  { ticker: 'AAPL', name: 'Apple', color: '#a2aaad' },
  { ticker: 'GOOGL', name: 'Alphabet', color: '#4285f4' },
  { ticker: 'TSLA', name: 'Tesla', color: '#e31937' },
  { ticker: 'MSFT', name: 'Microsoft', color: '#00a4ef' },
  { ticker: 'AMZN', name: 'Amazon', color: '#ff9900' },
  { ticker: 'META', name: 'Meta', color: '#0668e1' },
  { ticker: 'COIN', name: 'Coinbase', color: '#1652f0' },
  { ticker: 'MSTR', name: 'Strategy', color: '#d9232e' },
] as const

export type StockTicker = (typeof STOCKS)[number]['ticker']

export function isStockTicker(value: string): value is StockTicker {
  return STOCKS.some((s) => s.ticker === value)
}

/** FRED series behind the economy markets. Public CSV downloads, no key needed. */
export const FRED_CPI_SERIES = 'CPIAUCNS'
export const FRED_FED_SERIES = 'DFEDTARU'

/**
 * Decision days of the FOMC meetings (the second day), from the Federal Reserve calendar. The upper limit of the
 * target range changes on the next day, so that is the date a market reads. Check the Fed calendar for later dates.
 */
export const FOMC_DECISIONS = ['2026-12-09', '2027-01-27', '2027-03-17', '2027-04-28', '2027-06-09', '2027-07-28', '2027-09-15', '2027-11-17'] as const

/** BLS release dates of the CPI report, by the month the report covers (YYYY-MM). Released at 08:30 Eastern Time. */
export const CPI_RELEASES: Record<string, string> = {
  '2026-11': '2026-12-10',
  '2026-12': '2027-01-13',
  '2027-01': '2027-02-11',
  '2027-02': '2027-03-10',
  '2027-03': '2027-04-13',
  '2027-04': '2027-05-12',
  '2027-05': '2027-06-10',
  '2027-06': '2027-07-14',
  '2027-07': '2027-08-11',
  '2027-08': '2027-09-14',
  '2027-09': '2027-10-14',
  '2027-10': '2027-11-10',
  '2027-11': '2027-12-10',
}
