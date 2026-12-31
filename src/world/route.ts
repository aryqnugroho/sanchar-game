import { drain, type Steps } from '../core/steps'
import type { NodeId } from '../core/types'
import { distanceToPolyline, type Level, type Mission, type Point } from './level'
import { heightAt } from './relief'

const CELL = 2
/** Jari-jari UGV ditambah ruang kemudi */
const CLEAR_M = 1.7
/** Tanjakan yang disarankan tidak melebihi ini, sedikit di bawah batas UGV */
const EASY_CLIMB = 0.34

interface Found { points: Point[], reached: boolean }

/**
 * A* tanpa heuristik pada kisi 2 m di sekitar kedua titik.
 * reachM > 0 berhenti begitu cukup dekat. Bila tujuan tertutup, hasilnya berakhir di titik terdekat yang bisa dicapai.
 */
function* search(level: Level, from: Point, to: Point, reachM: number, preferRoads: boolean): Steps<Found> {
  const pad = 160
  const x0 = Math.max(0, Math.min(from.x, to.x) - pad)
  const z0 = Math.max(0, Math.min(from.z, to.z) - pad)
  const w = Math.ceil((Math.min(level.size, Math.max(from.x, to.x) + pad) - x0) / CELL)
  const h = Math.ceil((Math.min(level.size, Math.max(from.z, to.z) + pad) - z0) / CELL)
  const at = (c: number): Point => ({ x: x0 + ((c % w) + 0.5) * CELL, z: z0 + (Math.floor(c / w) + 0.5) * CELL })
  const blocked = new Uint8Array(w * h)
  for (const s of level.structures) {
    if (!s.collider) continue
    for (let i = Math.max(0, Math.floor((s.x0 - CLEAR_M - x0) / CELL)); i <= Math.min(w - 1, (s.x1 + CLEAR_M - x0) / CELL); i++) {
      for (let j = Math.max(0, Math.floor((s.z0 - CLEAR_M - z0) / CELL)); j <= Math.min(h - 1, (s.z1 + CLEAR_M - z0) / CELL); j++) {
        const p = at(j * w + i)
        if (Math.hypot(Math.max(s.x0 - p.x, 0, p.x - s.x1), Math.max(s.z0 - p.z, 0, p.z - s.z1)) < CLEAR_M) blocked[j * w + i] = 1
      }
    }
  }
  const ground = level.relief ? Float64Array.from({ length: w * h }, (_, c) => { const p = at(c); return heightAt(level, p.x, p.z) }) : null
  yield
  const road = new Uint8Array(w * h)
  if (preferRoads) for (const r of level.roads) for (let i = 1; i < r.points.length; i++) {
    const pair = [r.points[i - 1]!, r.points[i]!]
    const [a, b] = pair as [Point, Point]
    const half = r.width / 2
    for (let gx = Math.max(0, Math.floor((Math.min(a.x, b.x) - half - x0) / CELL)); gx <= Math.min(w - 1, (Math.max(a.x, b.x) + half - x0) / CELL); gx++) {
      for (let gz = Math.max(0, Math.floor((Math.min(a.z, b.z) - half - z0) / CELL)); gz <= Math.min(h - 1, (Math.max(a.z, b.z) + half - z0) / CELL); gz++) {
        if (distanceToPolyline(at(gz * w + gx), pair) < half) road[gz * w + gx] = 1
      }
    }
  }
  yield
  const cell = (p: Point) => Math.min(h - 1, Math.floor((p.z - z0) / CELL)) * w + Math.min(w - 1, Math.floor((p.x - x0) / CELL))
  const goal = cell(to)
  const start = cell(from)
  blocked[start] = 0
  const cost = new Float64Array(w * h).fill(Infinity)
  const parent = new Int32Array(w * h).fill(-1)
  const buckets: number[][] = [[start]]
  cost[start] = 0
  let near = start
  let nearM = Infinity
  let reached = false
  let visited = 0
  search: for (let b = 0; b < buckets.length; b++) {
    for (const c of buckets[b] ?? []) {
      if (cost[c] !== b) continue
      if (++visited % 1024 === 0) yield
      const p = at(c)
      const d = c === goal ? 0 : Math.hypot(p.x - to.x, p.z - to.z)
      if (d < nearM) { near = c; nearM = d }
      if (d <= reachM) { reached = true; break search }
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const i = (c % w) + dx
        const j = Math.floor(c / w) + dz
        if ((!dx && !dz) || i < 0 || j < 0 || i >= w || j >= h) continue
        const n = j * w + i
        if (blocked[n] || blocked[c + dx] || blocked[c + dz * w]) continue
        let step = (dx && dz ? 14 : 10) * (preferRoads && !road[n] ? 2 : 1)
        if (ground) {
          const grade = Math.abs(ground[n]! - ground[c]!) / (CELL * Math.hypot(dx, dz))
          if (grade > EASY_CLIMB) continue
          step = Math.round(step * (1 + 2.5 * grade))
        }
        const next = b + step
        if (next < cost[n]!) { cost[n] = next; parent[n] = c; (buckets[next] ??= []).push(n) }
      }
    }
  }
  const points: Point[] = []
  for (let k = near; k !== start && k >= 0; k = parent[k]!) points.push(at(k))
  // Titik antara yang jarang membuat gerak lebih halus tanpa memotong sudut terlalu jauh.
  return { reached, points: points.reverse().filter((_, i, a) => i % 2 === 1 || i === a.length - 1) }
}

/** Rute terpendek yang bisa dilalui UGV. Melempar galat bila tujuan tidak terjangkau. */
export function route(level: Level, from: Point, to: Point): Point[] {
  const { points, reached } = drain(search(level, from, to, 0, false))
  if (!reached) throw new Error(`${level.id}: (${to.x}, ${to.z}) tidak terjangkau dari (${from.x.toFixed(0)}, ${from.z.toFixed(0)})`)
  return points
}

export interface Plan {
  /** Urutan kunjungan yang disarankan. Titiknya area perkiraan, bukan letak pasti sensor. */
  order: NodeId[]
  legs: { to: NodeId, points: Point[] }[]
}

const plans = new Map<string, Plan>()

/** Jarak penerimaan Wi-Fi yang wajar ke pusat area sensor */
const APPROACH_M = 15

/**
 * Rencana jalan untuk briefing, hanya dari informasi yang boleh dilihat pemain: area perkiraan, tenggat, dan jalan.
 * Node bertenggat khusus didahulukan, node yang menunggu inspeksi kedua diakhirkan, sisanya menurut jarak.
 */
export const planRoute = (m: Mission): Plan => plans.get(m.id) ?? drain(planSteps(m))

export function* planSteps(m: Mission): Steps<Plan> {
  const known = plans.get(m.id)
  if (known) return known
  const rank = (id: NodeId) => (m.nodeDeadlineMs[id] !== undefined ? 0 : m.minSampledMs[id] !== undefined ? 2 : 1)
  const { nodes, spawn } = m.level
  const orders = nodes.flatMap((a) => nodes.filter((b) => b !== a).map((b) => [a, b, nodes.find((c) => c !== a && c !== b)!]))
    .filter((o) => o.every((n, i) => i === 0 || rank(o[i - 1]!.id) <= rank(n.id)))
  const length = (o: typeof nodes) => o.reduce((sum, n, i) => { const p: Point = i === 0 ? spawn : o[i - 1]!.area; return sum + Math.hypot(n.area.x - p.x, n.area.z - p.z) }, 0)
  const best = orders.sort((a, b) => length(a) - length(b))[0]!
  let from: Point = spawn
  const legs: Plan['legs'] = []
  for (const n of best) {
    const { points } = yield* search(m.level, from, n.area, APPROACH_M, true)
    legs.push({ to: n.id, points: [{ x: from.x, z: from.z }, ...points] })
    from = points.at(-1) ?? from
  }
  const plan = { order: best.map((n) => n.id), legs }
  plans.set(m.id, plan)
  return plan
}
