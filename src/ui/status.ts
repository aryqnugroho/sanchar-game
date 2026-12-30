import type { NodeView, Snapshot } from '../core/run'
import type { Hop } from '../core/types'

export type Tone = 'good' | 'warn' | 'plain'

export interface NodeStatus {
  /** Tujuan misi untuk node ini sudah tercapai. Tidak berubah saat paket baru menyusul. */
  goal: boolean
  text: string
  tone: Tone
  /** Status paket terbaru setelah tujuan tercapai, terpisah dari tujuan itu sendiri */
  packet: string | null
  /** Posisi pada rel: 0 belum ada, 1 UGV, 2 UAV, 3 posko */
  stage: 0 | 1 | 2 | 3
}

const PACKET = { NONE: null, ON_UAV: 'NEW ON UAV', PENDING_ACK: 'PENDING ACK', DELIVERED: 'ACK RECEIVED' } as const

/** Memisahkan keberhasilan tujuan (done) dari perjalanan paket terbaru (delivery). */
export function nodeStatus(n: NodeView): NodeStatus {
  if (n.done) return { goal: true, text: 'DELIVERED', tone: 'good', packet: PACKET[n.delivery], stage: 3 }
  const open = { goal: false, packet: null }
  if (n.delivery === 'PENDING_ACK') return { ...open, text: 'PENDING ACK', tone: 'plain', stage: 2 }
  if (n.delivery === 'ON_UAV') return { ...open, text: 'ON UAV', tone: 'plain', stage: 2 }
  const stage = n.report ? 1 : 0
  if (n.delivery === 'DELIVERED') return { ...open, text: 'NEW DATA NEEDED', tone: 'warn', stage }
  if (n.report) return n.data === 'STALE' ? { ...open, text: `CACHED ${Math.floor(n.ageMs! / 1000)} s`, tone: 'warn', stage } : { ...open, text: 'ON UGV', tone: 'plain', stage }
  return { ...open, text: n.link === 'CONNECTED' ? 'CONNECTING' : 'NO SIGNAL', tone: 'plain', stage }
}

/**
 * Hop yang menentukan langkah pemain sekarang, untuk ringkasan pada layar kecil.
 * Hanya bergantung pada letak laporan dan kendaraan aktif, sehingga tidak berganti karena RSSI naik turun.
 */
export function focusHop(s: Snapshot): Hop {
  const open = s.nodes.filter((n) => !n.done)
  const onUav = (n: NodeView) => n.delivery === 'ON_UAV' || n.delivery === 'PENDING_ACK'
  // Laporan yang sudah sampai tetapi tidak memenuhi tujuan harus diganti dengan yang lebih baru lewat Wi-Fi.
  const fresh = (n: NodeView) => n.report !== null && n.report.seq !== n.serverSeq
  const waiting = open.some((n) => fresh(n) && !onUav(n))
  if (s.active === 'uav') return waiting || !open.some(onUav) ? 'sik' : 'base'
  if (open.some((n) => !fresh(n) && !onUav(n))) return 'wifi'
  return waiting || open.length === 0 ? 'sik' : 'base'
}
