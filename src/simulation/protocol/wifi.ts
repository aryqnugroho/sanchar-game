import type { NodeId, Report } from '../../core/types'
import { FlowStats } from '../qos/flow'
import { SequenceTracker, type SequenceResult } from '../qos/sequence'

/**
 * Konstanta protokol Hop 1. Bertanda (fw) sama dengan firmware UGV pada revisi riset 022a0f3.
 * Ambang asosiasi adalah aturan game (GDD §5.2), bukan perilaku SoftAP yang terukur.
 */
export const WIFI = {
  samplePeriodMs: 1000, // (fw) SEND_INTERVAL_MS
  sampleOffsetMs: { 1: 0, 2: 330, 3: 660 } satisfies Record<NodeId, number>,
  pollPeriodMs: 1000, // (fw) WIFI_MONITOR_INTERVAL_MS
  staleMs: 3000, // (fw) DATA_STALE_TIMEOUT_MS
  zoneConfirmPolls: 2, // (fw) ZONE_CONFIRM_POLLS
  emaAlpha: 0.25, // (fw) RSSI_EMA_ALPHA
  usableDbm: -80, // (fw) MIN_USABLE_RSSI_DBM
  associateDbm: -82,
  dissociateDbm: -88,
  associationPolls: 2,
} as const

export type DataState = 'UNAVAILABLE' | 'AVAILABLE' | 'STALE'

export const dataState = (lastRxMs: number | null, nowMs: number): DataState =>
  lastRxMs === null ? 'UNAVAILABLE' : nowMs - lastRxMs >= WIFI.staleMs ? 'STALE' : 'AVAILABLE'

export const nextEma = (ema: number | null, sampleDbm: number): number =>
  ema === null ? sampleDbm : WIFI.emaAlpha * sampleDbm + (1 - WIFI.emaAlpha) * ema

export const isUsable = (associated: boolean, state: DataState, emaDbm: number | null): boolean =>
  associated && state === 'AVAILABLE' && emaDbm !== null && emaDbm >= WIFI.usableDbm

/** Dua poll berturut-turut diperlukan untuk memulai atau memutus asosiasi. */
export class Association {
  associated = false
  private streak = 0

  poll(rssiDbm: number): 'ASSOCIATED' | 'LOST' | null {
    const candidate = this.associated ? rssiDbm < WIFI.dissociateDbm : rssiDbm >= WIFI.associateDbm
    this.streak = candidate ? this.streak + 1 : 0
    if (this.streak < WIFI.associationPolls) return null
    this.streak = 0
    this.associated = !this.associated
    return this.associated ? 'ASSOCIATED' : 'LOST'
  }

  drop(): void {
    this.associated = false
    this.streak = 0
  }
}

/** Zona konektivitas dari connected_mask (N1=1, N2=2, N3=4). Tidak menyatakan kualitas. */
export class ZoneTracker {
  /** null = SCANNING, belum ada zona terkonfirmasi */
  id: number | null = null
  private candidate = -1
  private count = 0

  /** Mengembalikan true bila zona terkonfirmasi berubah. */
  poll(mask: number): boolean {
    this.count = mask === this.candidate ? this.count + 1 : 1
    this.candidate = mask
    if (this.count < WIFI.zoneConfirmPolls || this.id === mask) return false
    this.id = mask
    return true
  }
}

export type Datagram = Omit<Report, 'ugvRxMs'>

export const encodeDatagram = (d: Datagram): string => JSON.stringify(d)

/** Validasi di sisi penerima. Payload rusak mengembalikan null dan tidak pernah menyentuh cache. */
export function decodeDatagram(payload: string): Datagram | null {
  try { return decodeReport(JSON.parse(payload)) } catch { return null }
}

export function decodeReport(d: Partial<Datagram> | null): Datagram | null {
  if (typeof d !== 'object' || d === null) return null
  const valid = (d.nodeId === 1 || d.nodeId === 2 || d.nodeId === 3)
    && typeof d.bootId === 'string' && d.bootId.length > 0
    && Number.isSafeInteger(d.seq) && d.seq! >= 0
    && Number.isFinite(d.sampledMs)
    && typeof d.decision === 'string'
    && typeof d.features === 'object' && d.features !== null
    && Object.values(d.features).every(Number.isFinite)
  return valid ? d as Datagram : null
}

export type ReceiveResult = SequenceResult | 'ARCHIVED_BOOT'

/** Penyangga status terakhir satu node. Payload bertahan walaupun koneksi putus. */
export class NodeBuffer {
  latest: Report | null = null
  lastRxMs: number | null = null
  tracker = new SequenceTracker()
  flow = new FlowStats()
  private bootId: string | null = null
  private archivedBoots = new Set<string>()

  receive(d: Datagram, nowMs: number): ReceiveResult {
    if (this.archivedBoots.has(d.bootId)) return 'ARCHIVED_BOOT'
    if (d.bootId !== this.bootId) {
      if (this.bootId !== null) this.archivedBoots.add(this.bootId)
      this.bootId = d.bootId
      this.tracker = new SequenceTracker()
      this.flow = new FlowStats()
    }
    const result = this.tracker.observe(d.seq)
    if (result === 'FIRST' || result === 'IN_ORDER') {
      this.latest = { ...d, ugvRxMs: nowMs }
      this.lastRxMs = nowMs
    }
    return result
  }
}
