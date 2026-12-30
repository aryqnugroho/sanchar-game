import { describe, expect, it } from 'vitest'
import { SequenceTracker } from '../../src/simulation/qos/sequence'
import { Association, NodeBuffer, ZoneTracker, dataState, decodeDatagram, encodeDatagram, isUsable, nextEma, type Datagram } from '../../src/simulation/protocol/wifi'

const gram = (seq: number, bootId = 'a'): Datagram =>
  ({ nodeId: 1, bootId, seq, sampledMs: seq * 1000, decision: 'WASPADA', features: { strain_ue: seq } })

describe('cache dan sequence', () => {
  it('T04/RF07: seq 10,12,12,11', () => {
    const b = new NodeBuffer()
    expect([10, 12, 12, 11].map((s, i) => b.receive(gram(s), i * 10))).toEqual(['FIRST', 'IN_ORDER', 'DUPLICATE', 'OUT_OF_ORDER_NEW'])
    expect(b.tracker).toMatchObject({ unique: 3, duplicates: 1, expected: 3, pdrPct: 100 })
    expect(b.latest?.seq).toBe(12)
    expect(b.lastRxMs).toBe(10) // duplikat dan paket lama tidak menyegarkan waktu
  })

  it('T04: STALE mempertahankan payload, seq 13 memulihkan AVAILABLE', () => {
    const b = new NodeBuffer()
    b.receive(gram(12), 0)
    expect(dataState(b.lastRxMs, 3000)).toBe('STALE')
    expect(b.latest?.features).toEqual({ strain_ue: 12 })
    b.receive(gram(13), 3500)
    expect(dataState(b.lastRxMs, 3500)).toBe('AVAILABLE')
    expect(b.latest?.seq).toBe(13)
  })

  it('RF07: boot baru memulai sesi baru, paket boot lama diabaikan', () => {
    const b = new NodeBuffer()
    b.receive(gram(12, 'a'), 0)
    expect(b.receive(gram(1, 'b'), 10)).toBe('FIRST')
    expect(b.receive(gram(13, 'a'), 20)).toBe('ARCHIVED_BOOT')
    expect(b.latest).toMatchObject({ bootId: 'b', seq: 1 })
    expect(b.tracker.unique).toBe(1)
  })

  it('RF08: batas STALE tepat 3.000 ms', () => {
    expect(dataState(null, 9999)).toBe('UNAVAILABLE')
    expect(dataState(0, 2999)).toBe('AVAILABLE')
    expect(dataState(0, 3000)).toBe('STALE')
  })

  it('jendela 32 posisi', () => {
    const t = new SequenceTracker()
    expect(t.pdrPct).toBeNull()
    t.observe(1)
    t.observe(33)
    expect(t.observe(1)).toBe('OUT_OF_WINDOW')
    expect(t.observe(2)).toBe('OUT_OF_ORDER_NEW') // umur 31, bit tertinggi
    expect(t.observe(2)).toBe('DUPLICATE')
    expect(t.observe(34)).toBe('IN_ORDER')
    expect(t.observe(3)).toBe('OUT_OF_ORDER_NEW')
  })

  it('payload rusak ditolak', () => {
    const ok = encodeDatagram(gram(1))
    expect(decodeDatagram(ok)).toEqual(gram(1))
    expect(decodeDatagram(ok.slice(0, -4))).toBeNull()
    expect(decodeDatagram(ok.replace('"seq":1', '"seq":-1'))).toBeNull()
    expect(decodeDatagram(ok.replace('"nodeId":1', '"nodeId":9'))).toBeNull()
    expect(decodeDatagram('null')).toBeNull()
  })
})

describe('asosiasi, zona, usable', () => {
  it('RF05: EMA −80 masih usable bila terasosiasi dan AVAILABLE', () => {
    const ema = nextEma(nextEma(null, -76), -92)
    expect(ema).toBeCloseTo(-80, 9)
    expect(isUsable(true, 'AVAILABLE', ema)).toBe(true)
    expect(isUsable(true, 'STALE', ema)).toBe(false)
    expect(isUsable(false, 'AVAILABLE', ema)).toBe(false)
  })

  it('RF06: mask 1,3,3 setelah zona 1 aktif', () => {
    const z = new ZoneTracker()
    expect(z.id).toBeNull()
    z.poll(1)
    z.poll(1)
    expect(z.id).toBe(1)
    z.poll(3)
    expect(z.id).toBe(1)
    z.poll(3)
    expect(z.id).toBe(3)
  })

  it('asosiasi butuh dua sampel berturut-turut dan memakai histeresis', () => {
    const a = new Association()
    expect([-82, -83, -82].map((r) => a.poll(r))).toEqual([null, null, null])
    expect(a.poll(-82)).toBe('ASSOCIATED')
    expect([-88, -88.1, -85, -88.1].map((r) => a.poll(r))).toEqual([null, null, null, null])
    expect(a.poll(-90)).toBe('LOST')
  })
})
