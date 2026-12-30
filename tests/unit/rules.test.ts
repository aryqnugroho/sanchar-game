import { beforeAll, describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { m02 } from '../../content/m02'
import { m05 } from '../../content/m05'
import { profiles } from '../../content/missions'
import { Run } from '../../src/core/run'
import type { NodeId } from '../../src/core/types'
import { badgeEarned, eligible, judge, score, totalScore, type Facts } from '../../src/missions/rules'
import type { LedgerEntry } from '../../src/simulation/protocol/base'
import { initPhysics } from '../../src/world/physics'
import { FORWARD, REVERSE, context, stepSeconds, until } from './driver'

const entry = (nodeId: NodeId, sampledMs: number, ingestMs: number, path: 'WIRELESS' | 'LOCAL' = 'WIRELESS'): LedgerEntry =>
  ({ key: `${nodeId}/a/${sampledMs}`, ingestMs, path, report: { nodeId, bootId: 'a', seq: 1, sampledMs, ugvRxMs: sampledMs, decision: 'WASPADA', features: {} } })
const facts = (ledger: LedgerEntry[], extra: Partial<Facts> = {}): Facts => ({ nowMs: 100_000, ledger, onUav: [], loiterReceipt: false, uavDown: false, ugvEnergy: 50, ...extra })
const all = [entry(1, 1000, 5000), entry(2, 1000, 5000), entry(3, 1000, 5000)]

beforeAll(initPhysics)

describe('T10: hasil dan skor', () => {
  it('contoh GDD 100, 82, 91, 76, 95 menghasilkan 91 A', () => {
    expect(totalScore({ C: 100, F: 82, Q: 91, E: 76, S: 95 })).toEqual({ total: 91, rank: 'A' })
    expect([95, 85, 75, 60, 59].map((v) => totalScore({ C: v, F: v, Q: v, E: v, S: v }).rank)).toEqual(['S', 'A', 'B', 'C', 'D'])
  })

  it('penerimaan tepat pada tenggat dihitung, setelahnya tidak', () => {
    const at = (ms: number) => [...all.slice(0, 2), entry(3, 1000, ms)]
    expect(judge(m01, facts(at(300_000), { nowMs: 300_000 }))).toEqual({ status: 'COMPLETE' })
    expect(judge(m01, facts(all.slice(0, 2), { nowMs: 300_000 }))).toEqual({ status: 'FAILED', reason: 'DEADLINE', nodeId: 3 })
    expect(judge(m05, facts(at(90_000), { nowMs: 90_000 }))).toEqual({ status: 'COMPLETE' })
    expect(eligible(m05, at(90_001), 3)).toHaveLength(0)
  })

  it('kemenangan pada tick yang sama dengan energi habis tetap menang', () => {
    expect(judge(m01, facts(all, { uavDown: true, ugvEnergy: 0 }))).toEqual({ status: 'COMPLETE' })
    expect(judge(m01, facts(all.slice(0, 2), { uavDown: true }))).toMatchObject({ reason: 'UAV_ENERGY' })
  })

  it('daya UGV habis hanya menggagalkan bila laporan yang kurang belum berada di UAV', () => {
    expect(judge(m01, facts(all.slice(0, 2), { ugvEnergy: 0 }))).toMatchObject({ reason: 'UGV_ENERGY', nodeId: 3 })
    expect(judge(m01, facts(all.slice(0, 2), { ugvEnergy: 0, onUav: [all[2]!.report] }))).toEqual({ status: 'RUNNING' })
  })

  it('M02: sampel sebelum detik 60 tidak memenuhi syarat', () => {
    expect(judge(m02, facts(all)).status).toBe('RUNNING')
    expect(judge(m02, facts([...all, entry(1, 90_000, 95_000)])).status).toBe('COMPLETE')
  })

  it('kebaruan memakai versi terbaru yang memenuhi syarat, data hilang bernilai nol', () => {
    const s = score({ mission: m01, ledger: [entry(1, 9000, 50_000)], wifiPdr: { 1: 100, 2: null }, sikPdr: 80, elapsedMs: 150_000, energy: { ugv: 80, uav: 60 }, collisions: 2, recoveries: 1 })
    expect(s.components.C).toBeCloseTo(33.333, 2)
    expect(s.components.F).toBeCloseTo((100 * (1 - 41 / 180)) / 3, 6)
    expect(s.components.Q).toBeCloseTo((100 / 3 + 80) / 2, 6)
    expect(s.components.E).toBeCloseTo(25 + 35, 6)
    expect(s.components.S).toBe(80)
  })

  it('lencana', () => {
    expect(badgeEarned(m02, [entry(1, 95_000, 139_000)], false)).toBe(true)
    expect(badgeEarned(m02, [entry(1, 95_000, 141_000)], false)).toBe(false)
    expect(badgeEarned(m05, [entry(3, 1000, 45_000)], false)).toBe(true)
    expect(badgeEarned(m05, [entry(3, 1000, 45_001)], false)).toBe(false)
  })
})

it('pemulihan UGV: ditawarkan setelah 3 detik mendorong, mundur 2,5 detik, mengurangi keselamatan', () => {
  const run = new Run({ mission: { ...m01, level: { ...m01.level, spawn: { x: 121, z: 185, heading: 0 } } }, uav: 'multirotor', profiles, runId: 'test' })
  run.enqueue({ type: 'control', input: FORWARD })
  until(run, () => run.snapshot().context === 'RECOVER', 20)
  const stuck = run.poses().ugv
  context(run)
  stepSeconds(run, 2.4)
  expect(run.snapshot().ugv.recovering).toBe(true)
  stepSeconds(run, 0.2)
  const s = run.snapshot()
  expect(s.ugv).toMatchObject({ recovering: false })
  expect(s.ugv.z).toBeGreaterThan(stuck.z + 5)
  expect(run.recoveries).toBe(1)
  expect(run.score().components.S).toBe(85) // satu tabrakan, satu pemulihan
  run.enqueue({ type: 'control', input: REVERSE })
  stepSeconds(run, 1)
  expect(run.snapshot().context).toBeNull()
})
