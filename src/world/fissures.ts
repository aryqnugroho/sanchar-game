import { createRng } from '../core/rng'
import { distanceToPolyline, type Level, type Point } from './level'

export interface Pothole {
  x: number
  z: number
  radius: number
  length: number
  heading: number
  depth: number
  damp: boolean
}

export interface TerrainHazards {
  /** Retakan rambut pascagempa yang jarang di tanah terbuka. */
  fissures: Point[][]
  /** Lubang jalan dangkal biasa di sepanjang bekas roda yang memicu guncangan suspensi UGV. */
  potholes: Pothole[]
}

const cache = new WeakMap<Level, TerrainHazards>()

function isBlockedForHole(level: Level, p: Point, pad = 2.6): boolean {
  if (Math.hypot(p.x - level.spawn.x, p.z - level.spawn.z) < 12) return true
  if (Math.hypot(p.x - level.basecamp.x, p.z - level.basecamp.z) < level.basecamp.radius + 5) return true
  if (level.field && Math.hypot(p.x - level.field.x, p.z - level.field.z) < level.field.radius + 3) return true
  for (const w of level.water) {
    if (p.x >= w.x0 - pad && p.x <= w.x1 + pad && p.z >= w.z0 - pad && p.z <= w.z1 + pad) return true
  }
  for (const s of level.structures) {
    if (s.kind === 'grove') continue
    if (p.x >= s.x0 - pad && p.x <= s.x1 + pad && p.z >= s.z0 - pad && p.z <= s.z1 + pad) return true
  }
  return false
}

function isBlockedForCrack(level: Level, p: Point): boolean {
  if (isBlockedForHole(level, p, 3.8)) return true
  for (const pad of level.paddies) {
    if (p.x >= pad.x0 - 3 && p.x <= pad.x1 + 3 && p.z >= pad.z0 - 3 && p.z <= pad.z1 + 3) return true
  }
  for (const road of level.roads) {
    if (distanceToPolyline(p, road.points) < road.width * 0.55 + 3.2) return true
  }
  return false
}

/**
 * Menghasilkan daftar retakan gempa tipis yang jarang di tanah terbuka serta lubang jalan
 * dangkal deterministik untuk setiap peta, termasuk kampanye, Training, dan peta baru.
 */
export function getLevelTerrainHazards(level: Level): TerrainHazards {
  const existing = cache.get(level)
  if (existing) return existing

  const rng = createRng(7, `cosmetic/fissure/${level.id}`)
  const fissures: Point[][] = []
  const potholes: Pothole[] = []

  // Retakan rambut pascagempa yang jarang dan alami di tanah terbuka (tanpa lubang kawah).
  const targetCracks = Math.round(Math.min(14, Math.max(3, 3 * (level.size / 250) ** 1.1)))
  for (let tries = 0; tries < targetCracks * 10 && fissures.length < targetCracks; tries++) {
    let p = { x: level.size * (0.09 + rng.uniform() * 0.82), z: level.size * (0.09 + rng.uniform() * 0.82) }
    if (isBlockedForCrack(level, p)) continue
    let heading = rng.uniform() * Math.PI * 2
    const segs = 4 + Math.floor(rng.uniform() * 4)
    const line: Point[] = [p]
    let valid = true
    for (let k = 0; k < segs; k++) {
      heading += (rng.uniform() - 0.5) * 0.85
      p = { x: p.x + Math.sin(heading) * 1.65, z: p.z + Math.cos(heading) * 1.65 }
      if (isBlockedForCrack(level, p)) {
        valid = false
        break
      }
      line.push(p)
    }
    if (valid && line.length >= 4 && fissures.every((other) => Math.hypot(other[0]!.x - line[0]!.x, other[0]!.z - line[0]!.z) > 28)) {
      fissures.push(line)
    }
  }

  // Lubang jalan tanah dangkal biasa di sepanjang jalur roda (tanpa retakan ekstrem di sekelilingnya).
  const roadRng = createRng(13, `cosmetic/potholes/${level.id}`)
  for (const road of level.roads) {
    let acc = 18 + roadRng.uniform() * 18
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!
      const b = road.points[i]!
      const segLen = Math.hypot(b.x - a.x, b.z - a.z)
      if (segLen < 12) continue
      const ux = (b.x - a.x) / segLen
      const uz = (b.z - a.z) / segLen
      const nx = -uz
      const nz = ux
      const heading = Math.atan2(uz, ux)
      let cursor = Math.max(8, acc)
      while (cursor < segLen - 8) {
        const side = roadRng.uniform() < 0.5 ? -1 : 1
        const trackOffset = side * (0.75 + roadRng.uniform() * Math.max(0.45, road.width * 0.16))
        const cand = { x: a.x + ux * cursor + nx * trackOffset, z: a.z + uz * cursor + nz * trackOffset }
        if (!isBlockedForHole(level, cand, 2.8) && potholes.every((h) => Math.hypot(h.x - cand.x, h.z - cand.z) > 18)) {
          const radius = 0.62 + roadRng.uniform() * 0.3
          const length = radius * (1.45 + roadRng.uniform() * 0.45)
          potholes.push({
            x: cand.x,
            z: cand.z,
            radius,
            length,
            heading: heading + (roadRng.uniform() - 0.5) * 0.22,
            depth: 0.52 + roadRng.uniform() * 0.28,
            damp: roadRng.uniform() < 0.32,
          })
        }
        cursor += 44 + roadRng.uniform() * 40
      }
      acc = Math.max(10, cursor - segLen)
    }
  }

  const hazards: TerrainHazards = { fissures, potholes }
  cache.set(level, hazards)
  return hazards
}

/** Mengembalikan kekuatan benturan suspensi (0..1) dan offset samping (-1..1) jika roda menyentuh lubang/retakan. */
export function sampleTerrainBump(level: Level, p: Point): { intensity: number, offset: number } | null {
  const { potholes, fissures } = getLevelTerrainHazards(level)
  for (const h of potholes) {
    const dx = p.x - h.x
    const dz = p.z - h.z
    const ca = Math.cos(h.heading)
    const sa = Math.sin(h.heading)
    const along = dx * ca + dz * sa
    const across = -dx * sa + dz * ca
    const norm = Math.hypot(along / (h.length + 0.45), across / (h.radius + 0.55))
    if (norm <= 1) {
      const k = 1 - Math.max(0, norm - 0.3) / 0.7
      return {
        intensity: Math.max(0.42, Math.min(0.95, h.depth * (0.68 + 0.42 * k))),
        offset: Math.max(-1, Math.min(1, across / Math.max(0.45, h.radius))),
      }
    }
  }
  for (const line of fissures) {
    if (distanceToPolyline(p, line) <= 0.65) {
      return { intensity: 0.34, offset: 0 }
    }
  }
  return null
}
