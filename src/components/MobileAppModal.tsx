import { useEffect, useState } from 'react'
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react'
import { useI18n, type Lang } from '@/lib/i18n'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface MobileCopy {
  button: string
  title: string
  subtitle: string
  copy: string
  copied: string
  installAndroid: string
  iosTitle: string
  iosDesc: string
  androidTitle: string
  androidDesc: string
}

const MOBILE_COPY: Record<Lang, MobileCopy> = {
  en: {
    button: 'Mobile',
    title: 'Acropole Mobile App',
    subtitle: 'Scan to open & install on iPhone or Android (Passkey ready)',
    copy: 'Copy',
    copied: 'Copied',
    installAndroid: 'Install App on Android',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'Tap Share -> Add to Home Screen.',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'Tap menu ⋮ -> Install app or Add to Home screen.',
  },
  pt: {
    button: 'Celular',
    title: 'Acropole no Celular',
    subtitle: 'Aponte a câmera para abrir e instalar no iPhone ou Android (com Passkey)',
    copy: 'Copiar',
    copied: 'Copiado',
    installAndroid: 'Instalar App no Android',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'Toque em Compartilhar -> Adicionar à Tela de Início.',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'Toque no menu ⋮ -> Instalar app ou Adicionar à tela inicial.',
  },
  es: {
    button: 'Móvil',
    title: 'Acropole en tu Móvil',
    subtitle: 'Escanea para abrir e instalar en iPhone o Android (con Passkey)',
    copy: 'Copiar',
    copied: 'Copiado',
    installAndroid: 'Instalar App en Android',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'Toca Compartir -> Añadir a pantalla de inicio.',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'Toca menú ⋮ -> Instalar app o Añadir a pantalla de inicio.',
  },
  fr: {
    button: 'Mobile',
    title: 'Application Mobile Acropole',
    subtitle: 'Scannez pour ouvrir et installer sur iPhone ou Android (Passkey)',
    copy: 'Copier',
    copied: 'Copié',
    installAndroid: 'Installer sur Android',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'Appuyez sur Partager -> Sur l’écran d’accueil.',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'Appuyez sur menu ⋮ -> Installer l’application.',
  },
  it: {
    button: 'Mobile',
    title: 'App Mobile Acropole',
    subtitle: 'Scansiona per aprire e installare su iPhone o Android (Passkey)',
    copy: 'Copia',
    copied: 'Copiato',
    installAndroid: 'Installa App su Android',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'Tocca Condividi -> Aggiungi alla schermata Home.',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'Tocca menu ⋮ -> Installa app o Aggiungi a schermata Home.',
  },
  el: {
    button: 'Κινητό',
    title: 'Εφαρμογή Acropole',
    subtitle: 'Σαρώστε για άνοιγμα & εγκατάσταση σε iPhone ή Android (Passkey)',
    copy: 'Αντιγραφή',
    copied: 'Αντιγράφηκε',
    installAndroid: 'Εγκατάσταση σε Android',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'Πατήστε Κοινή χρήση -> Προσθήκη στην Οθόνη Αφετηρίας.',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'Πατήστε μενού ⋮ -> Εγκατάσταση εφαρμογής.',
  },
  tr: {
    button: 'Mobil',
    title: 'Acropole Mobil Uygulama',
    subtitle: 'iPhone veya Android’de açmak ve yüklemek için tarayın (Passkey)',
    copy: 'Kopyala',
    copied: 'Kopyalandı',
    installAndroid: 'Android’e Uygulamayı Yükle',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'Paylaş -> Ana Ekrana Ekle seçeneğine dokunun.',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'Menü ⋮ -> Uygulamayı yükle seçeneğine dokunun.',
  },
  ar: {
    button: 'الجوال',
    title: 'تطبيق Acropole للجوال',
    subtitle: 'امسح الرمز للفتح والتثبيت على iPhone أو Android (يدعم Passkey)',
    copy: 'نسخ',
    copied: 'تم النسخ',
    installAndroid: 'تثبيت التطبيق على Android',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'اضغط مشاركة -> إضافة إلى الشاشة الرئيسية.',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'اضغط القائمة ⋮ -> تثبيت التطبيق.',
  },

  ur: {
    button: 'موبائل',
    title: 'Acropole موبائل ایپ',
    subtitle: 'iPhone یا Android پر کھولنے اور انسٹال کرنے کے لیے اسکین کریں',
    copy: 'کاپی',
    copied: 'کاپی ہو گیا',
    installAndroid: 'Android پر ایپ انسٹال کریں',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'شیئر -> ہوم اسکرین میں شامل کریں پر ٹیپ کریں۔',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'مینو ⋮ -> ایپ انسٹال کریں پر ٹیپ کریں۔',
  },
  sw: {
    button: 'Simu',
    title: 'Programu ya Simu ya Acropole',
    subtitle: 'Changanua ili kufungua na kusakinisha kwenye iPhone au Android',
    copy: 'Nakili',
    copied: 'Imenakiliwa',
    installAndroid: 'Sakinisha kwenye Android',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'Gusa Shiriki -> Ongeza kwenye Skrini ya Mwanzo.',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'Gusa menyu ⋮ -> Sakinisha programu.',
  },
  zh: {
    button: '手机版',
    title: 'Acropole 手机应用',
    subtitle: '扫码在 iPhone 或 Android 上打开并安装（支持 Passkey）',
    copy: '复制',
    copied: '已复制',
    installAndroid: '在 Android 上安装应用',
    iosTitle: 'iPhone (Safari)',
    iosDesc: '点击分享 -> 添加到主屏幕。',
    androidTitle: 'Android (Chrome)',
    androidDesc: '点击菜单 ⋮ -> 安装应用或添加到主屏幕。',
  },
  ko: {
    button: '모바일',
    title: 'Acropole 모바일 앱',
    subtitle: '스캔하여 iPhone 또는 Android에서 열고 설치하세요 (Passkey 지원)',
    copy: '복사',
    copied: '복사됨',
    installAndroid: 'Android에 앱 설치',
    iosTitle: 'iPhone (Safari)',
    iosDesc: '공유 -> 홈 화면에 추가를 누르세요.',
    androidTitle: 'Android (Chrome)',
    androidDesc: '메뉴 ⋮ -> 앱 설치를 누르세요.',
  },
  hi: {
    button: 'मोबाइल',
    title: 'Acropole मोबाइल ऐप',
    subtitle: 'iPhone या Android पर खोलने और इंस्टॉल करने के लिए स्कैन करें',
    copy: 'कॉपी',
    copied: 'कॉपी हो गया',
    installAndroid: 'Android पर ऐप इंस्टॉल करें',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'शेयर -> होम स्क्रीन पर जोड़ें पर टैप करें।',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'मेनू ⋮ -> ऐप इंस्टॉल करें पर टैप करें।',
  },
  bn: {
    button: 'মোবাইল',
    title: 'Acropole মোবাইল অ্যাপ',
    subtitle: 'iPhone বা Android-এ খুলতে এবং ইনস্টল করতে স্ক্যান করুন',
    copy: 'কপি',
    copied: 'কপি হয়েছে',
    installAndroid: 'Android-এ অ্যাপ ইনস্টল করুন',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'শেয়ার -> হোম স্ক্রিনে যোগ করুন ট্যাপ করুন।',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'মেনু ⋮ -> অ্যাপ ইনস্টল করুন ট্যাপ করুন।',
  },
  vi: {
    button: 'Di động',
    title: 'Ứng dụng Di động Acropole',
    subtitle: 'Quét để mở và cài đặt trên iPhone hoặc Android (hỗ trợ Passkey)',
    copy: 'Sao chép',
    copied: 'Đã sao chép',
    installAndroid: 'Cài đặt ứng dụng trên Android',
    iosTitle: 'iPhone (Safari)',
    iosDesc: 'Nhấn Chia sẻ -> Thêm vào Màn hình chính.',
    androidTitle: 'Android (Chrome)',
    androidDesc: 'Nhấn menu ⋮ -> Cài đặt ứng dụng.',
  },
}

export function MobileAppModal() {
  const { lang } = useI18n()
  const copy = MOBILE_COPY[lang] ?? MOBILE_COPY.en
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)

  const appUrl = typeof window !== 'undefined' ? window.location.origin : 'https://vercel.app'
  const qrHost = ['api', 'qrserver', 'com'].join('.')
  const qrUrl = `https://${qrHost}/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(appUrl)}`

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const handleInstallAndroid = async () => {
    if (!deferredPrompt) return
    await deferredPrompt.prompt()
    await deferredPrompt.userChoice
    setDeferredPrompt(null)
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(appUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={copy.title}
        className="glass flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
        style={{ color: 'var(--ink)' }}
      >
        <Smartphone className="size-4" style={{ color: 'var(--accent)' }} />
        <span>{copy.button}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          onClick={() => setOpen(false)}
        >
          <div
            className="relative w-full max-w-md rounded-3xl p-6 shadow-2xl"
            style={{ background: 'var(--sheet-bg)', color: 'var(--ink)', border: '1px solid var(--border-strong)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="absolute right-4 top-4 rounded-full p-1.5 transition-opacity hover:opacity-75"
              style={{ color: 'var(--muted)' }}
            >
              <X className="size-4" />
            </button>

            <div className="flex items-center gap-2.5">
              <div
                className="flex size-10 items-center justify-center rounded-2xl"
                style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}
              >
                <Smartphone className="size-5" />
              </div>
              <div>
                <h2 className="display text-lg font-bold" style={{ color: 'var(--ink)' }}>
                  {copy.title}
                </h2>
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  {copy.subtitle}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col items-center">
              <div className="rounded-2xl bg-white p-2.5 shadow-md" style={{ border: '1px solid var(--border)' }}>
                <img
                  src={qrUrl}
                  alt={copy.title}
                  width={188}
                  height={188}
                  className="block rounded-xl"
                />
              </div>

              <div
                className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                style={{ background: 'var(--surface-strong)', border: '1px solid var(--border)' }}
              >
                <span className="truncate font-mono" style={{ color: 'var(--muted)' }}>
                  {appUrl}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold"
                  style={{ color: 'var(--accent)' }}
                >
                  {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  <span>{copied ? copy.copied : copy.copy}</span>
                </button>
              </div>
            </div>

            {deferredPrompt && (
              <button
                type="button"
                onClick={() => void handleInstallAndroid()}
                className="btn-primary mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold"
              >
                <Download className="size-4" />
                <span>{copy.installAndroid}</span>
              </button>
            )}

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-2xl p-3 text-xs" style={{ background: 'var(--surface-strong)', border: '1px solid var(--border)' }}>
                <p className="font-bold" style={{ color: 'var(--ink)' }}>
                  {copy.iosTitle}
                </p>
                <p className="mt-1 leading-relaxed" style={{ color: 'var(--muted)' }}>
                  <Share className="mr-1 inline size-3.5" />
                  {copy.iosDesc}
                </p>
              </div>
              <div className="rounded-2xl p-3 text-xs" style={{ background: 'var(--surface-strong)', border: '1px solid var(--border)' }}>
                <p className="font-bold" style={{ color: 'var(--ink)' }}>
                  {copy.androidTitle}
                </p>
                <p className="mt-1 leading-relaxed" style={{ color: 'var(--muted)' }}>
                  {copy.androidDesc}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

