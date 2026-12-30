import { beforeAll, describe, expect, it } from 'vitest'
import { missions, profiles } from '../../content/missions'
import { m01 } from '../../content/m01'
import { m02 } from '../../content/m02'
import { m03 } from '../../content/m03'
import { m04 } from '../../content/m04'
import { m05 } from '../../content/m05'
import { Run, type RunConfig } from '../../src/core/run'
import type { Command, UavType } from '../../src/core/types'
import type { Mission } from '../../src/world/level'
import { initPhysics } from '../../src/world/physics'
import { complete, launch, route, seconds, steerUav, stepSeconds, switchVehicle, until } from './driver'
import { M01_STOPS, collect, solve, solveByLanding, solveRelay } from './solve'

const start = (mission: Mission, extra: Partial<RunConfig> = {}) =>
  new Run({ mission, uav: mission.uavOptions[0]!, profiles, runId: 'test', ...extra })

beforeAll(initPhysics)

describe('T07/T15: dua strategi M01', () => {
  it('rute A: UAV ditahan di antara UGV dan posko, laporan mengalir langsung saat UGV berkeliling', () => {
    const run = start(m01)
    solveRelay(run)
    expect(run.ledger.every((e) => e.path === 'WIRELESS')).toBe(true)
    expect(run.badge()).toBe(true)
    expect(seconds(run)).toBeLessThan(300)
  })

  it('rute B: Hop 3 mati, seluruh laporan dari cache UGV diserahkan di pad tanpa ganda', () => {
    const run = start(m01, { fixtures: { baseOff: true } })
    solveByLanding(run)
    expect(run.ledger.map((e) => e.path)).toEqual(['LOCAL', 'LOCAL', 'LOCAL'])
    expect(new Set(run.ledger.map((e) => e.key)).size).toBe(3)
    const landed = run.events.find((e) => e.kind === 'LANDED')!
    expect(run.ledger[0]!.ingestMs - landed.timeMs).toBeGreaterThanOrEqual(2000)
  })

  it('tidak dapat dimenangkan dari titik awal', () => {
    const run = start(m01)
    launch(run)
    stepSeconds(run, 60)
    expect(run.ledger).toHaveLength(0)
    expect(run.snapshot().nodes.every((n) => n.data === 'UNAVAILABLE')).toBe(true)
  })
})

describe('T15: misi P2 dengan konfigurasi normal', () => {
  it('M02: SHM harus diambil setelah inspeksi kedua, sampel sebelum detik 60 tidak memenuhi syarat', () => {
    const run = solve(m02, 'multirotor')
    expect(run.ledger.filter((e) => e.report.nodeId === 1).at(-1)!.report.sampledMs).toBeGreaterThan(60_000)
    expect(complete(run)).toBe(true)

    const early = start(m02)
    early.step()
    const ledger = [{ key: '1/N1-boot-1/5', ingestMs: 50_000, path: 'WIRELESS' as const, report: { nodeId: 1 as const, bootId: 'N1-boot-1', seq: 5, sampledMs: 40_000, ugvRxMs: 40_030, decision: 'WASPADA', features: {} } }]
    early.ledger.push(...ledger)
    expect(early.snapshot().nodes[0]!.done).toBe(false)
  })

  it('M03: N3 diterima dari tepian barat, wireless mati, kemenangan lewat penyerahan lokal', () => {
    const run = solve(m03, 'multirotor')
    expect(run.events.some((e) => e.kind === 'BASE_UP')).toBe(false)
    expect(run.ledger.every((e) => e.path === 'LOCAL')).toBe(true)
    expect(complete(run)).toBe(true)
  })

  it('M03: sungai tidak bisa diseberangi UGV', () => {
    expect(() => route(m03.level, m03.level.spawn, { x: 300, z: 300 })).toThrow(/tidak terjangkau/)
  })

  it('M04: fixed-wing menerima laporan saat loiter lalu mengantar langsung', () => {
    const run = solve(m04, 'fixedwing')
    expect(run.snapshot().goals.loiter).toBe(true)
    expect(run.badge()).toBe(true)
  })

  it.each<UavType>(['multirotor', 'fixedwing'])('M05 dengan %s: VICTIM sebelum detik 90', (uav) => {
    const run = solve(m05, uav)
    expect(run.ledger.find((e) => e.report.nodeId === 3)!.ingestMs).toBeLessThanOrEqual(90_000)
    expect(complete(run)).toBe(true)
  })

  it('M05: melewati tenggat VICTIM menggagalkan misi pada detik 90', () => {
    const run = start(m05)
    stepSeconds(run, 91)
    expect(run.outcome).toEqual({ status: 'FAILED', reason: 'NODE_DEADLINE', nodeId: 3 })
    expect(run.tick / 60).toBeCloseTo(90, 0)
  })
})

describe('tata letak', () => {
  it.each(missions.map((m) => [m.id, m] as const))('%s: setiap sensor bisa didekati ≤10 m, kecuali sensor seberang M03', (_, m) => {
    for (const n of m.level.nodes) {
      if (m.id === 'M03' && n.id === 3) continue
      const spots = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: n.x + Math.sin((k * Math.PI) / 4) * 7, z: n.z + Math.cos((k * Math.PI) / 4) * 7 }))
      expect(spots.some((p) => { try { return route(m.level, m.level.spawn, p).length > 0 } catch { return false } }), `N${n.id}`).toBe(true)
    }
  })

  it.each(missions.map((m) => [m.id, m] as const))('%s: koridor jalan bebas collider kecuali penutup yang disengaja', (_, m) => {
    const blockers = new Set<string>()
    for (const road of m.level.roads) for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!
      const b = road.points[i]!
      for (let t = 0; t <= 1; t += 0.01) {
        const x = a.x + (b.x - a.x) * t
        const z = a.z + (b.z - a.z) * t
        for (const s of m.level.structures) {
          if (s.collider && Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)) < road.width / 2 - 0.5) blockers.add(s.id)
        }
      }
    }
    const intended: Record<string, string[]> = { M01: ['rubble'], M02: ['street-rubble-1', 'street-rubble-2', 'street-rubble-3'], M03: ['river'] }
    expect([...blockers].filter((id) => !(intended[m.id] ?? []).includes(id))).toEqual([])
  })
})

describe('T09: determinisme dengan dua kendaraan', () => {
  it('pemutaran ulang jejak input menghasilkan event, buku server, dan energi identik', () => {
    const run = start(m01)
    launch(run)
    until(run, () => run.poses().uav.x > 90, 60, () => steerUav(run, { x: 105, z: 160 }, 45))
    switchVehicle(run)
    collect(run, [M01_STOPS[0]!])
    stepSeconds(run, 10)
    const result = (r: Run) => JSON.stringify([r.events, r.ledger, r.snapshot()])
    const again = start(m01)
    for (const c of run.recording as Command[]) again.enqueue(c.action, c.tick)
    while (again.tick < run.tick) again.step()
    expect(run.ledger.length).toBeGreaterThan(0)
    expect(result(again)).toBe(result(run))
  })
})
