import { reportKey, type EmitEvent, type NodeId, type Report } from '../../core/types'

/** Hop 3 adalah aturan skenario (GDD §5.4). Tidak ada klaim perangkat radio, RSSI, atau SNR. */
export const BASE = {
  enterM: 110,
  leaveM: 120,
  sendPeriodMs: 1000,
  ingestMs: 250,
  ackMs: 250,
  ackTimeoutMs: 2000,
  handoverMs: 2000,
} as const

export type IngestPath = 'WIRELESS' | 'LOCAL'
export interface LedgerEntry { key: string, report: Report, ingestMs: number, path: IngestPath }

/** Buku penerimaan posko. Kunci yang sama tidak menambah entri dan tidak mengubah waktu pertama. */
export class Server {
  readonly ledger: LedgerEntry[] = []
  private keys = new Set<string>()

  has(key: string): boolean { return this.keys.has(key) }

  ingest(report: Report, path: IngestPath, nowMs: number): boolean {
    const key = reportKey(report)
    if (this.keys.has(key)) return false
    this.keys.add(key)
    this.ledger.push({ key, report, ingestMs: nowMs, path })
    return true
  }
}

interface Slot {
  /** Versi terbaru yang belum dikirim */
  waiting: Report | null
  /** Versi terkunci sampai ACK diterima */
  locked: { report: Report, sentMs: number } | null
  delivered: Report | null
}

export type DeliveryStage = 'NONE' | 'ON_UAV' | 'PENDING_ACK' | 'DELIVERED'

/** Inventori UAV dan pengirimannya ke posko. */
export class UavInventory {
  private slots = new Map<NodeId, Slot>()
  private turns: NodeId[] = []

  latest(id: NodeId): Report | null {
    const s = this.slots.get(id)
    return s ? s.waiting ?? s.locked?.report ?? s.delivered : null
  }

  all(): Report[] { return [...this.slots.keys()].flatMap((id) => this.latest(id) ?? []) }

  /** Mengembalikan true bila versi ini lebih baru dari yang dibawa. */
  store(report: Report): boolean {
    const id = report.nodeId
    const current = this.latest(id)
    if (current && current.bootId === report.bootId && current.seq >= report.seq) return false
    const slot = this.slots.get(id) ?? { waiting: null, locked: null, delivered: null }
    slot.waiting = report
    this.slots.set(id, slot)
    return true
  }

  stage(id: NodeId): DeliveryStage {
    const s = this.slots.get(id)
    if (!s) return 'NONE'
    return s.locked ? 'PENDING_ACK' : s.waiting ? 'ON_UAV' : 'DELIVERED'
  }

  hasPending(): boolean { return [...this.slots.values()].some((s) => s.waiting !== null || s.locked !== null) }

  /** Round-robin. Node prioritas dilayani dahulu, lalu node lain tetap mendapat giliran. */
  next(nowMs: number, priority: NodeId | null): Report | null {
    const ready = [...this.slots].filter(([, s]) => (s.locked ? nowMs - s.locked.sentMs >= BASE.ackTimeoutMs : s.waiting !== null)).map(([id]) => id)
    if (ready.length === 0) return null
    ready.sort((a, b) => this.turns.indexOf(a) - this.turns.indexOf(b) || a - b)
    const last = this.turns.at(-1)
    const id = priority !== null && ready.includes(priority) && last !== priority ? priority : ready.find((n) => n !== last) ?? ready[0]!
    this.turns = [...this.turns.filter((n) => n !== id), id]
    const slot = this.slots.get(id)!
    const report = slot.locked?.report ?? slot.waiting!
    if (!slot.locked) slot.waiting = null
    slot.locked = { report, sentMs: nowMs }
    return report
  }

  acknowledge(report: Report): void {
    const slot = this.slots.get(report.nodeId)
    if (!slot?.locked || reportKey(slot.locked.report) !== reportKey(report)) return
    slot.delivered = report
    slot.locked = null
  }

  /** Penyerahan di pad: salin versi terbaru yang belum tercatat, lalu selesaikan ACK yang hilang. */
  handOver(server: Server, nowMs: number, emit: EmitEvent): void {
    for (const [id, slot] of this.slots) {
      const report = this.latest(id)!
      const detail = { hop: 'base', txId: 'UAV', rxId: 'BASE', reportKey: reportKey(report), frameSeq: report.seq, reason: 'LOCAL' } as const
      if (slot.waiting || slot.locked) emit(server.ingest(report, 'LOCAL', nowMs) ? 'SERVER_INGEST' : 'SERVER_ACK', detail)
      Object.assign(slot, { waiting: null, locked: null, delivered: report })
    }
  }
}
