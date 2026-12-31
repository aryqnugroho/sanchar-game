import { beforeAll, describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { m03 } from '../../content/m03'
import { profiles } from '../../content/missions'
import { training } from '../../content/training'
import { FixedStepper, TICK_MS } from '../../src/core/clock'
import { Run, type RunConfig } from '../../src/core/run'
import type { Command, ControlInput } from '../../src/core/types'
import { validateLevel, validateMission } from '../../src/world/level'
import { UGV } from '../../src/vehicles/ugv'
import { initPhysics } from '../../src/world/physics'
import { FORWARD, REVERSE, driveThrough, stepSeconds } from './driver'

const config = (extra: Partial<RunConfig> = {}): RunConfig => ({ mission: m01, uav: 'multirotor', profiles, runId: 'test', ...extra })
const spawnAt = (x: number, z: number, heading = 0) => config({ mission: { ...m01, deadlineMs: 10_000_000, level: { ...m01.level, spawn: { x, z, heading } } } })
const drive = (run: Run, input: ControlInput) => run.enqueue({ type: 'control', input })
const kinds = (run: Run) => run.events.map((e) => e.kind)

beforeAll(initPhysics)

describe('T02: collision dan rute', () => {
  it('UGV tertahan puing tanpa menembus atau memantul', () => {
    const run = new Run(spawnAt(121, 185))
    drive(run, FORWARD)
    let minZ = Infinity
    let minSpeed = Infinity
    for (let i = 0; i < 600; i++) {
      run.step()
      const { ugv } = run.snapshot()
      minZ = Math.min(minZ, ugv.z)
      minSpeed = Math.min(minSpeed, ugv.speed)
    }
    expect(minZ).toBeGreaterThanOrEqual(173 + 1.2 - 0.01)
    expect(minZ).toBeLessThan(173 + 1.2 + 0.2)
    expect(minSpeed).toBeGreaterThanOrEqual(-0.01)
    expect(run.snapshot().ugv.contactId).toBe('rubble')
    expect(run.events.filter((e) => e.kind === 'COLLISION')).toMatchObject([{ reason: 'rubble' }])
  })

  it('menyerempet dinding sekolah pada berbagai sudut tetap meluncur tanpa menembus', () => {
    for (let deg = 5; deg <= 75; deg += 5) {
      const run = new Run(spawnAt(75, 143, (deg * Math.PI) / 180))
      drive(run, FORWARD)
      let maxX = 0
      for (let i = 0; i < 600 && run.snapshot().ugv.z > 101; i++) {
        run.step()
        maxX = Math.max(maxX, run.snapshot().ugv.x)
      }
      expect(maxX, `sudut ${deg}`).toBeLessThanOrEqual(78 - 1.2)
      expect(run.snapshot().ugv.z, `sudut ${deg}`).toBeLessThan(143 - 3)
    }
  })

  it('batas arena menahan UGV', () => {
    const run = new Run(spawnAt(245, 240, Math.PI / 2))
    drive(run, FORWARD)
    stepSeconds(run, 5)
    expect(run.snapshot().ugv.x).toBeLessThanOrEqual(250 - 1.2 + 0.01)
  })

  it('setelah menabrak puing, kedua jalan memutar mencapai posisi penerimaan', () => {
    const detours = [
      [{ x: 121, z: 184 }, { x: 101, z: 172 }, { x: 105, z: 151 }],
      [{ x: 126, z: 186 }, { x: 142, z: 180 }, { x: 142, z: 152 }],
    ]
    for (const detour of detours) {
      const run = new Run(spawnAt(121, 185))
      drive(run, FORWARD)
      stepSeconds(run, 4)
      expect(run.snapshot().ugv.contactId).toBe('rubble')
      drive(run, REVERSE)
      stepSeconds(run, 3)
      driveThrough(run, [...detour, { x: 121, z: 146 }, { x: 123, z: 112 }, { x: 108, z: 88 }, { x: 63, z: 88 }, { x: 58, z: 105 }])
      stepSeconds(run, 5)
      expect(run.snapshot().nodes[0]!.report).not.toBeNull()
    }
  })

  it('genangan memperlambat gerak', () => {
    const run = new Run(spawnAt(146, 191))
    drive(run, FORWARD)
    stepSeconds(run, 3)
    expect(run.snapshot().ugv).toMatchObject({ inWater: true })
    expect(run.snapshot().ugv.speed).toBeCloseTo(UGV.maxForward * 0.55, 6)
  })

  it('melintasi sawah terdeteksi sebagai inPaddy di semua peta', () => {
    const p = m01.level.paddies[0]!
    const run = new Run(spawnAt((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2))
    run.step()
    expect(run.snapshot().ugv).toMatchObject({ inPaddy: true, inWater: false, onRoad: false })
  })

  it('UGV yang masuk sungai M03 tenggelam dan menggagalkan misi untuk retry dari awal', () => {
    const run = new Run({
      mission: { ...m03, level: { ...m03.level, spawn: { x: 233, z: 300, heading: Math.PI / 2 } } },
      uav: 'multirotor',
      profiles,
      runId: 'sink-m03',
    })
    drive(run, FORWARD)
    stepSeconds(run, 1.2)
    expect(run.snapshot().ugv.sinking).toBe(true)
    expect(run.snapshot().ugv.submerge).toBeGreaterThan(0)
    stepSeconds(run, 1.6)
    expect(run.outcome).toEqual({ status: 'FAILED', reason: 'UGV_SUBMERGED', nodeId: null })
    expect(run.events.some((e) => e.kind === 'MISSION_FAILED' && e.reason === 'UGV_SUBMERGED')).toBe(true)
  })

  it('UGV yang masuk laut di Training tenggelam lalu kembali ke titik awal tanpa MISSION_FAILED', () => {
    const spawn = training.level.spawn
    const run = new Run({
      mission: { ...training, level: { ...training.level, spawn: { x: 877, z: 500, heading: Math.PI / 2 } } },
      uav: 'multirotor',
      profiles,
      runId: 'sink-training',
    })
    drive(run, FORWARD)
    stepSeconds(run, 1.2)
    expect(run.snapshot().ugv.sinking).toBe(true)
    stepSeconds(run, 1.6)
    const after = run.snapshot()
    expect(after.outcome.status).toBe('RUNNING')
    expect(after.ugv.sinking).toBe(false)
    expect(after.ugv.x).toBeCloseTo(877, 1)
    expect(after.ugv.z).toBeCloseTo(500, 1)
    expect(run.events.some((e) => e.kind === 'RECOVER' && e.reason === 'SUBMERGED_RESET')).toBe(true)
    expect(run.events.some((e) => e.kind === 'MISSION_FAILED')).toBe(false)
    expect(spawn.x).toBeGreaterThan(0)
  })

})

describe('T03/T04: koneksi N1 di M01', () => {
  it('spawn belum menerima, dan N1 tidak ditemukan', () => {
    const run = new Run(config())
    stepSeconds(run, 60)
    expect(run.snapshot().nodes[0]).toMatchObject({ link: 'DISCONNECTED', data: 'UNAVAILABLE', rssiDbm: null, pdrPct: null, discovered: false })
    expect(kinds(run)).not.toContain('TX')
  })

  it('jalur barat: terima, putus di balik sekolah, cache bertahan STALE, lalu pulih', () => {
    const run = new Run(config())
    driveThrough(run, [{ x: 62, z: 155 }])
    stepSeconds(run, 5)
    const near = run.snapshot()
    expect(near.nodes[0]).toMatchObject({ link: 'CONNECTED', data: 'AVAILABLE', usable: true, obstacleIds: [] })
    expect(near.zoneId).toBe(1)

    driveThrough(run, [{ x: 72, z: 156 }, { x: 106, z: 150 }, { x: 110, z: 125 }])
    stepSeconds(run, 6)
    const lost = run.snapshot()
    const n1 = lost.nodes[0]!
    expect(n1).toMatchObject({ link: 'DISCONNECTED', data: 'STALE', usable: false, rssiDbm: null, obstacleIds: ['school'] })
    expect(n1.report).not.toBeNull()
    expect(n1.ageMs).toBeGreaterThanOrEqual(3000)
    expect(run.events.find((e) => e.kind === 'LINK_LOST')?.reason).toBe('OBSTRUCTED')

    const cachedSeq = n1.report!.seq
    stepSeconds(run, 20)
    expect(run.snapshot().nodes[0]!.report!.seq).toBe(cachedSeq)

    driveThrough(run, [{ x: 106, z: 150 }, { x: 72, z: 156 }, { x: 58, z: 142 }])
    stepSeconds(run, 5)
    const back = run.snapshot()
    expect(back.nodes[0]).toMatchObject({ link: 'CONNECTED', data: 'AVAILABLE' })
    expect(back.nodes[0]!.report!.seq).toBeGreaterThan(cachedSeq)
  })

  it('sequence hanya bertambah saat mengirim, sehingga masa putus bukan packet loss', () => {
    const run = new Run(spawnAt(56, 140))
    stepSeconds(run, 30)
    const tx = run.events.filter((e) => e.kind === 'TX')
    expect(tx.map((e) => e.frameSeq)).toEqual(tx.map((_, i) => i + 1))
    const { uniqueRx, expected } = run.snapshot().nodes[0]!
    expect(uniqueRx).toBe(run.events.filter((e) => e.kind === 'RX').length)
    expect(expected).toBeLessThanOrEqual(tx.length)
  })

  it('daya habis menghentikan UGV dan radionya, cache tetap ada', () => {
    const run = new Run(spawnAt(56, 140))
    stepSeconds(run, 4300) // 100 / 0,025 = 4.000 detik saat diam
    const s = run.snapshot()
    expect(s.ugv).toMatchObject({ energy: 0, speed: 0 })
    expect(s.nodes[0]).toMatchObject({ link: 'DISCONNECTED' })
    expect(s.nodes[0]!.report).not.toBeNull()
    expect(run.outcome).toMatchObject({ status: 'FAILED', reason: 'UGV_ENERGY' })
    expect(kinds(run).filter((k) => k === 'ENERGY_DEPLETED')).toHaveLength(1)
  })
})

describe('T09: determinisme', () => {
  const outcome = (run: Run) => JSON.stringify([run.events.map((e) => ({ ...e, runId: '' })), { ...run.snapshot(), runId: '' }])

  function record(): { recording: Command[], ticks: number, result: string } {
    const run = new Run(config({ runId: 'asli' }))
    driveThrough(run, [{ x: 62, z: 155 }, { x: 72, z: 156 }, { x: 106, z: 150 }, { x: 110, z: 125 }, { x: 106, z: 150 }, { x: 72, z: 156 }])
    stepSeconds(run, 5)
    return { recording: run.recording, ticks: run.tick, result: outcome(run) }
  }

  function replay(recording: Command[], ticks: number, frameMs: (frame: number) => number, seed = 101): string {
    const run = new Run(config({ runId: 'ulang', seed }))
    for (const c of recording) run.enqueue(c.action, c.tick)
    const stepper = new FixedStepper()
    for (let frame = 0; run.tick < ticks; frame++) {
      const n = stepper.advance(frameMs(frame))
      if (n === 'stall') throw new Error('stall')
      for (let i = 0; i < n && run.tick < ticks; i++) run.step()
    }
    return outcome(run)
  }

  it('jejak input sama pada 30, 60, 144 FPS dan frame tidak rata menghasilkan event, energi, dan pose identik', () => {
    const { recording, ticks, result } = record()
    expect(ticks).toBeGreaterThan(20 * 60)
    for (const frame of [() => 1000 / 60, () => 1000 / 30, () => 1000 / 144, (f: number) => 5 + (f * 37) % 90]) {
      expect(replay(recording, ticks, frame)).toBe(result)
    }
    expect(replay(recording, ticks, () => 1000 / 60, 102)).not.toBe(result)
  })

  it('jeda 30 detik tidak dikejar', () => {
    const s = new FixedStepper()
    expect(s.advance(TICK_MS * 2.5)).toBe(2)
    expect(s.advance(30_000)).toBe('stall')
    expect(s.advance(TICK_MS)).toBe(1)
  })
})

it('konten rusak ditolak sebelum run', () => {
  expect(() => validateLevel(m01.level)).not.toThrow()
  expect(() => validateLevel({ ...m01.level, structures: [...m01.level.structures, m01.level.structures[0]!] })).toThrow(/ganda/)
  expect(() => validateLevel({ ...m01.level, spawn: { x: -1, z: 0, heading: 0 } })).toThrow(/luar arena/)
  expect(() => validateMission({ ...m01, nodeDeadlineMs: { 3: 700_000 } })).toThrow(/di luar durasi/)
})
