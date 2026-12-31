import type { Level, Point } from './level'

/** Gundukan lonjong berpuncak datar. top adalah porsi jari-jari yang datar di puncak, 0 sampai 1. */
export interface Mound extends Point { id: string, rx: number, rz: number, top: number, height: number }

type Relief = Pick<Level, 'relief'>

/** Tanjakan yang masih dapat didaki lurus. Di atas ini UGV merosot. */
export const MAX_CLIMB = 0.55
/** Tanjakan terbesar pada sumbu jalan */
export const MAX_ROAD_GRADE = 0.32
const EPS = 0.4

export function moundHeight(m: Mound, x: number, z: number): number {
  const r = Math.hypot((x - m.x) / m.rx, (z - m.z) / m.rz)
  if (r >= 1) return 0
  const k = Math.min(1, (1 - r) / (1 - m.top))
  return m.height * k * k * (3 - 2 * k)
}

/** Tinggi tanah dalam meter. Peta tanpa relief selalu 0. */
export function heightAt({ relief }: Relief, x: number, z: number): number {
  if (!relief) return 0
  let y = 0
  for (const m of relief) y = Math.max(y, moundHeight(m, x, z))
  return y
}

/** Gradien tanah: kenaikan per meter ke timur dan ke selatan. */
export const slopeAt = (level: Relief, x: number, z: number): Point => ({
  x: (heightAt(level, x + EPS, z) - heightAt(level, x - EPS, z)) / (2 * EPS),
  z: (heightAt(level, x, z + EPS) - heightAt(level, x, z - EPS)) / (2 * EPS),
})

/** Tanjakan terbesar di sepanjang garis. */
export function maxGrade(level: Relief, points: readonly Point[]): number {
  let worst = 0
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!]
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2))
    const step = Math.hypot(b.x - a.x, b.z - a.z) / n
    let last = heightAt(level, a.x, a.z)
    for (let k = 1; k <= n; k++) {
      const y = heightAt(level, a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n)
      worst = Math.max(worst, Math.abs(y - last) / step)
      last = y
    }
  }
  return worst
}

/**
 * Jalan yang melingkari bukit dengan tanjakan rata dari kaki sampai puncak.
 * from dan turn dalam radian, searah jarum jam dari timur.
 */
export function windingRoad(m: Mound, from: number, turn: number, steps = 12): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const want = i / steps
    // Kebalikan smoothstep dicari dengan belah dua, cukup teliti untuk titik jalan.
    let [lo, hi] = [0, 1]
    for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (mid * mid * (3 - 2 * mid) < want) lo = mid; else hi = mid }
    const r = 1 - lo * (1 - m.top)
    const a = from + turn * want
    return { x: Math.round((m.x + Math.cos(a) * m.rx * r) * 10) / 10, z: Math.round((m.z + Math.sin(a) * m.rz * r) * 10) / 10 }
  })
}
