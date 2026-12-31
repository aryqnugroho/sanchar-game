import { createRng } from '../src/core/rng'
import { heightAt, slopeAt } from '../src/world/relief'
import { distanceToPolyline, type Area, type Level, type Point, type Structure, type StructureKind } from '../src/world/level'

/** Kotak dari titik tengah. */
export const around = (x: number, z: number, w: number, d: number): Area => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 })

const solid = (kind: StructureKind, id: string, x: number, z: number, w: number, d: number, height: number, rf: Structure['rf']): Structure =>
  ({ id, kind, ...around(x, z, w, d), height, collider: true, rf })

/** Rumah kayu ringan: collider aktif, redaman tidak dimodelkan karena GDD tidak menetapkan materialnya. */
export const house = (id: string, x: number, z: number, w = 9, d = 7) => solid('house', id, x, z, w, d, 5, null)
export const block = (id: string, x: number, z: number, w: number, d: number, height = 10) => solid('block', id, x, z, w, d, height, 'concrete')
export const wall = (id: string, x: number, z: number, w: number, d: number) => solid('wall', id, x, z, w, d, 3, 'concrete')
export const rubble = (id: string, x: number, z: number, w: number, d: number) => solid('rubble', id, x, z, w, d, 2, null)
export const hill = (id: string, x: number, z: number, w: number, d: number, height: number) => solid('hill', id, x, z, w, d, height, 'hill')

/** Kelompok pohon: satu volume vegetasi untuk radio, collider hanya pada batang. */
export const grove = (id: string, x0: number, x1: number, z0: number, z1: number, trunks: [number, number][]): Structure[] => [
  { id, kind: 'grove', x0, x1, z0, z1, height: 6, collider: false, rf: 'vegetation' },
  ...trunks.map(([x, z], i) => solid('trunk', `${id}-trunk-${i}`, x, z, 0.7, 0.7, 6, null)),
]

/** Tenda dan tiang posko, ditempatkan di luar garis landasan. */
export const basecamp = (x: number, z: number): Structure[] => [
  solid('tent', 'basecamp-tent', x - 15, z - 1, 9, 7, 4, null),
  solid('mast', 'basecamp-mast', x - 7, z + 15, 1, 1, 6, null),
]

export const sensors = (nodes: Level['nodes']): Structure[] => nodes.map((n) => solid('sensor', `sensor-n${n.id}`, n.x, n.z, 0.6, 0.6, 1.6, null))

/** Menaruh struktur di permukaan bukit. Kaki bangunan mengikuti sudut terendah agar tidak melayang. */
export function settle(level: Level): Level {
  if (!level.relief) return level
  return {
    ...level,
    structures: level.structures.map((s) => {
      const base = Math.min(...[s.x0, s.x1].flatMap((x) => [s.z0, s.z1].map((z) => heightAt(level, x, z))))
      return base > 0 ? { ...s, base } : s
    }),
  }
}

/** Lentera atau tiang listrik berselang tetap di tepi jalan, dilewati bila tempatnya terpakai. */
export function roadside(level: Level, kind: 'lamp' | 'pole', roads: string[], gapM: number): Level {
  const [half, height, off] = kind === 'lamp' ? [0.18, 2.6, 1.4] : [0.22, 7.5, 3.4]
  const added: Structure[] = []
  for (const road of level.roads.filter((r) => roads.includes(r.id))) {
    let next = gapM / 2
    let walked = 0
    for (let i = 1; i < road.points.length; i++) {
      const [a, b] = [road.points[i - 1]!, road.points[i]!]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      const [ux, uz] = [(b.x - a.x) / length, (b.z - a.z) / length]
      for (; next < walked + length; next += gapM) {
        const side = kind === 'pole' || added.length % 2 ? 1 : -1
        const d = side * (road.width / 2 + off)
        const p = { x: a.x + ux * (next - walked) - uz * d, z: a.z + uz * (next - walked) + ux * d }
        const { basecamp: base } = level
        const dir = { x: Math.sin(base.heading), z: -Math.cos(base.heading) }
        const free = p.x > 4 && p.z > 4 && p.x < level.size - 4 && p.z < level.size - 4
          && level.structures.every((s) => p.x < s.x0 - 1.6 || p.x > s.x1 + 1.6 || p.z < s.z0 - 1.6 || p.z > s.z1 + 1.6)
          && level.water.every((w) => p.x < w.x0 - 1 || p.x > w.x1 + 1 || p.z < w.z0 - 1 || p.z > w.z1 + 1)
          && level.roads.every((r) => distanceToPolyline(p, r.points) > r.width / 2 + 0.9)
          && Math.hypot(p.x - level.spawn.x, p.z - level.spawn.z) > 7 && Math.hypot(p.x - base.x, p.z - base.z) > base.radius + 4
          && !(Math.abs((p.x - base.x) * dir.x + (p.z - base.z) * dir.z) < 90 && Math.abs((p.x - base.x) * -dir.z + (p.z - base.z) * dir.x) < 12)
          && level.nodes.every((n) => Math.hypot(p.x - n.x, p.z - n.z) > 5)
        if (free) added.push(solid(kind, `${kind}-${road.id}-${Math.round(next)}`, p.x, p.z, half * 2, half * 2, height, null))
      }
      walked += length
    }
  }
  return settle({ ...level, structures: [...level.structures, ...added] })
}

export interface Scatter { area: Area, houses: number, trees: number, seed: number }

/**
 * Mengisi lahan kosong dengan rumah dan pohon tunggal ber-collider. Jalan, sensor, posko, titik awal,
 * dan koridor landasan selalu dibiarkan bebas, sehingga dekorasi tidak pernah menutup rute.
 */
export function scatter(level: Level, { area, houses, trees, seed }: Scatter): Level {
  const rng = createRng(seed, `layout/${level.id}`)
  const placed = [...level.structures]
  const { basecamp: base } = level
  const dir = { x: Math.sin(base.heading), z: -Math.cos(base.heading) }
  const free = (p: Point, half: number, road: number) => {
    const clear = (b: Area, m: number) => p.x < b.x0 - half - m || p.x > b.x1 + half + m || p.z < b.z0 - half - m || p.z > b.z1 + half + m
    const along = (p.x - base.x) * dir.x + (p.z - base.z) * dir.z
    const across = Math.abs((p.x - base.x) * -dir.z + (p.z - base.z) * dir.x)
    return p.x > 8 + half && p.z > 8 + half && p.x < level.size - 8 - half && p.z < level.size - 8 - half
      && !(Math.abs(along) < 90 && across < 9 + half)
      && Math.hypot(p.x - base.x, p.z - base.z) > base.radius + 6 + half
      && Math.hypot(p.x - level.spawn.x, p.z - level.spawn.z) > 9 + half
      && level.nodes.every((n) => Math.hypot(p.x - n.x, p.z - n.z) > 11 + half)
      && (!level.field || Math.hypot(p.x - level.field.x, p.z - level.field.z) > level.field.radius + 3 + half)
      && level.roads.every((r) => distanceToPolyline(p, r.points) > r.width / 2 + road + half)
      && level.paddies.every((b) => clear(b, 1.5)) && level.water.every((b) => clear(b, 2))
      && (!level.relief || half < 1 || Math.hypot(...Object.values(slopeAt(level, p.x, p.z))) < 0.08)
      && placed.every((s) => clear(s, s.kind === 'trunk' ? 1.5 : 3.5))
  }
  const place = (count: number, half: number, road: number, make: (p: Point, i: number) => Structure) => {
    for (let i = 0, tries = 0; i < count && tries < count * 60; tries++) {
      const p = { x: area.x0 + rng.uniform() * (area.x1 - area.x0), z: area.z0 + rng.uniform() * (area.z1 - area.z0) }
      if (free(p, half, road)) placed.push(make(p, i++))
    }
  }
  place(houses, 5.5, 1, (p, i) => house(`house-${seed}-${i}`, p.x, p.z, 8 + rng.uniform() * 2.5, 6.5 + rng.uniform() * 1.5))
  place(trees, 0.35, 2, (p, i) => solid('trunk', `tree-${seed}-${i}`, p.x, p.z, 0.7, 0.7, 6, null))
  return settle({ ...level, structures: placed })
}
