import { expect, test } from 'vitest'
import type { NodeView, Snapshot } from '../../src/core/run'
import { focusHop, nodeStatus } from '../../src/ui/status'

const report = { nodeId: 1, seq: 1 } as unknown as NodeView['report']
const node = (over: Partial<NodeView> = {}): NodeView => ({ id: 1, link: 'DISCONNECTED', data: 'UNAVAILABLE', report: null, ageMs: null, delivery: 'NONE', uavSeq: null, serverSeq: null, serverPath: null, done: false, ...over } as NodeView)
const view = (active: 'ugv' | 'uav', nodes: NodeView[]) => ({ active, nodes }) as unknown as Snapshot

test('A02 tujuan yang tercapai tidak berubah saat paket baru menunggu ACK', () => {
  const stages = (['PENDING_ACK', 'DELIVERED', 'ON_UAV', 'PENDING_ACK'] as const).map((delivery) => nodeStatus(node({ done: true, report, data: 'AVAILABLE', delivery })))
  for (const s of stages) expect(s).toMatchObject({ goal: true, text: 'DELIVERED', tone: 'good', stage: 3 })
  expect(stages.map((s) => s.packet)).toEqual(['PENDING ACK', 'ACK RECEIVED', 'NEW ON UAV', 'PENDING ACK'])
})

test('A02 sebelum tujuan tercapai, tahap paket tampil apa adanya tanpa tanda berhasil', () => {
  const cases: [Partial<NodeView>, string, number][] = [
    [{}, 'NO SIGNAL', 0],
    [{ link: 'CONNECTED' }, 'CONNECTING', 0],
    [{ report, data: 'AVAILABLE', ageMs: 100 }, 'ON UGV', 1],
    [{ report, data: 'STALE', ageMs: 128_400 }, 'CACHED 128 s', 1],
    [{ report, delivery: 'ON_UAV' }, 'ON UAV', 2],
    [{ report, delivery: 'PENDING_ACK' }, 'PENDING ACK', 2],
    [{ report, data: 'AVAILABLE', delivery: 'DELIVERED' }, 'NEW DATA NEEDED', 1],
    [{ delivery: 'DELIVERED' }, 'NEW DATA NEEDED', 0],
  ]
  for (const [over, text, stage] of cases) expect(nodeStatus(node(over))).toMatchObject({ goal: false, packet: null, text, stage })
})

test('A02 data kedaluwarsa di UGV tidak menarik kembali tujuan yang sudah tercapai', () => {
  expect(nodeStatus(node({ done: true, report, data: 'STALE', ageMs: 60_000, delivery: 'DELIVERED' }))).toMatchObject({ goal: true, text: 'DELIVERED', packet: 'ACK RECEIVED' })
})

test('A03 ringkasan hop mengikuti pekerjaan: Wi-Fi, SiK, lalu Basecamp', () => {
  const empty = node(), onUgv = node({ report }), onUav = node({ report, delivery: 'ON_UAV' }), pending = node({ report, delivery: 'PENDING_ACK' }), done = node({ report, done: true, delivery: 'DELIVERED' })
  expect(focusHop(view('ugv', [empty, onUgv]))).toBe('wifi')
  expect(focusHop(view('ugv', [onUgv, onUgv]))).toBe('sik')
  expect(focusHop(view('ugv', [onUav, onUav]))).toBe('base')
  expect(focusHop(view('ugv', [node({ report, delivery: 'DELIVERED', serverSeq: 1 })]))).toBe('wifi')
  expect(focusHop(view('ugv', [node({ report, delivery: 'DELIVERED', serverSeq: 0 })]))).toBe('sik')
  expect(focusHop(view('uav', [empty]))).toBe('sik')
  expect(focusHop(view('uav', [onUgv, onUav]))).toBe('sik')
  expect(focusHop(view('uav', [empty, onUav]))).toBe('base')
  expect(focusHop(view('uav', [done, pending]))).toBe('base')
  expect(focusHop(view('uav', [done, done]))).toBe('sik')
})

test('A03 perubahan status link dan umur data tidak memindahkan ringkasan', () => {
  const at = (link: NodeView['link'], ageMs: number) => focusHop(view('ugv', [node({ link, ageMs }), node({ report, link, ageMs })]))
  expect(new Set([at('CONNECTED', 0), at('DISCONNECTED' as NodeView['link'], 9_000), at('RECONNECTING' as NodeView['link'], 90_000)])).toEqual(new Set(['wifi']))
})
