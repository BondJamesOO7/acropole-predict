import { Children, type ReactNode } from 'react'

/** Tiles per row on a wide screen. 2 for the crypto horizons, 3 for stocks and the rest. */
const BASIS: Record<2 | 3, string> = {
  2: 'basis-full sm:basis-[calc(50%_-_0.5rem)]',
  3: 'basis-full sm:basis-[calc(50%_-_0.5rem)] min-[1400px]:basis-[calc(33.333%_-_0.667rem)]',
}

/**
 * Lays tiles out in rows of 2 or 3, all the same width. A row that is not full (the leftover tile or two) is centered
 * under the others, so the page stays even whatever the number of markets.
 */
export function TileFlow({ cols, children }: { cols: 2 | 3; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-center gap-4">
      {Children.toArray(children).map((child, i) => (
        <div key={i} className={`min-w-0 grow-0 ${BASIS[cols]}`}>
          {child}
        </div>
      ))}
    </div>
  )
}
