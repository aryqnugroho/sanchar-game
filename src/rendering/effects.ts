import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, Vector3, type Scene } from 'three'
import type { Hop } from '../core/types'
import type { CoverageCell } from '../telemetry/log'
import { CELL_M } from '../telemetry/log'
import { tokens as t } from '../ui/theme'
import { getSoftStreakTexture } from './materials'

const DASHES = 36
const AXIS = new Vector3(1, 0, 0)
const ZERO_SCALE = new Vector3(0, 0, 0)
const STILL_QUAT = new Quaternion()
const TMP_MAT = new Matrix4()
const TMP_POS = new Vector3()
const TMP_VEC = new Vector3()
const TMP_SCALE = new Vector3()
const TMP_QUAT = new Quaternion()
const TMP_EULER = new Euler()
const TMP_COLOR = new Color()

/** Tinggi tanah untuk semua efek yang menempel di permukaan. Diganti saat peta dimuat. */
let groundY: (x: number, z: number) => number = () => 0
let flatGround = true
export function setGround(height: ((x: number, z: number) => number) | null): void {
  flatGround = height === null
  groundY = height ?? (() => 0)
}

export type LinkQuality = 'OK' | 'WEAK' | 'OFF'
export const HOP_COLOR: Record<Hop, string> = { wifi: t.ink, sik: t.air, base: t.signal }

/** Satu garis hubungan: utuh saat baik, putus-putus saat terganggu, hilang saat terputus. */
export class LinkBeam {
  private dashes: InstancedMesh
  private packets: { mesh: Mesh, ageMs: number, ok: boolean }[] = []
  private from = new Vector3()
  private to = new Vector3()

  constructor(private scene: Scene, readonly hop: Hop) {
    this.dashes = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: HOP_COLOR[hop], transparent: true, opacity: 0.9 }), DASHES)
    this.dashes.frustumCulled = false
    this.dashes.visible = false
    scene.add(this.dashes)
  }

  update(from: Vector3, to: Vector3, quality: LinkQuality, thickness: number, dtMs: number): void {
    this.from.copy(from)
    this.to.copy(to)
    this.dashes.visible = quality !== 'OFF'
    if (quality !== 'OFF') {
      TMP_VEC.subVectors(to, from)
      const length = TMP_VEC.length()
      if (length > 0.01) {
        TMP_VEC.divideScalar(length)
        TMP_QUAT.setFromUnitVectors(AXIS, TMP_VEC)
        TMP_SCALE.set((length / DASHES) * (quality === 'OK' ? 1.03 : 0.42), thickness, thickness)
        for (let i = 0; i < DASHES; i++) {
          this.dashes.setMatrixAt(i, TMP_MAT.compose(TMP_POS.lerpVectors(from, to, (i + 0.5) / DASHES), TMP_QUAT, TMP_SCALE))
        }
        this.dashes.instanceMatrix.needsUpdate = true
      }
    }
    if (!this.packets.length) return
    let keep = 0
    for (let i = 0; i < this.packets.length; i++) {
      const p = this.packets[i]!
      p.ageMs += dtMs
      const k = p.ageMs / 420
      // Paket yang hilang berhenti di tengah jalan.
      p.mesh.position.lerpVectors(this.from, this.to, p.ok ? Math.min(1, k) : Math.min(k, 0.5))
      p.mesh.scale.setScalar(thickness * 3.4 * (p.ok ? 1 : Math.max(0.01, 1.6 - k)))
      if (k < (p.ok ? 1 : 1.6)) this.packets[keep++] = p
      else this.scene.remove(p.mesh)
    }
    this.packets.length = keep
  }

  send(ok: boolean): void {
    if (this.packets.length > 6) return
    const mesh = new Mesh(shapes.packet, ok ? shapes.materials[this.hop] : shapes.materials.lost)
    this.scene.add(mesh)
    this.packets.push({ mesh, ageMs: 0, ok })
  }

  clear(): void {
    for (const p of this.packets) this.scene.remove(p.mesh)
    this.packets = []
    this.dashes.visible = false
  }
}

const shapes = {
  packet: new SphereGeometry(0.5, 10, 8),
  materials: {
    wifi: new MeshBasicMaterial({ color: HOP_COLOR.wifi }), sik: new MeshBasicMaterial({ color: HOP_COLOR.sik }),
    base: new MeshBasicMaterial({ color: HOP_COLOR.base }), lost: new MeshBasicMaterial({ color: t.loss }),
  },
}

/** Cincin tipis di tanah, tebal garis tetap terhadap skala layar. */
export class GroundRing {
  readonly mesh: Mesh<RingGeometry, MeshBasicMaterial>
  private radius = 0
  private width = 0

  constructor(scene: Scene, color: string, opacity = 0.9) {
    this.mesh = new Mesh(new RingGeometry(0.9, 1, 8), new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }))
    this.mesh.visible = false
    this.mesh.renderOrder = 2
    scene.add(this.mesh)
  }

  show(x: number, y: number, z: number, radius: number, width: number): void {
    if (Math.abs(radius - this.radius) > 0.01 * radius || Math.abs(width - this.width) > 0.05 * width) {
      this.mesh.geometry.dispose()
      this.mesh.geometry = new RingGeometry(radius - width, radius, 72).rotateX(-Math.PI / 2)
      this.radius = radius
      this.width = width
    }
    if (!flatGround) { this.drape(x, y, z); y = 0 }
    else if (this.draped) { this.radius = 0; this.draped = ''; return this.show(x, y, z, radius, width) }
    this.mesh.position.set(x, y, z)
    this.mesh.visible = true
  }

  private draped = ''
  /** Di peta berbukit setiap titik cincin mengikuti tanah di bawahnya. */
  private drape(x: number, y: number, z: number): void {
    const key = `${x.toFixed(1)},${z.toFixed(1)},${this.radius},${this.width}`
    if (key === this.draped) return
    this.draped = key
    const p = this.mesh.geometry.getAttribute('position')
    for (let i = 0; i < p.count; i++) p.setY(i, groundY(x + p.getX(i), z + p.getZ(i)) + y + 0.15)
    p.needsUpdate = true
    this.mesh.geometry.computeBoundingSphere()
  }

  hide(): void { this.mesh.visible = false }
}

/** Pulsa sekali pakai pada paket valid pertama. */
export class Pulse {
  private ring: Mesh<RingGeometry, MeshBasicMaterial>
  private ageMs = Infinity
  private size = 1

  constructor(scene: Scene) {
    this.ring = new Mesh(new RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: t.ink, transparent: true, depthWrite: false }))
    this.ring.visible = false
    scene.add(this.ring)
  }

  fire(at: Vector3, color: string, size: number): void {
    this.ring.position.copy(at)
    this.ring.material.color.set(color)
    this.size = size
    this.ageMs = 0
  }

  update(dtMs: number): void {
    if (this.ageMs >= 900) {
      this.ring.visible = false
      return
    }
    this.ageMs += dtMs
    const k = this.ageMs / 900
    this.ring.visible = k < 1
    this.ring.scale.setScalar(this.size * (0.15 + (1 - (1 - Math.min(1, k)) ** 3) * 0.85))
    this.ring.material.opacity = Math.max(0, 1 - k)
  }

  clear(): void { this.ageMs = Infinity; this.ring.visible = false }
}

const PUFFS = 72

export interface DustSource { x: number, z: number, heading: number, speed: number, dry: boolean, onRoad: boolean, sliding: number, boosting: boolean }

/** Debu di belakang roda UGV. Makin tebal di tanah, saat selip, dan saat Boost. */
export class Dust {
  private mesh: InstancedMesh
  private puffs = Array.from({ length: PUFFS }, () => ({ x: 0, z: 0, dx: 0, dz: 0, ageMs: Infinity, lifeMs: 1, size: 0 }))
  private next = 0
  private dueMs = 0
  private active = false

  constructor(scene: Scene) {
    this.mesh = new InstancedMesh(new SphereGeometry(0.5, 7, 5), new MeshBasicMaterial({ color: '#E2D3AF', transparent: true, opacity: 0.2, depthWrite: false }), PUFFS)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    scene.add(this.mesh)
  }

  /** source null berarti tanpa kepulan baru, misalnya saat Reduced Motion aktif. */
  update(source: DustSource | null, dtMs: number): void {
    this.dueMs -= dtMs
    const spawning = source !== null && source.dry && source.speed > 2.4
    if (!this.active && !spawning) return
    if (spawning && this.dueMs <= 0) {
      const { x, z, heading, speed, onRoad, sliding, boosting } = source
      const heavy = (onRoad ? 0.75 : 1.15) * (boosting ? 1.35 : 1) + Math.min(1, sliding / 5) * 0.8
      this.dueMs = 420 / speed / heavy
      const side = this.next % 2 ? 0.95 : -0.95
      const [fx, fz] = [Math.sin(heading), -Math.cos(heading)]
      const drift = 0.6 + speed * 0.07
      this.puffs[this.next] = { x: x - fx * 1.3 - fz * side, z: z - fz * 1.3 + fx * side, dx: -fx * drift, dz: -fz * drift, ageMs: 0, lifeMs: 620 + heavy * 260, size: (0.7 + speed * 0.075) * Math.min(1.7, heavy) }
      this.next = (this.next + 1) % PUFFS
      this.active = true
      this.mesh.visible = true
    }
    if (!this.active) return
    let alive = 0
    for (let i = 0; i < PUFFS; i++) {
      const p = this.puffs[i]!
      if (p.ageMs >= p.lifeMs) {
        this.mesh.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
        continue
      }
      p.ageMs += dtMs
      const k = p.ageMs / p.lifeMs
      if (k < 1) {
        const s = p.size * (0.4 + k * 1.5) * Math.min(1, (1 - k) * 2.2)
        this.mesh.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(p.x + p.dx * k, groundY(p.x, p.z) + 0.25 + k * 0.9, p.z + p.dz * k), STILL_QUAT, TMP_SCALE.set(s, s * 0.75, s)))
        alive++
      } else {
        this.mesh.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true
    this.active = alive > 0
    this.mesh.visible = alive > 0
  }
}

const MARKS = 420

/** Bekas ban saat selip atau mengerem keras. Yang tertua ditimpa oleh yang terbaru. */
export class SkidMarks {
  private mesh: InstancedMesh
  private next = 0
  private last: { x: number, z: number } | null = null

  constructor(scene: Scene) {
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#4A3F2C', transparent: true, opacity: 0.3, depthWrite: false }), MARKS)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.renderOrder = 1
    scene.add(this.mesh)
  }

  clear(): void {
    this.mesh.count = this.next = 0
    this.last = null
  }

  update(x: number, z: number, heading: number, marking: boolean, y = 0.1): void {
    if (!marking) { this.last = null; return }
    if (this.last) {
      const [dx, dz] = [x - this.last.x, z - this.last.z]
      const length = Math.hypot(dx, dz)
      if (length < 0.35) return
      if (length < 4) {
        const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-dx, -dz))
        const base = groundY(x - dx / 2, z - dz / 2)
        if (!flatGround) turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.atan2(groundY(x, z) - groundY(this.last.x, this.last.z), length)))
        const [cx, cz] = [Math.cos(heading), Math.sin(heading)]
        for (const side of [-0.95, 0.95]) {
          this.mesh.setMatrixAt(this.next, new Matrix4().compose(new Vector3(x - dx / 2 + cx * side, flatGround ? y : Math.max(base, groundY(x - dx / 2 + cx * side, z - dz / 2 + cz * side)) + y + 0.14, z - dz / 2 + cz * side), turn, new Vector3(0.34, 1, length * 1.08)))
          this.next = (this.next + 1) % MARKS
          this.mesh.count = Math.max(this.mesh.count, this.next || MARKS)
        }
        this.mesh.instanceMatrix.needsUpdate = true
      }
    }
    this.last = { x, z }
  }
}

const RIBBON = 26

/** Pita laju di belakang kendaraan: Boost pada UGV dan multirotor, kelajuan tinggi pada fixed-wing. */
export class SpeedRibbon {
  private mesh: Mesh<BufferGeometry, MeshBasicMaterial>
  private points: { at: Vector3, alpha: number }[] = []
  private alpha = 0

  constructor(scene: Scene, color: string, private width: number) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(RIBBON * 6), 3))
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(RIBBON * 8).fill(1), 4))
    geometry.setIndex(Array.from({ length: RIBBON - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat())
    this.mesh = new Mesh(geometry, new MeshBasicMaterial({ color, transparent: true, vertexColors: true, depthWrite: false, side: DoubleSide }))
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    scene.add(this.mesh)
  }

  clear(): void { this.points = []; this.alpha = 0; this.mesh.visible = false }

  update(at: Vector3, on: boolean, dtMs: number): void {
    if (dtMs <= 0) return
    this.alpha += ((on ? 1 : 0) - this.alpha) * (1 - Math.exp(-dtMs / 110))
    this.points.unshift({ at: at.clone(), alpha: this.alpha })
    this.points.length = Math.min(this.points.length, RIBBON)
    this.mesh.visible = this.points.length > 2 && this.points.some((p) => p.alpha > 0.03)
    if (!this.mesh.visible) return
    const position = this.mesh.geometry.getAttribute('position')
    const color = this.mesh.geometry.getAttribute('color')
    for (let i = 0; i < RIBBON; i++) {
      const p = this.points[Math.min(i, this.points.length - 1)]!
      const near = this.points[Math.max(0, Math.min(i, this.points.length - 1) - 1)]!.at
      const far = this.points[Math.min(i + 1, this.points.length - 1)]!.at
      const [dx, dz] = [near.x - far.x, near.z - far.z]
      const length = Math.hypot(dx, dz) || 1
      const half = (this.width * (1 - i / RIBBON)) / 2
      position.setXYZ(i * 2, p.at.x - (dz / length) * half, p.at.y, p.at.z + (dx / length) * half)
      position.setXYZ(i * 2 + 1, p.at.x + (dz / length) * half, p.at.y, p.at.z - (dx / length) * half)
      const a = p.alpha * (1 - i / RIBBON) * 0.6
      color.setW(i * 2, a)
      color.setW(i * 2 + 1, a)
    }
    position.needsUpdate = color.needsUpdate = true
  }
}

export const COVERAGE_COLOR = { none: t.loss, one: '#E6D98A', many: t.signal, sik: t.air } as const

const MAX_CELLS = 6000

/** Sel 5 m yang benar-benar pernah dilalui. Area yang belum diamati tetap kosong. */
export class CoverageLayer {
  readonly group = new Group()
  private mesh: InstancedMesh
  private stamp = ''

  constructor(scene: Scene) {
    this.mesh = new InstancedMesh(new PlaneGeometry(CELL_M - 0.5, CELL_M - 0.5).rotateX(-Math.PI / 2), new MeshBasicMaterial({ transparent: true, opacity: 0.62, depthWrite: false }), MAX_CELLS)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.group.add(this.mesh)
    scene.add(this.group)
  }

  update(cells: Map<string, CoverageCell>, vehicle: 'ugv' | 'uav', nowMs: number): void {
    const stamp = `${vehicle}${Math.floor(nowMs / 500)}${cells.size}`
    if (stamp === this.stamp) return
    this.stamp = stamp
    const m = new Matrix4()
    const color = new Color()
    let i = 0
    for (const c of cells.values()) {
      if (i >= MAX_CELLS) break
      this.mesh.setMatrixAt(i, m.makeTranslation(c.x, groundY(c.x, c.z) + (flatGround ? 0.12 : 0.5), c.z))
      this.mesh.setColorAt(i++, color.set(c.usable === 0 ? COVERAGE_COLOR.none : vehicle === 'uav' ? COVERAGE_COLOR.sik : c.usable === 1 ? COVERAGE_COLOR.one : COVERAGE_COLOR.many))
    }
    this.mesh.count = i
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
}

/** Generator angka acak cepat khusus kosmetik partikel, tidak memengaruhi simulasi. */
class FxRand {
  private s = 0x51a7c3
  next(): number {
    this.s = (Math.imul(this.s, 1664525) + 1013904223) >>> 0
    return this.s / 4294967296
  }
  range(a: number, b: number): number { return a + (b - a) * this.next() }
}

const SPLASH_DROPS = 88
const SPLASH_RINGS = 28
const SPLASH_BUBBLES = 36

export interface WaterSplashSource { x: number, z: number, heading: number, speed: number, boosting: boolean, maxRadius?: number }

/** Percikan air, riak ombak ban, serta buih tenggelam saat UGV masuk genangan atau perairan dalam. */
export class WaterSplash {
  private drops: InstancedMesh
  private rings: InstancedMesh
  private bubbles: InstancedMesh
  private dropData = Array.from({ length: SPLASH_DROPS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ageMs: Infinity, lifeMs: 1, size: 0 }))
  private ringData = Array.from({ length: SPLASH_RINGS }, () => ({ x: 0, z: 0, ageMs: Infinity, lifeMs: 1, from: 0.4, to: 2.2 }))
  private bubbleData = Array.from({ length: SPLASH_BUBBLES }, () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, ageMs: Infinity, lifeMs: 1, size: 0 }))
  private nextDrop = 0
  private nextRing = 0
  private nextBubble = 0
  private dropDueMs = 0
  private ringDueMs = 0
  private bubbleDueMs = 0
  private dropsActive = false
  private ringsActive = false
  private bubblesActive = false
  private rand = new FxRand()

  constructor(scene: Scene) {
    this.drops = new InstancedMesh(
      new IcosahedronGeometry(0.3, 0),
      new MeshBasicMaterial({ color: '#DCF0F2', transparent: true, opacity: 0.68, depthWrite: false }),
      SPLASH_DROPS,
    )
    this.drops.frustumCulled = false
    this.drops.renderOrder = 3

    this.rings = new InstancedMesh(
      new RingGeometry(0.88, 1, 32).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: '#E2F3F4', transparent: true, opacity: 0.34, depthWrite: false }),
      SPLASH_RINGS,
    )
    this.rings.frustumCulled = false
    this.rings.renderOrder = 2

    this.bubbles = new InstancedMesh(
      new IcosahedronGeometry(0.14, 0),
      new MeshBasicMaterial({ color: '#EBF8FA', transparent: true, opacity: 0.56, depthWrite: false }),
      SPLASH_BUBBLES,
    )
    this.bubbles.frustumCulled = false
    this.bubbles.renderOrder = 3

    scene.add(this.drops, this.rings, this.bubbles)
    this.clear()
  }

  clear(): void {
    for (const d of this.dropData) d.ageMs = Infinity
    for (const r of this.ringData) r.ageMs = Infinity
    for (const b of this.bubbleData) b.ageMs = Infinity
    this.dropDueMs = this.ringDueMs = this.bubbleDueMs = 0
    this.dropsActive = this.ringsActive = this.bubblesActive = false
    this.drops.visible = this.rings.visible = this.bubbles.visible = false
    for (let i = 0; i < SPLASH_DROPS; i++) this.drops.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    for (let i = 0; i < SPLASH_RINGS; i++) this.rings.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    for (let i = 0; i < SPLASH_BUBBLES; i++) this.bubbles.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    this.drops.instanceMatrix.needsUpdate = this.rings.instanceMatrix.needsUpdate = this.bubbles.instanceMatrix.needsUpdate = true
  }

  /** Cipratan besar terpusat saat UGV tercebur dan mulai tenggelam di sungai atau laut. */
  plunge(x: number, z: number, heading: number, speed: number): void {
    const power = Math.max(0.75, Math.min(1.4, speed / 7.5))
    const [fx, fz] = [Math.sin(heading), -Math.cos(heading)]
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2 + this.rand.range(-0.2, 0.2)
      const [ca, sa] = [Math.cos(ang), Math.sin(ang)]
      const out = (1.6 + power * 2.1) * this.rand.range(0.45, 1.2)
      this.dropData[this.nextDrop] = {
        x: x + ca * this.rand.range(0.35, 1.05),
        y: 0.34,
        z: z + sa * this.rand.range(0.35, 1.05),
        vx: ca * out + fx * (0.85 * power),
        vy: (4.4 + power * 3.8) * this.rand.range(0.6, 1.25),
        vz: sa * out + fz * (0.85 * power),
        ageMs: 0,
        lifeMs: this.rand.range(420, 680),
        size: this.rand.range(0.42, 0.92) * (0.85 + power * 0.2),
      }
      this.nextDrop = (this.nextDrop + 1) % SPLASH_DROPS
    }
    for (let k = 0; k < 2; k++) {
      this.ringData[this.nextRing] = {
        x, z,
        ageMs: -k * 120,
        lifeMs: 780 + k * 180,
        from: 0.9 + k * 0.35,
        to: 2.8 + k * 0.85 + power * 0.45,
      }
      this.nextRing = (this.nextRing + 1) % SPLASH_RINGS
    }
    this.dropsActive = this.ringsActive = true
    this.drops.visible = this.rings.visible = true
  }

  /** Buih udara kecil dan riak rapat di sekitar bodi UGV selama tenggelam ke dasar sungai/laut. */
  sinkTrail(x: number, z: number, submerge: number, dtMs: number): void {
    this.bubbleDueMs -= dtMs
    if (this.bubbleDueMs <= 0) {
      this.bubbleDueMs = 68
      const spread = 0.45 + (1 - submerge) * 0.75
      for (let k = 0; k < 2; k++) {
        this.bubbleData[this.nextBubble] = {
          x: x + this.rand.range(-spread, spread),
          y: 0.12,
          z: z + this.rand.range(-spread, spread),
          vx: this.rand.range(-0.3, 0.3),
          vz: this.rand.range(0.05, 0.65),
          ageMs: 0,
          lifeMs: this.rand.range(460, 780),
          size: this.rand.range(0.45, 0.95),
        }
        this.nextBubble = (this.nextBubble + 1) % SPLASH_BUBBLES
      }
      this.bubblesActive = true
      this.bubbles.visible = true
    }
    if (this.ringDueMs <= 0) {
      this.ringDueMs = 230
      this.ringData[this.nextRing] = {
        x: x + this.rand.range(-0.35, 0.35),
        z: z + this.rand.range(-0.35, 0.35),
        ageMs: 0,
        lifeMs: 760,
        from: 0.85,
        to: 2.6 + (1 - submerge) * 0.95,
      }
      this.nextRing = (this.nextRing + 1) % SPLASH_RINGS
      this.ringsActive = true
      this.rings.visible = true
    }
  }

  /** Cipratan awal saat UGV masuk ke genangan air dengan kelajuan tertentu. */
  burst(x: number, z: number, heading: number, speed: number, maxRadius = 3.2): void {
    const power = Math.max(0.45, Math.min(1.4, speed / 8))
    const [fx, fz] = [Math.sin(heading), -Math.cos(heading)]
    const [rx, rz] = [-fz, fx]
    const count = Math.round(14 + power * 10)
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1
      const spread = this.rand.range(0.6, 1.35)
      const out = (2.4 + power * 3.4) * spread
      const forward = (0.9 + power * 2.1) * this.rand.range(-0.3, 0.85)
      this.dropData[this.nextDrop] = {
        x: x + fx * this.rand.range(0.35, 1.1) + rx * side * this.rand.range(0.8, 1.28),
        y: 0.3,
        z: z + fz * this.rand.range(0.35, 1.1) + rz * side * this.rand.range(0.8, 1.28),
        vx: rx * side * out + fx * forward,
        vy: (3.2 + power * 3.8) * this.rand.range(0.7, 1.15),
        vz: rz * side * out + fz * forward,
        ageMs: 0,
        lifeMs: this.rand.range(380, 620),
        size: this.rand.range(0.52, 0.98) * (0.85 + power * 0.25),
      }
      this.nextDrop = (this.nextDrop + 1) % SPLASH_DROPS
    }
    this.dropsActive = true
    this.drops.visible = true
    const ringTo = Math.min(maxRadius, 2.4 + power * 1.1)
    if (ringTo > 1.05) {
      this.ringData[this.nextRing] = { x, z, ageMs: 0, lifeMs: 740, from: 0.85, to: ringTo }
      this.nextRing = (this.nextRing + 1) % SPLASH_RINGS
      this.ringsActive = true
      this.rings.visible = true
    }
  }

  update(source: WaterSplashSource | null, dtMs: number): void {
    const dt = dtMs / 1000
    this.dropDueMs -= dtMs
    this.ringDueMs -= dtMs

    if (source && source.speed > 0.7) {
      const { x, z, heading, speed, boosting, maxRadius = 3.2 } = source
      const power = Math.min(1.45, speed / 6.5) * (boosting ? 1.25 : 1)
      const [fx, fz] = [Math.sin(heading), -Math.cos(heading)]
      const [rx, rz] = [-fz, fx]

      if (this.dropDueMs <= 0) {
        this.dropDueMs = Math.max(24, 88 / Math.max(0.55, power))
        for (const side of [-1, 1]) {
          for (let k = 0; k < 2; k++) {
            const rear = k === 0 ? -0.95 : 0.85
            const out = (2.1 + power * 3.0) * this.rand.range(0.72, 1.25)
            const back = -speed * this.rand.range(0.06, 0.25)
            this.dropData[this.nextDrop] = {
              x: x + fx * rear + rx * side * 1.08,
              y: 0.28,
              z: z + fz * rear + rz * side * 1.08,
              vx: rx * side * out + fx * back,
              vy: (2.6 + power * 3.1) * this.rand.range(0.7, 1.15),
              vz: rz * side * out + fz * back,
              ageMs: 0,
              lifeMs: this.rand.range(340, 540),
              size: this.rand.range(0.46, 0.88) * Math.min(1.35, 0.82 + power * 0.38),
            }
            this.nextDrop = (this.nextDrop + 1) % SPLASH_DROPS
          }
        }
        this.dropsActive = true
        this.drops.visible = true
      }

      if (this.ringDueMs <= 0) {
        this.ringDueMs = Math.max(105, 230 / Math.max(0.55, power))
        const ringTo = Math.min(maxRadius, 2.2 + power * 1.15)
        if (ringTo > 1.05) {
          this.ringData[this.nextRing] = {
            x: x - fx * 0.55 + rx * this.rand.range(-0.45, 0.45),
            z: z - fz * 0.55 + rz * this.rand.range(-0.45, 0.45),
            ageMs: 0,
            lifeMs: this.rand.range(560, 800),
            from: 0.72,
            to: ringTo,
          }
          this.nextRing = (this.nextRing + 1) % SPLASH_RINGS
          this.ringsActive = true
          this.rings.visible = true
        }
      }
    }

    if (this.dropsActive) {
      let alive = 0
      for (let i = 0; i < SPLASH_DROPS; i++) {
        const p = this.dropData[i]!
        p.ageMs += dtMs
        const k = p.ageMs / p.lifeMs
        if (k < 1) {
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.z += p.vz * dt
          p.vy -= 14.5 * dt
          const s = p.y > 0.04 ? p.size * (1 - k * 0.65) : 0
          TMP_MAT.compose(TMP_POS.set(p.x, Math.max(0.06, p.y), p.z), STILL_QUAT, TMP_SCALE.set(s, s * 1.15, s))
          alive++
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.drops.setMatrixAt(i, TMP_MAT)
      }
      this.drops.instanceMatrix.needsUpdate = true
      this.dropsActive = this.drops.visible = alive > 0
    }

    if (this.ringsActive) {
      let alive = 0
      for (let i = 0; i < SPLASH_RINGS; i++) {
        const r = this.ringData[i]!
        r.ageMs += dtMs
        const k = r.ageMs / r.lifeMs
        if (k < 1) alive++
        if (k >= 0 && k < 1) {
          const ease = 1 - (1 - k) * (1 - k)
          const rad = r.from + (r.to - r.from) * ease
          const fade = (1 - k) * (1 - k)
          // Cincin mengecil tipis mendekati akhir hidupnya dan berada tepat di permukaan air (di bawah papan jembatan).
          if (fade >= 0.12) TMP_MAT.compose(TMP_POS.set(r.x, 0.104, r.z), STILL_QUAT, TMP_SCALE.set(rad, 1, rad * (0.9 + 0.1 * fade)))
          else TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.rings.setMatrixAt(i, TMP_MAT)
      }
      this.rings.instanceMatrix.needsUpdate = true
      this.ringsActive = this.rings.visible = alive > 0
    }

    if (this.bubblesActive) {
      let alive = 0
      for (let i = 0; i < SPLASH_BUBBLES; i++) {
        const b = this.bubbleData[i]!
        b.ageMs += dtMs
        const k = b.ageMs / b.lifeMs
        if (k < 1) {
          b.x += b.vx * dt
          b.z += b.vz * dt
          const pop = Math.sin(k * Math.PI)
          const s = b.size * (0.35 + 0.85 * pop)
          TMP_MAT.compose(TMP_POS.set(b.x, b.y + k * 0.22, b.z), STILL_QUAT, TMP_SCALE.set(s, s * 0.42, s))
          alive++
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.bubbles.setMatrixAt(i, TMP_MAT)
      }
      this.bubbles.instanceMatrix.needsUpdate = true
      this.bubblesActive = this.bubbles.visible = alive > 0
    }
  }
}

export type ImpactMaterial = 'concrete' | 'wood' | 'metal'

const IMPACT_SHARDS = 56
const IMPACT_SPARKS = 28
const IMPACT_PUFFS = 28
const IMPACT_RINGS = 8

const IMPACT_PALETTE: Record<ImpactMaterial, readonly string[]> = {
  concrete: ['#5C605A', '#E6DEC9', '#B96B4F', '#797E75'],
  wood: ['#5E4630', '#8E6D4B', '#6E9149', '#99B464'],
  metal: ['#D5DAD3', '#666E68', '#F2BE5C', '#DE8846'],
}

/** Pecahan serpihan, percikan api singkat, cincin kejut, dan kepulan debu saat UGV menabrak rintangan. */
export class ImpactBurst {
  private shards: InstancedMesh
  private sparks: InstancedMesh
  private puffs: InstancedMesh
  private rings: InstancedMesh
  private shardData = Array.from({ length: IMPACT_SHARDS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, ageMs: Infinity, lifeMs: 1, sx: 1, sy: 1, sz: 1 }))
  private sparkData = Array.from({ length: IMPACT_SPARKS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ageMs: Infinity, lifeMs: 1 }))
  private puffData = Array.from({ length: IMPACT_PUFFS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ageMs: Infinity, lifeMs: 1, size: 0.6 }))
  private ringData = Array.from({ length: IMPACT_RINGS }, () => ({ x: 0, z: 0, ageMs: Infinity, lifeMs: 1, from: 0.6, to: 3.4 }))
  private nextShard = 0
  private nextSpark = 0
  private nextPuff = 0
  private nextRing = 0
  private shardsActive = false
  private sparksActive = false
  private puffsActive = false
  private ringsActive = false
  private rand = new FxRand()

  constructor(scene: Scene) {
    this.shards = new InstancedMesh(
      new BoxGeometry(0.42, 0.28, 0.36),
      new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.72, metalness: 0.1 }),
      IMPACT_SHARDS,
    )
    this.shards.frustumCulled = false
    this.shards.castShadow = true
    for (let i = 0; i < IMPACT_SHARDS; i++) this.shards.setColorAt(i, TMP_COLOR.set('#CFC5AE'))

    this.sparks = new InstancedMesh(
      new BoxGeometry(0.14, 0.14, 0.95),
      new MeshBasicMaterial({ color: '#FFF4B2', transparent: true, opacity: 0.98, depthWrite: false }),
      IMPACT_SPARKS,
    )
    this.sparks.frustumCulled = false
    this.sparks.renderOrder = 3

    this.puffs = new InstancedMesh(
      new SphereGeometry(0.74, 7, 5),
      new MeshBasicMaterial({ color: '#F3ECDC', transparent: true, opacity: 0.56, depthWrite: false }),
      IMPACT_PUFFS,
    )
    this.puffs.frustumCulled = false
    this.puffs.renderOrder = 2

    this.rings = new InstancedMesh(
      new RingGeometry(0.72, 1, 28).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: '#F5EFE0', transparent: true, opacity: 0.62, depthWrite: false }),
      IMPACT_RINGS,
    )
    this.rings.frustumCulled = false
    this.rings.renderOrder = 2

    scene.add(this.shards, this.sparks, this.puffs, this.rings)
    this.clear()
  }

  clear(): void {
    for (const s of this.shardData) s.ageMs = Infinity
    for (const s of this.sparkData) s.ageMs = Infinity
    for (const p of this.puffData) p.ageMs = Infinity
    for (const r of this.ringData) r.ageMs = Infinity
    this.shardsActive = this.sparksActive = this.puffsActive = this.ringsActive = false
    this.shards.visible = this.sparks.visible = this.puffs.visible = this.rings.visible = false
    for (let i = 0; i < IMPACT_SHARDS; i++) this.shards.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    for (let i = 0; i < IMPACT_SPARKS; i++) this.sparks.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    for (let i = 0; i < IMPACT_PUFFS; i++) this.puffs.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    for (let i = 0; i < IMPACT_RINGS; i++) this.rings.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    this.shards.instanceMatrix.needsUpdate = this.sparks.instanceMatrix.needsUpdate = this.puffs.instanceMatrix.needsUpdate = this.rings.instanceMatrix.needsUpdate = true
  }

  /** Melepaskan serpihan dan debu ke arah pantulan normal (nx, nz) sesuai kerasnya benturan. */
  fire(x: number, z: number, nx: number, nz: number, severity: number, kind: ImpactMaterial): void {
    const power = Math.max(0.28, Math.min(1, severity))
    const palette = IMPACT_PALETTE[kind]
    const tx = -nz
    const tz = nx
    const count = Math.round(7 + power * 11)
    const leafLike = kind === 'wood'
    for (let i = 0; i < count; i++) {
      const spread = this.rand.range(-1.25, 1.25)
      const out = (3.2 + power * 6.5) * this.rand.range(0.6, 1.25)
      const idx = this.nextShard
      this.shardData[idx] = {
        x: x + tx * this.rand.range(-0.8, 0.8),
        y: this.rand.range(0.6, 1.35),
        z: z + tz * this.rand.range(-0.8, 0.8),
        vx: nx * out + tx * spread * (3.0 + power * 3.8),
        vy: (3.4 + power * 5.2) * this.rand.range(0.7, 1.2),
        vz: nz * out + tz * spread * (3.0 + power * 3.8),
        rx: this.rand.range(0, 6.28),
        ry: this.rand.range(0, 6.28),
        rz: this.rand.range(0, 6.28),
        vrx: this.rand.range(-9, 9),
        vry: this.rand.range(-9, 9),
        ageMs: 0,
        lifeMs: this.rand.range(680, 1080),
        sx: this.rand.range(0.85, 1.5) * (0.85 + power * 0.45),
        sy: leafLike && i % 2 === 0 ? 0.36 : this.rand.range(0.75, 1.35) * (0.85 + power * 0.4),
        sz: this.rand.range(0.85, 1.45) * (0.85 + power * 0.45),
      }
      this.shards.setColorAt(idx, TMP_COLOR.set(palette[i % palette.length]!))
      this.nextShard = (this.nextShard + 1) % IMPACT_SHARDS
    }
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true
    this.shardsActive = this.shards.visible = true

    // Percikan api pendek saat benturan pada beton atau logam.
    if (kind !== 'wood' && power > 0.25) {
      const sparkCount = Math.round(5 + power * 8)
      for (let i = 0; i < sparkCount; i++) {
        const spread = this.rand.range(-1.35, 1.35)
        const out = (6.4 + power * 8.2) * this.rand.range(0.65, 1.25)
        this.sparkData[this.nextSpark] = {
          x: x + tx * this.rand.range(-0.45, 0.45),
          y: this.rand.range(0.7, 1.25),
          z: z + tz * this.rand.range(-0.45, 0.45),
          vx: nx * out + tx * spread * 5.6,
          vy: (3.2 + power * 4.5) * this.rand.range(0.6, 1.2),
          vz: nz * out + tz * spread * 5.6,
          ageMs: 0,
          lifeMs: this.rand.range(280, 460),
        }
        this.nextSpark = (this.nextSpark + 1) % IMPACT_SPARKS
      }
      this.sparksActive = this.sparks.visible = true
    }

    const puffCount = Math.round(5 + power * 5)
    for (let i = 0; i < puffCount; i++) {
      const spread = this.rand.range(-1.1, 1.1)
      const out = (1.4 + power * 3.0) * this.rand.range(0.55, 1.25)
      this.puffData[this.nextPuff] = {
        x: x + tx * this.rand.range(-0.85, 0.85),
        y: 0.6 + this.rand.range(0, 0.55),
        z: z + tz * this.rand.range(-0.85, 0.85),
        vx: nx * out + tx * spread * 2.4,
        vy: 1.0 + power * 1.45,
        vz: nz * out + tz * spread * 2.4,
        ageMs: 0,
        lifeMs: this.rand.range(560, 900),
        size: (0.95 + power * 1.15) * this.rand.range(0.85, 1.25),
      }
      this.nextPuff = (this.nextPuff + 1) % IMPACT_PUFFS
    }
    this.puffsActive = this.puffs.visible = true

    this.ringData[this.nextRing] = { x, z, ageMs: 0, lifeMs: 520 + power * 240, from: 0.9, to: 3.4 + power * 2.6 }
    this.nextRing = (this.nextRing + 1) % IMPACT_RINGS
    this.ringsActive = this.rings.visible = true
  }

  /** Semburan kerikil dan debu dari ban saat UGV menghantam lubang retakan gempa bumi. */
  bump(x: number, z: number, heading: number, intensity: number): void {
    const power = Math.max(0.3, Math.min(1, intensity))
    const [fx, fz] = [Math.sin(heading), -Math.cos(heading)]
    const [rx, rz] = [-fz, fx]
    const palette = ['#6A5A42', '#8D7A56', '#463C2E', '#B49E76']
    const count = Math.round(5 + power * 5)
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1
      const idx = this.nextShard
      this.shardData[idx] = {
        x: x + rx * side * this.rand.range(0.55, 1.15),
        y: 0.24,
        z: z + rz * side * this.rand.range(0.55, 1.15),
        vx: -fx * (1.5 + power * 2.8) + rx * side * this.rand.range(1.0, 2.8),
        vy: (2.2 + power * 3.1) * this.rand.range(0.7, 1.25),
        vz: -fz * (1.5 + power * 2.8) + rz * side * this.rand.range(1.0, 2.8),
        rx: this.rand.range(0, 6.28),
        ry: this.rand.range(0, 6.28),
        rz: this.rand.range(0, 6.28),
        vrx: this.rand.range(-10, 10),
        vry: this.rand.range(-10, 10),
        ageMs: 0,
        lifeMs: this.rand.range(380, 640),
        sx: this.rand.range(0.45, 0.85),
        sy: this.rand.range(0.38, 0.72),
        sz: this.rand.range(0.45, 0.82),
      }
      this.shards.setColorAt(idx, TMP_COLOR.set(palette[i % palette.length]!))
      this.nextShard = (this.nextShard + 1) % IMPACT_SHARDS
    }
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true
    this.shardsActive = this.shards.visible = true
    for (let i = 0; i < 3; i++) {
      const side = i === 0 ? -1 : i === 1 ? 1 : 0
      this.puffData[this.nextPuff] = {
        x: x + rx * side * 0.9,
        y: 0.3,
        z: z + rz * side * 0.9,
        vx: -fx * 0.8 + rx * side * 1.1,
        vy: 0.7 + power * 0.8,
        vz: -fz * 0.8 + rz * side * 1.1,
        ageMs: 0,
        lifeMs: this.rand.range(420, 640),
        size: 0.62 + power * 0.48,
      }
      this.nextPuff = (this.nextPuff + 1) % IMPACT_PUFFS
    }
    this.puffsActive = this.puffs.visible = true
  }

  /** Gesekan ringan saat bodi UGV menyerempet dinding beton atau pagar. */
  scrape(x: number, z: number, vx: number, vz: number, kind: ImpactMaterial): void {
    this.puffData[this.nextPuff] = {
      x, y: 0.45, z,
      vx: -vx * 0.2 + this.rand.range(-0.6, 0.6),
      vy: 0.65,
      vz: -vz * 0.2 + this.rand.range(-0.6, 0.6),
      ageMs: 0,
      lifeMs: 360,
      size: 0.55,
    }
    this.nextPuff = (this.nextPuff + 1) % IMPACT_PUFFS
    this.puffsActive = this.puffs.visible = true
    if (kind !== 'wood') {
      this.sparkData[this.nextSpark] = {
        x, y: 0.62, z,
        vx: -vx * 0.45 + this.rand.range(-1.8, 1.8),
        vy: this.rand.range(1.2, 2.6),
        vz: -vz * 0.45 + this.rand.range(-1.8, 1.8),
        ageMs: 0,
        lifeMs: 180,
      }
      this.nextSpark = (this.nextSpark + 1) % IMPACT_SPARKS
      this.sparksActive = this.sparks.visible = true
    }
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000
    if (this.shardsActive) {
      let alive = 0
      for (let i = 0; i < IMPACT_SHARDS; i++) {
        const s = this.shardData[i]!
        s.ageMs += dtMs
        const k = s.ageMs / s.lifeMs
        if (k < 1) {
          s.x += s.vx * dt
          s.y += s.vy * dt
          s.z += s.vz * dt
          s.vy -= 17.5 * dt
          if (s.y < 0.08) {
            s.y = 0.08
            s.vy = Math.abs(s.vy) * 0.34
            s.vx *= 0.62
            s.vz *= 0.62
          }
          s.rx += s.vrx * dt
          s.ry += s.vry * dt
          const shrink = k > 0.68 ? 1 - (k - 0.68) / 0.32 : 1
          TMP_QUAT.setFromEuler(TMP_EULER.set(s.rx, s.ry, s.rz))
          TMP_MAT.compose(TMP_POS.set(s.x, groundY(s.x, s.z) + s.y, s.z), TMP_QUAT, TMP_SCALE.set(s.sx * shrink, s.sy * shrink, s.sz * shrink))
          alive++
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.shards.setMatrixAt(i, TMP_MAT)
      }
      this.shards.instanceMatrix.needsUpdate = true
      this.shardsActive = this.shards.visible = alive > 0
    }

    if (this.sparksActive) {
      let alive = 0
      for (let i = 0; i < IMPACT_SPARKS; i++) {
        const p = this.sparkData[i]!
        p.ageMs += dtMs
        const k = p.ageMs / p.lifeMs
        if (k < 1) {
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.z += p.vz * dt
          p.vy -= 14 * dt
          const spd = Math.hypot(p.vx, p.vz)
          TMP_QUAT.setFromEuler(TMP_EULER.set(0, Math.atan2(p.vx, p.vz), 0))
          const len = Math.max(0.4, Math.min(1.8, spd * 0.14)) * (1 - k * 0.65)
          TMP_MAT.compose(TMP_POS.set(p.x, groundY(p.x, p.z) + Math.max(0.08, p.y), p.z), TMP_QUAT, TMP_SCALE.set(1 - k * 0.6, 1 - k * 0.6, len))
          alive++
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.sparks.setMatrixAt(i, TMP_MAT)
      }
      this.sparks.instanceMatrix.needsUpdate = true
      this.sparksActive = this.sparks.visible = alive > 0
    }

    if (this.puffsActive) {
      let alive = 0
      for (let i = 0; i < IMPACT_PUFFS; i++) {
        const p = this.puffData[i]!
        p.ageMs += dtMs
        const k = p.ageMs / p.lifeMs
        if (k < 1) {
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.z += p.vz * dt
          p.vx *= Math.exp(-dt * 3.5)
          p.vz *= Math.exp(-dt * 3.5)
          const s = p.size * (0.45 + k * 1.45) * Math.min(1, (1 - k) * 2.4)
          TMP_MAT.compose(TMP_POS.set(p.x, groundY(p.x, p.z) + p.y, p.z), STILL_QUAT, TMP_SCALE.set(s, s * 0.78, s))
          alive++
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.puffs.setMatrixAt(i, TMP_MAT)
      }
      this.puffs.instanceMatrix.needsUpdate = true
      this.puffsActive = this.puffs.visible = alive > 0
    }

    if (this.ringsActive) {
      let alive = 0
      for (let i = 0; i < IMPACT_RINGS; i++) {
        const r = this.ringData[i]!
        r.ageMs += dtMs
        const k = r.ageMs / r.lifeMs
        if (k < 1) {
          alive++
          const ease = 1 - (1 - k) * (1 - k)
          const rad = r.from + (r.to - r.from) * ease
          if (1 - k > 0.1) TMP_MAT.compose(TMP_POS.set(r.x, groundY(r.x, r.z) + 0.14, r.z), STILL_QUAT, TMP_SCALE.set(rad, 1, rad))
          else TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.rings.setMatrixAt(i, TMP_MAT)
      }
      this.rings.instanceMatrix.needsUpdate = true
      this.ringsActive = this.rings.visible = alive > 0
    }
  }
}

export const DOWNWASH_MAX_AGL = 20
const WASH_WISPS = 14
const WASH_FLECKS = 8

export interface DownwashSource { x: number, z: number, surfaceY: number, agl: number, overWater: boolean, overPaddy?: boolean }

function createDownwashVortexMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uOverWater: { value: 0 },
      uOverPaddy: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uOverWater;
      uniform float uOverPaddy;
      varying vec2 vUv;

      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x),
          mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 0.99 || uIntensity <= 0.005) discard;

        float ang = atan(p.y, p.x);
        // Pusaran angin melingkar yang menyebar keluar dari bawah 4 baling-baling.
        float swirl = ang - r * 3.6 - uTime * 3.8;
        vec2 swirlDir = vec2(cos(swirl), sin(swirl));
        float flow = r * 4.4 - uTime * 2.6;
        float n1 = vNoise(swirlDir * (2.6 + r * 2.8) + vec2(flow, -flow * 0.45));
        float n2 = vNoise(vec2(cos(ang + r * 2.1 - uTime * 2.2), sin(ang + r * 2.1 - uTime * 2.2)) * 3.8 + vec2(flow * 1.45, uTime * 0.9));

        // Pita arus udara radial & riak konsentris terputus (anti-lingkaran polos).
        float spiralArms = 0.5 + 0.5 * sin(swirl * 4.0 + n1 * 3.6);
        float gusts = smoothstep(0.32, 0.84, n1 * 0.55 + n2 * 0.45) * (0.45 + 0.55 * spiralArms);
        float waveRings = 0.5 + 0.5 * sin(r * 22.0 - uTime * 9.5 + n1 * 2.8);
        float waterRipples = smoothstep(0.35, 0.88, waveRings * (0.55 + 0.45 * n2));

        // Selubung radial halus: lekukan tengah + cincin pusaran utama + pudar mulus di tepi luar.
        float outerFade = smoothstep(0.98, 0.36, r);
        float innerWash = smoothstep(0.06, 0.28, r);
        float band = innerWash * outerFade;
        float eyeDepression = (1.0 - smoothstep(0.0, 0.36, r)) * uOverWater;

        // Palet kontras-nilai tinggi sesuai permukaan di bawah multirotor: tanah kering, sawah, atau air.
        float dustCore = (1.0 - smoothstep(0.08, 0.56, r)) * (1.0 - uOverWater);
        vec3 landTrough = vec3(0.42, 0.35, 0.24);
        vec3 landMid = vec3(0.76, 0.69, 0.54);
        vec3 landCrest = vec3(0.98, 0.95, 0.87);
        vec3 landCol = mix(landTrough, landMid, smoothstep(0.18, 0.62, gusts));
        landCol = mix(landCol, landCrest, smoothstep(0.58, 0.92, gusts * spiralArms));
        vec3 paddyCol = mix(vec3(0.32, 0.43, 0.29), vec3(0.84, 0.91, 0.77), smoothstep(0.2, 0.85, gusts));
        vec3 waterFoam = mix(vec3(0.46, 0.74, 0.81), vec3(0.97, 1.0, 1.0), clamp(waterRipples * 0.82 + gusts * 0.45, 0.0, 1.0));
        vec3 waterCol = mix(waterFoam, vec3(0.15, 0.34, 0.42), eyeDepression * 0.72);

        vec3 baseLand = mix(landCol, paddyCol, uOverPaddy);
        vec3 col = mix(baseLand, waterCol, uOverWater);

        float landPattern = clamp(gusts * 0.95 + spiralArms * 0.36 + dustCore * 0.34, 0.0, 1.0);
        float waterPattern = clamp(waterRipples * 0.78 + gusts * 0.62, 0.0, 1.0);
        float pattern = mix(landPattern, waterPattern, uOverWater);
        float alpha = (band * pattern * mix(0.68, 0.82, uOverWater) + eyeDepression * 0.32 + dustCore * 0.14) * uIntensity;
        if (alpha <= 0.004) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
      }
    `,
  })
}

/**
 * Hembusan angin baling-baling (downwash) realistis ketika multirotor terbang rendah (< 20 m AGL):
 * cakram pusaran shader + garis aliran udara melingkar + percikan kabut/serpihan permukaan.
 * Otomatis lenyap saat UAV terbang tinggi agar pandangan tetap bersih.
 */
export class RotorDownwash {
  private vortex: Mesh<PlaneGeometry, ShaderMaterial>
  private wisps: InstancedMesh
  private flecks: InstancedMesh
  private wispData = Array.from({ length: WASH_WISPS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, swirl: 0, ageMs: Infinity, lifeMs: 1, len: 1, width: 0.4 }))
  private fleckData = Array.from({ length: WASH_FLECKS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, ageMs: Infinity, lifeMs: 1, size: 0.3 }))
  private nextWisp = 0
  private nextFleck = 0
  private wispDueMs = 0
  private fleckDueMs = 0
  private wispsActive = false
  private flecksActive = false
  private timeS = 0
  private currentIntensity = 0
  private rand = new FxRand()

  constructor(scene: Scene) {
    this.vortex = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), createDownwashVortexMaterial())
    this.vortex.frustumCulled = false
    this.vortex.renderOrder = 2
    this.vortex.visible = false

    this.wisps = new InstancedMesh(
      new PlaneGeometry(1.15, 2.55).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: '#FFFFFF',
        map: getSoftStreakTexture(),
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        side: DoubleSide,
      }),
      WASH_WISPS,
    )
    this.wisps.frustumCulled = false
    this.wisps.renderOrder = 3
    for (let i = 0; i < WASH_WISPS; i++) this.wisps.setColorAt(i, TMP_COLOR.set('#EDE1C6'))

    this.flecks = new InstancedMesh(
      new IcosahedronGeometry(0.28, 0),
      new MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.86, depthWrite: false }),
      WASH_FLECKS,
    )
    this.flecks.frustumCulled = false
    this.flecks.renderOrder = 3
    for (let i = 0; i < WASH_FLECKS; i++) this.flecks.setColorAt(i, TMP_COLOR.set('#EDF8FA'))

    scene.add(this.vortex, this.wisps, this.flecks)
    this.clear()
  }

  clear(): void {
    this.currentIntensity = 0
    this.vortex.visible = false
    this.vortex.material.uniforms.uIntensity!.value = 0
    for (const w of this.wispData) w.ageMs = Infinity
    for (const f of this.fleckData) f.ageMs = Infinity
    this.wispDueMs = this.fleckDueMs = 0
    this.wispsActive = this.flecksActive = false
    this.wisps.visible = this.flecks.visible = false
    for (let i = 0; i < WASH_WISPS; i++) this.wisps.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    for (let i = 0; i < WASH_FLECKS; i++) this.flecks.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    this.wisps.instanceMatrix.needsUpdate = this.flecks.instanceMatrix.needsUpdate = true
  }

  update(source: DownwashSource | null, dtMs: number): void {
    const dt = dtMs / 1000
    this.timeS += dt
    this.wispDueMs -= dtMs
    this.fleckDueMs -= dtMs

    let targetIntensity = 0
    if (source && source.agl >= 0 && source.agl < DOWNWASH_MAX_AGL) {
      const linear = 1 - source.agl / DOWNWASH_MAX_AGL
      targetIntensity = linear * (0.42 + 0.58 * linear)
      const radius = (source.overWater ? 19.5 : 17.8) * (0.72 + 0.36 * linear)
      this.vortex.position.set(source.x, source.surfaceY + 0.135, source.z)
      this.vortex.scale.set(radius, 1, radius)
      this.vortex.material.uniforms.uOverWater!.value = source.overWater ? 1 : 0
      this.vortex.material.uniforms.uOverPaddy!.value = !source.overWater && source.overPaddy ? 1 : 0

      let wispDirty = false
      if (this.wispDueMs <= 0 && targetIntensity > 0.06) {
        this.wispDueMs = (source.overWater ? 58 : 66) / Math.max(0.32, targetIntensity)
        const angle = this.rand.range(0, Math.PI * 2)
        const [ca, sa] = [Math.cos(angle), Math.sin(angle)]
        const [tx, tz] = [-sa, ca]
        const startR = this.rand.range(1.6, 2.8)
        const out = (5.6 + targetIntensity * 5.8) * this.rand.range(0.8, 1.2)
        const swirl = (2.6 + targetIntensity * 2.8) * this.rand.range(0.75, 1.25)
        const idx = this.nextWisp
        this.wispData[idx] = {
          x: source.x + ca * startR,
          y: source.surfaceY + 0.28,
          z: source.z + sa * startR,
          vx: ca * out + tx * swirl,
          vy: (source.overWater ? 0.85 : 0.62) * targetIntensity,
          vz: sa * out + tz * swirl,
          swirl: 1.4,
          ageMs: 0,
          lifeMs: this.rand.range(480, 720),
          len: (1.05 + targetIntensity * 0.95) * this.rand.range(0.85, 1.25),
          width: (0.9 + targetIntensity * 0.72) * this.rand.range(0.85, 1.2),
        }
        const col = source.overWater ? '#F2FBFC' : source.overPaddy ? '#D2E2C2' : (idx % 2 ? '#F6F0E1' : '#B8A076')
        this.wisps.setColorAt(idx, TMP_COLOR.set(col))
        this.nextWisp = (this.nextWisp + 1) % WASH_WISPS
        wispDirty = true
        this.wispsActive = this.wisps.visible = true
      }

      let fleckDirty = false
      if (this.fleckDueMs <= 0 && targetIntensity > 0.08) {
        this.fleckDueMs = (source.overWater ? 64 : 86) / Math.max(0.32, targetIntensity)
        const angle = this.rand.range(0, Math.PI * 2)
        const [ca, sa] = [Math.cos(angle), Math.sin(angle)]
        const [tx, tz] = [-sa, ca]
        const startR = this.rand.range(1.8, 3.8)
        const out = (5.0 + targetIntensity * 5.6) * this.rand.range(0.75, 1.25)
        const idx = this.nextFleck
        this.fleckData[idx] = {
          x: source.x + ca * startR,
          y: source.surfaceY + 0.34,
          z: source.z + sa * startR,
          vx: ca * out + tx * 2.4,
          vy: (source.overWater ? 2.85 : 1.95) * (0.68 + targetIntensity * 0.6),
          vz: sa * out + tz * 2.4,
          rx: this.rand.range(0, 6.28),
          ry: this.rand.range(0, 6.28),
          ageMs: 0,
          lifeMs: this.rand.range(420, 680),
          size: (source.overWater ? 1.15 : 0.96) * (0.78 + targetIntensity * 0.55),
        }
        const col = source.overWater ? '#F4FCFD' : source.overPaddy ? '#8DB154' : (idx % 2 ? '#7C694A' : '#E7D8B6')
        this.flecks.setColorAt(idx, TMP_COLOR.set(col))
        this.nextFleck = (this.nextFleck + 1) % WASH_FLECKS
        fleckDirty = true
        this.flecksActive = this.flecks.visible = true
      }
      if (wispDirty && this.wisps.instanceColor) this.wisps.instanceColor.needsUpdate = true
      if (fleckDirty && this.flecks.instanceColor) this.flecks.instanceColor.needsUpdate = true
    }

    if (targetIntensity === 0 && this.currentIntensity <= 0.012 && !this.wispsActive && !this.flecksActive) {
      this.currentIntensity = 0
      this.vortex.visible = this.wisps.visible = this.flecks.visible = false
      return
    }

    // Pemudaran halus pada cakram pusaran agar tidak muncul/hilang mendadak saat naik-turun ketinggian.
    const smooth = 1 - Math.exp(-Math.max(1, dtMs) / 140)
    this.currentIntensity += (targetIntensity - this.currentIntensity) * smooth
    this.vortex.material.uniforms.uTime!.value = this.timeS
    this.vortex.material.uniforms.uIntensity!.value = this.currentIntensity
    this.vortex.visible = this.currentIntensity > 0.012

    if (this.wispsActive) {
      let alive = 0
      for (let i = 0; i < WASH_WISPS; i++) {
        const w = this.wispData[i]!
        w.ageMs += dtMs
        const k = w.ageMs / w.lifeMs
        if (k < 1) {
          w.x += w.vx * dt
          // Di tepi luar pusaran angin sedikit melengkung naik seperti torus ground-effect.
          w.y += (w.vy + k * 0.95) * dt
          w.z += w.vz * dt
          const damp = Math.exp(-dt * 2.2)
          w.vx *= damp
          w.vz *= damp
          const env = Math.sin(k * Math.PI)
          const sLen = w.len * (0.55 + k * 1.15) * env
          const sWid = w.width * (0.5 + k * 0.85) * env
          TMP_QUAT.setFromEuler(TMP_EULER.set(0, Math.atan2(w.vx, w.vz), 0))
          TMP_MAT.compose(TMP_POS.set(w.x, w.y, w.z), TMP_QUAT, TMP_SCALE.set(sWid, Math.max(0.05, sWid * 0.45), sLen))
          alive++
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.wisps.setMatrixAt(i, TMP_MAT)
      }
      this.wisps.instanceMatrix.needsUpdate = true
      this.wispsActive = this.wisps.visible = alive > 0
    }

    if (this.flecksActive) {
      let alive = 0
      for (let i = 0; i < WASH_FLECKS; i++) {
        const f = this.fleckData[i]!
        f.ageMs += dtMs
        const k = f.ageMs / f.lifeMs
        if (k < 1) {
          f.x += f.vx * dt
          f.y += f.vy * dt
          f.z += f.vz * dt
          f.vy -= 7.2 * dt
          f.rx += 6.5 * dt
          f.ry += 5.2 * dt
          const s = f.y > 0.05 ? f.size * (1 - k * 0.65) : 0
          TMP_QUAT.setFromEuler(TMP_EULER.set(f.rx, f.ry, 0))
          TMP_MAT.compose(TMP_POS.set(f.x, Math.max(0.08, f.y), f.z), TMP_QUAT, TMP_SCALE.set(s, s * 0.72, s * 1.25))
          alive++
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.flecks.setMatrixAt(i, TMP_MAT)
      }
      this.flecks.instanceMatrix.needsUpdate = true
      this.flecksActive = this.flecks.visible = alive > 0
    }
  }
}

const PADDY_CLODS = 44
const PADDY_BLADES = 40
const PADDY_MIST = 24
const PADDY_RUTS = 160

export interface PaddySpraySource { x: number, z: number, heading: number, speed: number, boosting: boolean }

/** Cipratan lumpur, potongan batang padi, kabut air sawah, dan jejak lumpur ban saat UGV melintasi sawah. */
export class PaddySpray {
  private clods: InstancedMesh
  private blades: InstancedMesh
  private mist: InstancedMesh
  private ruts: InstancedMesh
  private clodData = Array.from({ length: PADDY_CLODS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, ageMs: Infinity, lifeMs: 1, size: 0 }))
  private bladeData = Array.from({ length: PADDY_BLADES }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, ageMs: Infinity, lifeMs: 1, size: 0 }))
  private mistData = Array.from({ length: PADDY_MIST }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ageMs: Infinity, lifeMs: 1, size: 0 }))
  private nextClod = 0
  private nextBlade = 0
  private nextMist = 0
  private nextRut = 0
  private lastRut: { x: number, z: number } | null = null
  private clodsActive = false
  private bladesActive = false
  private mistActive = false
  private dueMs = 0
  private rand = new FxRand()

  constructor(scene: Scene) {
    this.clods = new InstancedMesh(
      new BoxGeometry(0.24, 0.17, 0.28),
      new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.74, metalness: 0.04 }),
      PADDY_CLODS,
    )
    this.clods.frustumCulled = false
    this.clods.castShadow = true
    for (let i = 0; i < PADDY_CLODS; i++) this.clods.setColorAt(i, TMP_COLOR.set(i % 2 ? '#59462E' : '#3E301F'))

    this.blades = new InstancedMesh(
      new BoxGeometry(0.16, 0.07, 0.86),
      new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.66, metalness: 0.0 }),
      PADDY_BLADES,
    )
    this.blades.frustumCulled = false
    for (let i = 0; i < PADDY_BLADES; i++) {
      this.blades.setColorAt(i, TMP_COLOR.set(i % 3 === 0 ? '#D4E674' : i % 2 ? '#598A32' : '#A9CA56'))
    }

    this.mist = new InstancedMesh(
      new IcosahedronGeometry(0.64, 0),
      new MeshBasicMaterial({ color: '#8EA597', transparent: true, opacity: 0.68, depthWrite: false }),
      PADDY_MIST,
    )
    this.mist.frustumCulled = false
    this.mist.renderOrder = 2

    this.ruts = new InstancedMesh(
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: '#3C2F1F', transparent: true, opacity: 0.56, depthWrite: false }),
      PADDY_RUTS,
    )
    this.ruts.frustumCulled = false
    this.ruts.renderOrder = 2

    scene.add(this.clods, this.blades, this.mist, this.ruts)
    this.clear()
  }

  clear(): void {
    for (const c of this.clodData) c.ageMs = Infinity
    for (const b of this.bladeData) b.ageMs = Infinity
    for (const m of this.mistData) m.ageMs = Infinity
    this.dueMs = 0
    this.lastRut = null
    this.nextRut = 0
    this.clodsActive = this.bladesActive = this.mistActive = false
    this.clods.visible = this.blades.visible = this.mist.visible = this.ruts.visible = false
    for (let i = 0; i < PADDY_CLODS; i++) this.clods.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    for (let i = 0; i < PADDY_BLADES; i++) this.blades.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    for (let i = 0; i < PADDY_MIST; i++) this.mist.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    for (let i = 0; i < PADDY_RUTS; i++) this.ruts.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE))
    this.clods.instanceMatrix.needsUpdate = this.blades.instanceMatrix.needsUpdate = this.mist.instanceMatrix.needsUpdate = this.ruts.instanceMatrix.needsUpdate = true
  }

  update(source: PaddySpraySource | null, dtMs: number): void {
    const dt = dtMs / 1000
    this.dueMs -= dtMs

    if (!source || source.speed <= 0.85) {
      this.lastRut = null
    } else {
      // Jejak alur ban berlumpur di atas permukaan sawah yang terlindas.
      if (this.lastRut) {
        const [dx, dz] = [source.x - this.lastRut.x, source.z - this.lastRut.z]
        const len = Math.hypot(dx, dz)
        if (len >= 0.45 && len < 4.5) {
          TMP_QUAT.setFromAxisAngle(TMP_POS.set(0, 1, 0), Math.atan2(-dx, -dz))
          const [cx, cz] = [Math.cos(source.heading), Math.sin(source.heading)]
          for (const side of [-0.95, 0.95]) {
            TMP_MAT.compose(
              TMP_POS.set(source.x - dx / 2 + cx * side, 0.405, source.z - dz / 2 + cz * side),
              TMP_QUAT,
              TMP_SCALE.set(0.56, 1, len * 1.15),
            )
            this.ruts.setMatrixAt(this.nextRut, TMP_MAT)
            this.nextRut = (this.nextRut + 1) % PADDY_RUTS
          }
          this.ruts.instanceMatrix.needsUpdate = true
          this.ruts.visible = true
          this.lastRut = { x: source.x, z: source.z }
        } else if (len >= 4.5) {
          this.lastRut = { x: source.x, z: source.z }
        }
      } else {
        this.lastRut = { x: source.x, z: source.z }
      }
    }

    if (source && source.speed > 0.85 && this.dueMs <= 0) {
      const { x, z, heading, speed, boosting } = source
      const power = Math.min(1.4, speed / 7.5) * (boosting ? 1.25 : 1)
      this.dueMs = Math.max(30, 105 / Math.max(0.5, power))
      const [fx, fz] = [Math.sin(heading), -Math.cos(heading)]
      const [rx, rz] = [-fz, fx]

      for (const side of [-1, 1]) {
        const rearX = x - fx * 1.05 + rx * side * 1.05
        const rearZ = z - fz * 1.05 + rz * side * 1.05
        const out = (1.3 + power * 2.2) * this.rand.range(0.65, 1.35)
        const back = -(1.8 + power * 3.1) * this.rand.range(0.7, 1.2)
        // Gumpalan lumpur gelap dari tapak ban.
        this.clodData[this.nextClod] = {
          x: rearX, y: 0.28, z: rearZ,
          vx: fx * back + rx * side * out,
          vy: (2.6 + power * 3.2) * this.rand.range(0.75, 1.25),
          vz: fz * back + rz * side * out,
          rx: this.rand.range(0, 6.28), ry: this.rand.range(0, 6.28),
          ageMs: 0, lifeMs: this.rand.range(380, 640),
          size: this.rand.range(0.75, 1.35) * (0.85 + power * 0.25),
        }
        this.nextClod = (this.nextClod + 1) % PADDY_CLODS

        // Potongan daun/batang padi hijau yang terlempar dari roda.
        this.bladeData[this.nextBlade] = {
          x: rearX + fx * this.rand.range(0, 1.3),
          y: 0.34,
          z: rearZ + fz * this.rand.range(0, 1.3),
          vx: fx * back * 0.8 + rx * side * (out * 1.15),
          vy: (2.9 + power * 3.0) * this.rand.range(0.7, 1.25),
          vz: fz * back * 0.8 + rz * side * (out * 1.15),
          rx: this.rand.range(0, 6.28), ry: this.rand.range(0, 6.28), rz: this.rand.range(0, 6.28),
          vrx: this.rand.range(-11, 11),
          ageMs: 0, lifeMs: this.rand.range(480, 780),
          size: this.rand.range(0.85, 1.45),
        }
        this.nextBlade = (this.nextBlade + 1) % PADDY_BLADES
      }

      // Kabut cipratan air sawah keruh dari kedua roda belakang.
      for (const side of [-1, 1]) {
        this.mistData[this.nextMist] = {
          x: x - fx * 1.1 + rx * side * 1.0,
          y: 0.36,
          z: z - fz * 1.1 + rz * side * 1.0,
          vx: -fx * (1.2 + power * 1.4) + rx * side * (1.5 + power * 0.9),
          vy: 1.2 + power * 1.05,
          vz: -fz * (1.2 + power * 1.4) + rz * side * (1.5 + power * 0.9),
          ageMs: 0,
          lifeMs: this.rand.range(460, 720),
          size: 0.92 + power * 0.72,
        }
        this.nextMist = (this.nextMist + 1) % PADDY_MIST
      }
      this.clodsActive = this.bladesActive = this.mistActive = true
      this.clods.visible = this.blades.visible = this.mist.visible = true
    }

    if (this.clodsActive) {
      let alive = 0
      for (let i = 0; i < PADDY_CLODS; i++) {
        const c = this.clodData[i]!
        c.ageMs += dtMs
        const k = c.ageMs / c.lifeMs
        if (k < 1) {
          c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt
          c.vy -= 15.5 * dt
          c.rx += 7 * dt; c.ry += 6 * dt
          const s = c.y > 0.04 ? c.size * (1 - k * 0.55) : 0
          TMP_QUAT.setFromEuler(TMP_EULER.set(c.rx, c.ry, 0))
          TMP_MAT.compose(TMP_POS.set(c.x, Math.max(0.06, c.y), c.z), TMP_QUAT, TMP_SCALE.set(s, s * 0.85, s))
          alive++
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.clods.setMatrixAt(i, TMP_MAT)
      }
      this.clods.instanceMatrix.needsUpdate = true
      this.clodsActive = this.clods.visible = alive > 0
    }

    if (this.bladesActive) {
      let alive = 0
      for (let i = 0; i < PADDY_BLADES; i++) {
        const b = this.bladeData[i]!
        b.ageMs += dtMs
        const k = b.ageMs / b.lifeMs
        if (k < 1) {
          b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
          b.vy -= 10.5 * dt
          b.vx *= Math.exp(-dt * 2.2)
          b.vz *= Math.exp(-dt * 2.2)
          b.rx += b.vrx * dt
          const s = b.y > 0.04 ? b.size * (1 - k * 0.45) : 0
          TMP_QUAT.setFromEuler(TMP_EULER.set(b.rx, b.ry, b.rz))
          TMP_MAT.compose(TMP_POS.set(b.x, Math.max(0.06, b.y), b.z), TMP_QUAT, TMP_SCALE.set(s, s, s))
          alive++
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.blades.setMatrixAt(i, TMP_MAT)
      }
      this.blades.instanceMatrix.needsUpdate = true
      this.bladesActive = this.blades.visible = alive > 0
    }

    if (this.mistActive) {
      let alive = 0
      for (let i = 0; i < PADDY_MIST; i++) {
        const m = this.mistData[i]!
        m.ageMs += dtMs
        const k = m.ageMs / m.lifeMs
        if (k < 1) {
          m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt
          m.vx *= Math.exp(-dt * 3)
          m.vz *= Math.exp(-dt * 3)
          const s = m.size * (0.45 + k * 1.35) * Math.min(1, (1 - k) * 2.4)
          TMP_MAT.compose(TMP_POS.set(m.x, m.y, m.z), STILL_QUAT, TMP_SCALE.set(s, s * 0.72, s))
          alive++
        } else {
          TMP_MAT.compose(TMP_POS.set(0, -10, 0), STILL_QUAT, ZERO_SCALE)
        }
        this.mist.setMatrixAt(i, TMP_MAT)
      }
      this.mist.instanceMatrix.needsUpdate = true
      this.mistActive = this.mist.visible = alive > 0
    }
  }
}

const AMBIENT_BIRDS = 7
const AMBIENT_MOTES = 24

function birdGeometry(): BufferGeometry {
  const g = new BufferGeometry()
  const pos = new Float32Array([
    // Sayap kiri dan kanan berbentuk V sederhana yang terbaca jelas dari atas.
    0, 0, -0.45, -1.1, 0.12, 0.25, 0, 0, 0.28,
    0, 0, -0.45, 0, 0, 0.28, 1.1, 0.12, 0.25,
  ])
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

/** Detail kehidupan ambient ringan di semua peta: burung melayang di ketinggian dan dedaunan tertiup angin. */
export class AmbientLife {
  private birds: InstancedMesh
  private motes: InstancedMesh
  private birdSeeds: { cx: number, cz: number, r: number, y: number, speed: number, phase: number, scale: number }[] = []
  private moteSeeds: { ox: number, oz: number, y: number, drift: number, phase: number, scale: number }[] = []
  private timeS = 0

  constructor(scene: Scene) {
    const rand = new FxRand()
    this.birds = new InstancedMesh(
      birdGeometry(),
      new MeshBasicMaterial({ color: '#F3EFE3', side: DoubleSide }),
      AMBIENT_BIRDS,
    )
    this.birds.frustumCulled = false
    for (let i = 0; i < AMBIENT_BIRDS; i++) {
      this.birdSeeds.push({
        cx: rand.range(-55, 55),
        cz: rand.range(-55, 55),
        r: rand.range(26, 68),
        y: rand.range(28, 52),
        speed: (i % 2 ? 1 : -1) * rand.range(0.11, 0.2),
        phase: rand.range(0, Math.PI * 2),
        scale: rand.range(0.7, 1.15),
      })
    }

    this.motes = new InstancedMesh(
      new BoxGeometry(0.18, 0.04, 0.28),
      new MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.65, depthWrite: false }),
      AMBIENT_MOTES,
    )
    this.motes.frustumCulled = false
    for (let i = 0; i < AMBIENT_MOTES; i++) {
      this.motes.setColorAt(i, TMP_COLOR.set(i % 3 === 0 ? '#E8DDB7' : i % 2 ? '#9FB768' : '#C9BA89'))
      this.moteSeeds.push({
        ox: rand.range(-48, 48),
        oz: rand.range(-48, 48),
        y: rand.range(1.2, 8.5),
        drift: rand.range(1.2, 2.8),
        phase: rand.range(0, Math.PI * 2),
        scale: rand.range(0.75, 1.35),
      })
    }
    scene.add(this.birds, this.motes)
  }

  /** birds false saat malam atau hujan, ketika burung berteduh. */
  update(focusX: number, focusZ: number, dtMs: number, calm: boolean, birds = true): void {
    this.motes.visible = !calm
    this.birds.visible = !calm && birds
    if (calm) return
    this.timeS += dtMs / 1000
    const tS = this.timeS

    for (let i = 0; i < AMBIENT_BIRDS; i++) {
      const b = this.birdSeeds[i]!
      const ang = b.phase + tS * b.speed
      const x = focusX + b.cx + Math.cos(ang) * b.r
      const z = focusZ + b.cz + Math.sin(ang) * b.r
      const y = b.y + Math.sin(tS * 1.4 + b.phase) * 1.4
      const yaw = Math.atan2(-Math.sin(ang) * b.speed, Math.cos(ang) * b.speed)
      const flap = 0.72 + 0.32 * Math.sin(tS * 7.2 + b.phase)
      TMP_QUAT.setFromEuler(TMP_EULER.set(0, yaw, Math.sin(tS * 0.9 + b.phase) * 0.16))
      TMP_MAT.compose(TMP_POS.set(x, y, z), TMP_QUAT, TMP_SCALE.set(b.scale, b.scale * flap, b.scale))
      this.birds.setMatrixAt(i, TMP_MAT)
    }

    const span = 96
    const wrap = (v: number, center: number) => center + ((((v - center + span / 2) % span) + span) % span) - span / 2
    for (let i = 0; i < AMBIENT_MOTES; i++) {
      const m = this.moteSeeds[i]!
      const x = wrap(m.ox + tS * m.drift * 1.35, focusX)
      const z = wrap(m.oz + tS * m.drift * 0.65 + Math.sin(tS * 1.2 + m.phase) * 2.5, focusZ)
      const y = groundY(x, z) + m.y + Math.sin(tS * 1.8 + m.phase) * 1.1
      TMP_QUAT.setFromEuler(TMP_EULER.set(tS * 1.6 + m.phase, tS * 2.1, tS * 1.1))
      TMP_MAT.compose(TMP_POS.set(x, y, z), TMP_QUAT, TMP_SCALE.setScalar(m.scale))
      this.motes.setMatrixAt(i, TMP_MAT)
    }
    this.birds.instanceMatrix.needsUpdate = this.motes.instanceMatrix.needsUpdate = true
  }
}
