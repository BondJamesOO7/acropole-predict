import type { ComponentProps } from 'react'
import { useI18n } from '@/lib/i18n'
import { MarketCard } from './MarketCard'
import { Sheet } from './Sheet'

/** The full market (rules, evidence, claim, result tools, admin) opened from a tile. */
export function MarketDetailSheet({ card, onClose }: { card: ComponentProps<typeof MarketCard> | null; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <Sheet open={card !== null} title={t('Details')} onClose={onClose} wide>
      {card && <MarketCard {...card} highlight={false} />}
    </Sheet>
  )
}
