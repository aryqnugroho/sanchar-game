import { BoxGeometry, DirectionalLight, Fog, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, type Object3D, OrthographicCamera, PCFShadowMap, PlaneGeometry, PMREMGenerator, Quaternion, Scene, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { Poses, Run, Snapshot } from '../core/run'
import { advance, type Steps } from '../core/steps'
import type { SimEvent, UavType } from '../core/types'
import { BASE } from '../simulation/protocol/base'
import { segmentHitsBox } from '../world/geometry'
import { sampleTerrainBump } from '../world/fissures'
import type { Level, Point, Structure } from '../world/level'
import { heightAt, slopeAt } from '../world/relief'
import type { Conditions } from '../world/weather'
import type { Graphics } from '../storage/save'
import { tokens as t } from '../ui/theme'
import { MULTIROTOR } from '../vehicles/uav'
import { UGV } from '../vehicles/ugv'
import { VIEW_YAW, screenToWorld } from './axes'
import { atmosphereAt, cloneAtmosphere, lerpAtmosphere, type Atmosphere } from './atmosphere'
import { AmbientLife, CoverageLayer, DOWNWASH_MAX_AGL, Dust, GroundRing, ImpactBurst, LinkBeam, PaddySpray, Pulse, RotorDownwash, SkidMarks, SpeedRibbon, WaterSplash, setGround, type ImpactMaterial, type LinkQuality } from './effects'
import { Lamps } from './lights'
import { getContactShadowTexture } from './materials'
import { AutoResolution } from './resolution'
import { createUavModel, createUgv, spinRotors, type UavModel } from './vehicles'
import { WeatherFx } from './weather-fx'
import { createWorld, worldSteps, type WorldModel } from './world'

const RAD = Math.PI / 180
const CAMERA_DISTANCE = 420
/** Kamera melihat sejauh ini ke depan kendaraan darat, dalam detik gerak */
const LOOK_AHEAD_S = 0.55
const FOLLOW_MS = 150
const SWITCH_MS = 600
const FADE_MS = 150

/** extent adalah lebar sisi layar terpendek dalam meter, sehingga potret dan lanskap sama-sama terbaca. */
const SHOTS = {
  ugv: { pitch: 52 * RAD, extent: 36 },
  multirotor: { pitch: 60 * RAD, extent: 67 },
  fixedwing: { pitch: 65 * RAD, extent: 146 },
  menu: { pitch: 44 * RAD, extent: 88 },
  title: { pitch: 34 * RAD, extent: 60 },
  plan: { pitch: 57 * RAD, extent: 300 },
} as const

const QUALITY: Record<Graphics, { ratio: number, shadow: number, detail: number, shadowRadius: number }> = {
  Low: { ratio: 1, shadow: 0, detail: 0.35, shadowRadius: 1 },
  Medium: { ratio: 1.5, shadow: 1024, detail: 0.7, shadowRadius: 1.4 },
  High: { ratio: 2, shadow: 2048, detail: 1, shadowRadius: 2.2 },
}

export type Overlay = 'Normal' | 'Coverage' | 'Network'
export interface ScreenPoint { x: number, y: number }
export interface Insets { left: number, right: number, top: number, bottom: number }

export interface Frame {
  run: Run
  snapshot: Snapshot
  previous: Poses
  alpha: number
  dtMs: number
  /** Titik pusat dan bidikan saat menu terbuka, null saat bermain */
  menuFocus: (Point & { y?: number, shot: 'menu' | 'title' | 'plan', extent?: number, pitch?: number, paceMs?: number, glide?: boolean }) | null
  overlay: Overlay
}

/** Dunia yang dibangun di belakang layar. world terisi lebih dulu, lalu isinya dikirim ke GPU sampai done. */
interface Spare { level: Level, detail: number, strip: boolean, world: WorldModel | null, steps: Steps<void>, done: boolean }

const UP = new Vector3(0, 1, 0)
/** Porsi durasi misi saat perjalanan waktu, misalnya senja, selesai */
const DAY_SHARE = 0.5
/** Waktu tetap pada Training, ketika suasana dipilih pemain */
const FREE_PROGRESS = { Day: 0, Sunset: 0.45, Night: 0, Sunrise: 0.5 } as const

const mix = (a: number, b: number, k: number) => a + (b - a) * k

function impactMaterial(s: Structure | undefined): ImpactMaterial {
  if (!s) return 'metal'
  if (s.kind === 'trunk' || s.kind === 'grove') return 'wood'
  if (s.kind === 'mast' || s.kind === 'sensor' || s.kind === 'lamp' || s.kind === 'tent') return 'metal'
  return 'concrete'
}

/** Membaca snapshot dan event. Tidak pernah mengubah simulasi. */
export class GameView {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new OrthographicCamera(-1, 1, 1, -1, 1, 1400)
  private sun = new DirectionalLight('#FFE4B8', 2.45)
  private fog = new Fog('#8B9D6D', 520, 980)
  private sky = new HemisphereLight('#C6DFEE', '#9E8968', 1.28)
  private air: Atmosphere = atmosphereAt(undefined, 0)
  private airBlend: { from: Atmosphere, fromRain: number, ageMs: number, durationMs: number } | null = null
  private smoothRain = 0
  private previewLamps = false
  private conditions: Conditions | undefined
  /** Lama perjalanan waktu misi. null berarti waktunya tetap. */
  private dayMs: number | null = null
  private lamps = new Lamps(this.scene)
  private fx = new WeatherFx(this.scene)
  private level: Level | null = null
  private world: WorldModel | null = null
  private strip = false
  private detail = 1
  private spare: Spare | null = null
  private compiling: Promise<unknown> = Promise.resolve()
  private ugv = createUgv()
  private uav: UavModel | null = null
  private uavType: UavType = 'multirotor'
  private elapsedS = 0
  private flash = 0

  private focus = new Vector3()
  private shot: { pitch: number, extent: number } = { ...SHOTS.menu }
  private blend: { ageMs: number, focus: Vector3, pitch: number, extent: number } | null = null
  private arrival: { ageMs: number, durationMs: number, extentScale: number, pitchOffset: number } | null = null
  private subject = ''
  private snap = true
  private size = { w: 1, h: 1 }
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 }
  private smoothInsets: Insets = { left: 0, right: 0, top: 0, bottom: 0 }
  private quality: Graphics = 'High'
  private resolution = new AutoResolution()
  /** false menahan resolusi penuh, dipakai alat ukur kinerja. */
  autoResolution = true

  private beams = {
    wifi: [1, 2, 3].map(() => new LinkBeam(this.scene, 'wifi')),
    sik: new LinkBeam(this.scene, 'sik'),
    base: new LinkBeam(this.scene, 'base'),
  }
  private pulse = new Pulse(this.scene)
  private dust = new Dust(this.scene)
  private splash = new WaterSplash(this.scene)
  private paddy = new PaddySpray(this.scene)
  private impact = new ImpactBurst(this.scene)
  private downwash = new RotorDownwash(this.scene)
  private ambient = new AmbientLife(this.scene)
  private skids = new SkidMarks(this.scene)
  private ribbon = {
    ugv: new SpeedRibbon(this.scene, t.signal, 1.5),
    uav: new SpeedRibbon(this.scene, t.ink, 2.6),
    wingL: new SpeedRibbon(this.scene, '#F4F0E4', 0.72),
    wingR: new SpeedRibbon(this.scene, '#F4F0E4', 0.72),
  }
  /** Gerak badan UGV, recoil tabrakan, suspensi lubang gempa, antena lentur, dan guncangan kamera, murni tampilan */
  private motion = {
    speed: 0, peakSpeed: 0, roll: 0, pitch: 0, shake: 0, shakeX: 0, shakeZ: 0, bobM: 0,
    recoilPitch: 0, recoilRoll: 0, recoilZ: 0,
    bumpY: 0, bumpVy: 0, bumpPitch: 0, bumpRoll: 0, bumpCooldownMs: 0,
    rearBumpDueMs: -1, rearBumpStrength: 0, rearBumpOffset: 0,
    wheelHop: [0, 0, 0, 0] as [number, number, number, number],
    antX: 0, antZ: 0, antVx: 0, antVz: 0,
    inWater: false, sinking: false, contactId: null as string | null, pendingHitId: null as string | null, scrapeMs: 0,
  }
  private coverage = new CoverageLayer(this.scene)
  private ring = {
    ugv: new GroundRing(this.scene, t.signal, 0.95),
    uav: new GroundRing(this.scene, t.signal, 0.95),
    relay: new GroundRing(this.scene, t.signal, 0.55),
    orbit: new GroundRing(this.scene, t.air, 0.8),
  }
  private plumb = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: t.ink, transparent: true, opacity: 0.55 }))
  private uavShadow = new Mesh(
    new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: getContactShadowTexture(), transparent: true, opacity: 0.42, depthWrite: false }),
  )

  constructor(private canvas: HTMLCanvasElement, private reducedMotion: () => boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.toneMapping = NeutralToneMapping
    this.renderer.toneMappingExposure = 1.02
    this.renderer.setClearColor('#7F9263')
    this.scene.fog = this.fog
    try {
      const pmrem = new PMREMGenerator(this.renderer)
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
      this.scene.environmentIntensity = 0.36
      pmrem.dispose()
    } catch {
      // Fallback aman bila konteks WebGL terbatas tidak mendukung PMREM.
    }
    this.uavShadow.renderOrder = 1
    this.uavShadow.visible = false
    this.scene.add(this.sky, this.sun, this.sun.target, this.ugv.group, this.plumb, this.uavShadow)
    this.sun.shadow.bias = -0.00045
    this.sun.shadow.normalBias = 0.038
    this.setQuality('High')
  }

  /** strip menggambar landasan bila misi mengizinkan fixed-wing. previewLamps menjaga lampu tetap terkompilasi saat pratinjau suasana. */
  load(level: Level, uav: UavType, strip: boolean, conditions?: Conditions, deadlineMs = Infinity, previewLamps = false, deferCompile = false, keepOld = false): void {
    this.conditions = conditions
    this.previewLamps = previewLamps
    this.airBlend = null
    this.arrival = null
    this.smoothRain = conditions?.rain ?? 0
    this.dayMs = Number.isFinite(deadlineMs) ? deadlineMs * DAY_SHARE : null
    if (this.level !== level) {
      const old = this.world && this.level ? { level: this.level, detail: this.detail, strip: this.strip, world: this.world } : null
      const next = this.takeSpare(level, strip) ?? createWorld(level, QUALITY[this.quality].detail, strip)
      if (old) {
        this.scene.remove(old.world.group)
        if (keepOld) this.spare = { ...old, steps: (function* () {})(), done: true }
        else this.retire(old.world)
      }
      this.level = level
      this.strip = strip
      this.detail = QUALITY[this.quality].detail
      setGround(level.relief ? (x, z) => heightAt(level, x, z) : null)
      this.world = next
      this.scene.add(this.world.group)
    }
    this.setUav(uav)
    this.fx.load(level, QUALITY[this.quality].detail)
    this.lightLamps()
    this.setAir(0, 0)
    this.cut()
    // Shader efek yang masih tersembunyi ikut disiapkan, kecuali caller memakai ready() asinkron agar transisi tidak macet.
    if (!deferCompile) this.renderer.compile(this.scene, this.camera)
  }

  /**
   * Menyiapkan dunia berikutnya di sela bingkai: bentuk, buffer GPU, lalu shader. Adegan yang tampil tidak berubah sampai load() dipanggil.
   * load() boleh dipanggil lebih awal dan akan menyelesaikan sisanya.
   */
  async prepare(level: Level, strip: boolean, budgetMs: number, wanted: () => boolean): Promise<void> {
    if (this.level === level) return
    const { detail } = QUALITY[this.quality]
    if (!this.matches(level, strip)) {
      this.dropSpare()
      const made: Spare = { level, detail, strip, world: null, steps: this.assemble(() => made), done: false }
      this.spare = made
    }
    const spare = this.spare!
    while (!spare.done) {
      await new Promise(requestAnimationFrame)
      if (this.spare !== spare || !wanted()) return
      if (!spare.done) spare.done = advance(spare.steps, budgetMs)
    }
    this.compiling = this.renderer.compileAsync(spare.world!.group, this.camera, this.scene)
    await this.compiling
  }

  private *assemble(spare: () => Spare): Steps<void> {
    const { level, detail, strip } = spare()
    const world = yield* worldSteps(level, detail, strip)
    spare().world = world
    yield* this.upload(level, world.group)
  }

  /** Mengirim bentuk ke GPU per bagian lewat gambar 1 piksel. Tanpa ini semuanya terkirim pada satu bingkai pertama. */
  private *upload(level: Level, group: Object3D): Steps<void> {
    const half = level.size / 2
    const above = new OrthographicCamera(-half - 400, half + 400, half + 400, -half - 400, 1, 1400)
    above.position.set(half, 700, half)
    above.lookAt(half, 0, half)
    const target = new WebGLRenderTarget(1, 1)
    const stage = new Scene()
    const material = stage.overrideMaterial = new MeshBasicMaterial()
    try {
      for (let i = 0; i < group.children.length; i += 6) {
        yield
        stage.children = group.children.slice(i, i + 6) // induknya tetap group
        this.renderer.setRenderTarget(target)
        this.renderer.render(stage, above)
        this.renderer.setRenderTarget(null)
      }
    } finally {
      stage.children = []
      target.dispose()
      material.dispose()
    }
  }

  private matches(level: Level, strip: boolean): boolean {
    return this.spare?.level === level && this.spare.strip === strip && this.spare.detail === QUALITY[this.quality].detail
  }

  private takeSpare(level: Level, strip: boolean): WorldModel | null {
    const spare = this.matches(level, strip) ? this.spare! : null
    if (!spare) { this.dropSpare(); return null }
    while (!spare.world) spare.steps.next()
    spare.steps.return()
    this.spare = null
    return spare.world
  }

  private dropSpare(): void {
    this.spare?.steps.return()
    if (this.spare?.world) this.retire(this.spare.world)
    this.spare = null
  }

  /** Three.js memeriksa material selama shader disusun, jadi dunia baru dibuang sesudahnya. */
  private retire(world: WorldModel): void { void this.compiling.then(() => world.dispose()) }

  /** Selesai saat semua shader adegan siap, sehingga gambar pertama tidak menahan halaman. */
  async ready(): Promise<void> { await this.renderer.compileAsync(this.scene, this.camera) }

  /** Mengubah suasana dan cuaca secara mulus tanpa memuat ulang dunia (dipakai di pratinjau Training). */
  setConditions(conditions: Conditions | undefined, blendMs = 780): void {
    const calm = this.reducedMotion() || blendMs <= 0
    if (!calm) {
      this.airBlend = { from: cloneAtmosphere(this.air), fromRain: this.smoothRain, ageMs: 0, durationMs: blendMs }
    } else {
      this.airBlend = null
      this.smoothRain = conditions?.rain ?? 0
    }
    this.conditions = conditions
    if (!this.previewLamps) this.lightLamps()
    if (calm) this.setAir(0, 0)
  }

  /** Luncuran kamera masuk yang lembut saat adegan latar baru muncul, agar pergantian terasa menyatu. */
  arrive(durationMs = 1350): void {
    if (this.reducedMotion()) { this.arrival = null; return }
    this.arrival = { ageMs: 0, durationMs, extentScale: 1.085, pitchOffset: 3.2 * RAD }
  }

  /** Lampu hanya ikut dalam adegan bila misi memang gelap/berhujan atau saat pratinjau suasana Training. */
  private lightLamps(): void {
    if (this.level) this.lamps.load(this.level, this.previewLamps || (this.conditions !== undefined && [0, 1].some((k) => atmosphereAt(this.conditions, k).lamps > 0)), this.quality)
  }

  private setAir(timeMs: number, dtMs: number, flash = 0): void {
    const c = this.conditions
    const progress = this.dayMs === null ? FREE_PROGRESS[c?.time ?? 'Day'] : timeMs / this.dayMs
    const target = atmosphereAt(c, progress)
    const targetRain = c?.rain ?? 0
    let air = target
    if (this.airBlend) {
      this.airBlend.ageMs += dtMs
      const t = Math.max(0, Math.min(1, this.airBlend.ageMs / this.airBlend.durationMs))
      const ease = t * t * t * (t * (t * 6 - 15) + 10)
      air = lerpAtmosphere(this.airBlend.from, target, ease)
      this.smoothRain = mix(this.airBlend.fromRain, targetRain, ease)
      if (t >= 1) this.airBlend = null
    } else {
      this.smoothRain = targetRain
    }
    this.air = air
    this.sun.color.copy(air.sun)
    this.sun.intensity = air.sunPower
    this.sky.color.copy(air.sky)
    this.sky.groundColor.copy(air.earth)
    this.sky.intensity = air.skyPower + flash * 2.1
    this.fog.color.copy(air.air)
    this.renderer.setClearColor(air.air)
    this.renderer.toneMappingExposure = air.exposure
    this.scene.environmentIntensity = air.env
  }

  /** Mengganti model UAV di tempat tanpa memuat ulang dunia atau menghapus jejak UGV. */
  setUav(uav: UavType): void {
    if (this.uavType === uav && this.uav) return
    if (this.uav) this.scene.remove(this.uav.group)
    this.uavType = uav
    this.uav = createUavModel(uav)
    this.scene.add(this.uav.group)
    this.ribbon.uav.clear()
    this.ribbon.wingL.clear()
    this.ribbon.wingR.clear()
  }

  setQuality(quality: Graphics): void {
    this.quality = quality
    this.resolution.reset()
    const { shadow, shadowRadius } = QUALITY[quality]
    this.renderer.shadowMap.enabled = this.sun.castShadow = shadow > 0
    this.sun.shadow.mapSize.set(shadow || 1, shadow || 1)
    this.sun.shadow.radius = shadowRadius
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.lightLamps()
    this.scene.traverse((o) => { if (o instanceof Mesh && !Array.isArray(o.material)) o.material.needsUpdate = true })
    this.resize()
  }

  setInsets(insets: Insets): void { this.insets = insets }

  resize(): void {
    const w = this.canvas.clientWidth || innerWidth
    const h = this.canvas.clientHeight || innerHeight
    this.size = { w, h }
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[this.quality].ratio) * this.renderScale)
    this.renderer.setSize(w, h, false)
  }

  /** Memindahkan kamera tanpa interpolasi, dipakai saat run baru dimulai. */
  cut(): void {
    this.snap = true
    for (const b of [...this.beams.wifi, this.beams.sik, this.beams.base]) b.clear()
    this.pulse.clear()
    this.splash.clear()
    this.paddy.clear()
    this.impact.clear()
    this.downwash.clear()
    this.skids.clear()
    this.ribbon.ugv.clear()
    this.ribbon.uav.clear()
    this.ribbon.wingL.clear()
    this.ribbon.wingR.clear()
    Object.assign(this.motion, {
      speed: 0, peakSpeed: 0, roll: 0, pitch: 0, shake: 0, shakeX: 0, shakeZ: 0,
      recoilPitch: 0, recoilRoll: 0, recoilZ: 0,
      bumpY: 0, bumpVy: 0, bumpPitch: 0, bumpRoll: 0, bumpCooldownMs: 0,
      rearBumpDueMs: -1, rearBumpStrength: 0, rearBumpOffset: 0,
      antX: 0, antZ: 0, antVx: 0, antVz: 0,
      inWater: false, sinking: false, contactId: null, pendingHitId: null, scrapeMs: 0,
    })
    this.motion.wheelHop.fill(0)
  }

  onEvent(e: SimEvent): void {
    if (this.reducedMotion()) return
    const hop = e.hop === 'wifi' ? this.beams.wifi[Number(e.txId?.[1]) - 1] : e.hop === 'sik' ? this.beams.sik : e.hop === 'base' ? this.beams.base : undefined
    if (e.kind === 'RX' || e.kind === 'HEARTBEAT' || e.kind === 'SERVER_INGEST') hop?.send(true)
    if (e.kind === 'DROP') hop?.send(false)
    const node = this.level?.nodes.find((n) => `N${n.id}` === e.txId)
    if (e.kind === 'RX' && e.reason === 'FIRST' && node) this.pulse.fire(new Vector3(node.x, this.groundAt(node) + 0.3, node.z), t.ink, 10)
    if (e.kind === 'SERVER_INGEST' && this.level) this.pulse.fire(new Vector3(this.level.basecamp.x, 0.2, this.level.basecamp.z), t.signal, 16)
    if (e.kind === 'COLLISION' && e.txId !== 'UAV' && e.reason) this.motion.pendingHitId = e.reason
  }

  private groundAt(p: Point): number { return this.level ? heightAt(this.level, p.x, p.z) : 0 }

  private get unitsPerPx(): number { return this.shot.extent / Math.min(this.size.w, this.size.h) }

  render(f: Frame): void {
    const { snapshot: s, previous: p, alpha, dtMs } = f
    const { level, world, uav } = this
    if (!level || !world || !uav) return
    if (this.autoResolution && this.resolution.push(dtMs)) this.resize()
    const now = f.run.poses()
    const teleported = Math.hypot(now.ugv.x - p.ugv.x, now.ugv.z - p.ugv.z) > 15
    if (teleported) {
      this.skids.clear()
      this.ribbon.ugv.clear()
      this.snap = true
    }
    const ground = teleported
      ? { x: now.ugv.x, z: now.ugv.z, heading: now.ugv.heading }
      : { x: mix(p.ugv.x, now.ugv.x, alpha), z: mix(p.ugv.z, now.ugv.z, alpha), heading: mix(p.ugv.heading, now.ugv.heading, alpha) }
    const air = {
      x: mix(p.uav.x, now.uav.x, alpha), y: mix(p.uav.y, now.uav.y, alpha), z: mix(p.uav.z, now.uav.z, alpha),
      heading: mix(p.uav.heading, now.uav.heading, alpha), bank: mix(p.uav.bank, now.uav.bank, alpha), pitch: mix(p.uav.pitch, now.uav.pitch, alpha),
    }
    const sub = s.ugv.submerge
    const sinkDrop = sub > 0 ? -(sub ** 1.45) * 1.75 : 0
    const gy = heightAt(level, ground.x, ground.z)
    this.ugv.group.position.set(ground.x, gy + 0.14 * Math.min(1, gy) + sinkDrop, ground.z)
    this.ugv.group.quaternion.setFromAxisAngle(UP, -ground.heading)
    if (gy > 0) {
      const slope = slopeAt(level, ground.x, ground.z)
      this.ugv.group.quaternion.premultiply(new Quaternion().setFromUnitVectors(UP, new Vector3(-slope.x, 1, -slope.z).normalize()))
    }
    this.ugv.contactShadow.material.opacity = 0.56 * Math.max(0, 1 - sub * 1.35)
    this.lean(s, dtMs, level)
    uav.group.position.set(air.x, air.y + 0.1, air.z)
    uav.group.rotation.set(air.pitch, -air.heading, -air.bank, 'YXZ')
    spinRotors(uav, s.uav.airborne, dtMs)

    const calm = this.reducedMotion()
    this.elapsedS += (dtMs || 0) / 1000
    world.update(this.elapsedS, calm)
    world.aimMast(s.uav.airborne ? air : null, dtMs || 0, calm)
    this.setAir(s.timeMs, dtMs || 0, this.flash)
    const pxPerM = this.renderer.getPixelRatio() / this.unitsPerPx
    world.setAir(this.air, this.smoothRain, pxPerM)

    // Bayangan kontak tepat di bawah UAV untuk memperjelas posisi horizontal dan ketinggian di atas tanah/air.
    const uavGround = this.surfaceUnder(level, air.x, air.z)
    const uavAgl = Math.max(0, air.y - uavGround.surfaceY)
    const baseShadow = s.uav.type === 'fixedwing' ? 8.6 : 5.4
    const shadowScale = baseShadow * (1 + Math.min(80, uavAgl) * 0.024)
    this.uavShadow.visible = s.uav.phase !== 'DOWN'
    this.uavShadow.position.set(air.x, uavGround.surfaceY + 0.095, air.z)
    this.uavShadow.scale.set(shadowScale, shadowScale, 1)
    this.uavShadow.material.opacity = Math.max(0.08, 0.64 * Math.exp(-uavAgl / 34))

    this.aim(f, ground, air, gy)
    const { unitsPerPx: px } = this
    const uavActive = s.active === 'uav'
    const playing = f.menuFocus === null

    this.fade(world, uavActive ? { ...air, y: air.y + 0.5 } : { ...ground, y: gy + 0.8 }, dtMs, playing)
    // Halaman judul menampilkan hubungan radio dari simulasi yang sedang berjalan di belakangnya.
    this.links(f, ground, air, playing || f.menuFocus?.shot === 'title', px)

    // Penanda kendaraan aktif: cincin di tanah. Bayangan tegak lurus UAV memperjelas posisi mendatar.
    if (playing && !uavActive) this.ring.ugv.show(ground.x, gy > 0 ? 0.35 : 0.3, ground.z, 2.5, Math.max(0.16, 2 * px))
    else this.ring.ugv.hide()
    if (playing && s.uav.airborne) this.ring.uav.show(air.x, 0.16, air.z, Math.max(1.6, 7 * px), Math.max(0.2, 2 * px))
    else this.ring.uav.hide()
    this.plumb.visible = playing && s.uav.airborne
    const under = heightAt(level, air.x, air.z)
    this.plumb.position.set(air.x, (air.y + under) / 2, air.z)
    this.plumb.scale.set(Math.max(0.08, 1.2 * px), Math.max(0.01, air.y - under), Math.max(0.08, 1.2 * px))
    if (playing && uavActive && s.base.reason !== 'OUTAGE') this.ring.relay.show(level.basecamp.x, 0.15, level.basecamp.z, BASE.enterM, Math.max(0.3, 2 * px))
    else this.ring.relay.hide()
    const { orbit } = s.uav
    if (playing && orbit) this.ring.orbit.show(orbit.x, 0.17, orbit.z, orbit.radius, Math.max(0.3, 2 * px))
    else this.ring.orbit.hide()

    this.coverage.group.visible = playing && f.overlay === 'Coverage'
    if (this.coverage.group.visible) this.coverage.update(f.run.log.coverage[s.active], s.active, s.timeMs)
    const sliding = Math.abs(s.ugv.slip)
    this.dust.update(calm || s.ugv.sinking ? null : { x: ground.x, z: ground.z, heading: ground.heading, speed: s.ugv.groundSpeed, dry: !s.ugv.inWater && !s.ugv.inPaddy, onRoad: s.ugv.onRoad, sliding, boosting: s.ugv.boosting }, dtMs)
    this.paddy.update(!calm && s.ugv.inPaddy && !s.ugv.sinking ? { x: ground.x, z: ground.z, heading: ground.heading, speed: s.ugv.groundSpeed, boosting: s.ugv.boosting } : null, dtMs)
    if (!calm && s.ugv.sinking) this.splash.sinkTrail(ground.x, ground.z, s.ugv.submerge, dtMs)
    const waterEdge = this.puddleClearance(level, ground.x, ground.z)
    this.splash.update(!calm && s.ugv.inWater && !s.ugv.sinking ? { x: ground.x, z: ground.z, heading: ground.heading, speed: s.ugv.groundSpeed, boosting: s.ugv.boosting, maxRadius: waterEdge } : null, dtMs)
    this.impact.update(dtMs)
    this.downwash.update(
      !calm && s.uav.type === 'multirotor' && s.uav.airborne && uavAgl < DOWNWASH_MAX_AGL
        ? { x: air.x, z: air.z, surfaceY: uavGround.surfaceY, agl: uavAgl, overWater: uavGround.overWater, overPaddy: uavGround.overPaddy }
        : null,
      dtMs,
    )
    this.skids.update(ground.x, ground.z, ground.heading, !s.ugv.inWater && !s.ugv.inPaddy && !s.ugv.sinking && s.ugv.groundSpeed > 3 && sliding > 1.6)
    this.ribbon.ugv.update(new Vector3(ground.x, gy + 0.5, ground.z), !calm && s.ugv.boosting && !s.ugv.sinking, dtMs)
    this.ribbon.uav.update(new Vector3(air.x, air.y + 0.8, air.z), !calm && (s.uav.boosting || s.uav.type === 'fixedwing' && s.uav.airborne && s.uav.groundSpeed > 38), dtMs)
    // Jejak udara halus di ujung sayap fixed-wing saat melaju kencang atau menikung tajam.
    const showTips = !calm && s.uav.type === 'fixedwing' && s.uav.airborne && (s.uav.groundSpeed > 26 || Math.abs(air.bank) > 0.28)
    const rightX = Math.cos(air.heading)
    const rightZ = Math.sin(air.heading)
    const wingSpan = 5.65
    const bankDrop = Math.sin(air.bank) * wingSpan
    const wingFlat = Math.cos(air.bank) * wingSpan
    this.ribbon.wingL.update(new Vector3(air.x - rightX * wingFlat, air.y + 1.65 + bankDrop, air.z - rightZ * wingFlat), showTips, dtMs)
    this.ribbon.wingR.update(new Vector3(air.x + rightX * wingFlat, air.y + 1.65 - bankDrop, air.z + rightZ * wingFlat), showTips, dtMs)
    this.ambient.update(this.focus.x, this.focus.z, dtMs, calm, this.air.lamps < 0.6 && this.smoothRain < 0.15)
    this.lamps.update({
      power: this.air.lamps, timeS: this.elapsedS, calm, pxPerM,
      ugv: { ...ground, y: gy, on: sub < 0.6 },
      uav: { x: air.x, y: air.y, z: air.z, heading: air.heading, surfaceY: uavGround.surfaceY, span: s.uav.type === 'fixedwing' ? 5.6 : 2, on: s.uav.phase !== 'DOWN', active: s.active === 'uav' || (f.menuFocus?.shot === 'title' && s.uav.airborne) },
    })
    const fxWeather = this.airBlend || (this.smoothRain > 0.005 && !s.weather)
      ? { time: s.weather?.time ?? this.conditions?.time ?? 'Day', rain: this.smoothRain, lightning: s.weather?.lightning ?? false, wind: s.weather?.wind ?? { x: 1.8, z: 0.9 }, strike: s.weather?.strike ?? null, noiseDb: s.weather?.noiseDb ?? 0 }
      : s.weather
    this.flash = this.fx.update({
      focus: this.focus, groundY: heightAt(level, this.focus.x, this.focus.z), spanM: Math.max(this.size.w, this.size.h) * px, pxPerM,
      width: this.canvas.width, height: this.canvas.height, ratio: this.renderer.getPixelRatio(),
      timeS: this.elapsedS, dtMs, calm, weather: fxWeather, timeMs: s.timeMs, lamps: this.air.lamps, mist: this.air.mist,
    })
    this.pulse.update(dtMs)
    this.renderer.render(this.scene, this.camera)
  }

  /** Jarak aman dari posisi UGV ke tepi genangan terdekat agar cincin riak air tidak meluber ke rumput kering. */
  private puddleClearance(level: Level, x: number, z: number): number {
    for (const w of level.water) {
      if (x < w.x0 || x > w.x1 || z < w.z0 || z > w.z1) continue
      const margin = Math.min(x - w.x0, w.x1 - x, z - w.z0, w.z1 - z)
      return Math.max(0.8, Math.min(3.2, margin - 1.35))
    }
    return 1.6
  }

  /** Mendeteksi permukaan tepat di bawah (x, z) untuk bayangan UAV dan downwash rotor. */
  private surfaceUnder(level: Level, x: number, z: number): { surfaceY: number, overWater: boolean, overPaddy: boolean } {
    let overWater = level.water.some((w) => x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1)
    let overPaddy = !overWater && level.paddies.some((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1)
    let surfaceY = heightAt(level, x, z)
    for (const s of level.structures) {
      if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue
      if (s.kind === 'river') { overWater = true; overPaddy = false }
      else if (s.kind !== 'grove' && s.kind !== 'trunk' && s.kind !== 'mast' && s.kind !== 'sensor' && s.kind !== 'lamp' && s.kind !== 'pole') {
        surfaceY = Math.max(surfaceY, (s.base ?? 0) + s.height)
        overWater = false
        overPaddy = false
      }
    }
    return { surfaceY, overWater, overPaddy }
  }

  /** Badan UGV condong ke luar tikungan, menukik saat mengerem/masuk air, memantul di lubang gempa, dan melenturkan antena. */
  private lean(s: Snapshot, dtMs: number, level: Level): void {
    const { motion, ugv: { body, wheels, antenna, brakeLights } } = this
    const { speed, slip, yawRate, groundSpeed, onRoad, contactId, inWater, inPaddy, sinking, submerge, heading, x, z } = s.ugv
    const dt = dtMs / 1000
    for (const [i, wheel] of wheels.entries()) {
      if (!sinking) wheel.rotation.x -= (speed * dt) / 0.52
      if (i < 2) wheel.rotation.y = -Math.max(-0.42, Math.min(0.42, yawRate * 0.2))
    }
    const slowing = dt > 0 && (speed - motion.speed) / dt < -6.5
    brakeLights.color.set(!sinking && (slowing || speed < -0.4) ? '#FF5242' : '#632622')
    if (dt <= 0) return
    if (this.reducedMotion()) {
      body.rotation.set(sinking ? 0.35 * submerge : 0, 0, sinking ? 0.2 * submerge : 0)
      body.position.set(0, 0, 0)
      antenna.rotation.set(0, 0, 0)
      for (const w of wheels) w.position.y = 0.42
      motion.speed = speed
      motion.inWater = inWater
      motion.sinking = sinking
      motion.contactId = contactId
      return
    }

    const surge = Math.max(-30, Math.min(30, (speed - motion.speed) / dt))
    const [fx, fz] = [Math.sin(heading), -Math.cos(heading)]
    const [rx, rz] = [-fz, fx]

    // Cipratan besar saat UGV tercebur ke sungai atau laut dan mulai tenggelam.
    if (sinking && !motion.sinking) {
      this.splash.plunge(x, z, heading, Math.max(4, groundSpeed, Math.abs(motion.speed)))
      motion.shake = Math.max(motion.shake, 0.72)
      motion.shakeX = -fx
      motion.shakeZ = -fz
      motion.recoilPitch += 0.22
    }
    motion.sinking = sinking

    // Percikan awal dan sedikit menukik saat UGV menghantam genangan air dangkal.
    if (inWater && !sinking && !motion.inWater && groundSpeed > 1.8) {
      this.splash.burst(x, z, heading, groundSpeed, this.puddleClearance(level, x, z))
      motion.recoilPitch += Math.min(0.085, groundSpeed * 0.008)
    }
    motion.inWater = inWater

    // Efek bumping suspensi roda depan → belakang saat UGV melewati lubang retakan pascagempa.
    motion.bumpCooldownMs -= dtMs
    if (!sinking && !inWater && groundSpeed > 1.5 && motion.bumpCooldownMs <= 0) {
      const frontX = x + fx * 0.9
      const frontZ = z + fz * 0.9
      const hit = sampleTerrainBump(level, { x: frontX, z: frontZ })
      if (hit) {
        const speedScale = Math.min(1.18, Math.max(0.45, groundSpeed / 9.2))
        const amp = hit.intensity * speedScale
        motion.bumpCooldownMs = 340
        motion.bumpVy += 1.85 + amp * 2.15
        motion.bumpPitch -= 0.13 + amp * 0.12
        motion.bumpRoll += hit.offset * (0.11 + amp * 0.11)
        motion.wheelHop[0] = Math.max(motion.wheelHop[0], 0.16 * amp * (hit.offset <= 0.35 ? 1.15 : 0.75))
        motion.wheelHop[1] = Math.max(motion.wheelHop[1], 0.16 * amp * (hit.offset >= -0.35 ? 1.15 : 0.75))
        motion.rearBumpDueMs = Math.max(68, Math.min(210, 1450 / Math.max(2, groundSpeed)))
        motion.rearBumpStrength = amp
        motion.rearBumpOffset = hit.offset
        motion.shake = Math.max(motion.shake, 0.24 * amp)
        motion.shakeX = rx * hit.offset * 0.4
        motion.shakeZ = 0.65
        motion.antVx -= (2.4 + amp * 2.6)
        this.impact.bump(frontX, frontZ, heading, amp)
      }
    }
    if (motion.rearBumpDueMs >= 0) {
      motion.rearBumpDueMs -= dtMs
      if (motion.rearBumpDueMs <= 0) {
        const amp = motion.rearBumpStrength
        motion.rearBumpDueMs = -1
        motion.bumpVy += 1.2 + amp * 1.45
        motion.bumpPitch += 0.11 + amp * 0.1
        motion.bumpRoll += motion.rearBumpOffset * (0.09 + amp * 0.08)
        motion.wheelHop[2] = Math.max(motion.wheelHop[2], 0.14 * amp)
        motion.wheelHop[3] = Math.max(motion.wheelHop[3], 0.14 * amp)
        motion.antVx += 1.9 + amp * 1.8
      }
    }

    // Efek benturan terarah saat menabrak gedung, puing, pohon, atau pagar.
    const activeHitId = sinking ? null : (contactId ?? motion.pendingHitId)
    const drop = Math.max(Math.abs(motion.speed), motion.peakSpeed) - Math.abs(speed)
    const freshHit = (contactId !== null && motion.contactId !== contactId) || motion.pendingHitId !== null
    const hardHit = contactId !== null && drop > 2.0
    if (activeHitId && (freshHit || hardHit)) {
      const impactSpeed = Math.max(drop, freshHit ? Math.max(Math.abs(motion.speed), motion.peakSpeed, 4.2) * 0.8 : 0)
      if (impactSpeed > 1.4) {
        const severity = Math.max(0.32, Math.min(1, impactSpeed / 9.5))
        const hitStruct = level.structures.find((st) => st.id === activeHitId)
        let nx = -fx
        let nz = -fz
        let hitX = x + fx * 1.15
        let hitZ = z + fz * 1.15
        if (hitStruct) {
          const cx = Math.max(hitStruct.x0, Math.min(hitStruct.x1, x))
          const cz = Math.max(hitStruct.z0, Math.min(hitStruct.z1, z))
          const dx = x - cx
          const dz = z - cz
          const len = Math.hypot(dx, dz)
          if (len > 0.05) {
            nx = dx / len
            nz = dz / len
            hitX = cx + nx * 0.14
            hitZ = cz + nz * 0.14
          }
        }
        this.impact.fire(hitX, hitZ, nx, nz, severity, impactMaterial(hitStruct))
        motion.shake = Math.max(motion.shake, severity)
        motion.shakeX = nx
        motion.shakeZ = nz
        // Hentakan pegas bodi UGV: menukik/mengayun berlawanan arah benturan tanpa mengubah fisika simulasi.
        const headOn = -(fx * nx + fz * nz)
        const sideHit = rx * nx + rz * nz
        motion.recoilPitch += (headOn >= 0 ? 0.18 : -0.14) * severity
        motion.recoilRoll += sideHit * 0.2 * severity
        motion.recoilZ += (headOn >= 0 ? 0.25 : -0.2) * severity
        motion.antVx += (headOn >= 0 ? -5.2 : 4.2) * severity
        motion.antVz += sideHit * 4.5 * severity
      }
    }
    motion.pendingHitId = null

    // Gesekan dinding saat menyerempet bangunan sambil tetap melaju.
    motion.scrapeMs -= dtMs
    if (!sinking && contactId && groundSpeed > 2.2 && motion.scrapeMs <= 0) {
      motion.scrapeMs = 135
      const hitStruct = level.structures.find((st) => st.id === contactId)
      const cx = hitStruct ? Math.max(hitStruct.x0, Math.min(hitStruct.x1, x)) : x + fx
      const cz = hitStruct ? Math.max(hitStruct.z0, Math.min(hitStruct.z1, z)) : z + fz
      this.impact.scrape(cx, cz, fx * groundSpeed, fz * groundSpeed, impactMaterial(hitStruct))
    }
    motion.contactId = contactId
    motion.peakSpeed = Math.max(Math.abs(speed), motion.peakSpeed * Math.exp(-dtMs / 180))
    motion.speed = speed

    const ease = 1 - Math.exp(-dtMs / 90)
    const recoilDecay = Math.exp(-dtMs / 105)
    const bumpDecay = Math.exp(-dtMs / 120)
    motion.recoilPitch *= recoilDecay
    motion.recoilRoll *= recoilDecay
    motion.recoilZ *= recoilDecay
    motion.bumpPitch *= bumpDecay
    motion.bumpRoll *= bumpDecay
    // Osilator pegas teredam untuk pantulan vertikal suspensi saat melewati lubang retakan gempa.
    const stepDt = Math.min(dt, 0.05)
    motion.bumpVy += (-74 * motion.bumpY - 11.5 * motion.bumpVy) * stepDt
    motion.bumpY = Math.max(-0.18, Math.min(0.32, motion.bumpY + motion.bumpVy * stepDt))
    const wheelDecay = Math.exp(-dtMs / 75)
    for (let i = 0; i < 4; i++) {
      motion.wheelHop[i]! *= wheelDecay
      wheels[i]!.position.y = 0.42 + motion.wheelHop[i]!
    }

    // Lenturan antena whip mengikuti akselerasi, belokan, dan getaran jalan.
    const targetAntX = Math.max(-0.42, Math.min(0.42, surge * 0.016 + (s.ugv.boosting ? 0.14 : 0)))
    const targetAntZ = Math.max(-0.38, Math.min(0.38, (yawRate * speed) * 0.016 + slip * 0.025))
    motion.antVx += ((targetAntX - motion.antX) * 58 - motion.antVx * 7.8) * stepDt
    motion.antVz += ((targetAntZ - motion.antZ) * 58 - motion.antVz * 7.8) * stepDt
    motion.antX = Math.max(-0.55, Math.min(0.55, motion.antX + motion.antVx * stepDt))
    motion.antZ = Math.max(-0.5, Math.min(0.5, motion.antZ + motion.antVz * stepDt))
    antenna.rotation.set(motion.antX, 0, motion.antZ)

    motion.roll += (Math.max(-0.17, Math.min(0.17, (yawRate * speed) * 0.0075 + slip * 0.012)) - motion.roll) * ease
    motion.pitch += (Math.max(-0.12, Math.min(0.12, surge * 0.0075)) - motion.pitch) * ease
    motion.shake *= Math.exp(-dtMs / 145)
    motion.bobM += groundSpeed * dt
    const rough = sinking ? 0 : Math.min(1, groundSpeed / 9) * (onRoad ? 0.25 : inWater ? 0.55 : inPaddy ? 1.2 : 1)
    const rattle = !sinking && contactId && groundSpeed > 1.8 ? Math.sin(s.timeMs * 0.11) * 0.024 : 0
    const sinkPitch = sinking ? 0.42 * submerge : 0
    const sinkRoll = sinking ? 0.26 * submerge + Math.sin(s.timeMs * 0.012) * 0.06 * (1 - submerge * 0.5) : 0
    body.rotation.set(
      motion.pitch + motion.recoilPitch + motion.bumpPitch + sinkPitch + Math.sin(motion.bobM * 1.9) * 0.018 * rough,
      0,
      motion.roll + motion.recoilRoll + motion.bumpRoll + sinkRoll + rattle + Math.sin(motion.bobM * 1.3) * 0.022 * rough,
    )
    body.position.set(0, Math.abs(Math.sin(motion.bobM * 1.6)) * 0.06 * rough + motion.bumpY, motion.recoilZ)
  }

  private aim(f: Frame, ground: { x: number, z: number, heading: number }, air: { x: number, y: number, z: number }, gy: number): void {
    const { snapshot: s, dtMs, menuFocus } = f
    const subject = menuFocus ? menuFocus.shot : s.active === 'ugv' ? 'ugv' : s.uav.type
    const target: { pitch: number, extent: number } = { ...SHOTS[subject] }
    const wanted = menuFocus
      ? new Vector3(menuFocus.x, menuFocus.y ?? (menuFocus.shot === 'plan' ? 0 : this.groundAt(menuFocus)), menuFocus.z)
      : s.active === 'ugv' ? new Vector3(ground.x, gy + 0.5, ground.z) : new Vector3(air.x, air.y, air.z)
    // Fixed-wing melihat sekitar satu detik ke depan.
    // Bila panel menyempitkan bidang bebas, jarak pandang ke depan ikut dipendekkan agar kendaraan tidak tergeser ke balik HUD.
    const { left, right, top, bottom } = this.insets
    const lead = Math.max(0.3, Math.min(1, Math.min(this.size.w - left - right, this.size.h - top - bottom) / (Math.min(this.size.w, this.size.h) * 0.6)))
    if (subject === 'fixedwing') wanted.add(new Vector3(s.uav.vx * 0.8 * lead, 0, s.uav.vz * 0.8 * lead))
    const calm = this.reducedMotion()
    if (menuFocus?.extent) target.extent = menuFocus.extent
    if (menuFocus?.pitch !== undefined) target.pitch = menuFocus.pitch
    // Makin kencang, bidang pandang makin lebar dan makin jauh ke depan, sehingga laju terasa dan tikungan terbaca.
    if (subject === 'ugv') {
      const { speed, slip } = s.ugv
      const [fx, fz] = [Math.sin(ground.heading), -Math.cos(ground.heading)]
      wanted.add(new Vector3((fx * speed - fz * slip) * LOOK_AHEAD_S * lead, 0, (fz * speed + fx * slip) * LOOK_AHEAD_S * lead))
      if (!calm) target.extent *= 1 + 0.42 * Math.min(1.35, s.ugv.groundSpeed / UGV.maxForward) ** 1.5
    } else if (subject === 'multirotor') {
      wanted.add(new Vector3(s.uav.vx * LOOK_AHEAD_S * lead, 0, s.uav.vz * LOOK_AHEAD_S * lead))
      if (!calm) target.extent *= 1 + 0.32 * Math.min(1.4, s.uav.groundSpeed / MULTIROTOR.maxSpeed) ** 1.5
    }

    const instant = this.snap || this.reducedMotion()
    if (instant) {
      this.smoothInsets = { ...this.insets }
    } else {
      const ik = 1 - Math.exp(-(dtMs || 16) / 180)
      this.smoothInsets.left = mix(this.smoothInsets.left, this.insets.left, ik)
      this.smoothInsets.right = mix(this.smoothInsets.right, this.insets.right, ik)
      this.smoothInsets.top = mix(this.smoothInsets.top, this.insets.top, ik)
      this.smoothInsets.bottom = mix(this.smoothInsets.bottom, this.insets.bottom, ik)
    }
    if (subject !== this.subject) {
      this.blend = instant || this.subject === '' ? null : { ageMs: 0, focus: this.focus.clone(), pitch: this.shot.pitch, extent: this.shot.extent }
      this.subject = subject
      if (!this.blend) {
        this.focus.copy(wanted)
        this.shot = { ...target }
      }
    }
    if (subject !== 'title') this.arrival = null
    if (this.blend) {
      this.blend.ageMs += dtMs || 16
      const k = Math.min(1, this.blend.ageMs / SWITCH_MS)
      const ease = k * k * (3 - 2 * k)
      this.focus.lerpVectors(this.blend.focus, wanted, ease)
      this.shot = { pitch: mix(this.blend.pitch, target.pitch, ease), extent: Math.exp(mix(Math.log(this.blend.extent), Math.log(target.extent), ease)) }
      if (k === 1) this.blend = null
    } else if (this.arrival && subject === 'title') {
      this.arrival.ageMs += dtMs || 0
      const k = Math.max(0, Math.min(1, this.arrival.ageMs / this.arrival.durationMs))
      const ease = 1 - (1 - k) ** 3
      const pace = instant ? 1 : 1 - Math.exp(-(dtMs || 16) / (menuFocus?.paceMs ?? 780))
      this.shot = {
        pitch: mix(this.shot.pitch, target.pitch + this.arrival.pitchOffset * (1 - ease), pace),
        extent: Math.exp(mix(Math.log(this.shot.extent), Math.log(target.extent * (1 + (this.arrival.extentScale - 1) * (1 - ease))), pace)),
      }
      this.focus.lerp(wanted, pace)
      if (k >= 1) this.arrival = null
    } else {
      const pace = (ms: number) => (instant ? 1 : 1 - Math.exp(-(dtMs || 16) / ms))
      // Rencana mengikuti jari dan roda tetikus tanpa jeda, tetapi berpindah perlahan saat pratinjau berjalan.
      const hold = subject === 'plan' ? (menuFocus?.glide ? 420 : 60) : null
      const titlePace = menuFocus?.paceMs ?? 850
      this.shot = {
        pitch: mix(this.shot.pitch, target.pitch, pace(hold ?? (subject === 'title' ? titlePace : 320))),
        extent: Math.exp(mix(Math.log(this.shot.extent), Math.log(target.extent), pace(hold ?? (subject === 'title' ? titlePace : 420)))),
      }
      this.focus.lerp(wanted, pace(hold ?? (subject === 'title' ? titlePace : FOLLOW_MS)))
    }
    this.snap = false

    const { w, h } = this.size
    const u = this.unitsPerPx
    const { shake, shakeX, shakeZ } = this.motion
    const jolt = subject === 'ugv' && !calm && shake > 0.02 ? shake * 10 : 0
    const dx = (this.smoothInsets.left - this.smoothInsets.right) / 2 + (Math.sin(s.timeMs * 0.095) * 0.65 + shakeX * 0.55) * jolt
    const dy = (this.smoothInsets.top - this.smoothInsets.bottom) / 2 + (Math.cos(s.timeMs * 0.078) * 0.65 + shakeZ * 0.55) * jolt
    Object.assign(this.camera, { left: -(w / 2 + dx) * u, right: (w / 2 - dx) * u, top: (h / 2 + dy) * u, bottom: -(h / 2 - dy) * u })
    // Bidikan seluas peta butuh kamera lebih jauh agar tanah di tepi bawah tidak terpotong.
    const distance = Math.max(CAMERA_DISTANCE, h * u * 1.1 + 60)
    this.camera.far = distance * 2 + 560
    this.fog.near = distance + 115
    this.fog.far = distance + 580
    this.camera.updateProjectionMatrix()
    const flat = Math.cos(this.shot.pitch) * distance
    this.camera.position.set(this.focus.x - Math.sin(VIEW_YAW) * flat, this.focus.y + Math.sin(this.shot.pitch) * distance, this.focus.z + Math.cos(VIEW_YAW) * flat)
    this.camera.lookAt(this.focus)
    this.camera.updateMatrixWorld()
    this.placeSun(Math.max(w, h) * u)
  }

  /** Matahari atau bulan sesuai waktu misi. Digeser per langkah kasar agar tepi bayangan tidak bergetar. */
  private placeSun(longSide: number): void {
    const span = Math.ceil((longSide * 0.64) / 8) * 8
    const cam = this.sun.shadow.camera
    if (cam.right !== span) {
      Object.assign(cam, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 640 })
      cam.updateProjectionMatrix()
    }
    const step = ((span * 2) / (QUALITY[this.quality].shadow || 2048)) * 8
    const x = Math.round(this.focus.x / step) * step
    const z = Math.round(this.focus.z / step) * step
    const y = Math.round(this.groundAt(this.focus) / step) * step
    const { from } = this.air
    this.sun.target.position.set(x, y, z)
    this.sun.position.set(x + from.x, y + from.y, z + from.z)
  }

  /** Bangunan yang menutup kendaraan memudar. Collider dan volume RF tidak berubah. */
  private fade(world: WorldModel, at: { x: number, y: number, z: number }, dtMs: number, active: boolean): void {
    const { pitch } = this.shot
    const reach = 90
    const to = { x: at.x - Math.sin(VIEW_YAW) * Math.cos(pitch) * reach, y: at.y + Math.sin(pitch) * reach, z: at.z + Math.cos(VIEW_YAW) * Math.cos(pitch) * reach }
    for (const b of world.buildings) {
      const s = b.structure
      if (b.opacity === 1 && (!active || at.x < s.x0 - 95 || at.x > s.x1 + 95 || at.z < s.z0 - 95 || at.z > s.z1 + 95)) continue
      const target = active && segmentHitsBox(at, to, s) ? 0.26 : 1
      if (b.opacity === target) continue
      const step = this.reducedMotion() ? 1 : (dtMs || 16) / FADE_MS
      b.opacity += Math.sign(target - b.opacity) * Math.min(step, Math.abs(target - b.opacity))
      if (b.opacity < 1) {
        if (!b.fadingMat) {
          b.fadingMat = world.acquireFadeMaterial()
          b.mesh.material = b.fadingMat
        }
        b.fadingMat.opacity = b.opacity
      } else if (b.fadingMat) {
        b.mesh.material = world.sharedMaterial
        world.releaseFadeMaterial(b.fadingMat)
        b.fadingMat = null
      }
    }
  }

  private tmpA = new Vector3()
  private tmpB = new Vector3()
  private tmpC = new Vector3()
  private tmpP = new Vector3()

  private links({ snapshot: s, dtMs, overlay }: Frame, ground: Point, air: { x: number, y: number, z: number }, playing: boolean, px: number): void {
    const level = this.level!
    const thick = Math.max(0.1, (overlay === 'Network' ? 3 : 1.8) * px)
    this.tmpA.set(ground.x, this.groundAt(ground) + 1.9, ground.z)
    this.tmpB.set(air.x, air.y + 0.9, air.z)
    const show = (q: LinkQuality): LinkQuality => (playing && overlay !== 'Coverage' ? q : 'OFF')
    s.nodes.forEach((n, i) => {
      const at = level.nodes.find((x) => x.id === n.id)!
      this.tmpC.set(at.x, this.groundAt(at) + 1.5, at.z)
      this.beams.wifi[i]!.update(this.tmpC, this.tmpA, show(n.link === 'DISCONNECTED' ? 'OFF' : n.usable ? 'OK' : 'WEAK'), thick, dtMs)
    })
    this.beams.sik.update(this.tmpA, this.tmpB, show(s.sik.state === 'CONNECTED' ? 'OK' : s.sik.state === 'DEGRADED' ? 'WEAK' : 'OFF'), thick, dtMs)
    const { basecamp } = level
    this.tmpC.set(basecamp.x - 7, 5.8, basecamp.z + 15)
    this.beams.base.update(this.tmpB, this.tmpC, show(s.base.up ? 'OK' : 'OFF'), thick, dtMs)
  }

  /** Titik tengah dan luas bidikan rencana yang memuat semua titik di area yang tidak tertutup panel. */
  fit(points: readonly Point[]): Point & { extent: number } {
    const { w, h } = this.size
    const right = screenToWorld(1, 0)
    const up = screenToWorld(0, 1)
    const tilt = Math.sin(SHOTS.plan.pitch)
    const across = points.map((p) => p.x * right.x - p.z * right.y)
    const along = points.map((p) => p.x * up.x - p.z * up.y)
    const [a0, a1, b0, b1] = [Math.min(...across), Math.max(...across), Math.min(...along), Math.max(...along)]
    const { left, right: r, top, bottom } = this.insets
    const perPx = Math.max((a1 - a0) / Math.max(120, w - left - r), ((b1 - b0) * tilt) / Math.max(120, h - top - bottom)) * 1.1
    const [a, b] = [(a0 + a1) / 2, (b0 + b1) / 2]
    return { x: right.x * a + up.x * b, z: -(right.y * a + up.y * b), extent: perPx * Math.min(w, h) }
  }

  /** Geseran layar dalam piksel menjadi geseran tanah dalam meter pada bidikan rencana. */
  drag(dx: number, dy: number, extent: number): Point {
    const u = extent / Math.min(this.size.w, this.size.h)
    const v = screenToWorld(-dx * u, (dy * u) / Math.sin(SHOTS.plan.pitch))
    return { x: v.x, z: -v.y }
  }

  /** height dihitung dari tanah di titik itu, kecuali absolute true untuk ketinggian terbang. */
  project(p: Point, height = 0, absolute = false): ScreenPoint {
    this.tmpP.set(p.x, height + (absolute ? 0 : this.groundAt(p)), p.z).project(this.camera)
    return { x: ((this.tmpP.x + 1) / 2) * this.size.w, y: ((1 - this.tmpP.y) / 2) * this.size.h }
  }

  get renderScale(): number { return this.autoResolution ? this.resolution.scale : 1 }

  get stats() { return this.renderer.info.render }
}
