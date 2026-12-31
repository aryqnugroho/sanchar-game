import { EventQueue } from '../core/queue'
import { createRng, type Rng } from '../core/rng'
import { reportKey, type EmitEvent, type NodeId, type Report, type Vec3 } from '../core/types'
import type { SensorNode } from '../world/level'
import { evaluateLink, isDelivered, nextShadow, validateProfile, type AirLoss, type LinkSample, type RfGeometry, type RfProfile } from './rf/propagation'
import { Association, NodeBuffer, WIFI, ZoneTracker, dataState, decodeDatagram, encodeDatagram, isUsable, nextEma, type DataState } from './protocol/wifi'

const RF_PERIOD_TICKS = 6 // 10 Hz

export interface NodeSnapshot {
  id: NodeId
  link: 'CONNECTED' | 'DISCONNECTED'
  data: DataState
  usable: boolean
  /** Pernah terasosiasi pada run ini */
  discovered: boolean
  /** Nilai radio null selama tidak terasosiasi, karena penerima tidak dapat mengukurnya. */
  rssiDbm: number | null
  snrDb: number | null
  emaDbm: number | null
  distanceM: number
  rainLossDb?: number
  obstacleIds: string[]
  report: Report | null
  ageMs: number | null
  pdrPct: number | null
  uniqueRx: number
  expected: number
  duplicates: number
  throughputBps: number | null
  iatMs: number | null
  iatVariationMs: number | null
}

interface NodeState {
  config: SensorNode
  antenna: Vec3
  bootId: string
  seq: number
  shadowDb: number
  sample: LinkSample
  association: Association
  emaDbm: number | null
  discovered: boolean
  buffer: NodeBuffer
  data: DataState
  rng: { shadow: Rng, loss: Rng, sensor: Rng }
}

type Due =
  | { kind: 'poll' }
  | { kind: 'sample', node: NodeState }
  | { kind: 'arrival', node: NodeState, payload: string, frameSeq: number, link: LinkSample }

/** Nama fitur mengikuti payload firmware masing-masing node. Rentang nilainya fiktif. */
const FEATURES: Record<NodeId, Record<string, [number, number]>> = {
  1: { strain_ue: [80, 180], accel_rms_x_m_s2: [0.05, 0.3] },
  2: { slope_deg: [5, 35], soil_moisture_pct: [20, 65] },
  3: { acoustic_rms: [0.1, 0.8], vibration_rms: [0.05, 0.7] },
}

/** Hop 1: sensor → UGV. Dipanggil sekali per tick setelah kendaraan bergerak. */
export class WifiNetwork {
  readonly zone = new ZoneTracker()
  private queue = new EventQueue<Due>()
  private nodes: NodeState[]
  private now = 0

  constructor(nodes: SensorNode[], private profile: RfProfile, private geometry: RfGeometry, seed: number, private emit: EmitEvent) {
    validateProfile(profile)
    this.nodes = nodes.map((config) => ({
      config,
      antenna: { x: config.x, y: config.antennaM, z: config.z },
      bootId: `N${config.id}-boot-1`,
      seq: 0,
      shadowDb: 0,
      sample: { distanceM: 0, obstacleIds: [], rssiDbm: 0, snrDb: 0, probability: 0 }, // ditimpa pada tick 0
      association: new Association(),
      emaDbm: null,
      discovered: false,
      buffer: new NodeBuffer(),
      data: 'UNAVAILABLE',
      rng: {
        shadow: createRng(seed, `wifi/N${config.id}/shadow`),
        loss: createRng(seed, `wifi/N${config.id}/loss`),
        sensor: createRng(seed, `sensor/N${config.id}`),
      },
    }))
    this.queue.push(0, { kind: 'poll' })
    for (const node of this.nodes) this.queue.push(WIFI.sampleOffsetMs[node.config.id], { kind: 'sample', node })
  }

  step(tick: number, nowMs: number, ugvAntenna: Vec3, powered: boolean, air?: AirLoss): void {
    this.now = nowMs
    if (tick % RF_PERIOD_TICKS === 0) {
      for (const node of this.nodes) {
        if (tick > 0) node.shadowDb = nextShadow(node.shadowDb, this.profile, node.rng.shadow)
        node.sample = evaluateLink(node.antenna, ugvAntenna, this.geometry, this.profile, node.shadowDb, air)
      }
    }
    if (!powered) for (const node of this.nodes) if (node.association.associated) this.lose(node, 'UGV_POWER')
    this.queue.drain(nowMs, (due, dueMs) => this.handle(due, dueMs, powered))
    for (const node of this.nodes) this.updateDataState(node)
  }

  private handle(due: Due, dueMs: number, powered: boolean): void {
    switch (due.kind) {
      case 'poll':
        this.queue.push(dueMs + WIFI.pollPeriodMs, due)
        if (powered) this.poll()
        break
      case 'sample':
        this.queue.push(dueMs + WIFI.samplePeriodMs, due)
        if (due.node.association.associated) this.transmit(due.node, dueMs)
        break
      case 'arrival':
        if (powered) this.receive(due)
        break
    }
  }

  private poll(): void {
    let mask = 0
    for (const node of this.nodes) {
      const change = node.association.poll(node.sample.rssiDbm)
      if (change === 'ASSOCIATED') {
        node.discovered = true
        this.emitNode(node, 'LINK_ASSOCIATED')
      } else if (change === 'LOST') {
        this.lose(node, node.sample.obstacleIds.length > 0 ? 'OBSTRUCTED' : 'WEAK_SIGNAL')
      }
      if (node.association.associated) {
        node.emaDbm = nextEma(node.emaDbm, node.sample.rssiDbm)
        mask |= 1 << (node.config.id - 1)
      }
    }
    if (this.zone.poll(mask)) this.emit('ZONE_CHANGED', { hop: 'wifi', reason: `ZONE_${this.zone.id}` })
  }

  private lose(node: NodeState, reason: string): void {
    node.association.drop()
    node.emaDbm = null
    this.emitNode(node, 'LINK_LOST', reason)
  }

  /** Kondisi radio dibekukan pada saat kirim. Satu undian per frame. */
  private transmit(node: NodeState, sampledMs: number): void {
    const { config: { id }, rng: { sensor } } = node
    const frameSeq = ++node.seq
    const between = (min: number, max: number) => Math.round((min + (max - min) * sensor.uniform()) * 100) / 100
    const payload = encodeDatagram({
      nodeId: id,
      bootId: node.bootId,
      seq: frameSeq,
      sampledMs,
      decision: 'WASPADA',
      features: Object.fromEntries(Object.entries(FEATURES[id]).map(([name, [min, max]]) => [name, between(min, max)])),
    })
    const link = node.sample
    const detail = this.frameDetail(node, frameSeq, link)
    this.emit('TX', detail)
    if (isDelivered(node.rng.loss.uniform(), link.probability)) {
      this.queue.push(this.now + this.profile.transitMs, { kind: 'arrival', node, payload, frameSeq, link })
    } else {
      this.emit('DROP', { ...detail, reason: link.obstacleIds.length > 0 ? 'OBSTRUCTED' : 'CHANNEL_LOSS' })
    }
  }

  private receive({ node, payload, frameSeq, link }: Extract<Due, { kind: 'arrival' }>): void {
    const detail = this.frameDetail(node, frameSeq, link)
    const datagram = decodeDatagram(payload)
    if (!datagram) return this.emit('REJECTED', { ...detail, reason: 'MALFORMED' })
    const result = node.buffer.receive(datagram, this.now)
    if (result === 'FIRST' || result === 'IN_ORDER' || result === 'OUT_OF_ORDER_NEW') node.buffer.flow.add(payload.length, this.now)
    if (result === 'DUPLICATE') this.emit('DUPLICATE', detail)
    else if (result === 'OUT_OF_WINDOW' || result === 'ARCHIVED_BOOT') this.emit('OUT_OF_WINDOW', { ...detail, reason: result })
    else this.emit('RX', { ...detail, reason: result })
  }

  private updateDataState(node: NodeState): void {
    const next = dataState(node.buffer.lastRxMs, this.now)
    if (next === node.data) return
    node.data = next
    this.emitNode(node, next === 'STALE' ? 'NODE_STALE' : 'NODE_AVAILABLE')
  }

  private frameDetail(node: NodeState, frameSeq: number, link: LinkSample) {
    return {
      hop: 'wifi', txId: `N${node.config.id}`, rxId: 'UGV',
      reportKey: `${node.config.id}/${node.bootId}/${frameSeq}`,
      frameSeq, rssiDbm: link.rssiDbm, snrDb: link.snrDb,
    } as const
  }

  private emitNode(node: NodeState, kind: 'LINK_ASSOCIATED' | 'LINK_LOST' | 'NODE_AVAILABLE' | 'NODE_STALE', reason: string | null = null): void {
    this.emit(kind, { hop: 'wifi', txId: `N${node.config.id}`, rxId: 'UGV', reason })
  }

  /** Laporan tersimpan yang siap dikirim lewat Hop 2 */
  cached(): { key: string, report: Report }[] {
    return this.nodes.flatMap(({ buffer: { latest } }) => (latest ? [{ key: reportKey(latest), report: latest }] : []))
  }

  snapshot(): NodeSnapshot[] {
    return this.nodes.map((n) => {
      const { associated } = n.association
      const { latest, lastRxMs, tracker, flow } = n.buffer
      return {
        id: n.config.id,
        link: associated ? 'CONNECTED' : 'DISCONNECTED',
        data: n.data,
        usable: isUsable(associated, n.data, n.emaDbm),
        discovered: n.discovered,
        rssiDbm: associated ? n.sample.rssiDbm : null,
        snrDb: associated ? n.sample.snrDb : null,
        emaDbm: n.emaDbm,
        distanceM: n.sample.distanceM,
        obstacleIds: n.sample.obstacleIds,
        rainLossDb: n.sample.rainLossDb,
        report: latest,
        ageMs: lastRxMs === null ? null : this.now - lastRxMs,
        pdrPct: tracker.pdrPct,
        uniqueRx: tracker.unique,
        expected: tracker.expected,
        duplicates: tracker.duplicates,
        throughputBps: flow.throughputBps,
        iatMs: flow.iatMs,
        iatVariationMs: flow.iatVariationMs,
      }
    })
  }
}
