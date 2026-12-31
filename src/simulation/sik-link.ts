import { EventQueue } from '../core/queue'
import { createRng } from '../core/rng'
import { reportKey, type EmitEvent, type Report, type Vec3 } from '../core/types'
import { SIK, SikSchedule, decodeFrame, encodeFrame, sikState, type SikState } from './protocol/sik'
import { FlowStats } from './qos/flow'
import { SequenceTracker } from './qos/sequence'
import { evaluateLink, isDelivered, nextShadow, validateProfile, type AirLoss, type LinkSample, type RfGeometry, type RfProfile } from './rf/propagation'

export interface SikSnapshot {
  state: SikState
  /** Penerima UAV hanya aktif selama terbang */
  receiving: boolean
  ageMs: number | null
  rssiDbm: number | null
  snrDb: number | null
  distanceM: number | null
  rainLossDb?: number
  obstacleIds: string[]
  pdrPct: number | null
  uniqueRx: number
  expected: number
  reportsRx: number
  heartbeatsRx: number
  crcErrors: number
  throughputBps: number | null
  iatMs: number | null
  iatVariationMs: number | null
  ack: 'NONE' | 'FRESH' | 'STALE' | 'N/A'
}

type Due =
  | { kind: 'frame', line: string, seq: number, link: LinkSample }
  | { kind: 'ack', link: LinkSample }

export interface SikOptions {
  /** Profil penerima ESP32 yang tidak membalas status */
  rxOnly?: boolean
  /** Fixture: interval gangguan paksa */
  jamming?: { fromMs: number, toMs: number }[]
  /** Fixture: merusak satu byte frame ke-n setelah CRC dibuat */
  corruptSeq?: number[]
}

/** Hop 2: UGV → UAV satu arah, dengan balasan status dari UAV pada slot kosong. */
export class SikLink {
  private queue = new EventQueue<Due>()
  private schedule = new SikSchedule()
  private seq = 0
  private frameEndMs = 0
  private nextSlotMs = 0
  private lastHeartbeatMs = -Infinity
  private nextAckMs = 0
  private lastAckMs: number | null = null
  private shadow = { down: 0, up: 0 }
  private sample: LinkSample | null = null
  private receiving = false
  private now = 0
  private state: SikState = 'WAITING'

  // Statistik per sesi terbang
  private lastValidMs: number | null = null
  private tracker = new SequenceTracker()
  private flow = new FlowStats()
  private reports = 0
  private heartbeats = 0
  private crcErrors = 0

  private rng

  constructor(private profile: RfProfile, private geometry: RfGeometry, seed: number, private emit: EmitEvent, private onReport: (report: Report) => void, private options: SikOptions = {}) {
    validateProfile(profile)
    this.rng = {
      shadow: createRng(seed, 'sik/shadow'), shadowUp: createRng(seed, 'sik/ack-shadow'),
      loss: createRng(seed, 'sik/loss'), lossUp: createRng(seed, 'sik/ack-loss'),
    }
  }

  step(tick: number, nowMs: number, ugv: Vec3, uav: Vec3 | null, powered: boolean, cached: { key: string, report: Report }[], air?: AirLoss): void {
    this.now = nowMs
    if (tick % 6 === 0) {
      if (tick > 0) {
        this.shadow.down = nextShadow(this.shadow.down, this.profile, this.rng.shadow)
        this.shadow.up = nextShadow(this.shadow.up, this.profile, this.rng.shadowUp)
      }
      this.sample = uav ? evaluateLink(ugv, uav, this.geometry, this.profile, this.shadow.down, air) : null
    }
    if ((uav !== null) !== this.receiving) this.setReceiving(uav !== null)
    if (powered && nowMs >= this.nextSlotMs) this.transmit(cached)
    if (this.receiving && !this.options.rxOnly) this.maybeAck()
    this.queue.drain(nowMs, (due) => (due.kind === 'frame' ? this.receive(due) : powered && (this.lastAckMs = this.now, this.emit('UAV_ACK', { hop: 'sik', txId: 'UAV', rxId: 'UGV' }))))

    const next = sikState(this.lastValidMs, nowMs)
    if (next !== this.state) {
      this.state = next
      this.emit('SIK_STATE', { hop: 'sik', txId: 'UGV', rxId: 'UAV', reason: next })
    }
  }

  /** Setiap lepas landas memulai sesi UAV baru, sehingga waktu di pad tidak dihitung sebagai loss. */
  private setReceiving(on: boolean): void {
    this.receiving = on
    if (!on) return
    this.lastValidMs = null
    this.tracker = new SequenceTracker()
    this.flow = new FlowStats()
    this.reports = this.heartbeats = this.crcErrors = 0
    this.nextAckMs = this.now + SIK.uavAckPeriodMs
  }

  private transmit(cached: { key: string, report: Report }[]): void {
    const idle = cached.length === 0
    const heartbeat = this.now - this.lastHeartbeatMs >= (idle ? SIK.heartbeatIdleMs : SIK.heartbeatForcedMs)
    if (idle && !heartbeat) return
    const report = heartbeat ? null : this.schedule.pick(cached)
    if (heartbeat) this.lastHeartbeatMs = this.now
    const seq = ++this.seq
    let line = encodeFrame({ ugv: 'UGV-01', boot: 'UGV-boot-1', seq, sentMs: this.now, report })
    if (this.options.corruptSeq?.includes(seq)) line = line.replace('UGV-01', 'UGV-81')
    this.frameEndMs = this.now + SIK.airtimeMs
    this.nextSlotMs = this.frameEndMs + SIK.minGapMs

    const link = this.sample
    if (!link) return // penerima mati, tidak ada undian maupun loss
    const detail = { hop: 'sik', txId: 'UGV', rxId: 'UAV', frameSeq: seq, reportKey: report && reportKey(report), rssiDbm: link.rssiDbm, snrDb: link.snrDb } as const
    this.emit('TX', { ...detail, reason: report ? 'REPORT' : 'HEARTBEAT' })
    const u = this.rng.loss.uniform()
    const jammed = this.options.jamming?.some((j) => this.now >= j.fromMs && this.now < j.toMs) ?? false
    if (!jammed && isDelivered(u, link.probability)) this.queue.push(this.frameEndMs + this.profile.transitMs, { kind: 'frame', line, seq, link })
    else this.emit('DROP', { ...detail, reason: jammed ? 'JAMMED' : link.obstacleIds.length > 0 ? 'OBSTRUCTED' : 'CHANNEL_LOSS' })
  }

  /** Balasan status memakai model balik pada slot yang kosong. */
  private maybeAck(): void {
    if (this.now < this.nextAckMs || this.now < this.frameEndMs || this.lastValidMs === null || !this.sample) return
    this.nextAckMs = this.now + SIK.uavAckPeriodMs
    const rssiDbm = this.sample.rssiDbm - this.shadow.down + this.shadow.up
    const probability = 1 / (1 + Math.exp(-(rssiDbm - this.profile.noiseDbm - (this.sample.noiseDb ?? 0) - this.profile.snr50Db) / this.profile.transitionDb))
    if (isDelivered(this.rng.lossUp.uniform(), probability)) this.queue.push(this.now + this.profile.transitMs, { kind: 'ack', link: this.sample })
  }

  private receive({ line, seq, link }: Extract<Due, { kind: 'frame' }>): void {
    if (!this.receiving) return
    const detail = { hop: 'sik', txId: 'UGV', rxId: 'UAV', frameSeq: seq, rssiDbm: link.rssiDbm, snrDb: link.snrDb } as const
    const result = decodeFrame(line)
    if ('error' in result) {
      this.crcErrors++
      return this.emit('REJECTED', { ...detail, reason: result.error })
    }
    const { frame } = result
    if (this.tracker.observe(frame.seq) === 'DUPLICATE') return this.emit('DUPLICATE', detail)
    this.lastValidMs = this.now
    if (!frame.report) {
      this.heartbeats++
      return this.emit('HEARTBEAT', detail)
    }
    this.reports++
    this.flow.add(line.length, this.now)
    this.emit('RX', { ...detail, reportKey: reportKey(frame.report) })
    this.onReport(frame.report)
  }

  snapshot(): SikSnapshot {
    const { sample: s, tracker, flow } = this
    const heard = this.receiving && this.state === 'CONNECTED'
    return {
      state: this.state,
      receiving: this.receiving,
      ageMs: this.lastValidMs === null ? null : this.now - this.lastValidMs,
      rssiDbm: heard && s ? s.rssiDbm : null,
      snrDb: heard && s ? s.snrDb : null,
      distanceM: s?.distanceM ?? null,
      obstacleIds: s?.obstacleIds ?? [],
      rainLossDb: s?.rainLossDb,
      pdrPct: tracker.pdrPct,
      uniqueRx: tracker.unique,
      expected: tracker.expected,
      reportsRx: this.reports,
      heartbeatsRx: this.heartbeats,
      crcErrors: this.crcErrors,
      throughputBps: flow.throughputBps,
      iatMs: flow.iatMs,
      iatVariationMs: flow.iatVariationMs,
      ack: this.options.rxOnly ? 'N/A' : this.lastAckMs === null ? 'NONE' : this.now - this.lastAckMs >= SIK.uavAckStaleMs ? 'STALE' : 'FRESH',
    }
  }
}
