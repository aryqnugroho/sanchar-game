import { beforeAll, describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { profiles } from '../../content/missions'
import { Run, type RunConfig } from '../../src/core/run'
import type { Report } from '../../src/core/types'
import { Server, UavInventory } from '../../src/simulation/protocol/base'
import { SikSchedule, crc32, decodeFrame, encodeFrame, sikState } from '../../src/simulation/protocol/sik'
import { FlowStats } from '../../src/simulation/qos/flow'
import { evaluateLink } from '../../src/simulation/rf/propagation'
import type { Mission } from '../../src/world/level'
import { initPhysics } from '../../src/world/physics'
import { context, fetchReports, hasOnUav, land, launch, steerUav, stepSeconds, switchVehicle, until } from './driver'

const report = (nodeId: 1 | 2 | 3, seq: number, bootId = 'a'): Report => ({ nodeId, bootId, seq, sampledMs: seq * 1000, ugvRxMs: seq * 1000 + 30, decision: 'WASPADA', features: {} })

/** M01 dengan UGV langsung di zona overlap N2+N3 */
const overlap: Mission = { ...m01, level: { ...m01.level, spawn: { x: 191, z: 118, heading: 0 } } }
/** M01 dengan UGV hanya di dekat N3 */
const onlyN3: Mission = { ...m01, level: { ...m01.level, spawn: { x: 205, z: 165, heading: 0 } } }
const start = (mission: Mission, extra: Partial<RunConfig> = {}) => new Run({ mission, uav: 'multirotor', profiles, runId: 'test', ...extra })
const count = (run: Run, kind: string) => run.events.filter((e) => e.kind === kind).length

beforeAll(initPhysics)

describe('Hop 2: SiK', () => {
  it('RF03: 100 m LOS tanpa shadowing', () => {
    const s = evaluateLink({ x: 0, y: 1, z: 0 }, { x: 100, y: 1, z: 0 }, { hits: () => [] }, profiles.sik, 0)
    expect(s.rssiDbm).toBeCloseTo(-78, 3)
    expect(s.snrDb).toBeCloseTo(30, 3)
  })

  it('RF09: batas CONNECTED, DEGRADED, DISCONNECTED', () => {
    expect([2999, 3000, 5999, 6000].map((t) => sikState(0, t))).toEqual(['CONNECTED', 'DEGRADED', 'DEGRADED', 'DISCONNECTED'])
    expect(sikState(null, 9999)).toBe('WAITING')
  })

  it('CRC-32 IEEE dan frame rusak ditolak', () => {
    expect(crc32('123456789')).toBe(0xcbf43926)
    const line = encodeFrame({ ugv: 'UGV-01', boot: 'b', seq: 1, sentMs: 5, report: report(1, 3) })
    expect(line).toMatch(/^@SIK\|[0-9A-F]{8}\|\{.*\}\n$/)
    expect(decodeFrame(line)).toMatchObject({ frame: { seq: 1, report: { nodeId: 1 } } })
    expect(decodeFrame(line.replace('UGV-01', 'UGV-02'))).toEqual({ error: 'CRC' })
    expect(decodeFrame(line.slice(0, -1))).toEqual({ error: 'FRAMING' })
    const json = '{"ugv":1}'
    expect(decodeFrame(`@SIK|${crc32(json).toString(16).toUpperCase().padStart(8, '0')}|${json}\n`)).toEqual({ error: 'SCHEMA' })
  })

  it('jadwal: versi baru didahulukan, setiap node mendapat giliran paling lambat setelah dua giliran lain', () => {
    const s = new SikSchedule()
    const order: number[] = []
    for (let turn = 0; turn < 30; turn++) {
      // N1 selalu membawa versi baru, N2 dan N3 lama
      const rows = [report(1, turn + 1), report(2, 1), report(3, 1)].map((r) => ({ key: `${r.nodeId}/${r.seq}`, report: r }))
      order.push(s.pick(rows)!.nodeId)
    }
    for (const id of [1, 2, 3]) for (let i = 0; i + 3 <= order.length; i++) expect(order.slice(i, i + 3)).toContain(id)
  })

  it('T06/RF11: heartbeat tanpa data menghidupkan link tetapi tidak menambah laporan', () => {
    const run = start(m01)
    launch(run)
    stepSeconds(run, 15)
    const s = run.snapshot()
    expect(s.sik).toMatchObject({ state: 'CONNECTED', reportsRx: 0 })
    expect(s.sik.heartbeatsRx).toBeGreaterThan(3)
    expect(s.nodes.every((n) => n.delivery === 'NONE')).toBe(true)
    expect(run.ledger).toHaveLength(0)
  })

  it('T06: hanya N3 tersedia, UAV menerimanya, dan ACK UAV tidak dihitung sebagai penerimaan posko', () => {
    const run = start(onlyN3, { fixtures: { baseOff: true } })
    until(run, () => run.snapshot().nodes[2]!.report !== null, 30)
    launch(run)
    fetchReports(run, [3], 30)
    until(run, () => run.snapshot().sik.ack === 'FRESH', 20)
    expect(run.snapshot().nodes.map((n) => n.delivery)).toEqual(['NONE', 'NONE', 'ON_UAV'])
    expect(run.ledger).toHaveLength(0)
  })

  it('jarak antarframe paling sedikit 700 ms setelah akhir frame sebelumnya', () => {
    const run = start(overlap)
    launch(run)
    stepSeconds(run, 40)
    const tx = run.events.filter((e) => e.kind === 'TX' && e.hop === 'sik').map((e) => e.timeMs)
    expect(tx.length).toBeGreaterThan(20)
    for (let i = 1; i < tx.length; i++) expect(tx[i]! - tx[i - 1]!).toBeGreaterThanOrEqual(1050 - 0.001)
  })

  it('rute C: gangguan paksa memutus SiK, cache UGV tetap diperbarui, lalu pulih tanpa mengulang run', () => {
    const run = start(overlap, { fixtures: { sik: { jamming: [{ fromMs: 40_000, toMs: 55_000 }] } } })
    launch(run)
    until(run, () => run.tick >= 39 * 60, 60, () => steerUav(run, { x: 150, z: 160 }, 40))
    expect(run.snapshot().sik.state).toBe('CONNECTED')
    const before = run.snapshot().nodes[1]!.report!.seq
    until(run, () => run.tick >= 54 * 60, 60, () => steerUav(run, { x: 150, z: 160 }, 40))
    const lost = run.snapshot()
    expect(lost.sik).toMatchObject({ state: 'DISCONNECTED', rssiDbm: null, snrDb: null })
    expect(lost.nodes[1]!.report!.seq).toBeGreaterThan(before)
    until(run, () => run.snapshot().sik.state === 'CONNECTED', 6, () => steerUav(run, { x: 150, z: 160 }, 40))
  })

  it('frame rusak terhitung CRC error tanpa mengubah inventori, dan RX-only tidak pernah membalas', () => {
    const run = start(onlyN3, { fixtures: { sik: { rxOnly: true, corruptSeq: Array.from({ length: 400 }, (_, i) => i + 1) } } })
    launch(run)
    stepSeconds(run, 20)
    const { sik } = run.snapshot()
    expect(sik.crcErrors).toBeGreaterThan(5)
    expect(sik).toMatchObject({ state: 'WAITING', ack: 'N/A', pdrPct: null })
    expect(count(run, 'UAV_ACK')).toBe(0)
  })
})

describe('T05: parkir dan pergantian kendaraan', () => {
  it('UGV parkir di zona 6 tetap memperbarui cache, multirotor menahan posisi sambil memakai energi', () => {
    const run = start(overlap)
    stepSeconds(run, 6)
    expect(run.snapshot().zoneId).toBe(6)
    launch(run)
    const seq = run.snapshot().nodes[1]!.report!.seq
    stepSeconds(run, 10)
    expect(run.snapshot().nodes[1]!.report!.seq).toBeGreaterThan(seq)
    switchVehicle(run)
    stepSeconds(run, 2)
    const held = run.snapshot().uav
    stepSeconds(run, 20)
    const { uav } = run.snapshot()
    expect(Math.hypot(uav.x - held.x, uav.y - held.y, uav.z - held.z)).toBeLessThan(0.05)
    expect(uav.energy).toBeCloseTo(held.energy - 20 * 0.16, 2)
  })
})

describe('Hop 3: posko', () => {
  it('RF10/T07: ACK pertama hilang, versi sama dikirim ulang, satu entri dan waktu pertama tetap', () => {
    const run = start(onlyN3, { fixtures: { dropServerAcks: 1 } })
    until(run, () => run.snapshot().nodes[2]!.report !== null, 30)
    switchVehicle(run)
    context(run)
    until(run, () => run.ledger.length === 1, 30)
    const first = structuredClone(run.ledger[0]!)
    expect(run.snapshot().nodes[2]!.delivery).toBe('PENDING_ACK')
    until(run, () => count(run, 'SERVER_DUPLICATE') === 1, 6)
    expect(run.ledger.filter((e) => e.key === first.key)).toEqual([first])
    const tx = run.events.filter((e) => e.kind === 'BASE_TX' && e.reportKey === first.key)
    expect(tx[1]!.timeMs - tx[0]!.timeMs).toBeGreaterThanOrEqual(2000)
    until(run, () => run.events.some((e) => e.kind === 'SERVER_ACK' && e.reportKey === first.key), 3)
  })

  it('RF12: putus saat transit sebelum ingest, antrean bertahan, lalu diterima lokal setelah 2 detik penuh', () => {
    const run = start({ ...onlyN3, outages: [] })
    until(run, () => run.snapshot().nodes[2]!.report !== null, 30)
    switchVehicle(run)
    context(run)
    until(run, () => count(run, 'BASE_TX') === 1, 30)
    run.config.mission.outages.push({ fromMs: 0, toMs: 10_000_000 })
    stepSeconds(run, 0.5)
    expect(run.events.some((e) => e.kind === 'ACK_LOST' && e.reason === 'BEFORE_INGEST')).toBe(true)
    expect(run.ledger).toHaveLength(0)
    expect(hasOnUav(run, [3])).toBe(true)
    land(run, 30)
    const landedMs = run.events.find((e) => e.kind === 'LANDED')!.timeMs
    stepSeconds(run, 1.9)
    expect(run.ledger).toHaveLength(0)
    stepSeconds(run, 0.2)
    expect(run.ledger).toMatchObject([{ path: 'LOCAL' }])
    expect(run.ledger[0]!.ingestMs - landedMs).toBeGreaterThanOrEqual(2000)
  })

  it('lepas landas sebelum 2 detik membatalkan penyerahan tanpa menghapus data', () => {
    const run = start({ ...onlyN3, outages: [{ fromMs: 0, toMs: 600_000 }] })
    until(run, () => run.snapshot().nodes[2]!.report !== null, 30)
    launch(run)
    fetchReports(run, [3], 30)
    land(run, 30)
    stepSeconds(run, 1)
    context(run)
    stepSeconds(run, 3)
    expect(count(run, 'HANDOVER_CANCEL')).toBe(1)
    expect(run.ledger).toHaveLength(0)
    expect(run.snapshot().nodes[2]!.delivery).toBe('ON_UAV')
  })

  it('round-robin mendahulukan node prioritas, node lain tetap mendapat giliran', () => {
    const inv = new UavInventory()
    for (const id of [1, 2, 3] as const) inv.store(report(id, 1))
    const sent: number[] = []
    for (let i = 0; i < 6; i++) {
      const r = inv.next(i * 1000, 3)!
      sent.push(r.nodeId)
      inv.acknowledge(r)
      inv.store(report(r.nodeId, i + 2))
    }
    expect(sent).toEqual([3, 1, 3, 2, 3, 1])
  })

  it('versi yang sedang dikirim terkunci, pembaruan hanya mengganti yang masih menunggu', () => {
    const inv = new UavInventory()
    inv.store(report(1, 1))
    expect(inv.next(0, null)!.seq).toBe(1)
    inv.store(report(1, 2))
    inv.store(report(1, 3))
    expect(inv.store(report(1, 2))).toBe(false)
    expect(inv.next(1999, null)).toBeNull()
    expect(inv.next(2000, null)!.seq).toBe(1)
    inv.acknowledge(report(1, 1))
    expect(inv.next(2100, null)!.seq).toBe(3)
  })

  it('server: kunci sama tidak menambah entri', () => {
    const s = new Server()
    expect([s.ingest(report(1, 1), 'WIRELESS', 10), s.ingest(report(1, 1), 'LOCAL', 99)]).toEqual([true, false])
    expect(s.ledger).toMatchObject([{ ingestMs: 10, path: 'WIRELESS' }])
  })
})

it('throughput dan IAT null sampai sampel cukup', () => {
  const f = new FlowStats()
  expect([f.throughputBps, f.iatMs, f.iatVariationMs]).toEqual([null, null, null])
  f.add(100, 0)
  f.add(100, 1000)
  expect(f.iatMs).toBe(1000)
  expect(f.iatVariationMs).toBeNull()
  f.add(100, 2500)
  expect(f.iatVariationMs).toBe(500)
})
