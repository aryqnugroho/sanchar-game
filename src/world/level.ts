import type { NodeId, UavType } from '../core/types'
import type { RfMaterial } from '../simulation/rf/propagation'

export interface Point { x: number, z: number }
export interface Area { x0: number, x1: number, z0: number, z1: number }

export type StructureKind =
  | 'school' | 'clinic' | 'rubble' | 'house' | 'block' | 'wall' | 'tent' | 'mast'
  | 'grove' | 'trunk' | 'sensor' | 'hill' | 'river'

/** Volume kotak. Collider dan penghalang radio sengaja dikonfigurasi terpisah (F02). */
export interface Structure extends Area {
  id: string
  kind: StructureKind
  height: number
  collider: boolean
  rf: RfMaterial | null
}

export interface Road { id: string, width: number, points: Point[] }

/** area adalah lokasi kasar yang boleh ditunjukkan sebelum sensor ditemukan. */
export interface SensorNode extends Point { id: NodeId, antennaM: number, area: Point & { label: string } }

export interface Level {
  id: string
  size: number
  spawn: Point & { heading: number }
  /** heading adalah arah lepas landas dan pendaratan fixed-wing. */
  basecamp: Point & { radius: number, antennaM: number, heading: number }
  field: (Point & { radius: number }) | null
  structures: Structure[]
  /** Kecepatan darat dikalikan speedFactor, tanpa penalti RF. */
  water: (Area & { speedFactor: number })[]
  roads: Road[]
  nodes: SensorNode[]
  /** Dekorasi datar tanpa collider maupun efek radio. */
  paddies: Area[]
}

export type BadgeRule =
  | { kind: 'OVERLAP' }
  | { kind: 'FRESH', nodeId: NodeId, withinMs: number }
  | { kind: 'ALL_WIRELESS' }
  | { kind: 'EARLY', nodeId: NodeId, byMs: number }

export interface Mission {
  id: string
  title: string
  /** Latihan tanpa skor, pengurasan baterai, atau akhir otomatis. */
  freeRoam?: boolean
  level: Level
  seed: number
  uavOptions: UavType[]
  deadlineMs: number
  /** Tenggat khusus per node, lebih ketat dari deadlineMs */
  nodeDeadlineMs: Partial<Record<NodeId, number>>
  /** Hanya sampel yang dibuat mulai waktu ini yang memenuhi syarat */
  minSampledMs: Partial<Record<NodeId, number>>
  /** Pemadaman jalur wireless posko */
  outages: { fromMs: number, toMs: number }[]
  needsLocal: boolean
  needsLoiter: boolean
  badge: BadgeRule | null
}

export function distanceToPolyline(p: Point, points: readonly Point[]): number {
  let best = Infinity
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const dx = points[i]!.x - a.x
    const dz = points[i]!.z - a.z
    const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)))
    best = Math.min(best, Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k))
  }
  return best
}

const inside = (level: Level, p: Point, margin = 0) =>
  p.x >= margin && p.z >= margin && p.x <= level.size - margin && p.z <= level.size - margin

/** Menolak konten rusak sebelum run dimulai. */
export function validateLevel(level: Level): void {
  const fail = (why: string): never => { throw new Error(`Level ${level.id}: ${why}`) }
  const ids = [...level.structures.map((s) => s.id), ...level.roads.map((r) => r.id)]
  if (new Set(ids).size !== ids.length) fail('ID ganda')
  if (new Set(level.nodes.map((n) => n.id)).size !== level.nodes.length) fail('ID node ganda')
  for (const s of level.structures) {
    if (!(s.x0 < s.x1 && s.z0 < s.z1 && s.height > 0)) fail(`dimensi ${s.id} tidak valid`)
    if (!inside(level, { x: s.x0, z: s.z0 }) || !inside(level, { x: s.x1, z: s.z1 })) fail(`${s.id} di luar arena`)
  }
  for (const p of [level.spawn, level.basecamp, ...level.nodes, ...level.roads.flatMap((r) => r.points)]) {
    if (!inside(level, p)) fail(`titik (${p.x}, ${p.z}) di luar arena`)
  }
}

export function validateMission(m: Mission): void {
  validateLevel(m.level)
  const fail = (why: string): never => { throw new Error(`Misi ${m.id}: ${why}`) }
  if (!(m.deadlineMs > 0)) fail('batas waktu harus positif')
  if (m.uavOptions.length === 0) fail('tidak ada UAV yang diizinkan')
  for (const ms of [...Object.values(m.nodeDeadlineMs), ...Object.values(m.minSampledMs)]) {
    if (ms < 0 || ms > m.deadlineMs) fail('waktu per node di luar durasi misi')
  }
  for (const o of m.outages) if (o.fromMs < 0 || o.toMs <= o.fromMs) fail('jadwal pemadaman tidak valid')
}
