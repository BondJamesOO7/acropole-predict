import { Fingerprint, Flame, LayoutGrid, PlusCircle, Ticket } from 'lucide-react'
import { useI18n, type Lang } from '@/lib/i18n'

type DockTab = 'all' | 'open' | 'mine'

interface MobileDockProps {
  activeFilter: string
  myBetsCount: number
  hasPasskey: boolean
  onSelectFilter: (filter: DockTab) => void
  onCreate: () => void
  onOpenPasskey: () => void
}

const DOCK_LABELS: Record<
  Lang,
  { markets: string; open: string; mine: string; create: string; passkey: string }
> = {
  en: { markets: 'Markets', open: 'Open', mine: 'My Bets', create: 'Create', passkey: 'Passkey' },
  pt: { markets: 'Mercados', open: 'Abertos', mine: 'Apostas', create: 'Criar', passkey: 'Passkey' },
  es: { markets: 'Mercados', open: 'Abiertos', mine: 'Apuestas', create: 'Crear', passkey: 'Passkey' },
  fr: { markets: 'Marchés', open: 'Ouverts', mine: 'Paris', create: 'Créer', passkey: 'Passkey' },
  it: { markets: 'Mercati', open: 'Aperti', mine: 'Scommesse', create: 'Crea', passkey: 'Passkey' },
  el: { markets: 'Αγορές', open: 'Ανοιχτές', mine: 'Στοιχήματα', create: 'Νέο', passkey: 'Passkey' },
  tr: { markets: 'Piyasalar', open: 'Açık', mine: 'Bahisler', create: 'Oluştur', passkey: 'Passkey' },
  ar: { markets: 'الأسواق', open: 'مفتوحة', mine: 'رهاناتي', create: 'إنشاء', passkey: 'Passkey' },
  ur: { markets: 'مارکیٹس', open: 'کھلی', mine: 'شرطیں', create: 'بنائیں', passkey: 'Passkey' },
  sw: { markets: 'Masoko', open: 'Wazi', mine: 'Dau', create: 'Unda', passkey: 'Passkey' },
  zh: { markets: '市场', open: '进行中', mine: '我的', create: '创建', passkey: 'Passkey' },
  ko: { markets: '마켓', open: '진행중', mine: '내 베팅', create: '생성', passkey: 'Passkey' },
  hi: { markets: 'बाज़ार', open: 'खुले', mine: 'दांव', create: 'बनाएं', passkey: 'Passkey' },
  bn: { markets: 'বাজার', open: 'খোলা', mine: 'বাজি', create: 'তৈরি', passkey: 'Passkey' },
  vi: { markets: 'Thị trường', open: 'Đang mở', mine: 'Cược', create: 'Tạo', passkey: 'Passkey' },
}

export function MobileDock({
  activeFilter,
  myBetsCount,
  hasPasskey,
  onSelectFilter,
  onCreate,
  onOpenPasskey,
}: MobileDockProps) {
  const { lang } = useI18n()
  const labels = DOCK_LABELS[lang] ?? DOCK_LABELS.en

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-3 z-40 mx-auto w-[calc(100%-1.5rem)] max-w-md md:hidden"
    >
      <div
        className="relative flex items-center justify-around rounded-full px-2 py-1.5 shadow-2xl backdrop-blur-2xl"
        style={{
          background: 'color-mix(in srgb, var(--surface-strong) 84%, transparent)',
          border: '1px solid var(--border-strong)',
          boxShadow:
            '0 12px 32px -6px rgba(0, 0, 0, 0.35), inset 0 1px 0 0 rgba(255, 255, 255, 0.22)',
        }}
      >
        <button
          type="button"
          onClick={() => {
            onSelectFilter('all')
            scrollToTop()
          }}
          className="relative flex min-w-14 flex-col items-center gap-0.5 rounded-full px-2.5 py-1.5 text-[10px] font-bold transition-all active:scale-95"
          style={{
            color: activeFilter === 'all' ? 'var(--accent)' : 'var(--muted)',
            background: activeFilter === 'all' ? 'rgba(59, 130, 246, 0.14)' : 'transparent',
          }}
        >
          <LayoutGrid className="size-4" />
          <span>{labels.markets}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectFilter('open')
            scrollToTop()
          }}
          className="relative flex min-w-14 flex-col items-center gap-0.5 rounded-full px-2.5 py-1.5 text-[10px] font-bold transition-all active:scale-95"
          style={{
            color: activeFilter === 'open' ? 'var(--accent)' : 'var(--muted)',
            background: activeFilter === 'open' ? 'rgba(59, 130, 246, 0.14)' : 'transparent',
          }}
        >
          <Flame className="size-4" />
          <span>{labels.open}</span>
        </button>

        <button
          type="button"
          onClick={onCreate}
          className="btn-primary flex size-11 shrink-0 items-center justify-center rounded-full shadow-lg transition-transform active:scale-90"
          aria-label={labels.create}
          title={labels.create}
        >
          <PlusCircle className="size-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectFilter('mine')
            scrollToTop()
          }}
          className="relative flex min-w-14 flex-col items-center gap-0.5 rounded-full px-2.5 py-1.5 text-[10px] font-bold transition-all active:scale-95"
          style={{
            color: activeFilter === 'mine' ? 'var(--accent)' : 'var(--muted)',
            background: activeFilter === 'mine' ? 'rgba(59, 130, 246, 0.14)' : 'transparent',
          }}
        >
          <div className="relative">
            <Ticket className="size-4" />
            {myBetsCount > 0 && (
              <span
                className="absolute -right-2 -top-1 flex size-3.5 items-center justify-center rounded-full text-[9px] font-extrabold"
                style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
              >
                {myBetsCount}
              </span>
            )}
          </div>
          <span>{labels.mine}</span>
        </button>

        <button
          type="button"
          onClick={onOpenPasskey}
          className="relative flex min-w-14 flex-col items-center gap-0.5 rounded-full px-2.5 py-1.5 text-[10px] font-bold transition-all active:scale-95"
          style={{ color: hasPasskey ? 'var(--success)' : 'var(--muted)' }}
        >
          <Fingerprint className="size-4" />
          <span>{labels.passkey}</span>
        </button>
      </div>
    </nav>
  )
}
