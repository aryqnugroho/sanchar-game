import type { NodeId, Report } from '../../core/types'
import { decodeReport } from './wifi'

/** Konstanta protokol Hop 2. Bertanda (fw) sama dengan firmware UGV pada revisi riset 022a0f3. */
export const SIK = {
  minGapMs: 700, // (fw) MIN_TX_INTERVAL_MS, dihitung setelah akhir frame
  airtimeMs: 350, // sintetis
  heartbeatIdleMs: 2000, // (fw) HEARTBEAT_INTERVAL_MS
  heartbeatForcedMs: 5000, // (fw) FORCED_HB_INTERVAL_MS
  uavAckPeriodMs: 3000, // default daemon Raspberry Pi
  uavAckStaleMs: 10000, // (fw) UAV_ACK_STALE_MS
  degradedMs: 3000,
  disconnectedMs: 6000,
} as const

export type SikState = 'WAITING' | 'CONNECTED' | 'DEGRADED' | 'DISCONNECTED'

export function sikState(lastValidMs: number | null, nowMs: number): SikState {
  if (lastValidMs === null) return 'WAITING'
  const age = nowMs - lastValidMs
  return age < SIK.degradedMs ? 'CONNECTED' : age < SIK.disconnectedMs ? 'DEGRADED' : 'DISCONNECTED'
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

/** CRC-32 IEEE atas byte UTF-8. */
export function crc32(text: string): number {
  let c = 0xffffffff
  for (const byte of new TextEncoder().encode(text)) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export interface SikFrame {
  ugv: string
  boot: string
  seq: number
  sentMs: number
  /** null berarti heartbeat, tidak pernah dihitung sebagai laporan sensor */
  report: Report | null
}

export const encodeFrame = (frame: SikFrame): string => {
  const json = JSON.stringify(frame)
  return `@SIK|${crc32(json).toString(16).toUpperCase().padStart(8, '0')}|${json}\n`
}

/** Memvalidasi pembungkus, CRC, dan skema sebelum frame boleh mengubah state. */
export function decodeFrame(line: string): { frame: SikFrame } | { error: 'FRAMING' | 'CRC' | 'SCHEMA' } {
  const match = /^@SIK\|([0-9A-F]{8})\|(.*)\n$/s.exec(line)
  if (!match) return { error: 'FRAMING' }
  if (parseInt(match[1]!, 16) !== crc32(match[2]!)) return { error: 'CRC' }
  let f: Partial<SikFrame>
  try { f = JSON.parse(match[2]!) } catch { return { error: 'SCHEMA' } }
  const ok = typeof f === 'object' && f !== null && typeof f.ugv === 'string' && typeof f.boot === 'string'
    && Number.isSafeInteger(f.seq) && Number.isFinite(f.sentMs)
    && (f.report === null || (f.report !== undefined && Number.isFinite(f.report.ugvRxMs) && decodeReport(f.report) !== null))
  return ok ? { frame: f as SikFrame } : { error: 'SCHEMA' }
}

/**
 * Memilih isi slot berikutnya. Versi baru didahulukan, tetapi setiap node berisi data
 * mendapat giliran paling lambat setelah dua giliran node lain.
 */
export class SikSchedule {
  private turn = 0
  private lastTurn = new Map<NodeId, number>()
  private lastSent = new Map<NodeId, string>()

  pick(reports: { key: string, report: Report }[]): Report | null {
    const waited = (id: NodeId) => this.turn - (this.lastTurn.get(id) ?? -Infinity)
    const rows = reports.map((r) => ({ ...r, wait: waited(r.report.nodeId), fresh: this.lastSent.get(r.report.nodeId) !== r.key }))
    rows.sort((a, b) => Number(b.wait >= 3) - Number(a.wait >= 3) || Number(b.fresh) - Number(a.fresh) || b.wait - a.wait || a.report.nodeId - b.report.nodeId)
    const chosen = rows[0]
    if (!chosen) return null
    this.lastTurn.set(chosen.report.nodeId, this.turn++)
    this.lastSent.set(chosen.report.nodeId, chosen.key)
    return chosen.report
  }
}
