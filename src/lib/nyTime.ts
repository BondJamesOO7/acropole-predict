/** Time in New York (America/New_York), daylight saving included, for the Nasdaq session. No imports. */

const ZONE = 'America/New_York'

const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
})

export interface NyParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  /** 0 is Sunday. */
  weekday: number
  /** YYYY-MM-DD in New York. */
  dateKey: string
}

export function nyParts(unix: number): NyParts {
  const map: Record<string, string> = {}
  for (const part of formatter.formatToParts(new Date(unix * 1000))) map[part.type] = part.value
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(map.weekday)
  const year = Number(map.year)
  const month = Number(map.month)
  const day = Number(map.day)
  return {
    year,
    month,
    day,
    hour: Number(map.hour),
    minute: Number(map.minute),
    weekday,
    dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  }
}

/** The unix time of a wall clock time in New York. */
export function nyToUnix(year: number, month: number, day: number, hour: number, minute: number): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute) / 1000
  // How far New York is from UTC at that moment, found by reading the clock there.
  let result = guess
  for (let i = 0; i < 2; i++) {
    const p = nyParts(result)
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 1000
    result += guess - shown
  }
  return result
}
