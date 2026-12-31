import type { Snapshot } from '../core/run'
import type { SimEvent } from '../core/types'
import type { Settings } from '../storage/save'
import { FIXEDWING, MULTIROTOR } from '../vehicles/uav'
import { UGV } from '../vehicles/ugv'
import { sampleTerrainBump } from '../world/fissures'
import type { Level } from '../world/level'
import { Synth } from './synth'

export const BPM = 72
const STEP_S = 60 / BPM / 2 // nada seperdelapan
const STEPS_PER_BAR = 8
export const LOOP_STEPS = 16 * STEPS_PER_BAR
export const LOOP_S = LOOP_STEPS * STEP_S
const LOOKAHEAD_S = 0.5
const COOLDOWN_MS = 3000

const note = (semitonesFromA4: number) => 440 * 2 ** (semitonesFromA4 / 12)
const D3 = -19
/** Enam belas birama, akor sebagai jarak semitone dari D: Dm Bb F C Gm dan penutup D terbuka. */
const CHORDS = [
  [0, 3, 7], [0, 3, 7], [-4, 0, 3], [3, 7, 10], [5, 8, 12], [0, 3, 7], [-2, 2, 5], [-2, 2, 5],
  [0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5], [5, 8, 12], [-4, 0, 3], [0, 5, 7], [0, 7, 12],
]
const PULSE = [0, 2, 1, 2, 0, 1, 2, 1]

export type Cue = 'start' | 'acquired' | 'relay' | 'lost' | 'restored' | 'ingest' | 'lowEnergy' | 'takeOff' | 'landed' | 'collision' | 'complete' | 'failed' | 'ui'
type Bus = 'music' | 'vehicle' | 'ui' | 'alerts' | 'ambience'
type Layer = 'base' | 'pulse' | 'harmony'

interface Motor { gain: GainNode, tone: OscillatorNode, tone2: OscillatorNode, grit: GainNode, texture: BiquadFilterNode, sources: AudioScheduledSourceNode[] }

/** Graf dan jadwal audio. Hanya membaca snapshot dan event, tidak pernah mengubah simulasi. */
export class AudioEngine {
  readonly cues: { cue: Cue, at: number }[] = []
  private synth: Synth
  private master: GainNode
  private buses: Record<Bus, GainNode>
  private ending: GainNode
  /** Suara dunia: musik, kendaraan, ambience, peringatan. Diredam saat jeda. */
  private world: GainNode
  private duck: GainNode
  private layers: Record<Layer, GainNode>
  private motor: Motor
  private wind: { gain: GainNode, source: AudioScheduledSourceNode }
  private rain: GainNode
  private crickets: GainNode
  private lastStrike = 0
  private step = 0
  private nextAt = 0
  private playing = false
  private once = new Set<string>()
  private lastLink = new Map<string, number>()
  private lostLinks = new Set<string>()
  private delivered = 0
  private airborne = false
  private acquired = false
  private sikLost = false
  private wasInWater = false
  private wasSinking = false
  private lastSplashAt = -Infinity
  private lastBumpAt = -Infinity
  private tap = 0
  private volume: Settings | null = null

  constructor(private ctx: BaseAudioContext) {
    this.synth = new Synth(ctx)
    const { synth } = this
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.knee.value = 6
    limiter.ratio.value = 12
    limiter.attack.value = 0.003
    limiter.release.value = 0.2
    limiter.connect(ctx.destination)
    this.master = synth.gain(0, limiter)
    this.world = synth.gain(0, this.master)
    this.duck = synth.gain(1, this.world)
    const worldSfx = synth.gain(1, this.world)
    this.buses = { music: synth.gain(1, this.duck), ambience: synth.gain(1, this.world), vehicle: synth.gain(1, this.duck), alerts: worldSfx, ui: synth.gain(1, this.master) }
    this.ending = synth.gain(1, this.buses.music)
    this.layers = { base: synth.gain(0, this.buses.music), pulse: synth.gain(0, this.buses.music), harmony: synth.gain(0, this.buses.music) }

    const gain = synth.gain(0, this.buses.vehicle)
    const body = synth.filter('lowpass', 420, 0.7, gain)
    const grit = synth.gain(0, gain)
    const tone = synth.osc('sawtooth', 48, body)
    const tone2 = synth.osc('square', 72, synth.gain(0.35, body))
    const texture = synth.filter('bandpass', 1300, 0.6, grit)
    const gravel = synth.noise(texture)
    this.motor = { gain, tone, tone2, grit, texture, sources: [tone, tone2, gravel] }
    const windGain = synth.gain(0, this.buses.ambience)
    const sway = synth.filter('bandpass', 420, 0.5, windGain)
    const sweep = ctx.createGain()
    sweep.gain.value = 190
    sweep.connect(sway.frequency)
    const lfo = synth.osc('sine', 0.09, sweep)
    this.wind = { gain: windGain, source: synth.noise(sway) }
    // Hujan: desis lebar dan rintik lebih rendah. Jangkrik: nada tinggi yang diputus-putus cepat.
    this.rain = synth.gain(0, this.buses.ambience)
    const hiss = synth.noise(synth.filter('highpass', 1700, 0.3, synth.gain(0.5, this.rain)))
    const patter = synth.noise(synth.filter('bandpass', 720, 0.5, synth.gain(0.9, this.rain)))
    this.crickets = synth.gain(0, this.buses.ambience)
    const chirp = synth.gain(0.5, this.crickets)
    const night = [synth.osc('sine', 4300, chirp), synth.osc('sine', 4720, chirp)]
    const depth = ctx.createGain()
    depth.gain.value = 0.5
    depth.connect(chirp.gain)
    const flutter = synth.osc('square', 13, depth)
    for (const s of [...this.motor.sources, this.wind.source, lfo, hiss, patter, ...night, flutter]) s.start()
  }

  private get now(): number { return this.ctx.currentTime }
  private ramp(p: AudioParam, value: number, time: number, at = this.now): void { p.setTargetAtTime(value, at, time) }

  applySettings(s: Settings): void {
    this.volume = { ...s }
    this.ramp(this.master.gain, s.mute ? 0 : s.master, 0.02)
    this.ramp(this.buses.music.gain, s.music, 0.02)
    this.ramp(this.buses.ambience.gain, s.ambience, 0.02)
    for (const bus of ['vehicle', 'alerts', 'ui'] as const) this.ramp(this.buses[bus].gain, s.sfx, 0.02)
  }

  /** Run baru: seluruh jadwal dan catatan run sebelumnya dibuang. */
  startRun(): void {
    this.cues.length = 0
    this.once.clear()
    this.lastLink.clear()
    this.lostLinks.clear()
    this.delivered = 0
    this.airborne = this.acquired = this.sikLost = this.wasInWater = this.wasSinking = false
    this.lastSplashAt = this.lastBumpAt = -Infinity
    this.step = this.lastStrike = 0
    this.duck.gain.cancelScheduledValues(this.now)
    this.ramp(this.duck.gain, 1, 0.02)
    this.retire(this.ending, 0.05)
    this.ending = this.synth.gain(1, this.buses.music)
    this.retire(this.buses.alerts, 0.02)
    this.buses.alerts = this.synth.gain(this.volume?.sfx ?? 1, this.world)
    this.replaceLayers(0.02)
    this.resumeWorld()
    this.play('start')
  }

  pauseWorld(): void {
    this.playing = false
    this.world.gain.cancelScheduledValues(this.now)
    this.world.gain.setTargetAtTime(0, this.now, 0.03)
    // Nada yang telanjur dijadwalkan ikut dibuang, lalu birama yang sama diulang saat dilanjutkan.
    this.replaceLayers(0.12)
  }

  resumeWorld(): void {
    this.world.gain.cancelScheduledValues(this.now)
    this.world.gain.setTargetAtTime(1, this.now, 0.06)
    this.ramp(this.layers.base.gain, 0.5, 0.8)
    this.updatePulse()
    if (this.delivered >= 2) this.ramp(this.layers.harmony.gain, 0.75, 1.6)
    this.step -= this.step % STEPS_PER_BAR
    this.nextAt = this.now + 0.1
    this.playing = true
  }

  /** Lapisan lama mungkin masih punya nada terjadwal. Resume membangun ulang level dari progres. */
  private replaceLayers(fade: number): void {
    for (const name of ['base', 'pulse', 'harmony'] as const) {
      this.retire(this.layers[name], fade)
      this.layers[name] = this.synth.gain(0, this.buses.music)
    }
  }

  private retire(old: GainNode, fade: number): void {
    old.gain.cancelScheduledValues(this.now)
    this.ramp(old.gain, 0, fade / 3)
    if (this.ctx instanceof AudioContext) setTimeout(() => old.disconnect(), fade * 1000 + 150)
  }

  private stopMusic(fade: number): void {
    this.playing = false
    for (const l of Object.values(this.layers)) this.ramp(l.gain, 0, fade)
  }

  /** Dipanggil tiap frame. Menjadwalkan nada sedikit di depan jam audio. */
  schedule(until = this.now + LOOKAHEAD_S): void {
    if (!this.playing) return
    // Tab yang lama tidak aktif tidak mengejar nada yang terlewat.
    if (this.ctx instanceof AudioContext && this.nextAt < this.now - 0.2) this.nextAt = this.now + 0.05
    while (this.nextAt < until) {
      this.playStep(this.step, this.nextAt)
      this.step = (this.step + 1) % LOOP_STEPS
      this.nextAt += STEP_S
    }
  }

  private playStep(step: number, at: number): void {
    const { synth, layers } = this
    const bar = Math.floor(step / STEPS_PER_BAR)
    const beat = step % STEPS_PER_BAR
    const chord = CHORDS[bar]!
    const barS = STEP_S * STEPS_PER_BAR
    if (beat === 0) {
      synth.strings(layers.base, at, barS, 0.055, chord.map((c) => note(D3 + c)), 780)
      if (bar % 2 === 0) synth.brass(layers.harmony, at, barS * 1.8, 0.09, [note(D3 - 12 + chord[0]!), note(D3 - 5 + chord[0]!)])
      synth.strings(layers.harmony, at, barS, 0.04, [note(D3 + 12 + chord[1]!), note(D3 + 12 + chord[2]!)], 1500)
    }
    const pitch = note(D3 + 12 + chord[PULSE[beat]!]! + (beat === 3 || beat === 7 ? 12 : 0))
    synth.metal(layers.pulse, at, beat % 4 === 0 ? 0.1 : 0.055, pitch, 0.5)
    if (beat === 0 || beat === 5) synth.wood(layers.pulse, at, beat === 0 ? 0.13 : 0.07, 300)
  }

  play(cue: Cue): void {
    const { synth, buses, ending } = this
    const at = this.now + 0.005
    this.cues.push({ cue, at })
    switch (cue) {
      case 'start':
        synth.wood(buses.alerts, at, 0.4, 360); synth.wood(buses.alerts, at + 0.16, 0.5, 300)
        synth.metal(buses.alerts, at + 0.18, 0.2, note(D3 + 12), 2.2); synth.metal(buses.alerts, at + 0.18, 0.09, note(D3 + 19), 2.4)
        break
      case 'acquired': synth.wood(buses.alerts, at, 0.6, 460); break
      case 'relay': synth.metal(buses.alerts, at, 0.24, note(D3 + 24), 0.26); break
      case 'lost': synth.metal(buses.alerts, at, 0.13, note(D3 + 10), 0.35); synth.metal(buses.alerts, at + 0.16, 0.1, note(D3 + 5), 0.5); this.dip(); break
      case 'restored': synth.wood(buses.alerts, at, 0.28, 380); synth.wood(buses.alerts, at + 0.13, 0.36, 480); break
      case 'ingest':
        synth.metal(buses.alerts, at, 0.2, note(D3 + 12), 1.1); synth.metal(buses.alerts, at + 0.11, 0.18, note(D3 + 19), 1.2)
        synth.strings(buses.alerts, at, 0.8, 0.05, [note(D3 + 12), note(D3 + 19)], 1500, 0.25); this.dip(); break
      case 'lowEnergy': synth.thud(buses.alerts, at, 0.55); synth.thud(buses.alerts, at + 0.26, 0.55); this.dip(); break
      case 'takeOff': synth.scrape(buses.alerts, at, 0.12); break
      case 'landed': synth.thud(buses.alerts, at, 0.3); break
      case 'collision':
        synth.scrape(buses.alerts, at, 0.32)
        synth.thud(buses.alerts, at, 0.4)
        synth.wood(buses.alerts, at + 0.012, 0.16, 210)
        break
      case 'ui': synth.wood(buses.ui, at, 0.12, [620, 590, 650][this.tap++ % 3]); break
      case 'complete':
        this.stopMusic(0.25)
        synth.metal(buses.alerts, at, 0.22, note(D3 + 12), 2.4)
        synth.strings(ending, at + 0.1, 4.8, 0.05, [0, 7, 12, 16, 19].map((c) => note(D3 + c)), 1900, 1.1)
        synth.brass(ending, at + 0.4, 4.2, 0.1, [note(D3 - 12), note(D3 - 5), note(D3 + 4)])
        synth.metal(ending, at + 1.6, 0.13, note(D3 + 24), 2.6)
        break
      case 'failed':
        this.stopMusic(0.4)
        synth.strings(ending, at, 1.2, 0.055, [note(D3), note(D3 + 3), note(D3 + 7)], 620, 0.15)
        synth.wood(buses.alerts, at + 1.1, 0.22, 240)
    }
  }

  /** Redam musik dan motor sekitar 4 dB selama pesan penting. */
  private dip(): void {
    const g = this.duck.gain
    g.cancelScheduledValues(this.now)
    g.setTargetAtTime(0.63, this.now, 0.018)
    g.setTargetAtTime(1, this.now + 0.35, 0.15)
  }

  private first(key: string): boolean {
    if (this.once.has(key)) return false
    this.once.add(key)
    return true
  }

  private updatePulse(): void {
    if (this.acquired) this.ramp(this.layers.pulse.gain, this.sikLost ? 0.14 : 0.55, this.sikLost ? 0.5 : 1.6)
  }

  onEvent(e: SimEvent): void {
    const link = `${e.hop}/${e.txId}`
    const transition = (cue: 'lost' | 'restored') => {
      if (e.timeMs - (this.lastLink.get(link) ?? -Infinity) < COOLDOWN_MS) return
      this.lastLink.set(link, e.timeMs)
      this.play(cue)
    }
    switch (e.kind) {
      case 'RX':
        if (e.hop === 'wifi' && this.first(`rx/${e.txId}`)) {
          this.play('acquired')
          this.acquired = true
          this.updatePulse()
        }
        break
      case 'UAV_REPORT': if (this.first(`uav/${e.txId}`)) this.play('relay'); break
      case 'LINK_LOST':
        if (this.once.has(`rx/${e.txId}`)) { this.lostLinks.add(link); transition('lost') }
        break
      case 'LINK_ASSOCIATED': if (this.lostLinks.delete(link)) transition('restored'); break
      case 'SIK_STATE':
        if (!this.airborne) break
        if (e.reason === 'DISCONNECTED') { this.sikLost = true; this.updatePulse(); transition('lost') }
        if (e.reason === 'CONNECTED' && this.sikLost) { this.sikLost = false; this.updatePulse(); transition('restored') }
        break
      case 'SERVER_INGEST':
        if (this.first(`base/${e.reportKey?.[0]}`)) {
          this.delivered++
          // Bunyi ingest terakhir digantikan penutup kemenangan pada tick yang sama.
          if (this.delivered < 3) this.play('ingest')
          if (this.delivered === 2) this.ramp(this.layers.harmony.gain, 0.75, 1.6)
        }
        break
      case 'LOW_ENERGY': this.play('lowEnergy'); break
      case 'TAKE_OFF': this.airborne = true; this.play('takeOff'); break
      case 'LANDED':
        this.airborne = this.sikLost = false
        this.updatePulse()
        this.play('landed')
        break
      case 'COLLISION': if (e.txId !== 'UAV') this.play('collision'); break
      case 'MISSION_COMPLETE': if (this.first('end')) this.play('complete'); break
      case 'MISSION_FAILED': if (this.first('end')) this.play('failed'); break
      default:
    }
  }

  /** Motor mengikuti kelajuan kendaraan aktif, angin mengikuti ketinggian, plus tekstur permukaan & lubang gempa. */
  update(s: Snapshot | null, level?: Level): void {
    const { motor, wind } = this
    this.weather(s)
    if (!s || s.outcome.status !== 'RUNNING') {
      this.ramp(motor.gain.gain, 0, 0.15)
      this.ramp(wind.gain.gain, s ? 0.05 : 0, 0.3)
      return
    }
    const t = 0.09
    if (s.ugv.sinking && !this.wasSinking) {
      this.synth.plunge(this.buses.vehicle, this.now + 0.005, 0.45)
    }
    this.wasSinking = s.ugv.sinking

    if (s.active === 'ugv') {
      const v = Math.min(1.3, s.ugv.groundSpeed / UGV.maxForward)
      const load = Math.min(1.4, Math.abs(s.ugv.speed) / UGV.maxForward)
      this.ramp(motor.gain.gain, !s.ugv.sinking && s.ugv.energy > 0 ? 0.05 + Math.min(1, load) * 0.11 : 0, t)
      this.ramp(motor.tone.frequency, 42 + load * 58 + (s.ugv.boosting ? 16 : 0), t)
      this.ramp(motor.tone2.frequency, 63 + load * 90 + (s.ugv.boosting ? 26 : 0), t)
      // Desis air, kecipak lumpur sawah, derak kerikil, atau gemuruh ban. Selip menambah frekuensi tinggi.
      const surface = s.ugv.inWater ? 2150 : s.ugv.inPaddy ? 960 : s.ugv.onRoad ? 660 : 1250
      const surfaceGain = s.ugv.inWater ? 0.5 : s.ugv.inPaddy ? 0.42 : s.ugv.onRoad ? 0.22 : 0.34
      this.ramp(motor.texture.frequency, surface + v * 250 + Math.min(4, Math.abs(s.ugv.slip)) * 230, t)
      this.ramp(motor.grit.gain, s.ugv.sinking ? 0.08 : Math.min(0.5, v * surfaceGain + Math.min(4, Math.abs(s.ugv.slip)) * 0.04), t)
      if (!s.ugv.sinking && s.ugv.inWater && !this.wasInWater && s.ugv.groundSpeed > 2.0 && this.now - this.lastSplashAt > 0.6) {
        this.lastSplashAt = this.now
        this.synth.splash(this.buses.vehicle, this.now + 0.005, Math.min(0.42, 0.16 + v * 0.24))
      }
      if (level && !s.ugv.sinking && !s.ugv.inWater && s.ugv.groundSpeed > 2.0 && this.now - this.lastBumpAt > 0.36) {
        const fx = Math.sin(s.ugv.heading)
        const fz = -Math.cos(s.ugv.heading)
        const hit = sampleTerrainBump(level, { x: s.ugv.x + fx * 0.9, z: s.ugv.z + fz * 0.9 })
        if (hit) {
          this.lastBumpAt = this.now
          this.synth.bump(this.buses.vehicle, this.now + 0.005, Math.min(0.32, (0.14 + v * 0.14) * hit.intensity))
        }
      }
      this.wasInWater = s.ugv.inWater
      this.ramp(wind.gain.gain, 0.055, 0.6)
    } else {
      const fixed = s.uav.type === 'fixedwing'
      const v = s.uav.groundSpeed / (fixed ? FIXEDWING.maxSpeed : MULTIROTOR.maxSpeed)
      const on = s.uav.airborne ? 1 : 0
      const groundWash = !fixed && s.uav.airborne && s.uav.y < 18 ? (1 - s.uav.y / 18) : 0
      this.ramp(motor.gain.gain, on * (0.07 + v * 0.05 + groundWash * 0.02), 0.25)
      this.ramp(motor.tone.frequency, (fixed ? 74 : 118) + v * 44 + s.uav.vy * 1.5, t)
      this.ramp(motor.tone2.frequency, (fixed ? 111 : 178) + v * 62 + s.uav.vy * 2, t)
      this.ramp(motor.texture.frequency, (fixed ? 1150 : 850 - groundWash * 240) + v * 350, 0.25)
      this.ramp(motor.grit.gain, on * (0.2 + groundWash * 0.16), 0.25)
      this.ramp(wind.gain.gain, 0.06 + Math.min(1, s.uav.y / 80) * 0.12, 0.6)
    }
  }

  /** Hujan, jangkrik, dan guntur yang tertunda menurut jarak sambaran ke kendaraan aktif. */
  private weather(s: Snapshot | null): void {
    const w = s?.outcome.status === 'RUNNING' ? s.weather : null
    this.ramp(this.rain.gain, (w?.rain ?? 0) * 0.075, 0.5)
    this.ramp(this.crickets.gain, w && w.rain === 0 && w.time !== 'Day' ? (w.time === 'Night' ? 0.011 : 0.006) : 0, 0.8)
    if (!s || !w?.strike || w.strike.index === this.lastStrike) return
    this.lastStrike = w.strike.index
    const me = s.active === 'ugv' ? s.ugv : s.uav
    const distance = Math.hypot(w.strike.x - me.x, w.strike.z - me.z)
    const near = Math.max(0, 1 - distance / 700)
    this.synth.thunder(this.buses.ambience, this.now + 0.03 + distance / 340, 0.22 + 0.3 * near, near)
  }

  /** Skenario terpadat untuk pengukuran: semua lapisan, motor penuh, dan isyarat berurutan. */
  renderDense(seconds: number): void {
    this.world.gain.value = 1
    this.nextAt = 0.1
    this.playing = true
    for (const [name, level] of [['base', 0.5], ['pulse', 0.55], ['harmony', 0.75]] as const) this.layers[name].gain.value = level
    this.motor.gain.gain.value = 0.16
    this.motor.grit.gain.value = 0.3
    this.wind.gain.gain.value = 0.18
    this.rain.gain.value = 0.075
    this.schedule(seconds)
    const at = this.now
    const { synth, buses } = this
    for (let t = 2; t < seconds - 3; t += 4) {
      synth.wood(buses.alerts, at + t, 0.6, 460)
      if (t % 12 === 2) synth.thunder(buses.ambience, at + t, 0.52, 1)
      synth.thud(buses.alerts, at + t, 0.55)
      synth.metal(buses.alerts, at + t + 0.1, 0.24, note(D3 + 24), 0.3)
      synth.metal(buses.alerts, at + t + 0.1, 0.2, note(D3 + 12), 1.1)
    }
  }

  get state() {
    return {
      playing: this.playing, step: this.step, volume: this.volume, cues: this.cues,
      gains: { master: this.master.gain.value, world: this.world.gain.value, motor: this.motor.gain.gain.value, base: this.layers.base.gain.value, pulse: this.layers.pulse.gain.value, harmony: this.layers.harmony.gain.value },
    }
  }
}

/** Merender campuran terpadat secara luring dan mengembalikan puncak sampel dalam dBFS. */
export async function measurePeak(settings: Settings): Promise<{ peakDb: number, rmsDb: number, loopJumpDb: number }> {
  const seconds = 60
  const ctx = new OfflineAudioContext(1, 44_100 * seconds, 44_100)
  const engine = new AudioEngine(ctx)
  engine.applySettings(settings)
  engine.renderDense(seconds)
  const data = (await ctx.startRendering()).getChannelData(0)
  let peak = 0
  let sum = 0
  for (const v of data) { peak = Math.max(peak, Math.abs(v)); sum += v * v }
  // Lompatan antarsampel terbesar di sekitar batas loop, untuk mendeteksi klik.
  let jump = 0
  const loop = Math.round((0.1 + LOOP_S) * 44_100)
  for (let i = loop - 400; i < loop + 400; i++) jump = Math.max(jump, Math.abs(data[i]! - data[i - 1]!))
  const db = (v: number) => 20 * Math.log10(v || 1e-9)
  return { peakDb: db(peak), rmsDb: db(Math.sqrt(sum / data.length)), loopJumpDb: db(jump) }
}
