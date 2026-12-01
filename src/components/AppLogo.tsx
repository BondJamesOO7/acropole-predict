/** Acropole Predict mark (a temple front with an "A" and a silver swoosh), from public/acropole-mark.png. */
export function AppLogo({ className = 'size-12' }: { className?: string }) {
  return <img src="/acropole-mark.png" alt="Acropole Predict logo" className={`${className} object-contain`} />
}
