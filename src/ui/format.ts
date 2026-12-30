import { label } from './strings'

/** Nilai yang belum tersedia menjadi N/A, bukan nol. Minus memakai U+2212. */
export function quantity(value: number | null, digits: number, unit: string): string {
  if (value === null) return label.unavailable
  const text = Math.abs(value).toFixed(digits)
  const sign = value < 0 && Number(text) !== 0 ? '\u2212' : ''
  return `${sign}${text}${unit === '%' || unit === '' ? '' : ' '}${unit}`
}

export function clock(ms: number): string {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const ZONES = ['NO NODE', 'N1', 'N2', 'N1 + N2', 'N3', 'N1 + N3', 'N2 + N3', 'ALL NODES']
export const zoneName = (id: number | null): string => (id === null ? 'SCANNING' : ZONES[id] ?? label.unavailable)
