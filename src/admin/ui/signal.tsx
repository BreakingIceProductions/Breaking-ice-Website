/**
 * "Last contact" as a cell-signal meter (Josh, Dec 17): five bars, full and green when you were in touch recently,
 * dropping a bar and warming toward red as it goes quiet. Tiers: 0–2 days 5 bars green, 3–6 days 4 bars
 * yellow-green, 7–13 days 3 bars yellow, 14–29 days 2 bars orange, 30+ days (or nothing on record) 1 bar red.
 */
const TIERS = [
  { max: 2, bars: 5, color: '#2f9a52' },
  { max: 6, bars: 4, color: '#8db33a' },
  { max: 13, bars: 3, color: '#e0b21c' },
  { max: 29, bars: 2, color: '#e57a24' },
  { max: Infinity, bars: 1, color: '#d23c33' },
]

export function signalTier(days: number | null | undefined) {
  if (days == null) return TIERS[TIERS.length - 1]
  return TIERS.find((t) => days <= t.max)!
}

export const agoShort = (days: number | null | undefined) => (days == null ? 'none yet' : days === 0 ? 'today' : `${days}d ago`)

export function Signal({ days, label, showText = true, size = 14 }: { days: number | null | undefined; /** Words before the age, for the tooltip and screen readers. */ label?: string; showText?: boolean; size?: number }) {
  const t = signalTier(days)
  const text = agoShort(days)
  const title = `${label ?? 'Last contact'}: ${days == null ? 'nothing on record' : text}`
  return (
    <span className="sig" title={title} style={{ ['--sig-c' as string]: t.color }}>
      <svg width={size * 1.25} height={size} viewBox="0 0 25 20" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <rect key={i} x={i * 5} y={20 - (i + 1) * 4} width="3.4" height={(i + 1) * 4} rx="1" fill={i < t.bars ? t.color : 'currentColor'} opacity={i < t.bars ? 1 : 0.18} />
        ))}
      </svg>
      {showText ? <span className="sig-text">{text}</span> : null}
      <span className="sr-only">{title}</span>
    </span>
  )
}
