import type { Steps } from '../core/steps'
import { BufferAttribute, BufferGeometry, Color } from 'three'
import { createRng } from '../core/rng'
import { getLevelTerrainHazards } from '../world/fissures'
import { heightAt, slopeAt } from '../world/relief'
import { distanceToPolyline, type Area, type Level, type Point } from '../world/level'
import { tokens as t } from '../ui/theme'
import { Mesher } from './mesher'

const OUTSIDE_M = 190

const hash = (x: number, z: number, seed: number): number => {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Derau nilai halus 0…1 */
export function noise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const u = fx * fx * (3 - 2 * fx)
  const v = fz * fz * (3 - 2 * fz)
  const a = hash(ix, iz, seed) * (1 - u) + hash(ix + 1, iz, seed) * u
  const b = hash(ix, iz + 1, seed) * (1 - u) + hash(ix + 1, iz + 1, seed) * u
  return a * (1 - v) + b * v
}

/** Kontur tepi genangan air organik dan deterministik yang dipakai bersama oleh tanah dan permukaan air. */
export function puddleContour(w: Area, angle: number, inset = 0): { x: number, z: number, nx: number, nz: number } {
  const cx = (w.x0 + w.x1) / 2
  const cz = (w.z0 + w.z1) / 2
  const rx = Math.max(1.2, (w.x1 - w.x0) / 2 - inset)
  const rz = Math.max(1.2, (w.z1 - w.z0) / 2 - inset)
  const seed = Math.round(w.x0 * 7 + w.z0 * 13)
  const p1 = hash(seed, 1, 29) * Math.PI * 2
  const p2 = hash(seed, 2, 29) * Math.PI * 2
  const p3 = hash(seed, 3, 29) * Math.PI * 2
  const organic = 0.86
    + 0.085 * Math.sin(angle * 2 + p1)
    + 0.055 * Math.cos(angle * 3 + p2)
    + 0.028 * Math.sin(angle * 5 + p3)
  const soft = (v: number) => Math.sign(v) * Math.abs(v) ** 0.74
  const nx = soft(Math.cos(angle)) * organic
  const nz = soft(Math.sin(angle)) * organic
  return { x: cx + nx * rx, z: cz + nz * rz, nx, nz }
}
/** Membulatkan sudut jalan, lalu membagi rata tiap ±3 m. */
export function smoothPath(points: Point[]): Point[] {
  const curve: Point[] = [points[0]!]
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!
    const toward = (q: Point): Point => {
      const d = Math.hypot(q.x - p.x, q.z - p.z)
      const k = Math.min(9, d * 0.45) / d
      return { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k }
    }
    const a = toward(points[i - 1]!)
    const b = toward(points[i + 1]!)
    for (let k = 0; k <= 6; k++) {
      const s = k / 6
      curve.push({ x: (1 - s) ** 2 * a.x + 2 * s * (1 - s) * p.x + s * s * b.x, z: (1 - s) ** 2 * a.z + 2 * s * (1 - s) * p.z + s * s * b.z })
    }
  }
  curve.push(points.at(-1)!)
  const out: Point[] = [curve[0]!]
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1]!
    const b = curve[i]!
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 3))
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n })
  }
  return out
}

/** Lapisan tipis di atas tanah direnggangkan di lereng agar tidak berebut kedalaman. */
const drape = (level: Level, x: number, y: number, z: number): number => {
  const h = heightAt(level, x, z)
  return h > 0 ? h + y * (1 + 2.4 * Math.min(1, h)) : y
}

class Faces {
  constructor(private level: Level) {}
  private positions: number[] = []
  private colors: number[] = []

  tri(c: Color, k: number, ...p: number[]): void {
    if (this.level.relief) for (let i = 0; i < 9; i += 3) p[i + 1] = drape(this.level, p[i]!, p[i + 1]!, p[i + 2]!)
    this.positions.push(...p)
    for (let i = 0; i < 3; i++) this.colors.push(c.r * k, c.g * k, c.b * k)
  }

  /** Bidang dengan warna halus antartitik. */
  soft(colors: readonly Color[], ...p: number[]): void {
    if (this.level.relief) for (let i = 0; i < 9; i += 3) p[i + 1] = drape(this.level, p[i]!, p[i + 1]!, p[i + 2]!)
    this.positions.push(...p)
    for (const c of colors) this.colors.push(c.r, c.g, c.b)
  }

  /** Pita mengikuti jalur. offset menggeser dari sumbu, rough membuat tepi tidak rata, taper menipis di ujung. */
  ribbon(path: Point[], offset: number, width: number, y: number, color: string, rough = 0, vary = 0.03, taper = false): void {
    const c = new Color(color)
    const edge = (i: number, side: number): Point => {
      const p = path[i]!
      const a = path[Math.max(0, i - 1)]!
      const b = path[Math.min(path.length - 1, i + 1)]!
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
      const u = path.length > 1 ? i / (path.length - 1) : 0.5
      const endFade = taper ? Math.sin(u * Math.PI) ** 0.75 : 1
      const w = offset + side * ((width / 2 + rough * (noise(p.x * 0.35 + side * 9, p.z * 0.35, 5) - 0.5)) * endFade)
      return { x: p.x - ((b.z - a.z) / l) * w, z: p.z + ((b.x - a.x) / l) * w }
    }
    for (let i = 1; i < path.length; i++) {
      const [a0, a1, b0, b1] = [edge(i - 1, -1), edge(i - 1, 1), edge(i, -1), edge(i, 1)]
      const k = 1 + (hash(i, Math.round(a0.x), 3) - 0.5) * vary * 2
      // Di lereng pita dibelah melintang supaya mengikuti lengkung tanah.
      const lanes = this.level.relief && heightAt(this.level, path[i]!.x, path[i]!.z) > 0 ? Math.ceil(width / 1.6) : 1
      const at = (p: Point, q: Point, t: number): Point => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t })
      for (let lane = 0; lane < lanes; lane++) {
        const [t0, t1] = [lane / lanes, (lane + 1) / lanes]
        const [p0, p1, q0, q1] = [at(a0, a1, t0), at(a0, a1, t1), at(b0, b1, t0), at(b0, b1, t1)]
        this.tri(c, k, p0.x, y, p0.z, p1.x, y, p1.z, q0.x, y, q0.z)
        this.tri(c, k * 1.01, q0.x, y, q0.z, p1.x, y, p1.z, q1.x, y, q1.z)
      }
    }
  }

  *build(): Steps<BufferGeometry> {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3))
    g.computeVertexNormals()
    // Di bukit normal diambil dari bentuk analitiknya, jadi lereng tampak membulat dan tidak bersegi.
    if (this.level.relief) {
      const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')]
      for (let i = 0; i < p.count; i++) {
        if (i % 1024 === 0) yield
        if (heightAt(this.level, p.getX(i), p.getZ(i)) <= 0) continue
        const s = slopeAt(this.level, p.getX(i), p.getZ(i))
        const l = Math.hypot(s.x, 1, s.z)
        n.setXYZ(i, -s.x / l, 1 / l, -s.z / l)
      }
    }
    return g
  }
}

/** Padang rumput. Warna tiap titik mengikuti derau dan kedekatan dengan jalan, lalu menyatu halus antarbidang. */
function* meadow(level: Level): Steps<BufferGeometry> {
  const f = new Faces(level)
  const n = level.size
  const cell = n <= 250 ? 3.6 : n <= 500 ? 5 : n <= 1000 ? 8 : 13
  const from = -Math.ceil(OUTSIDE_M / cell)
  const to = Math.ceil((n + OUTSIDE_M) / cell)
  const palette = ['#A9B77A', t.grass, '#9BAC70', '#C3C593', '#8B9E68'].map((c) => new Color(c))
  const dry = new Color('#CDBF92')
  const far = new Color('#7F9267')
  const grassy = new Color('#CBD08F')
  const soil = new Color('#A08A5E')
  const roadBounds = level.roads.map((road) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const p of road.points) {
      if (p.x < x0) x0 = p.x
      if (p.x > x1) x1 = p.x
      if (p.z < z0) z0 = p.z
      if (p.z > z1) z1 = p.z
    }
    const pad = road.width / 2 + 6
    return { road, x0: x0 - pad, x1: x1 + pad, z0: z0 - pad, z1: z1 + pad }
  })
  /** Membelah bidang di atas bukit. Tepinya setinggi 0, jadi sambungan dengan bidang besar tetap rapat. */
  const refine = (p: Point, q: Point, r: Point, depth: number, draw: (p: Point, q: Point, r: Point) => void): void => {
    if (depth === 0) return draw(p, q, r)
    const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })
    const [a, b, c] = [mid(p, q), mid(q, r), mid(r, p)]
    refine(p, a, c, depth - 1, draw); refine(a, q, b, depth - 1, draw); refine(c, b, r, depth - 1, draw); refine(a, b, c, depth - 1, draw)
  }
  const hilly = (a: Point) => level.relief?.some((m) => ((a.x - m.x) / (m.rx + cell * 1.5)) ** 2 + ((a.z - m.z) / (m.rz + cell * 1.5)) ** 2 < 1) ?? false
  /** Titik dipakai bersama beberapa bidang, jadi warnanya dihitung sekali saja. */
  const tints = new Map<string, Color>()
  const tint = ({ x, z }: Point): Color => {
    const key = `${x.toFixed(2)},${z.toFixed(2)}`
    const known = tints.get(key)
    if (known) return known
    const band = noise(x / 46, z / 46, 11) * 3 + noise(x / 13, z / 13, 12) * 1.1 - 0.1
    const k = Math.max(0, Math.min(3.99, band))
    const shade = palette[Math.floor(k)]!.clone().lerp(palette[Math.floor(k) + 1]!, k % 1)
    const out = Math.max(-x, -z, x - n, z - n, 0)
    // Di ujung terluar warnanya seragam, menyatu dengan warna latar saat peta dilihat dari jauh.
    if (out > 0) shade.lerp(far, Math.min(0.75, 0.35 + out / 90) + 0.25 * Math.max(0, Math.min(1, (out - 90) / 70)))
    else {
      let near = Infinity
      for (const rb of roadBounds) {
        if (x < rb.x0 || x > rb.x1 || z < rb.z0 || z > rb.z1) continue
        near = Math.min(near, distanceToPolyline({ x, z }, rb.road.points) - rb.road.width / 2)
      }
      if (near < 6) shade.lerp(dry, 0.55 * (1 - Math.max(0, near) / 6))
    }
    const h = heightAt(level, x, z)
    if (h > 0) {
      const s = slopeAt(level, x, z)
      shade.lerp(grassy, Math.min(0.42, h / 60)).lerp(soil, Math.min(0.5, Math.hypot(s.x, s.z) * 1.1))
    }
    tints.set(key, shade)
    return shade
  }
  const vertex = (i: number, j: number): Point => ({ x: (i + (hash(i, j, 1) - 0.5) * 0.7) * cell, z: (j + (hash(i, j, 2) - 0.5) * 0.7) * cell })
  for (let i = from; i < to; i++) for (let j = from; j < to; j++) {
    if ((j - from) % 16 === 0) yield
    const [a, b, c, d] = [vertex(i, j), vertex(i + 1, j), vertex(i, j + 1), vertex(i + 1, j + 1)]
    const paint = (p: Point, q: Point, r: Point) => f.soft([tint(p), tint(q), tint(r)], p.x, 0, p.z, q.x, 0, q.z, r.x, 0, r.z)
    const depth = hilly(a) ? (cell > 6 ? 2 : 1) : 0
    refine(a, c, b, depth, paint)
    refine(b, c, d, depth, paint)
  }
  return yield* f.build()
}

function* roads(level: Level): Steps<BufferGeometry> {
  const f = new Faces(level)
  const paths = level.roads.map((r) => ({ path: smoothPath(r.points), width: r.width }))
  for (const { path, width } of paths) { yield; f.ribbon(path, 0, width + 2, 0.03, '#C0B083', 2.2) }
  for (const { path, width } of paths) { yield; f.ribbon(path, 0, width - 0.4, 0.05, t.road, 0.9) }
  yield
  for (const { path } of paths) for (const side of [-1, 1]) f.ribbon(path, side * 0.95, 0.55, 0.062, '#BBA179', 0.25)
  for (const { path } of paths) f.ribbon(path, 0, 0.5, 0.063, '#D8C49E', 0.5)
  yield
  // Kerikil dan kikisan bahu jalan, menyatu dengan mesh jalan tanpa collider baru.
  const gravel = createRng(7, `cosmetic/gravel/${level.id}`)
  const stones = ['#A58960', '#DCCA9E', '#B7A075'].map((color) => new Color(color))
  for (const { path, width } of paths) for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len < 0.5) continue
    const ux = (b.x - a.x) / len
    const uz = (b.z - a.z) / len
    for (const side of [-1, 1]) {
      if (gravel.uniform() < 0.35) continue
      const offset = side * (width / 2 - 1.7 + gravel.uniform() * 2)
      for (let k = 0; k < 3; k++) {
        const along = gravel.uniform() * len
        const lateral = offset + gravel.uniform() * 0.78
        const x = a.x + ux * along - uz * lateral
        const z = a.z + uz * along + ux * lateral
        const r = 0.09 + gravel.uniform() * 0.15
        const l = k ? r * 1.25 : 0.65
        const y = 0.054 + k * 0.001
        f.tri(stones[k]!, 1, x - ux * l, y, z - uz * l, x - uz * r, y, z + ux * r, x + ux * l, y, z + uz * l)
        f.tri(stones[k]!, 1.06, x - ux * l, y, z - uz * l, x + ux * l, y, z + uz * l, x + uz * r, y, z - ux * r)
      }
    }
  }
  yield
  // Retakan rambut tipis di tanah terbuka (jarang, menipis alami di kedua ujung) dan lubang jalan dangkal biasa.
  const { fissures, potholes } = getLevelTerrainHazards(level)
  for (const line of fissures) {
    f.ribbon(line, 0, 0.36, 0.065, '#A79973', 0.24, 0.03, true)
    f.ribbon(line, 0, 0.14, 0.068, '#72644B', 0.1, 0.03, true)
    f.ribbon(line, 0, 0.055, 0.070, '#4E4332', 0.04, 0.02, true)
  }
  const holeScuff = new Color('#C5AF88')
  const holeSlope = new Color('#B19972')
  const holeBedDry = new Color('#9A835F')
  const holeBedDamp = new Color('#85775C')
  const holeLipLight = new Color('#DFCCA7')
  const pebbleCol = new Color('#A68F68')
  for (const [idx, h] of potholes.entries()) {
    const sides = 12
    const ca = Math.cos(h.heading)
    const sa = Math.sin(h.heading)
    const patch = (rxScale: number, rzScale: number, ox: number, oz: number, y: number, col: Color, seed: number) => {
      const cx = h.x + ox
      const cz = h.z + oz
      const pt = (k: number): Point => {
        const a = ((k % sides) / sides) * Math.PI * 2
        const wob = 0.84 + 0.28 * hash(idx * 19 + (k % sides), seed, 31)
        const lx = Math.cos(a) * h.length * rxScale * wob
        const lz = Math.sin(a) * h.radius * rzScale * wob
        return { x: cx + lx * ca - lz * sa, z: cz + lx * sa + lz * ca }
      }
      for (let k = 0; k < sides; k++) {
        const p1 = pt(k)
        const p2 = pt(k + 1)
        f.tri(col, 0.96 + 0.08 * hash(idx, k, seed), cx, y, cz, p2.x, y, p2.z, p1.x, y, p1.z)
      }
    }
    // Bibir kikisan tipis + cekungan jalan tanah dangkal (bergeser sedikit searah bayangan matahari, tanpa lubang hitam).
    patch(1.18, 1.16, 0.05, 0.04, 0.064, holeLipLight, 4)
    patch(1.12, 1.1, 0, 0, 0.065, holeScuff, 1)
    patch(0.84, 0.82, -0.06, -0.05, 0.067, holeSlope, 2)
    patch(0.56, 0.54, -0.1, -0.08, 0.069, h.damp ? holeBedDamp : holeBedDry, 3)
    // Beberapa butir kerikil kecil di tepi lubang jalan.
    for (let c = 0; c < 3; c++) {
      const ang = hash(idx, c, 41) * Math.PI * 2
      const dist = 1.02 + hash(idx, c, 42) * 0.32
      const lx = Math.cos(ang) * h.length * dist
      const lz = Math.sin(ang) * h.radius * dist
      const cx = h.x + lx * ca - lz * sa
      const cz = h.z + lx * sa + lz * ca
      const cr = 0.08 + hash(idx, c, 43) * 0.08
      f.tri(pebbleCol, 0.95 + c * 0.04, cx - cr, 0.070, cz, cx + cr * 0.75, 0.070, cz + cr * 0.9, cx + cr * 0.45, 0.070, cz - cr * 0.8)
    }
  }
  return yield* f.build()
}

function runway(f: Mesher, level: Level): void {
  const { x, z, heading, radius } = level.basecamp
  const dir = { x: Math.sin(heading), z: -Math.cos(heading) }
  const at = (along: number, y: number, w: number, l: number, color: string) => f.add(new Mesher().flat(color, 0, 0, 0, w, l).build(), color, x + dir.x * along, y, z + dir.z * along, { y: -heading })
  at(0, 0.056, 11, 96, '#B9AA82')
  for (let k = -44; k <= 44; k += 8) if (Math.abs(k) > radius) at(k, 0.066, 0.5, 4, '#EFE9D6')
}

/** Sawah, genangan, pad, lapangan, dan pagar. Datar, tanpa efek pada collision atau radio. */
function* details(level: Level, strip: boolean): Steps<BufferGeometry> {
  const m = new Mesher()
  const rng = createRng(7, `cosmetic/ground/${level.id}`)
  const range = (a: number, b: number) => a + (b - a) * rng.uniform()

  const greens = ['#9DB565', '#B1C070', '#86A35B', '#C6C67B', '#A5BB6B']
  for (const p of level.paddies) {
    const cols = Math.max(1, Math.round((p.x1 - p.x0) / 17))
    const rows = Math.max(1, Math.round((p.z1 - p.z0) / 13))
    const w = (p.x1 - p.x0) / cols
    const d = (p.z1 - p.z0) / rows
    m.flat('#A8966C', (p.x0 + p.x1) / 2, 0.03, (p.z0 + p.z1) / 2, p.x1 - p.x0, p.z1 - p.z0)
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      yield
      const x = p.x0 + (c + 0.5) * w
      const z = p.z0 + (r + 0.5) * d
      const flooded = rng.uniform() < 0.22
      const green = greens[Math.floor(range(0, greens.length))]!
      m.flat(flooded ? '#86A3A0' : '#8D9A62', x, 0.045, z, w - 1.1, d - 1.1)
      const step = 1.35
      for (let k = 1.1; k < d - 0.9; k += step) m.box(green, x, 0.04, z - d / 2 + k, w - 2, flooded ? 0.14 : 0.34, flooded ? 0.28 : 0.72)
    }
  }

  for (const w of level.water) {
    const x = (w.x0 + w.x1) / 2
    const z = (w.z0 + w.z1) / 2
    const sides = 48
    const pool = (color: string, y: number, inset: number, jitter = 0) => {
      const edge = (i: number) => {
        const idx = i % sides
        const a = (idx / sides) * Math.PI * 2
        const localInset = inset + (jitter ? (hash(idx, Math.round(w.x0), 19) - 0.5) * jitter : 0)
        const p = puddleContour(w, a, localInset)
        return [p.x, y, p.z]
      }
      for (let i = 0; i < sides; i++) m.face(color, [x, y, z, ...edge(i + 1), ...edge(i)])
    }
    // Dasar genangan terendam berada di dalam area air, sedangkan tepi lumpur basah yang memudar halus digambar oleh shader air.
    pool('#636A56', 0.074, 1.55, 0.45)
    pool('#445757', 0.080, 3.1, 0.5)
    // Kerikil kecil dan gumpalan lumpur di pinggir genangan agar tepinya terasa alami.
    for (let i = 0; i < 14; i++) {
      const a = ((i + hash(i, Math.round(w.x0), 53) * 0.6) / 14) * Math.PI * 2
      const p = puddleContour(w, a, 0.55 + hash(i, Math.round(w.z0), 54) * 0.9)
      const r = 0.14 + hash(i, Math.round(w.x0), 55) * 0.2
      m.disc(i % 2 ? '#7C725A' : '#968B70', p.x, 0.084, p.z, r, 6)
    }
  }

  const { field, basecamp } = level
  if (field) {
    m.disc('#C2B283', field.x, 0.066, field.z, field.radius + 0.8, 28)
    m.disc('#BFC68E', field.x, 0.07, field.z, field.radius, 28)
    m.disc('#F0EBDA', field.x, 0.074, field.z, 3.2, 24)
    m.disc('#BFC68E', field.x, 0.078, field.z, 2.95, 24)
  }

  if (strip) runway(m, level)
  for (const r of level.roads) for (const p of [r.points[0]!, r.points.at(-1)!]) m.disc(t.road, p.x, 0.049, p.z, r.width / 2 - 0.2, 16)
  // Terpal penjemur padi di halaman rumah
  for (const s of level.structures) if (s.kind === 'house' && rng.uniform() < 0.45) {
    m.flat(['#3F7C93', '#C98249', '#D9C38A'][Math.floor(range(0, 3))]!, s.x0 - 1.7, 0.064, range(s.z0 + 1, s.z1 - 1), 2, 3.2, range(-0.2, 0.2))
    m.flat('#E3CB84', s.x0 - 1.7, 0.068, (s.z0 + s.z1) / 2, 1.4, 1.5, range(-0.3, 0.3))
  }
  m.disc('#B7A57C', basecamp.x, 0.07, basecamp.z, 7.4, 28)
  m.disc(t.ink, basecamp.x, 0.076, basecamp.z, 5.2, 36)
  m.disc('#39423C', basecamp.x, 0.082, basecamp.z, 4.8, 36)
  for (const side of [-1, 1]) m.flat(t.ink, basecamp.x + side * 1.35, 0.09, basecamp.z, 0.62, 3.6)
  m.flat(t.ink, basecamp.x, 0.09, basecamp.z, 2.4, 0.62)

  yield
  const n = level.size
  const gap = n <= 500 ? 5 : 10
  for (let i = 0; i <= n; i += gap) for (const [x, z] of [[i, 0], [i, n], [0, i], [n, i]] as const) m.box('#8A6B4E', x, 0, z, 0.22, 1, 0.22)
  for (const e of [0, n]) for (const y of [0.45, 0.8]) m.box('#A98A65', n / 2, y, e, n, 0.09, 0.07).box('#A98A65', e, y, n / 2, 0.07, 0.09, n)
  yield
  const built = m.build()
  if (level.relief) {
    const p = built.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      if (i % 2048 === 0) yield
      p.setY(i, drape(level, p.getX(i), p.getY(i), p.getZ(i)))
    }
  }
  return built
}

export function* groundSteps(level: Level, strip: boolean): Steps<BufferGeometry[]> {
  return [yield* meadow(level), yield* roads(level), yield* details(level, strip)]
}
