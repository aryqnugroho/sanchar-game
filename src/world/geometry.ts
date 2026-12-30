import type { Vec3 } from '../core/types'
import type { RfGeometry } from '../simulation/rf/propagation'
import type { Structure } from './level'

type Box = Pick<Structure, 'x0' | 'x1' | 'z0' | 'z1' | 'height'>

/** Uji slab segmen terhadap kotak [x0,x1]×[0,height]×[z0,z1]. */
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
  return slab(a.x, b.x, box.x0, box.x1) && slab(a.y, b.y, 0, box.height) && slab(a.z, b.z, box.z0, box.z1)
}

export function createRfGeometry(structures: Structure[]): RfGeometry {
  const volumes = structures.flatMap((s) => (s.rf ? [{ box: s, hit: { volumeId: s.id, material: s.rf } }] : []))
  return { hits: (a, b) => volumes.filter((v) => segmentHitsBox(a, b, v.box)).map((v) => v.hit) }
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
        if (s.height > height && x > s.x0 - radius && x < s.x1 + radius && z > s.z0 - radius && z < s.z1 + radius) {
          height = s.height
          id = s.id
        }
      }
      return { height, id }
    },
  }
}
