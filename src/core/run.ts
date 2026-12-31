import { badgeEarned, judge, objectives, score, type Outcome, type Score } from '../missions/rules'
import { BaseLink, type BaseSnapshot } from '../simulation/base-link'
import { UavInventory, type DeliveryStage, type IngestPath } from '../simulation/protocol/base'
import type { RfProfile } from '../simulation/rf/propagation'
import { SikLink, type SikOptions, type SikSnapshot } from '../simulation/sik-link'
import { WifiNetwork, type NodeSnapshot } from '../simulation/wifi-network'
import { RunLog } from '../telemetry/log'
import { APPROACH_OFFER_M, FIXEDWING, MULTIROTOR, PAD_RADIUS_M, beginLanding, beginLoiter, createUav, isAirborne, stepUav, takeOff, type UavState } from '../vehicles/uav'
import { UGV, createUgvState, stepUgv, type Ground, type UgvState } from '../vehicles/ugv'
import { createAirspace, createRfGeometry } from '../world/geometry'
import { distanceToPolyline, validateMission, type Mission, type Point } from '../world/level'
import { createGroundMover, type GroundMover } from '../world/physics'
import { heightAt, slopeAt } from '../world/relief'
import { Weather, type Conditions, type WeatherSnapshot } from '../world/weather'
import { TICK_S, tickToMs } from './clock'
import { IDLE_INPUT, type Action, type Command, type ControlInput, type EmitEvent, type NodeId, type Report, type SimEvent, type UavType, type VehicleId } from './types'

const COLLISION_COOLDOWN_MS = 2000
const STUCK_MS = 3000
const RECOVERY_MS = 2500
const SUBMERGE_MS = 1350
const TRAIL_STEP_M = 0.5
const TRAIL_POINTS = 24
const LOW_ENERGY = [25, 10]

export interface Fixtures {
  sik?: SikOptions
  dropServerAcks?: number
  /** Memaksa jalur wireless posko mati sepanjang run */
  baseOff?: boolean
}

export interface RunConfig {
  mission: Mission
  uav: UavType
  profiles: { wifi: RfProfile, sik: RfProfile }
  runId: string
  seed?: number
  fixtures?: Fixtures
}

export type ContextAction = 'TAKE_OFF' | 'LAND' | 'APPROACH' | 'RECOVER'

export interface NodeView extends NodeSnapshot {
  delivery: DeliveryStage
  /** Versi terbaru di UAV dan di server */
  uavSeq: number | null
  serverSeq: number | null
  serverPath: IngestPath | null
  /** Tujuan misi untuk node ini sudah terpenuhi */
  done: boolean
}

export interface Snapshot {
  runId: string
  seed: number
  missionId: string
  tick: number
  timeMs: number
  remainingMs: number
  active: VehicleId
  context: ContextAction | null
  ugv: UgvState & { inWater: boolean, inPaddy: boolean, onRoad: boolean, contactId: string | null, recovering: boolean, sinking: boolean, submerge: number, groundY: number, grade: number }
  uav: UavState & { airborne: boolean, returnCost: number | null }
  nodes: NodeView[]
  zoneId: number | null
  sik: SikSnapshot
  base: BaseSnapshot
  goals: { nodes: { id: NodeId, done: boolean }[], local: boolean | null, loiter: boolean | null }
  /** null pada misi siang cerah tanpa cuaca */
  weather: WeatherSnapshot | null
  outcome: Outcome
}

export interface Pose { x: number, z: number, heading: number }
export interface Poses { ugv: Pose, uav: Pose & { y: number, bank: number, pitch: number } }

/** Simulasi tanpa DOM, GPU, atau jam sistem. Presentasi hanya membaca snapshot dan event. */
export class Run {
  /** Tick berikutnya yang akan diproses */
  tick = 0
  readonly events: SimEvent[] = []
  /** Jejak input bertanda tick, cukup untuk memutar ulang run dengan seed yang sama. */
  readonly recording: Command[] = []
  readonly log = new RunLog()
  readonly seed: number
  outcome: Outcome = { status: 'RUNNING' }
  collisions = 0
  recoveries = 0

  private pending: Command[] = []
  private nextOrder = 0
  private input: ControlInput = IDLE_INPUT
  private autopilot: { ugv?: ControlInput, uav?: ControlInput } | null = null
  private active: VehicleId = 'ugv'
  private ugv: UgvState
  private uav: UavState
  private contactId: string | null = null
  private contactEndedMs = -Infinity
  private stuckSinceMs: number | null = null
  private trail: Point[] = []
  private recovery: { startMs: number, path: Point[] } | null = null
  private submerging: { startMs: number, waterId: string, driftX: number, driftZ: number } | null = null
  private ugvSubmerged = false
  private inWater = false
  private inPaddy = false
  private onRoad = true
  private loiterReceipt = false
  private overlapSeen = false
  private inventory = new UavInventory()
  private wifi: WifiNetwork
  private sik: SikLink
  private base: BaseLink
  private mover: GroundMover
  private airspace
  private weather: Weather | null
  private liveConditions: Conditions | undefined

  constructor(readonly config: RunConfig) {
    const { mission, profiles, fixtures = {} } = config
    validateMission(mission)
    if (!mission.uavOptions.includes(config.uav)) throw new Error(`Misi ${mission.id}: UAV ${config.uav} tidak diizinkan`)
    this.seed = config.seed ?? mission.seed
    const { level } = mission
    this.ugv = createUgvState(level.spawn)
    this.uav = createUav(config.uav, level)
    const geometry = createRfGeometry(level.structures, level.relief)
    this.liveConditions = mission.conditions
    this.weather = mission.conditions ? new Weather(mission.conditions, this.seed, level.size) : null
    const nodes = level.relief ? level.nodes.map((n) => ({ ...n, antennaM: n.antennaM + heightAt(level, n.x, n.z) })) : level.nodes
    this.airspace = createAirspace(level.structures)
    this.wifi = new WifiNetwork(nodes, profiles.wifi, geometry, this.seed, this.emit)
    this.sik = new SikLink(profiles.sik, geometry, this.seed, this.emit, this.onUavReport, fixtures.sik)
    const [urgent] = Object.entries(mission.nodeDeadlineMs)
    this.base = new BaseLink({ x: level.basecamp.x, y: level.basecamp.antennaM, z: level.basecamp.z }, geometry, this.inventory, this.emit, {
      outages: fixtures.baseOff ? [{ fromMs: 0, toMs: Infinity }] : mission.outages,
      priority: urgent ? { nodeId: Number(urgent[0]) as NodeId, untilMs: urgent[1] } : null,
      dropAcks: fixtures.dropServerAcks,
      rangeFactor: this.weather?.baseRange,
    })
    this.mover = createGroundMover(level, UGV.radiusM)
    this.emit('RUN_START')
  }

  /** Tanpa argumen tick, perintah berlaku pada tick berikutnya. */
  enqueue(action: Action, tick = this.tick): void {
    const command = { tick: Math.max(tick, this.tick), order: this.nextOrder++, action: structuredClone(action) }
    if (!this.config.mission.freeRoam) this.recording.push(command)
    this.pending.push(command)
    this.pending.sort((a, b) => a.tick - b.tick || a.order - b.order)
  }

  step(): void {
    if (this.outcome.status !== 'RUNNING') return
    const now = tickToMs(this.tick)
    while (this.pending.length > 0 && this.pending[0]!.tick <= this.tick) this.apply(this.pending.shift()!.action, now)
    const { weather } = this
    const strike = weather?.step(this.tick, now)
    if (strike) this.emit('LIGHTNING', { reason: `STRIKE_${strike.index}` })
    this.moveUgv(now)
    const landed = this.moveUav()

    const { ugv, uav } = this
    const powered = ugv.energy > 0 && !this.submerging && !this.ugvSubmerged
    const ugvAntenna = { x: ugv.x, y: heightAt(this.config.mission.level, ugv.x, ugv.z) + UGV.antennaM, z: ugv.z }
    const uavAntenna = { x: uav.x, y: Math.max(0.5, uav.y), z: uav.z }
    const airborne = isAirborne(uav)
    this.wifi.step(this.tick, now, ugvAntenna, powered, weather?.air('wifi', now))
    this.sik.step(this.tick, now, ugvAntenna, airborne ? uavAntenna : null, powered, this.wifi.cached(), weather?.air('sik', now))
    if (uav.phase !== 'DOWN') this.base.step(this.tick, now, uavAntenna, airborne, landed)

    if (this.tick % 30 === 0) this.record(now)
    if (!this.config.mission.freeRoam) this.settle(now)
    this.tick++
  }

  private apply(action: Action, now: number): void {
    const { ugv, uav, config: { mission: { level } } } = this
    switch (action.type) {
      case 'control':
        this.input = action.input
        break
      case 'switch':
        this.active = this.active === 'ugv' ? 'uav' : 'ugv'
        this.input = IDLE_INPUT
        if (this.active === 'ugv' && uav.type === 'fixedwing' && uav.phase === 'FLY') this.loiter()
        this.emit('SWITCH', { reason: this.active })
        break
      case 'loiter':
        if (this.active === 'uav' && uav.type === 'fixedwing' && uav.y >= FIXEDWING.minAlt) {
          if (uav.phase === 'LOITER') { uav.phase = 'FLY'; uav.orbit = null } else this.loiter()
        }
        break
      case 'swapUav':
        this.swapUav(action.uav)
        break
      case 'context':
        switch (this.context()) {
          case 'TAKE_OFF':
            takeOff(uav)
            this.emit('TAKE_OFF')
            break
          case 'LAND':
          case 'APPROACH':
            beginLanding(uav, level)
            this.emit('APPROACH')
            break
          case 'RECOVER':
            this.recoveries++
            this.recovery = { startMs: now, path: [{ x: ugv.x, z: ugv.z }, ...this.trail.toReversed()] }
            this.emit('RECOVER')
            break
          case null:
        }
    }
  }

  /** Mengganti jenis UAV khusus mode freeRoam. UAV baru mulai aman di pad tanpa mengubah UGV maupun data. */
  swapUav(next: UavType): boolean {
    if (!this.config.mission.freeRoam || this.uav.type === next || !this.config.mission.uavOptions.includes(next)) return false
    this.uav = createUav(next, this.config.mission.level)
    if (this.active === 'uav') this.input = IDLE_INPUT
    this.emit('SWITCH', { reason: next })
    return true
  }

  private loiter(): void {
    beginLoiter(this.uav, this.config.mission.level)
    this.emit('LOITER')
  }

  private context(): ContextAction | null {
    const { uav, config: { mission: { level: { basecamp } } } } = this
    if (this.active === 'ugv') return !this.recovery && !this.submerging && this.stuckSinceMs !== null && tickToMs(this.tick) - this.stuckSinceMs >= STUCK_MS ? 'RECOVER' : null
    if (uav.phase === 'PAD') return uav.energy > 0 ? 'TAKE_OFF' : null
    const d = Math.hypot(uav.x - basecamp.x, uav.z - basecamp.z)
    if (uav.type === 'multirotor') return uav.phase === 'FLY' && d <= PAD_RADIUS_M ? 'LAND' : null
    return (uav.phase === 'FLY' || uav.phase === 'LOITER') && uav.y >= FIXEDWING.minAlt && d <= APPROACH_OFFER_M ? 'APPROACH' : null
  }

  private moveUgv(now: number): void {
    const { ugv } = this
    if (this.submerging) return this.sinkUgv(now)
    if (this.recovery) return this.recover(now)
    const ground = this.groundAt(ugv)
    const before = ugv.energy
    const input = this.autopilot?.ugv ?? (this.active === 'ugv' ? this.input : { ...IDLE_INPUT, brake: true })
    const hitId = stepUgv(ugv, input, TICK_S, ground, this.mover)
    if (this.config.mission.freeRoam) ugv.energy = before
    this.checkEnergy('UGV', before, ugv.energy)
    // Jika UGV meluncur masuk ke perairan dalam (sungai atau laut), mulai proses tenggelam.
    const deep = this.deepWaterAt(ugv)
    if (deep) {
      const riverFlow = deep.x1 - deep.x0 <= 60
      this.submerging = {
        startMs: now,
        waterId: deep.id,
        driftX: riverFlow ? 0 : 1.1,
        driftZ: riverFlow ? 2.4 : 0.35,
      }
      this.inWater = true
      this.inPaddy = false
      this.onRoad = false
      this.stuckSinceMs = null
      this.contactId = deep.id
      this.collisions++
      this.emit('COLLISION', { reason: deep.id })
      return
    }
    // Satu tabrakan saat kontak dimulai, lalu 2 detik setelah kontak berakhir (GDD §6).
    if (hitId && !this.contactId && now - this.contactEndedMs >= COLLISION_COOLDOWN_MS) {
      this.collisions++
      this.emit('COLLISION', { reason: hitId })
    }
    if (!hitId && this.contactId) this.contactEndedMs = now
    this.contactId = hitId

    const pushing = hitId !== null && ugv.groundSpeed < 0.4
    // Masih dianggap tersangkut sampai kendaraan benar-benar bergerak lagi.
    if (pushing) this.stuckSinceMs ??= now
    else if (ugv.groundSpeed > 0.8) this.stuckSinceMs = null
    const last = this.trail.at(-1)
    if (!hitId && (!last || Math.hypot(ugv.x - last.x, ugv.z - last.z) >= TRAIL_STEP_M)) {
      this.trail.push({ x: ugv.x, z: ugv.z })
      if (this.trail.length > TRAIL_POINTS) this.trail.shift()
    }
  }

  private deepWaterAt(p: Point) {
    return this.config.mission.level.structures.find(
      (s) => s.kind === 'river' && p.x >= s.x0 + 0.55 && p.x <= s.x1 - 0.55 && p.z >= s.z0 && p.z <= s.z1,
    )
  }

  /** UGV terseret arus dan tenggelam saat masuk sungai/laut. Kampanye gagal (retry dari awal), Training kembali ke spawn. */
  private sinkUgv(now: number): void {
    const { ugv } = this
    const sub = this.submerging!
    const progress = Math.min(1, (now - sub.startMs) / SUBMERGE_MS)
    const [fx, fz] = [Math.sin(ugv.heading), -Math.cos(ugv.heading)]
    const drag = Math.exp(-4.6 * TICK_S)
    ugv.speed *= drag
    ugv.slip *= drag
    ugv.yawRate *= drag
    ugv.boosting = false
    const sinkDamp = Math.max(0, 1 - progress * 0.85)
    const dx = (fx * ugv.speed - fz * ugv.slip + sub.driftX * sinkDamp) * TICK_S
    const dz = (fz * ugv.speed + fx * ugv.slip + sub.driftZ * sinkDamp) * TICK_S
    const next = this.mover.move(ugv, dx, dz)
    ugv.x = next.x
    ugv.z = next.z
    ugv.groundSpeed = Math.hypot(dx, dz) / TICK_S
    this.inWater = true
    this.inPaddy = false
    this.onRoad = false

    if (now - sub.startMs < SUBMERGE_MS) return
    if (this.config.mission.freeRoam) {
      // Di mode Free Roam / Training, kembalikan UGV ke titik awal agar pemain memulai ulang dari start.
      const { spawn } = this.config.mission.level
      Object.assign(ugv, { x: spawn.x, z: spawn.z, heading: spawn.heading, speed: 0, slip: 0, yawRate: 0, groundSpeed: 0, boosting: false })
      this.input = IDLE_INPUT
      this.submerging = null
      this.contactId = null
      this.contactEndedMs = now
      this.stuckSinceMs = null
      this.inWater = false
      this.inPaddy = false
      this.trail = [{ x: spawn.x, z: spawn.z }]
      this.emit('RECOVER', { reason: 'SUBMERGED_RESET' })
    } else {
      this.ugvSubmerged = true
    }
  }

  private groundAt(p: Point): Ground {
    const { level } = this.config.mission
    const water = level.water.find((w) => p.x >= w.x0 && p.x <= w.x1 && p.z >= w.z0 && p.z <= w.z1)
    this.inWater = water !== undefined
    this.onRoad = level.roads.some((r) => distanceToPolyline(p, r.points) <= r.width / 2 + 0.6)
    this.inPaddy = !this.inWater && !this.onRoad && level.paddies.some((b) => p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1)
    const ground: Ground = { onRoad: this.onRoad && !water, drag: water?.speedFactor ?? (this.onRoad ? 1 : UGV.groundFactor) }
    if (level.relief) ground.slope = slopeAt(level, p.x, p.z)
    const c = this.liveConditions
    if (c && c.rain > 0) {
      ground.grip = 1 - c.profile.ugv.grip * c.rain
      ground.brake = 1 - c.profile.ugv.brake * c.rain
      if (!this.onRoad) ground.drag *= 1 - c.profile.ugv.mud * c.rain
    }
    return ground
  }

  /** Mundur menyusuri jejak yang pernah dilalui selama 2,5 detik simulasi, tanpa teleport. */
  private recover(now: number): void {
    const { startMs, path } = this.recovery!
    const { ugv } = this
    const k = Math.min(1, (now - startMs) / RECOVERY_MS) * (path.length - 1)
    const i = Math.min(path.length - 2, Math.floor(k))
    const a = path[Math.max(0, i)]!
    const b = path[Math.max(0, i + 1)] ?? a
    ugv.x = a.x + (b.x - a.x) * (k - i)
    ugv.z = a.z + (b.z - a.z) * (k - i)
    ugv.speed = ugv.slip = ugv.yawRate = ugv.groundSpeed = 0
    if (now - startMs < RECOVERY_MS) return
    this.recovery = null
    this.stuckSinceMs = null
    this.contactId = null
    this.contactEndedMs = now
    this.trail = [{ x: ugv.x, z: ugv.z }]
  }

  private moveUav(): boolean {
    const { uav } = this
    const before = uav.energy
    const wasBlocked = uav.blockedId
    const uavInput = this.autopilot?.uav ?? (this.active === 'uav' ? this.input : IDLE_INPUT)
    const landed = stepUav(uav, uavInput, TICK_S, { level: this.config.mission.level, airspace: this.airspace, wind: this.weather?.wind })
    if (this.config.mission.freeRoam) uav.energy = before
    this.checkEnergy('UAV', before, uav.energy)
    if (uav.blockedId && !wasBlocked) this.emit('COLLISION', { txId: 'UAV', reason: `avoid:${uav.blockedId}` })
    if (landed) this.emit('LANDED')
    return landed
  }

  private checkEnergy(txId: string, before: number, after: number): void {
    for (const level of LOW_ENERGY) if (before > level && after <= level) this.emit('LOW_ENERGY', { txId, reason: String(level) })
    if (before > 0 && after === 0) this.emit('ENERGY_DEPLETED', { txId })
  }

  private onUavReport = (report: Report): void => {
    if (this.uav.phase === 'LOITER') this.loiterReceipt = true
    if (this.inventory.store(report)) this.emit('UAV_REPORT', { hop: 'sik', txId: `N${report.nodeId}`, rxId: 'UAV', reportKey: `${report.nodeId}/${report.bootId}/${report.seq}`, frameSeq: report.seq })
  }

  private record(now: number): void {
    const { ugv, uav, log } = this
    // Latihan tidak diekspor. Simpan 10–11 menit jejak, tanpa membuang sel cakupan.
    if (this.config.mission.freeRoam && log.series.length >= 660) {
      log.series.splice(0, 60)
      log.track.splice(0, 120)
    }
    const nodes = this.wifi.snapshot()
    const sik = this.sik.snapshot()
    const usable = nodes.filter((n) => n.usable)
    if (usable.length >= 2) this.overlapSeen = true
    log.track.push({ tick: this.tick, ugv: [ugv.x, ugv.z], uav: [uav.x, uav.y, uav.z], active: this.active })
    log.cover('ugv', ugv.x, ugv.z, { usable: usable.length, rssiDbm: Math.max(...nodes.map((n) => n.rssiDbm ?? -Infinity)), timeMs: now, altitudeM: 0 })
    if (isAirborne(uav)) log.cover('uav', uav.x, uav.z, { usable: sik.state === 'CONNECTED' ? 1 : 0, rssiDbm: sik.rssiDbm, timeMs: now, altitudeM: uav.y })
    if (this.tick % 60 === 0) log.series.push({ timeMs: now, wifi: Object.fromEntries(nodes.map((n) => [n.id, n.rssiDbm])), sik: sik.rssiDbm })
  }

  private settle(now: number): void {
    this.outcome = judge(this.config.mission, {
      nowMs: now,
      ledger: this.base.server.ledger,
      onUav: this.inventory.all(),
      loiterReceipt: this.loiterReceipt,
      uavDown: this.uav.phase === 'DOWN',
      ugvEnergy: this.ugv.energy,
      ugvSubmerged: this.ugvSubmerged,
    })
    if (this.outcome.status === 'COMPLETE') this.emit('MISSION_COMPLETE')
    if (this.outcome.status === 'FAILED') this.emit('MISSION_FAILED', { reason: this.outcome.reason })
  }

  private emit: EmitEvent = (kind, detail) => {
    this.events.push({
      schemaVersion: 1, source: 'SIMULATED', runId: this.config.runId, tick: this.tick, timeMs: tickToMs(this.tick), kind,
      hop: null, txId: null, rxId: null, reportKey: null, frameSeq: null, rssiDbm: null, snrDb: null, reason: null,
      ...detail,
    })
  }

  get ledger() { return this.base.server.ledger }

  /** Skor diagnostik juga tersedia untuk run yang gagal, tetapi tanpa peringkat di layar. */
  score(): Score {
    const nodes = this.wifi.snapshot()
    return score({
      mission: this.config.mission,
      ledger: this.ledger,
      wifiPdr: Object.fromEntries(nodes.map((n) => [n.id, n.pdrPct])),
      sikPdr: this.sik.snapshot().pdrPct,
      elapsedMs: tickToMs(this.tick),
      energy: { ugv: this.ugv.energy, uav: this.uav.energy },
      collisions: this.collisions,
      recoveries: this.recoveries,
    })
  }

  badge(): boolean { return this.outcome.status === 'COMPLETE' && badgeEarned(this.config.mission, this.ledger, this.overlapSeen) }

  /** Tanjakan searah badan UGV, positif saat menanjak. */
  private grade(): number {
    const { ugv, config: { mission: { level } } } = this
    if (!level.relief) return 0
    const slope = slopeAt(level, ugv.x, ugv.z)
    return slope.x * Math.sin(ugv.heading) - slope.z * Math.cos(ugv.heading)
  }

  /** Pose ringan untuk interpolasi visual. */
  poses(): Poses {
    const { ugv, uav } = this
    const bank = uav.type === 'fixedwing' ? Math.max(-1.05, Math.min(1.05, Math.atan((uav.turnRate * uav.groundSpeed) / 24))) : 0
    const pitch = uav.type === 'fixedwing' ? Math.max(-0.3, Math.min(0.3, uav.vy / 20)) : -Math.min(0.42, uav.groundSpeed * 0.0145)
    return { ugv: { x: ugv.x, z: ugv.z, heading: ugv.heading }, uav: { x: uav.x, y: uav.y, z: uav.z, heading: uav.heading, bank, pitch } }
  }

  /** Perkiraan energi untuk kembali ke pad pada kecepatan jelajah, dengan cadangan 20%. */
  private returnCost(): number | null {
    const { uav, config: { mission: { level: { basecamp } } } } = this
    if (!isAirborne(uav) || this.config.mission.freeRoam) return null
    const d = Math.hypot(uav.x - basecamp.x, uav.z - basecamp.z)
    const [cruise, idle, perV] = uav.type === 'multirotor' ? [MULTIROTOR.cruise, 0.16, 0.004] : [FIXEDWING.cruise, 0.08, 0.002]
    return (d / cruise) * (idle + perV * cruise) * 1.2
  }

  snapshot(): Snapshot {
    const { mission } = this.config
    const timeMs = tickToMs(this.tick)
    const goals = objectives(mission, { ledger: this.ledger, loiterReceipt: this.loiterReceipt })
    return {
      runId: this.config.runId,
      seed: this.seed,
      missionId: mission.id,
      tick: this.tick,
      timeMs,
      remainingMs: Math.max(0, mission.deadlineMs - timeMs),
      active: this.active,
      context: this.context(),
      ugv: {
        ...this.ugv,
        inWater: this.inWater,
        inPaddy: this.inPaddy,
        onRoad: this.onRoad,
        contactId: this.contactId,
        groundY: heightAt(mission.level, this.ugv.x, this.ugv.z),
        grade: this.grade(),
        recovering: this.recovery !== null,
        sinking: this.submerging !== null || this.ugvSubmerged,
        submerge: this.ugvSubmerged ? 1 : this.submerging ? Math.min(1, (timeMs - this.submerging.startMs) / SUBMERGE_MS) : 0,
      },
      uav: { ...this.uav, airborne: isAirborne(this.uav), returnCost: this.returnCost() },
      nodes: this.wifi.snapshot().map((n) => {
        const last = this.ledger.findLast((e) => e.report.nodeId === n.id)
        return {
          ...n,
          delivery: this.inventory.stage(n.id),
          uavSeq: this.inventory.latest(n.id)?.seq ?? null,
          serverSeq: last?.report.seq ?? null,
          serverPath: last?.path ?? null,
          done: goals.nodes.find((g) => g.id === n.id)!.done,
        }
      }),
      zoneId: this.wifi.zone.id,
      sik: this.sik.snapshot(),
      base: this.base.snapshot(),
      goals,
      weather: this.weather?.snapshot(timeMs) ?? null,
      outcome: this.outcome,
    }
  }

  /** Mengganti kondisi cuaca secara langsung saat pratinjau/demo (freeRoam) tanpa membangun ulang dunia. */
  setConditions(conditions: Conditions | undefined): void {
    if (!this.config.mission.freeRoam) return
    this.liveConditions = conditions
    this.weather = conditions ? new Weather(conditions, this.seed, this.config.mission.level.size, tickToMs(this.tick)) : null
  }

  /** Kendali paralel UGV & UAV khusus mode freeRoam (misalnya demo latar menu) tanpa memengaruhi permainan. */
  setAutopilot(ugv: ControlInput | null, uav: ControlInput | null): void {
    if (!this.config.mission.freeRoam) return
    this.autopilot = ugv || uav ? { ugv: ugv ?? undefined, uav: uav ?? undefined } : null
  }

  /** Menerbangkan UAV dari pad untuk demo latar menu (hanya freeRoam). */
  launchUavDemo(): void {
    if (!this.config.mission.freeRoam || this.uav.phase !== 'PAD') return
    takeOff(this.uav)
  }

  dispose(): void { this.mover.dispose() }
}
