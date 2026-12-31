import { EventQueue } from '../core/queue'
import { reportKey, type EmitEvent, type NodeId, type Report, type Vec3 } from '../core/types'
import { BASE, Server, UavInventory } from './protocol/base'
import type { RfGeometry } from './rf/propagation'

export type BaseReason = 'ON_PAD' | 'OUTAGE' | 'OUT_OF_RANGE' | 'OBSTRUCTED'

export interface BaseSnapshot {
  up: boolean
  /** Alasan jalur wireless tidak tersedia, null saat aktif */
  reason: BaseReason | null
  distanceM: number
  /** Jarak masuk jalur wireless pada cuaca misi ini */
  rangeM: number
  /** 0…1 selama penyerahan lokal berjalan */
  handover: number | null
}

export interface BaseOptions {
  outages: { fromMs: number, toMs: number }[]
  priority: { nodeId: NodeId, untilMs: number } | null
  /** Fixture: jumlah ACK server pertama yang dihilangkan */
  dropAcks?: number
  /** Pengali jangkauan akibat hujan */
  rangeFactor?: number
}

type Due = { kind: 'ingest' | 'ack', report: Report }

/** Hop 3: UAV → posko, lewat link skenario atau penyerahan lokal di pad. */
export class BaseLink {
  readonly server = new Server()
  private queue = new EventQueue<Due>()
  private up = false
  private reason: BaseReason | null = 'ON_PAD'
  private distanceM = 0
  private nextSendMs = 0
  private handoverStartMs: number | null = null
  private acksToDrop: number
  private now = 0

  constructor(private antenna: Vec3, private geometry: RfGeometry, readonly inventory: UavInventory, private emit: EmitEvent, private options: BaseOptions) {
    this.acksToDrop = options.dropAcks ?? 0
  }

  step(tick: number, nowMs: number, uav: Vec3, airborne: boolean, landed: boolean): void {
    this.now = nowMs
    if (tick % 6 === 0 || !airborne) this.evaluate(uav, airborne)
    this.queue.drain(nowMs, (due) => this.handle(due))
    if (this.up && nowMs >= this.nextSendMs) this.send()
    this.handOver(airborne, landed)
  }

  private evaluate(uav: Vec3, airborne: boolean): void {
    const a = this.antenna
    this.distanceM = Math.hypot(uav.x - a.x, uav.y - a.y, uav.z - a.z)
    const outage = this.options.outages.some((o) => this.now >= o.fromMs && this.now < o.toMs)
    const reason: BaseReason | null = !airborne ? 'ON_PAD'
      : outage ? 'OUTAGE'
      : this.distanceM > (this.up ? BASE.leaveM : BASE.enterM) * (this.options.rangeFactor ?? 1) ? 'OUT_OF_RANGE'
      : this.geometry.hits(uav, a).length > 0 ? 'OBSTRUCTED' : null
    const wasUp = this.up
    this.reason = reason
    this.up = reason === null
    if (this.up === wasUp) return
    if (this.up) this.nextSendMs = Math.max(this.nextSendMs, this.now)
    this.emit(this.up ? 'BASE_UP' : 'BASE_DOWN', { hop: 'base', txId: 'UAV', rxId: 'BASE', reason })
  }

  private detail(report: Report) {
    return { hop: 'base', txId: 'UAV', rxId: 'BASE', reportKey: reportKey(report), frameSeq: report.seq } as const
  }

  private send(): void {
    const p = this.options.priority
    const report = this.inventory.next(this.now, p && this.now <= p.untilMs ? p.nodeId : null)
    if (!report) return
    this.nextSendMs = this.now + BASE.sendPeriodMs
    this.emit('BASE_TX', this.detail(report))
    this.queue.push(this.now + BASE.ingestMs, { kind: 'ingest', report })
  }

  private handle({ kind, report }: Due): void {
    // Link putus di tengah jalan: laporan tetap terkunci di inventori dan akan diulang.
    if (!this.up) return this.emit('ACK_LOST', { ...this.detail(report), reason: kind === 'ingest' ? 'BEFORE_INGEST' : 'LINK_DOWN' })
    if (kind === 'ingest') {
      const fresh = this.server.ingest(report, 'WIRELESS', this.now)
      this.emit(fresh ? 'SERVER_INGEST' : 'SERVER_DUPLICATE', { ...this.detail(report), reason: 'WIRELESS' })
      this.queue.push(this.now + BASE.ackMs, { kind: 'ack', report })
    } else if (this.acksToDrop > 0) {
      this.acksToDrop--
      this.emit('ACK_LOST', { ...this.detail(report), reason: 'FIXTURE' })
    } else {
      this.inventory.acknowledge(report)
      this.emit('SERVER_ACK', { ...this.detail(report), reason: 'WIRELESS' })
    }
  }

  private handOver(airborne: boolean, landed: boolean): void {
    if (airborne) {
      if (this.handoverStartMs !== null) this.emit('HANDOVER_CANCEL', { hop: 'base' })
      this.handoverStartMs = null
      return
    }
    if (landed && this.inventory.hasPending()) {
      this.handoverStartMs = this.now
      this.emit('HANDOVER_START', { hop: 'base' })
    }
    if (this.handoverStartMs !== null && this.now - this.handoverStartMs >= BASE.handoverMs) {
      this.handoverStartMs = null
      this.inventory.handOver(this.server, this.now, this.emit)
      this.emit('HANDOVER_DONE', { hop: 'base' })
    }
  }

  snapshot(): BaseSnapshot {
    return {
      up: this.up,
      reason: this.reason,
      distanceM: this.distanceM,
      rangeM: BASE.enterM * (this.options.rangeFactor ?? 1),
      handover: this.handoverStartMs === null ? null : Math.min(1, (this.now - this.handoverStartMs) / BASE.handoverMs),
    }
  }
}
