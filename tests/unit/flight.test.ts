import { beforeAll, describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { m04 } from '../../content/m04'
import { m05 } from '../../content/m05'
import { profiles } from '../../content/missions'
import { Run } from '../../src/core/run'
import { FIXEDWING } from '../../src/vehicles/uav'
import type { Mission } from '../../src/world/level'
import { initPhysics } from '../../src/world/physics'
import { FORWARD, context, launch, steerUav, stepSeconds, switchVehicle, until } from './driver'

const start = (mission: Mission, uav: 'multirotor' | 'fixedwing') => new Run({ mission: { ...mission, deadlineMs: 5_000_000, nodeDeadlineMs: {} }, uav, profiles, runId: 'test' })

/** Memantau invarian fixed-wing selama satu manuver. */
function watch(run: Run) {
  let last = run.poses().uav
  const seen = { minAirSpeed: Infinity, maxStep: 0, maxAlt: 0, outside: 0 }
  const size = run.config.mission.level.size
  return {
    seen,
    tick: () => {
      const s = run.snapshot().uav
      const p = run.poses().uav
      if (s.y > 0) seen.minAirSpeed = Math.min(seen.minAirSpeed, s.groundSpeed)
      seen.maxStep = Math.max(seen.maxStep, Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z))
      seen.maxAlt = Math.max(seen.maxAlt, p.y)
      if (p.x < 0 || p.z < 0 || p.x > size || p.z > size) seen.outside++
      last = p
    },
  }
}

beforeAll(initPhysics)

describe('T13: fixed-wing', () => {
  it.each([['M04', m04], ['M05', m05]] as const)('%s: pendekatan dari berbagai arah mendarat tanpa berhenti di udara, tanpa keluar peta', (_, mission) => {
    const { basecamp } = mission.level
    for (let k = 0; k < 8; k++) {
      const run = start(mission, 'fixedwing')
      launch(run)
      const w = watch(run)
      const angle = (k * Math.PI) / 4
      const limit = mission.level.size - 120
      const target = { x: Math.max(120, Math.min(limit, basecamp.x + Math.sin(angle) * 320)), z: Math.max(120, Math.min(limit, basecamp.z - Math.cos(angle) * 320)) }
      until(run, () => Math.hypot(run.poses().uav.x - target.x, run.poses().uav.z - target.z) < 40, 90, () => { steerUav(run, target, 90); w.tick() })
      until(run, () => run.snapshot().context === 'APPROACH', 120, () => { steerUav(run, basecamp, 60); w.tick() })
      context(run)
      until(run, () => run.snapshot().uav.phase === 'PAD', 150, w.tick)
      w.tick()
      expect(w.seen.minAirSpeed, `arah ${k}`).toBeGreaterThanOrEqual(FIXEDWING.minSpeed - 1e-9)
      // Pergantian fase uji melewatkan satu pencatatan, sehingga jarak terpanjang adalah dua tick terbang penuh.
      expect(w.seen.maxStep, `arah ${k}`).toBeLessThan((2 * FIXEDWING.maxSpeed) / 60 + 0.05)
      expect(w.seen.outside, `arah ${k}`).toBe(0)
    }
  })

  it('pindah kendali memulai loiter otomatis, orbit bertahan pada radius 60 m', () => {
    const run = start(m04, 'fixedwing')
    launch(run)
    switchVehicle(run)
    expect(run.snapshot().uav.phase).toBe('LOITER')
    stepSeconds(run, 60)
    const o = run.snapshot().uav.orbit!
    let min = Infinity
    let max = 0
    for (let i = 0; i < 60 * 60; i++) {
      run.step()
      const p = run.poses().uav
      const d = Math.hypot(p.x - o.x, p.z - o.z)
      min = Math.min(min, d)
      max = Math.max(max, d)
    }
    expect(min).toBeGreaterThan(52)
    expect(max).toBeLessThan(68)
  })

  it('tanpa input menuju tepi: belok pelindung menjaga pesawat di dalam peta dan radius belok ≥45 m', () => {
    const run = start(m05, 'fixedwing')
    launch(run)
    run.enqueue({ type: 'control', input: FORWARD })
    const w = watch(run)
    let maxTurn = 0
    for (let i = 0; i < 180 * 60; i++) {
      run.step()
      w.tick()
      const u = run.snapshot().uav
      maxTurn = Math.max(maxTurn, Math.abs(u.turnRate) / u.groundSpeed)
    }
    expect(w.seen.outside).toBe(0)
    expect(w.seen.minAirSpeed).toBeGreaterThanOrEqual(FIXEDWING.minSpeed)
    expect(1 / maxTurn).toBeGreaterThanOrEqual(FIXEDWING.turnRadius - 1e-6)
  })
})

describe('multirotor', () => {
  it('tidak menembus klinik setinggi 18 m pada ketinggian rendah, dan melintas setelah naik', () => {
    const mission = { ...m01, level: { ...m01.level, basecamp: { ...m01.level.basecamp, x: 140, z: 137 }, structures: m01.level.structures.filter((s) => !s.id.startsWith('basecamp') && !['house', 'trunk', 'grove'].includes(s.kind)) } }
    const run = start(mission, 'multirotor')
    launch(run)
    const target = { x: 200, z: 137 }
    for (let i = 0; i < 600; i++) { steerUav(run, target, 10); run.step() }
    expect(run.poses().uav.x).toBeLessThan(159)
    expect(run.snapshot().uav.blockedId).toBe('clinic')
    for (let i = 0; i < 1200; i++) { steerUav(run, target, 30); run.step() }
    expect(run.poses().uav.x).toBeGreaterThan(198)
  })

  it('energi habis menurunkan UAV, menggagalkan misi, dan data di UAV tidak terkirim', () => {
    const run = start(m01, 'multirotor')
    launch(run)
    stepSeconds(run, 700)
    expect(run.outcome).toMatchObject({ status: 'FAILED', reason: 'UAV_ENERGY' })
    expect(run.events.filter((e) => e.kind === 'LOW_ENERGY').map((e) => e.reason)).toEqual(['25', '10'])
    expect(run.snapshot().uav.phase).toBe('DOWN')
  })
})
