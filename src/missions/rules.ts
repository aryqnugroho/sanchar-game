import { type NodeId, type Report } from '../core/types'
import type { LedgerEntry } from '../simulation/protocol/base'
import type { Mission } from '../world/level'

export type FailReason = 'DEADLINE' | 'NODE_DEADLINE' | 'UAV_ENERGY' | 'UGV_ENERGY' | 'UGV_SUBMERGED'
export type Outcome = { status: 'RUNNING' } | { status: 'COMPLETE' } | { status: 'FAILED', reason: FailReason, nodeId: NodeId | null }

const meetsSample = (m: Mission, r: Report) => r.sampledMs >= (m.minSampledMs[r.nodeId] ?? 0)

/** Entri server yang memenuhi syarat misi untuk satu node. */
export const eligible = (m: Mission, ledger: readonly LedgerEntry[], id: NodeId): LedgerEntry[] =>
  ledger.filter((e) => e.report.nodeId === id && meetsSample(m, e.report) && e.ingestMs <= (m.nodeDeadlineMs[id] ?? m.deadlineMs))

export interface Facts {
  nowMs: number
  ledger: readonly LedgerEntry[]
  onUav: readonly Report[]
  loiterReceipt: boolean
  uavDown: boolean
  ugvEnergy: number
  ugvSubmerged?: boolean
}

export function objectives(m: Mission, f: Pick<Facts, 'ledger' | 'loiterReceipt'>) {
  const nodes = m.level.nodes.map((n) => ({ id: n.id, done: eligible(m, f.ledger, n.id).length > 0 }))
  return {
    nodes,
    local: m.needsLocal ? f.ledger.some((e) => e.path === 'LOCAL' && eligible(m, f.ledger, e.report.nodeId).includes(e)) : null,
    loiter: m.needsLoiter ? f.loiterReceipt : null,
  }
}

/** Keberhasilan dinilai lebih dahulu, sehingga penerimaan tepat pada tenggat tetap dihitung. */
export function judge(m: Mission, f: Facts): Outcome {
  const o = objectives(m, f)
  if (o.nodes.every((n) => n.done) && o.local !== false && o.loiter !== false) return { status: 'COMPLETE' }
  const missing = o.nodes.filter((n) => !n.done).map((n) => n.id)
  const late = missing.find((id) => m.nodeDeadlineMs[id] !== undefined && f.nowMs >= m.nodeDeadlineMs[id]!)
  if (late) return { status: 'FAILED', reason: 'NODE_DEADLINE', nodeId: late }
  if (f.nowMs >= m.deadlineMs) return { status: 'FAILED', reason: 'DEADLINE', nodeId: missing[0] ?? null }
  if (f.uavDown) return { status: 'FAILED', reason: 'UAV_ENERGY', nodeId: null }
  if (f.ugvSubmerged) return { status: 'FAILED', reason: 'UGV_SUBMERGED', nodeId: null }
  if (f.ugvEnergy <= 0) {
    // Tanpa radio UGV, hanya laporan yang sudah ada di UAV atau server yang masih bisa dipakai.
    const lost = missing.find((id) => !f.onUav.some((r) => r.nodeId === id && meetsSample(m, r)))
    if (lost || o.loiter === false) return { status: 'FAILED', reason: 'UGV_ENERGY', nodeId: lost ?? null }
  }
  return { status: 'RUNNING' }
}

export interface ScoreInput {
  mission: Mission
  ledger: readonly LedgerEntry[]
  /** PDR observasi, null berarti tanpa pengamatan */
  wifiPdr: Partial<Record<NodeId, number | null>>
  sikPdr: number | null
  elapsedMs: number
  energy: { ugv: number, uav: number }
  collisions: number
  recoveries: number
}

export interface Components { C: number, F: number, Q: number, E: number, S: number }
export type Rank = 'S' | 'A' | 'B' | 'C' | 'D'
export interface Score { components: Components, total: number, rank: Rank }

/** Aturan skor GDD §6. v2: rumus sama, tetapi kelajuan kendaraan dan tenggat misi berubah, sehingga skor v1 tidak sebanding. */
export const SCORE_VERSION = 2

const pct = (v: number) => Math.max(0, Math.min(100, v))
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

export function totalScore(c: Components): Pick<Score, 'total' | 'rank'> {
  const total = Math.round(0.4 * c.C + 0.2 * c.F + 0.15 * c.Q + 0.15 * c.E + 0.1 * c.S)
  return { total, rank: total >= 95 ? 'S' : total >= 85 ? 'A' : total >= 75 ? 'B' : total >= 60 ? 'C' : 'D' }
}

export function score(i: ScoreInput): Score {
  const ids = i.mission.level.nodes.map((n) => n.id)
  const newest = ids.map((id) => eligible(i.mission, i.ledger, id).reduce<LedgerEntry | null>((a, b) => (!a || b.report.sampledMs > a.report.sampledMs ? b : a), null))
  const components: Components = {
    C: (100 * newest.filter(Boolean).length) / ids.length,
    F: mean(newest.map((e) => (e ? 100 * Math.max(0, 1 - (e.ingestMs - e.report.sampledMs) / 180_000) : 0))),
    Q: pct(mean([mean(ids.map((id) => i.wifiPdr[id] ?? 0)), i.sikPdr ?? 0])),
    E: pct(0.5 * 100 * (1 - i.elapsedMs / i.mission.deadlineMs) + 0.5 * mean([i.energy.ugv, i.energy.uav])),
    S: pct(100 - 5 * i.collisions - 10 * i.recoveries),
  }
  return { components, ...totalScore(components) }
}

export function badgeEarned(m: Mission, ledger: readonly LedgerEntry[], overlapSeen: boolean): boolean {
  const b = m.badge
  if (!b) return false
  switch (b.kind) {
    case 'OVERLAP': return overlapSeen
    case 'ALL_WIRELESS': return ledger.length > 0 && ledger.every((e) => e.path === 'WIRELESS')
    case 'EARLY': return eligible(m, ledger, b.nodeId).some((e) => e.ingestMs <= b.byMs)
    case 'FRESH': {
      const e = eligible(m, ledger, b.nodeId).at(-1)
      return e !== undefined && e.ingestMs - e.report.sampledMs <= b.withinMs
    }
  }
}
