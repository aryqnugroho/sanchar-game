import { BoxGeometry, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, OrthographicCamera, PCFShadowMap, Scene, Vector3, WebGLRenderer } from 'three'
import type { Poses, Run, Snapshot } from '../core/run'
import type { SimEvent, UavType } from '../core/types'
import { BASE } from '../simulation/protocol/base'
import { segmentHitsBox } from '../world/geometry'
import type { Level, Point } from '../world/level'
import type { Graphics } from '../storage/save'
import { tokens as t } from '../ui/theme'
import { MULTIROTOR } from '../vehicles/uav'
import { UGV } from '../vehicles/ugv'
import { VIEW_YAW, screenToWorld } from './axes'
import { CoverageLayer, Dust, GroundRing, LinkBeam, Pulse, SkidMarks, SpeedRibbon, type LinkQuality } from './effects'
import { createUavModel, createUgv, spinRotors, type UavModel } from './vehicles'
import { createWorld, type WorldModel } from './world'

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

const QUALITY: Record<Graphics, { ratio: number, shadow: number, detail: number }> = {
  Low: { ratio: 1, shadow: 0, detail: 0.35 },
  Medium: { ratio: 1.5, shadow: 1024, detail: 0.7 },
  High: { ratio: 2, shadow: 2048, detail: 1 },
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
  menuFocus: Point & { shot: 'menu' | 'title' | 'plan', extent?: number, glide?: boolean } | null
  overlay: Overlay
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k

/** Membaca snapshot dan event. Tidak pernah mengubah simulasi. */
export class GameView {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new OrthographicCamera(-1, 1, 1, -1, 1, 1400)
  private sun = new DirectionalLight('#FFE9C4', 2.5)
  private level: Level | null = null
  private world: WorldModel | null = null
  private ugv = createUgv()
  private uav: UavModel | null = null
  private uavType: UavType = 'multirotor'

  private focus = new Vector3()
  private shot: { pitch: number, extent: number } = { ...SHOTS.menu }
  private blend: { ageMs: number, focus: Vector3, pitch: number, extent: number } | null = null
  private subject = ''
  private snap = true
  private size = { w: 1, h: 1 }
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 }
  private quality: Graphics = 'High'

  private beams = {
    wifi: [1, 2, 3].map(() => new LinkBeam(this.scene, 'wifi')),
    sik: new LinkBeam(this.scene, 'sik'),
    base: new LinkBeam(this.scene, 'base'),
  }
  private pulse = new Pulse(this.scene)
  private dust = new Dust(this.scene)
  private skids = new SkidMarks(this.scene)
  private ribbon = { ugv: new SpeedRibbon(this.scene, t.signal, 1.5), uav: new SpeedRibbon(this.scene, t.ink, 2.6) }
  /** Gerak badan UGV dan guncangan kamera, murni tampilan */
  private motion = { speed: 0, roll: 0, pitch: 0, shake: 0, bobM: 0 }
  private coverage = new CoverageLayer(this.scene)
  private ring = {
    ugv: new GroundRing(this.scene, t.signal, 0.95),
    uav: new GroundRing(this.scene, t.signal, 0.95),
    relay: new GroundRing(this.scene, t.signal, 0.55),
    orbit: new GroundRing(this.scene, t.air, 0.8),
  }
  private plumb = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: t.ink, transparent: true, opacity: 0.55 }))

  constructor(private canvas: HTMLCanvasElement, private reducedMotion: () => boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.setClearColor('#7D8E5D')
    this.scene.add(new HemisphereLight('#CFE0EA', '#C9AE86', 1.75), this.sun, this.sun.target, this.ugv.group, this.plumb)
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.05
    this.setQuality('High')
  }

  /** strip menggambar landasan bila misi mengizinkan fixed-wing. */
  load(level: Level, uav: UavType, strip: boolean): void {
    if (this.level !== level) {
      if (this.world) {
        this.scene.remove(this.world.group)
        this.world.dispose()
      }
      this.level = level
      this.world = createWorld(level, QUALITY[this.quality].detail, strip)
      this.scene.add(this.world.group)
    }
    this.setUav(uav)
    this.cut()
  }

  /** Mengganti model UAV di tempat tanpa memuat ulang dunia atau menghapus jejak UGV. */
  setUav(uav: UavType): void {
    if (this.uavType === uav && this.uav) return
    if (this.uav) this.scene.remove(this.uav.group)
    this.uavType = uav
    this.uav = createUavModel(uav)
    this.scene.add(this.uav.group)
    this.ribbon.uav.clear()
  }

  setQuality(quality: Graphics): void {
    this.quality = quality
    const { shadow } = QUALITY[quality]
    this.renderer.shadowMap.enabled = this.sun.castShadow = shadow > 0
    this.sun.shadow.mapSize.set(shadow || 1, shadow || 1)
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.scene.traverse((o) => { if (o instanceof Mesh && !Array.isArray(o.material)) o.material.needsUpdate = true })
    this.resize()
  }

  setInsets(insets: Insets): void { this.insets = insets }

  resize(): void {
    const w = this.canvas.clientWidth || innerWidth
    const h = this.canvas.clientHeight || innerHeight
    this.size = { w, h }
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[this.quality].ratio))
    this.renderer.setSize(w, h, false)
  }

  /** Memindahkan kamera tanpa interpolasi, dipakai saat run baru dimulai. */
  cut(): void {
    this.snap = true
    for (const b of [...this.beams.wifi, this.beams.sik, this.beams.base]) b.clear()
    this.pulse.clear()
    this.skids.clear()
    this.ribbon.ugv.clear()
    this.ribbon.uav.clear()
    Object.assign(this.motion, { speed: 0, roll: 0, pitch: 0, shake: 0 })
  }

  onEvent(e: SimEvent): void {
    if (this.reducedMotion()) return
    const hop = e.hop === 'wifi' ? this.beams.wifi[Number(e.txId?.[1]) - 1] : e.hop === 'sik' ? this.beams.sik : e.hop === 'base' ? this.beams.base : undefined
    if (e.kind === 'RX' || e.kind === 'HEARTBEAT' || e.kind === 'SERVER_INGEST') hop?.send(true)
    if (e.kind === 'DROP') hop?.send(false)
    const node = this.level?.nodes.find((n) => `N${n.id}` === e.txId)
    if (e.kind === 'RX' && e.reason === 'FIRST' && node) this.pulse.fire(new Vector3(node.x, 0.2, node.z), t.ink, 10)
    if (e.kind === 'SERVER_INGEST' && this.level) this.pulse.fire(new Vector3(this.level.basecamp.x, 0.2, this.level.basecamp.z), t.signal, 16)
  }

  private get unitsPerPx(): number { return this.shot.extent / Math.min(this.size.w, this.size.h) }

  render(f: Frame): void {
    const { snapshot: s, previous: p, alpha, dtMs } = f
    const { level, world, uav } = this
    if (!level || !world || !uav) return
    const now = f.run.poses()
    const ground = { x: mix(p.ugv.x, now.ugv.x, alpha), z: mix(p.ugv.z, now.ugv.z, alpha), heading: mix(p.ugv.heading, now.ugv.heading, alpha) }
    const air = {
      x: mix(p.uav.x, now.uav.x, alpha), y: mix(p.uav.y, now.uav.y, alpha), z: mix(p.uav.z, now.uav.z, alpha),
      heading: mix(p.uav.heading, now.uav.heading, alpha), bank: mix(p.uav.bank, now.uav.bank, alpha), pitch: mix(p.uav.pitch, now.uav.pitch, alpha),
    }
    this.ugv.group.position.set(ground.x, 0, ground.z)
    this.ugv.group.rotation.y = -ground.heading
    this.lean(s, dtMs)
    uav.group.position.set(air.x, air.y + 0.1, air.z)
    uav.group.rotation.set(air.pitch, -air.heading, -air.bank, 'YXZ')
    spinRotors(uav, s.uav.airborne, dtMs)

    this.aim(f, ground, air)
    const { unitsPerPx: px } = this
    const uavActive = s.active === 'uav'
    const playing = f.menuFocus === null

    this.fade(world, uavActive ? { ...air, y: air.y + 0.5 } : { ...ground, y: 0.8 }, dtMs, playing)
    // Halaman judul menampilkan hubungan radio dari simulasi yang sedang berjalan di belakangnya.
    this.links(f, ground, air, playing || f.menuFocus?.shot === 'title', px)

    // Penanda kendaraan aktif: cincin di tanah. Bayangan tegak lurus UAV memperjelas posisi mendatar.
    if (playing && !uavActive) this.ring.ugv.show(ground.x, 0.3, ground.z, 2.5, Math.max(0.16, 2 * px))
    else this.ring.ugv.hide()
    if (playing && s.uav.airborne) this.ring.uav.show(air.x, 0.16, air.z, Math.max(1.6, 7 * px), Math.max(0.2, 2 * px))
    else this.ring.uav.hide()
    this.plumb.visible = playing && s.uav.airborne
    this.plumb.position.set(air.x, air.y / 2, air.z)
    this.plumb.scale.set(Math.max(0.08, 1.2 * px), Math.max(0.01, air.y), Math.max(0.08, 1.2 * px))
    if (playing && uavActive && s.base.reason !== 'OUTAGE') this.ring.relay.show(level.basecamp.x, 0.15, level.basecamp.z, BASE.enterM, Math.max(0.3, 2 * px))
    else this.ring.relay.hide()
    const { orbit } = s.uav
    if (playing && orbit) this.ring.orbit.show(orbit.x, 0.17, orbit.z, orbit.radius, Math.max(0.3, 2 * px))
    else this.ring.orbit.hide()

    this.coverage.group.visible = playing && f.overlay === 'Coverage'
    if (this.coverage.group.visible) this.coverage.update(f.run.log.coverage[s.active], s.active, s.timeMs)
    const calm = this.reducedMotion()
    const sliding = Math.abs(s.ugv.slip)
    this.dust.update(calm ? null : { x: ground.x, z: ground.z, heading: ground.heading, speed: s.ugv.groundSpeed, dry: !s.ugv.inWater, onRoad: s.ugv.onRoad, sliding, boosting: s.ugv.boosting }, dtMs)
    this.skids.update(ground.x, ground.z, ground.heading, !s.ugv.inWater && s.ugv.groundSpeed > 3 && sliding > 1.6)
    this.ribbon.ugv.update(new Vector3(ground.x, 0.5, ground.z), !calm && s.ugv.boosting, dtMs)
    this.ribbon.uav.update(new Vector3(air.x, air.y + 0.8, air.z), !calm && (s.uav.boosting || s.uav.type === 'fixedwing' && s.uav.airborne && s.uav.groundSpeed > 38), dtMs)
    this.pulse.update(dtMs)
    this.renderer.render(this.scene, this.camera)
  }

  /** Badan UGV condong ke luar tikungan, menukik saat mengerem, dan bergoyang di tanah kasar. */
  private lean(s: Snapshot, dtMs: number): void {
    const { motion, ugv: { body, wheels } } = this
    const { speed, slip, yawRate, groundSpeed, onRoad, contactId } = s.ugv
    const dt = dtMs / 1000
    for (const [i, wheel] of wheels.entries()) {
      wheel.rotation.x -= (speed * dt) / 0.52
      if (i < 2) wheel.rotation.y = -Math.max(-0.42, Math.min(0.42, yawRate * 0.2))
    }
    if (dt <= 0) return
    if (this.reducedMotion()) { body.rotation.set(0, 0, 0); body.position.y = 0; motion.speed = speed; return }
    const surge = Math.max(-30, Math.min(30, (speed - motion.speed) / dt))
    // Kehilangan kelajuan mendadak saat menyentuh rintangan mengguncang kamera sebanding dengan benturannya.
    if (contactId && motion.speed - speed > 3) motion.shake = Math.min(1, (motion.speed - speed) / 11)
    motion.speed = speed
    const ease = 1 - Math.exp(-dtMs / 90)
    motion.roll += (Math.max(-0.17, Math.min(0.17, (yawRate * speed) * 0.0075 + slip * 0.012)) - motion.roll) * ease
    motion.pitch += (Math.max(-0.12, Math.min(0.12, surge * 0.0075)) - motion.pitch) * ease
    motion.shake *= Math.exp(-dtMs / 130)
    motion.bobM += groundSpeed * dt
    const rough = Math.min(1, groundSpeed / 9) * (onRoad ? 0.25 : 1)
    body.rotation.set(motion.pitch + Math.sin(motion.bobM * 1.9) * 0.018 * rough, 0, motion.roll + Math.sin(motion.bobM * 1.3) * 0.022 * rough)
    body.position.y = Math.abs(Math.sin(motion.bobM * 1.6)) * 0.06 * rough
  }

  private aim(f: Frame, ground: { x: number, z: number, heading: number }, air: { x: number, y: number, z: number }): void {
    const { snapshot: s, dtMs, menuFocus } = f
    const subject = menuFocus ? menuFocus.shot : s.active === 'ugv' ? 'ugv' : s.uav.type
    const target: { pitch: number, extent: number } = { ...SHOTS[subject] }
    const wanted = menuFocus ? new Vector3(menuFocus.x, 0, menuFocus.z) : s.active === 'ugv' ? new Vector3(ground.x, 0.5, ground.z) : new Vector3(air.x, air.y, air.z)
    // Fixed-wing melihat sekitar satu detik ke depan.
    // Bila panel menyempitkan bidang bebas, jarak pandang ke depan ikut dipendekkan agar kendaraan tidak tergeser ke balik HUD.
    const { left, right, top, bottom } = this.insets
    const lead = Math.max(0.3, Math.min(1, Math.min(this.size.w - left - right, this.size.h - top - bottom) / (Math.min(this.size.w, this.size.h) * 0.6)))
    if (subject === 'fixedwing') wanted.add(new Vector3(s.uav.vx * 0.8 * lead, 0, s.uav.vz * 0.8 * lead))
    const calm = this.reducedMotion()
    if (menuFocus?.extent) target.extent = menuFocus.extent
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
    if (subject !== this.subject) {
      this.blend = instant || this.subject === '' ? null : { ageMs: 0, focus: this.focus.clone(), pitch: this.shot.pitch, extent: this.shot.extent }
      this.subject = subject
      if (!this.blend) this.focus.copy(wanted)
    }
    if (this.blend) {
      this.blend.ageMs += dtMs || 16
      const k = Math.min(1, this.blend.ageMs / SWITCH_MS)
      const ease = k * k * (3 - 2 * k)
      this.focus.lerpVectors(this.blend.focus, wanted, ease)
      this.shot = { pitch: mix(this.blend.pitch, target.pitch, ease), extent: Math.exp(mix(Math.log(this.blend.extent), Math.log(target.extent), ease)) }
      if (k === 1) this.blend = null
    } else {
      const pace = (ms: number) => (instant ? 1 : 1 - Math.exp(-(dtMs || 16) / ms))
      // Rencana mengikuti jari dan roda tetikus tanpa jeda, tetapi berpindah perlahan saat pratinjau berjalan.
      const hold = subject === 'plan' ? (menuFocus?.glide ? 420 : 60) : null
      this.shot = { pitch: target.pitch, extent: Math.exp(mix(Math.log(this.shot.extent), Math.log(target.extent), pace(hold ?? 420))) }
      this.focus.lerp(wanted, pace(hold ?? (subject === 'title' ? 700 : FOLLOW_MS)))
    }
    this.snap = false

    const { w, h } = this.size
    const u = this.unitsPerPx
    const { shake } = this.motion
    const jolt = subject === 'ugv' && !calm && shake > 0.02 ? shake * 9 : 0
    const dx = (this.insets.left - this.insets.right) / 2 + Math.sin(s.timeMs * 0.09) * jolt
    const dy = (this.insets.top - this.insets.bottom) / 2 + Math.cos(s.timeMs * 0.073) * jolt
    Object.assign(this.camera, { left: -(w / 2 + dx) * u, right: (w / 2 - dx) * u, top: (h / 2 + dy) * u, bottom: -(h / 2 - dy) * u })
    // Bidikan seluas peta butuh kamera lebih jauh agar tanah di tepi bawah tidak terpotong.
    const distance = Math.max(CAMERA_DISTANCE, h * u * 1.1 + 60)
    this.camera.far = distance * 2 + 560
    this.camera.updateProjectionMatrix()
    const flat = Math.cos(this.shot.pitch) * distance
    this.camera.position.set(this.focus.x - Math.sin(VIEW_YAW) * flat, this.focus.y + Math.sin(this.shot.pitch) * distance, this.focus.z + Math.cos(VIEW_YAW) * flat)
    this.camera.lookAt(this.focus)
    this.camera.updateMatrixWorld()
    this.placeSun(Math.max(w, h) * u)
  }

  /** Cahaya dari kiri atas layar. Digeser per langkah kasar agar tepi bayangan tidak bergetar. */
  private placeSun(longSide: number): void {
    const span = Math.ceil((longSide * 0.72) / 8) * 8
    const cam = this.sun.shadow.camera
    if (cam.right !== span) {
      Object.assign(cam, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 640 })
      cam.updateProjectionMatrix()
    }
    const step = ((span * 2) / 2048) * 8
    const x = Math.round(this.focus.x / step) * step
    const z = Math.round(this.focus.z / step) * step
    this.sun.target.position.set(x, 0, z)
    this.sun.position.set(x - 150, 210, z - 105)
  }

  /** Bangunan yang menutup kendaraan memudar. Collider dan volume RF tidak berubah. */
  private fade(world: WorldModel, at: { x: number, y: number, z: number }, dtMs: number, active: boolean): void {
    const { pitch } = this.shot
    const reach = 90
    const to = { x: at.x - Math.sin(VIEW_YAW) * Math.cos(pitch) * reach, y: at.y + Math.sin(pitch) * reach, z: at.z + Math.cos(VIEW_YAW) * Math.cos(pitch) * reach }
    for (const b of world.buildings) {
      const target = active && segmentHitsBox(at, to, b.structure) ? 0.26 : 1
      const { material } = b
      if (material.opacity === target) continue
      const step = this.reducedMotion() ? 1 : (dtMs || 16) / FADE_MS
      material.opacity += Math.sign(target - material.opacity) * Math.min(step, Math.abs(target - material.opacity))
      if (material.transparent !== material.opacity < 1) {
        material.transparent = material.opacity < 1
        material.needsUpdate = true
      }
    }
  }

  private links({ snapshot: s, dtMs, overlay }: Frame, ground: Point, air: { x: number, y: number, z: number }, playing: boolean, px: number): void {
    const level = this.level!
    const thick = Math.max(0.1, (overlay === 'Network' ? 3 : 1.8) * px)
    const ugvTop = new Vector3(ground.x, 1.9, ground.z)
    const uavAt = new Vector3(air.x, air.y + 0.9, air.z)
    const show = (q: LinkQuality): LinkQuality => (playing && overlay !== 'Coverage' ? q : 'OFF')
    s.nodes.forEach((n, i) => {
      const at = level.nodes.find((x) => x.id === n.id)!
      this.beams.wifi[i]!.update(new Vector3(at.x, 1.5, at.z), ugvTop, show(n.link === 'DISCONNECTED' ? 'OFF' : n.usable ? 'OK' : 'WEAK'), thick, dtMs)
    })
    this.beams.sik.update(ugvTop, uavAt, show(s.sik.state === 'CONNECTED' ? 'OK' : s.sik.state === 'DEGRADED' ? 'WEAK' : 'OFF'), thick, dtMs)
    const { basecamp } = level
    this.beams.base.update(uavAt, new Vector3(basecamp.x - 7, 5.8, basecamp.z + 15), show(s.base.up ? 'OK' : 'OFF'), thick, dtMs)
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

  project(p: Point, height = 0): ScreenPoint {
    const v = new Vector3(p.x, height, p.z).project(this.camera)
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h }
  }

  get stats() { return this.renderer.info.render }
}
