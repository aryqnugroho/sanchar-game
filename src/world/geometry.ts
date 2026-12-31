import type { Vec3 } from '../core/types'
import type { RfGeometry } from '../simulation/rf/propagation'
import type { Structure } from './level'
import { moundHeight, type Mound } from './relief'

type Box = Pick<Structure, 'x0' | 'x1' | 'z0' | 'z1' | 'height' | 'base'>

/** Uji slab segmen terhadap kotak [x0,x1]×[base,base+height]×[z0,z1]. */
export function segmentHitsBox(a: Vec3, b: Vec3, box: Box): boolean {
  let near = 0
  let far = 1
  const slab = (from: number, to: number, min: number, max: number): boolean => {
    const delta = to - from
    if (Math.abs(delta) < 1e-12) return from >= min && from <= max
    const t0 = (min - from) / delta
    const t1 = (max - from) / delta
    near = Math.max(near, Math.min(t0, t1))
    far = Math.min(far, Math.max(t0, t1))
    return near <= far
  }
  const base = box.base ?? 0
  return slab(a.x, b.x, box.x0, box.x1) && slab(a.y, b.y, base, base + box.height) && slab(a.z, b.z, box.z0, box.z1)
}

/** Apakah segmen masuk ke dalam tanah satu bukit. Disampel tiap 2 m hanya di atas jejak bukit. */
export function segmentHitsMound(a: Vec3, b: Vec3, m: Mound): boolean {
  if (Math.min(a.y, b.y) >= m.height) return false
  if (!segmentHitsBox(a, b, { x0: m.x - m.rx, x1: m.x + m.rx, z0: m.z - m.rz, z1: m.z + m.rz, height: m.height })) return false
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2))
  for (let i = 1; i < n; i++) {
    const k = i / n
    if (a.y + (b.y - a.y) * k < moundHeight(m, a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) return true
  }
  return false
}

export function createRfGeometry(structures: Structure[], relief: Mound[] = []): RfGeometry {
  const volumes = structures.flatMap((s) => (s.rf ? [{ box: s, hit: { volumeId: s.id, material: s.rf } }] : []))
  const hills = relief.map((m) => ({ mound: m, hit: { volumeId: m.id, material: 'hill' as const } }))
  return { hits: (a, b) => [...volumes.filter((v) => segmentHitsBox(a, b, v.box)), ...hills.filter((v) => segmentHitsMound(a, b, v.mound))].map((v) => v.hit) }
}

/** Struktur tertinggi di bawah cakram, untuk penghindaran benturan UAV. */
export interface Airspace { topAt(x: number, z: number, radius: number): { height: number, id: string | null } }

export function createAirspace(structures: Structure[]): Airspace {
  const solid = structures.filter((s) => s.height > 3)
  return {
    topAt(x, z, radius) {
      let height = 0
      let id: string | null = null
      for (const s of solid) {
        const top = s.height + (s.base ?? 0)
        if (top > height && x > s.x0 - radius && x < s.x1 + radius && z > s.z0 - radius && z < s.z1 + radius) {
          height = top
          id = s.id
        }
      }
      return { height, id }
    },
  }
}
