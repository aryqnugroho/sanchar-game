import { PRESETS, type Preset } from '../../content/weather-synthetic-v1'
import type { Snapshot } from '../core/run'
import type { ControlInput, UavType } from '../core/types'
import { FIXEDWING } from '../vehicles/uav'
import { validateLevel, type Mission, type Point } from '../world/level'
import { heightAt } from '../world/relief'
import { planRoute } from '../world/route'

const RAD = Math.PI / 180
const SOFTEN_MS = 150
const FADE_MS = 680
/** Jarak minimum yang masih bisa ditempuh UGV sejak awal adegan, m */
const RUNWAY_M = 200
/** Peta 2 km terlalu lama dimuat untuk sekadar latar. */
const MAX_SIZE_M = 1000

const MOOD_LIST = Object.keys(PRESETS) as Preset[]
export type TitleShot = 'ugv-chase' | 'uav-flight' | 'tactical-link' | 'ugv-low'
const SHOT_LIST: readonly TitleShot[] = ['ugv-chase', 'uav-flight', 'tactical-link', 'ugv-low']

/** Putaran tertutup di jalan desa & klinik Training agar pratinjau suasana terus bergerak mulus tanpa terputus. */
export const TRAINING_PREVIEW_PATH: readonly Point[] = [
  { x: 645, z: 330 },
  { x: 658, z: 300 },
  { x: 640, z: 270 },
  { x: 676, z: 254 },
  { x: 718, z: 266 },
  { x: 718, z: 335 },
  { x: 692, z: 350 },
  { x: 644, z: 345 },
]

export interface Scene { mission: Mission, path: Point[], startIndex: number, uav: UavType, mood: Preset }

export interface TitleCameraFocus extends Point {
  y?: number
  shot: 'title'
  extent: number
  pitch: number
  paceMs: number
}

function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

/** Undian tanpa pengulangan: setiap item muncul sekali sebelum kantong diisi lagi, tanpa dua item sama berurutan. */
export function shuffleBag<T>(items: readonly T[]): () => T {
  let bag: T[] = []
  let last: T | undefined
  return () => {
    if (!bag.length) {
      bag = shuffle(items)
      if (bag.length > 1 && bag.at(-1) === last) bag.reverse()
    }
    last = bag.pop()!
    return last
  }
}

const randBetween = (min: number, max: number) => min + Math.random() * (max - min)
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Undian suasana acak tanpa pengulangan berurutan untuk pergantian musim di latar Title. */
export function moodBag(): () => Preset {
  return shuffleBag(MOOD_LIST)
}

/**
 * Undian map acak dari sektor kampanye (<= 1 km) untuk latar Main Menu.
 * Setiap panggilan memilih map berbeda dan suasana awal berbeda, lalu di atas map tersebut
 * suasana/musim berganti secara mulus tanpa membongkar ulang dunia 3D.
 */
export function sceneBag(missions: readonly Mission[]): () => Scene {
  const eligible = missions.filter((m) => m.level.size <= MAX_SIZE_M)
  const pickMap = shuffleBag(eligible)
  const pickMood = moodBag()
  return () => {
    const base = pickMap()
    const mood = pickMood()
    const uav = base.uavOptions.length > 1 && Math.random() < 0.55 ? 'fixedwing' : base.uavOptions[0]!
    return place(base, uav, mood)
  }
}

/** Menaruh UGV di titik acak pada rute misi dengan rute patroli bolak-balik yang utuh. */
function place(m: Mission, uav: UavType, mood: Preset): Scene {
  const full = planRoute(m).legs.flatMap((l) => l.points)
  const cond = PRESETS[mood]
  let left = 0
  let latest = full.length - 1
  while (latest > 0 && left < RUNWAY_M) {
    left += Math.hypot(full[latest]!.x - full[latest - 1]!.x, full[latest]!.z - full[latest - 1]!.z)
    latest--
  }
  const demoBase: Mission = { ...m, freeRoam: true, deadlineMs: Infinity, conditions: cond }
  // Titik awal wajib memenuhi aturan level, misalnya tidak di lereng. Awal misi selalu sah.
  for (let tries = 0; tries < 12; tries++) {
    const i = Math.floor(Math.random() * (latest + 1))
    const [a, b] = [full[i]!, full[i + 1] ?? full[i]!]
    const level = { ...m.level, spawn: { x: a.x, z: a.z, heading: Math.atan2(b.x - a.x, -(b.z - a.z)) } }
    try { validateLevel(level) } catch { continue }
    return { mission: { ...demoBase, level }, path: full, startIndex: i, uav, mood }
  }
  return { mission: demoBase, path: full, startIndex: 0, uav, mood }
}

type UavTask = 'escort' | 'low-recon' | 'relay-arc'
const UAV_TASKS: readonly UavTask[] = ['escort', 'low-recon', 'relay-arc']

/**
 * Pengarah demo organik untuk latar Main Menu dan pratinjau Training:
 * - UGV menyusuri rute dengan kecepatan adaptif tikungan, boost alami di jalan lurus, dan jeda singkat dekat sensor.
 * - UAV (multirotor / fixed-wing) terbang aktif mengawal UGV & menyambungkan link SiK/Basecamp.
 * - Kamera sinematik berganti sudut secara acak (UGV chase, UAV flight, tactical network, hero low) tanpa freeze.
 */
export class TitleDirector {
  private index = 0
  private dir: 1 | -1 = 1
  private pauseTicks = 0
  private visitedAt = new Map<number, number>()
  private boostTicks = 0
  private boostCooldown = 140
  private stuckTicks = 0
  private tickCount = 0

  private uavAngle = Math.random() * Math.PI * 2
  private uavDir: 1 | -1 = Math.random() < 0.5 ? 1 : -1
  private uavTask: UavTask = 'escort'
  private uavTaskUntilTick = 420
  private nextUavTask = shuffleBag(UAV_TASKS)

  private pickShot = shuffleBag(SHOT_LIST)
  private currentShot: TitleShot
  private nextShotAtMs = 0
  private nextMoodAtMs = 0
  private pickMood = moodBag()
  private currentMood: Preset

  constructor(
    private mission: Mission,
    private path: readonly Point[],
    readonly uavType: UavType,
    private readonly options: { loop: boolean, flyUav: boolean, mood: Preset, startIndex?: number },
  ) {
    this.index = clamp(options.startIndex ?? 0, 0, Math.max(0, path.length - 1))
    this.currentMood = options.mood
    // Hindari memilih mood awal dua kali berturut-turut saat undian pertama.
    const firstCandidates: TitleShot[] = options.flyUav ? ['ugv-chase', 'tactical-link', 'uav-flight', 'ugv-low'] : ['ugv-chase']
    this.currentShot = firstCandidates[Math.floor(Math.random() * firstCandidates.length)]!
    const now = typeof performance !== 'undefined' ? performance.now() : 0
    this.nextShotAtMs = now + randBetween(8500, 12_500)
    this.nextMoodAtMs = now + randBetween(10_500, 14_000)
  }

  get shot(): TitleShot { return this.currentShot }
  get mood(): Preset { return this.currentMood }

  /** Mengembalikan mood baru bila waktunya berganti musim/suasana di Title, null bila belum. */
  pollMood(nowMs: number): Preset | null {
    if (nowMs < this.nextMoodAtMs) return null
    let next = this.pickMood()
    if (next === this.currentMood) next = this.pickMood()
    this.currentMood = next
    this.nextMoodAtMs = nowMs + randBetween(10_500, 14_500)
    return next
  }

  /** Memperbarui pilihan sudut kamera sinematik secara acak tanpa memotong/membekukan layar. */
  pollShot(nowMs: number, s: Snapshot): TitleShot {
    if (!this.options.flyUav) return 'ugv-chase'
    if (nowMs >= this.nextShotAtMs) {
      let candidate = this.pickShot()
      if (candidate === this.currentShot) candidate = this.pickShot()
      if (!s.uav.airborne && (candidate === 'uav-flight' || candidate === 'tactical-link')) candidate = 'ugv-chase'
      this.currentShot = candidate
      this.nextShotAtMs = nowMs + randBetween(8200, 12_000)
    }
    return this.currentShot
  }

  /** Menghasilkan input kendali organik untuk UGV dan UAV (bila flyUav aktif) pada satu tick simulasi. */
  controls(s: Snapshot): { ugv: ControlInput, uav: ControlInput | null } {
    this.tickCount++
    const ugv = this.ugvControl(s)
    const uav = this.options.flyUav ? this.uavControl(s) : null
    return { ugv, uav }
  }

  /** Mengatur sudut kamera sinematik yang mengalir mulus mengikuti UGV, UAV, atau jaringan sinyal keduanya. */
  cameraFocus(s: Snapshot, nowMs: number, elapsedS: number): TitleCameraFocus {
    const shot = this.pollShot(nowMs, s)
    const breath = 1 + Math.sin(elapsedS * 0.34) * 0.028
    const { ugv, uav } = s
    const ugvAhead: Point = { x: ugv.x + Math.sin(ugv.heading) * 9, z: ugv.z - Math.cos(ugv.heading) * 9 }
    const uavAhead: Point = { x: uav.x + uav.vx * 0.42, z: uav.z + uav.vz * 0.42 }

    if (this.options.flyUav && uav.airborne && shot === 'uav-flight') {
      const fw = uav.type === 'fixedwing'
      return {
        x: uavAhead.x,
        y: uav.y,
        z: uavAhead.z,
        shot: 'title',
        extent: (fw ? 112 : 68) * breath,
        pitch: (fw ? 49 : 43) * RAD,
        paceMs: 960,
      }
    }

    if (this.options.flyUav && uav.airborne && shot === 'tactical-link') {
      const span = Math.hypot(uav.x - ugv.x, uav.z - ugv.z)
      if (span <= 175) {
        return {
          x: ugv.x * 0.54 + uav.x * 0.46,
          y: (ugv.groundY + uav.y) * 0.42,
          z: ugv.z * 0.54 + uav.z * 0.46,
          shot: 'title',
          extent: clamp(span * 1.38 + 34, 74, 128) * breath,
          pitch: 40 * RAD,
          paceMs: 1050,
        }
      }
      // Jika UAV sedang berada jauh (mis. fixed-wing di belokan lebar), sorot pesawat terbang agar tetap dramatis.
      return {
        x: uavAhead.x,
        y: uav.y,
        z: uavAhead.z,
        shot: 'title',
        extent: (uav.type === 'fixedwing' ? 114 : 72) * breath,
        pitch: 46 * RAD,
        paceMs: 980,
      }
    }

    if (shot === 'ugv-low' && this.options.flyUav) {
      return {
        x: ugv.x + Math.sin(ugv.heading) * 6.5,
        y: ugv.groundY + 0.6,
        z: ugv.z - Math.cos(ugv.heading) * 6.5,
        shot: 'title',
        extent: 45 * breath,
        pitch: 28 * RAD,
        paceMs: 860,
      }
    }

    return {
      x: ugvAhead.x,
      y: ugv.groundY + 0.6,
      z: ugvAhead.z,
      shot: 'title',
      extent: (this.options.flyUav ? 56 : 64) * breath,
      pitch: 34 * RAD,
      paceMs: 820,
    }
  }

  private ugvControl(s: Snapshot): ControlInput {
    const { ugv } = s
    const n = this.path.length
    if (n === 0) return { frame: 'world', x: 0, y: 0, climb: 0, brake: true }

    // Jeda singkat alami saat UGV melewati dekat sensor untuk memindai sinyal Wi-Fi (hanya di Title).
    if (this.options.flyUav) {
      if (this.pauseTicks > 0) {
        this.pauseTicks--
        return { frame: 'world', x: 0, y: 0, climb: 0, brake: true }
      }
      for (const node of this.mission.level.nodes) {
        const lastVisit = this.visitedAt.get(node.id) ?? -Infinity
        if (this.tickCount - lastVisit > 1200 && Math.hypot(node.x - ugv.x, node.z - ugv.z) < 20) {
          this.visitedAt.set(node.id, this.tickCount)
          this.pauseTicks = Math.round(randBetween(95, 155)) // ~1.6–2.6 detik
          this.boostTicks = 0
          return { frame: 'world', x: 0, y: 0, climb: 0, brake: true }
        }
      }
    }

    // Majukan waypoint saat cukup dekat, gunakan patroli ping-pong atau loop tertutup agar tidak pernah buntu.
    for (let guard = 0; guard < 3; guard++) {
      const wp = this.path[this.index]!
      if (Math.hypot(wp.x - ugv.x, wp.z - ugv.z) >= (this.options.loop ? 7.5 : 6.5)) break
      this.advanceIndex()
    }

    // Anti-stuck: bila tertahan rintangan > 1.6 detik, lompati waypoint atau balik arah.
    if (ugv.groundSpeed < 0.45 && !ugv.sinking) {
      this.stuckTicks++
      if (this.stuckTicks > 95) {
        this.stuckTicks = 0
        this.advanceIndex()
        this.advanceIndex()
      }
    } else {
      this.stuckTicks = 0
    }

    // Pure-pursuit lookahead untuk belokan halus (tidak kaku/patah seperti bot).
    const aim = this.lookahead(ugv, 11.5)
    const dx = aim.x - ugv.x
    const dz = aim.z - ugv.z
    const dist = Math.hypot(dx, dz) || 1
    const dirX = dx / dist
    const dirZ = dz / dist

    // Cek ketajaman tikungan beberapa langkah ke depan untuk mengatur laju alami.
    const far = this.lookahead(ugv, 28)
    const fdx = far.x - aim.x
    const fdz = far.z - aim.z
    const fdist = Math.hypot(fdx, fdz) || 1
    const straightness = clamp((dirX * fdx + dirZ * fdz) / fdist, -1, 1)

    let throttle = straightness < 0.45 ? 0.54 : straightness < 0.78 ? 0.74 : 0.88
    // Variasi ritme halus agar kecepatan tidak datar seperti mesin.
    throttle *= 0.94 + 0.06 * Math.sin(this.tickCount * 0.025)

    // Sesekali boost singkat di jalan lurus terbuka.
    let boost = false
    if (this.boostCooldown > 0) this.boostCooldown--
    if (this.boostTicks > 0) {
      this.boostTicks--
      boost = straightness > 0.75 && !ugv.inWater && !ugv.inPaddy
    } else if (this.options.flyUav && this.boostCooldown <= 0 && straightness > 0.9 && ugv.onRoad && !ugv.inWater && ugv.boost > 0.65) {
      this.boostTicks = Math.round(randBetween(60, 105))
      this.boostCooldown = Math.round(randBetween(380, 680))
      boost = true
    }

    return {
      frame: 'world',
      x: dirX * throttle,
      y: -dirZ * throttle,
      climb: 0,
      brake: false,
      boost,
    }
  }

  private uavControl(s: Snapshot): ControlInput {
    const { uav, ugv } = s
    const { level } = this.mission
    if (!uav.airborne || uav.phase === 'TAKEOFF') return { frame: 'world', x: 0, y: 0, climb: 0, brake: false }

    if (this.tickCount >= this.uavTaskUntilTick) {
      this.uavTask = this.nextUavTask()
      this.uavTaskUntilTick = this.tickCount + Math.round(randBetween(380, 640))
      if (Math.random() < 0.45) this.uavDir = (this.uavDir * -1) as 1 | -1
    }

    if (uav.type === 'fixedwing') {
      // Orbit lebar sinematik mengelilingi area antara UGV & pusat peta.
      this.uavAngle += this.uavDir * 0.0085
      const margin = FIXEDWING.edgeM + 26
      const cx = clamp(ugv.x * 0.62 + (level.size * 0.5) * 0.38, margin, level.size - margin)
      const cz = clamp(ugv.z * 0.62 + (level.size * 0.5) * 0.38, margin, level.size - margin)
      const radius = Math.min(115, Math.max(78, level.size * 0.14))
      const tx = clamp(cx + Math.cos(this.uavAngle) * radius, margin, level.size - margin)
      const tz = clamp(cz + Math.sin(this.uavAngle) * radius, margin, level.size - margin)
      const dx = tx - uav.x
      const dz = tz - uav.z
      const d = Math.hypot(dx, dz) || 1
      const speedPush = 0.56 + 0.22 * (0.5 + 0.5 * Math.sin(this.tickCount * 0.014))
      const targetAlt = 56 + 14 * (0.5 + 0.5 * Math.sin(this.tickCount * 0.011))
      const climb = clamp((targetAlt - uav.y) * 0.14, -0.55, 0.55)
      return { frame: 'world', x: (dx / d) * speedPush, y: -(dz / d) * speedPush, climb, brake: false }
    }

    // Multirotor: mengawal UGV, sesekali turun rendah (downwash), atau merelay ke arah posko.
    this.uavAngle += this.uavDir * (this.uavTask === 'low-recon' ? 0.012 : 0.015)
    let targetX = ugv.x
    let targetZ = ugv.z
    let targetAgl = 22 + 5 * Math.sin(this.tickCount * 0.018)

    if (this.uavTask === 'escort') {
      targetX = ugv.x + Math.sin(ugv.heading) * 12 + Math.cos(this.uavAngle) * 24
      targetZ = ugv.z - Math.cos(ugv.heading) * 12 + Math.sin(this.uavAngle) * 24
      targetAgl = 20 + 7 * (0.5 + 0.5 * Math.sin(this.tickCount * 0.02))
    } else if (this.uavTask === 'low-recon') {
      targetX = ugv.x + Math.cos(this.uavAngle) * 18
      targetZ = ugv.z + Math.sin(this.uavAngle) * 18
      targetAgl = 11.5 + 2.5 * (0.5 + 0.5 * Math.sin(this.tickCount * 0.03))
    } else {
      // Relay antara UGV dan basecamp agar link SiK & Basecamp sama-sama aktif.
      const k = 0.42 + 0.16 * Math.sin(this.tickCount * 0.015)
      targetX = ugv.x + (level.basecamp.x - ugv.x) * k + Math.cos(this.uavAngle) * 18
      targetZ = ugv.z + (level.basecamp.z - ugv.z) * k + Math.sin(this.uavAngle) * 18
      targetAgl = 28 + 6 * Math.sin(this.tickCount * 0.016)
    }

    targetX = clamp(targetX, 18, level.size - 18)
    targetZ = clamp(targetZ, 18, level.size - 18)
    const dx = targetX - uav.x
    const dz = targetZ - uav.z
    const dist = Math.hypot(dx, dz) || 1
    const push = clamp(dist / 26, 0.22, 0.88)
    const groundY = heightAt(level, uav.x, uav.z)
    const targetY = Math.max(groundY + 10.5, groundY + targetAgl)
    const climb = clamp((targetY - uav.y) * 0.18, -0.65, 0.65)
    return {
      frame: 'world',
      x: (dx / dist) * push,
      y: -(dz / dist) * push,
      climb,
      brake: false,
      boost: dist > 85 && uav.boost > 0.5,
    }
  }

  private advanceIndex(): void {
    const n = this.path.length
    if (n <= 1) return
    if (this.options.loop) {
      this.index = (this.index + 1) % n
      return
    }
    const next = this.index + this.dir
    if (next >= n) {
      this.dir = -1
      this.index = Math.max(0, n - 2)
    } else if (next < 0) {
      this.dir = 1
      this.index = Math.min(n - 1, 1)
    } else {
      this.index = next
    }
  }

  private lookahead(from: Point, distanceM: number): Point {
    const n = this.path.length
    let idx = this.index
    let dir = this.dir
    let cur = from
    let acc = 0
    for (let step = 0; step < 12; step++) {
      const pt = this.path[idx]!
      const seg = Math.hypot(pt.x - cur.x, pt.z - cur.z)
      if (acc + seg >= distanceM) {
        const k = seg > 0.001 ? (distanceM - acc) / seg : 1
        return { x: cur.x + (pt.x - cur.x) * k, z: cur.z + (pt.z - cur.z) * k }
      }
      acc += seg
      cur = pt
      if (this.options.loop) {
        idx = (idx + 1) % n
      } else {
        const next = idx + dir
        if (next >= n || next < 0) { dir = (dir * -1) as 1 | -1; idx = clamp(idx + dir, 0, n - 1) }
        else idx = next
      }
    }
    return cur
  }
}

/**
 * Transisi lintas-peta berbasis kompositor murni (hanya opacity + transform, tanpa filter blur
 * agar bebas lag/freeze pada GPU terintegrasi saat berpindah antara Title, Training, atau Briefing).
 */
export class Dissolve {
  readonly el = document.createElement('canvas')
  readonly veil = document.createElement('div')
  private held = false
  private tookAt = 0

  constructor(private source: HTMLCanvasElement, private calm: () => boolean) {
    this.el.id = 'still'
    this.el.hidden = true
    this.veil.id = 'still-veil'
    this.veil.hidden = true
    this.veil.setAttribute('aria-hidden', 'true')
  }

  get active(): boolean { return this.held }

  /** Panggil tepat setelah dunia digambar, selagi isi kanvas masih ada. */
  take(): void {
    this.stop()
    Object.assign(this.el, { width: this.source.width, height: this.source.height, hidden: false })
    this.el.getContext('2d')!.drawImage(this.source, 0, 0)
    this.held = true
    this.tookAt = performance.now()
    if (this.calm()) {
      this.veil.hidden = true
      return
    }
    this.veil.hidden = false
    const timing: KeyframeAnimationOptions = { duration: SOFTEN_MS, easing: 'cubic-bezier(0.32, 0, 0.2, 1)', fill: 'forwards' }
    this.el.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.01)', opacity: 0.94 }], timing)
    this.veil.animate([{ opacity: 0 }, { opacity: 0.34 }], timing)
  }

  release(durationMs = FADE_MS): void {
    if (!this.held) return
    this.held = false
    const calm = this.calm()
    const raw = Math.max(0, Math.min(1, (performance.now() - this.tookAt) / SOFTEN_MS))
    const p = calm ? 0 : 1 - (1 - raw) ** 2
    this.stop()
    if (calm) {
      const fade = this.el.animate({ opacity: [1, 0] }, { duration: 1, fill: 'forwards' })
      fade.onfinish = () => { this.el.hidden = this.veil.hidden = true; this.stop() }
      return
    }
    const scale0 = 1 + 0.01 * p
    const op0 = 1 - 0.06 * p
    const veil0 = 0.34 * p
    const timing: KeyframeAnimationOptions = { duration: durationMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    const fade = this.el.animate(
      [
        { transform: `scale(${scale0.toFixed(4)})`, opacity: op0 },
        { transform: `scale(${(scale0 + 0.008).toFixed(4)})`, opacity: 0 },
      ],
      timing,
    )
    this.veil.hidden = false
    this.veil.animate([{ opacity: veil0 }, { opacity: 0 }], timing)
    fade.onfinish = () => {
      this.el.hidden = true
      this.veil.hidden = true
      this.stop()
    }
  }

  private stop(): void {
    for (const a of this.el.getAnimations()) a.cancel()
    for (const a of this.veil.getAnimations()) a.cancel()
  }
}
