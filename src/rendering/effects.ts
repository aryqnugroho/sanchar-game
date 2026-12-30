import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, RingGeometry, SphereGeometry, Vector3, type Scene } from 'three'
import type { Hop } from '../core/types'
import type { CoverageCell } from '../telemetry/log'
import { CELL_M } from '../telemetry/log'
import { tokens as t } from '../ui/theme'

const DASHES = 36
const AXIS = new Vector3(1, 0, 0)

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
    const delta = to.clone().sub(from)
    const length = delta.length()
    if (quality !== 'OFF' && length > 0.01) {
      const turn = new Quaternion().setFromUnitVectors(AXIS, delta.clone().normalize())
      const m = new Matrix4()
      const at = new Vector3()
      const size = new Vector3((length / DASHES) * (quality === 'OK' ? 1.03 : 0.42), thickness, thickness)
      for (let i = 0; i < DASHES; i++) this.dashes.setMatrixAt(i, m.compose(at.lerpVectors(from, to, (i + 0.5) / DASHES), turn, size))
      this.dashes.instanceMatrix.needsUpdate = true
    }
    this.packets = this.packets.filter((p) => {
      p.ageMs += dtMs
      const k = p.ageMs / 420
      // Paket yang hilang berhenti di tengah jalan.
      p.mesh.position.lerpVectors(this.from, this.to, p.ok ? Math.min(1, k) : Math.min(k, 0.5))
      p.mesh.scale.setScalar(thickness * 3.4 * (p.ok ? 1 : Math.max(0.01, 1.6 - k)))
      if (k < (p.ok ? 1 : 1.6)) return true
      this.scene.remove(p.mesh)
      return false
    })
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
    this.mesh.position.set(x, y, z)
    this.mesh.visible = true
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
    this.ageMs += dtMs
    const k = this.ageMs / 900
    this.ring.visible = k < 1
    this.ring.scale.setScalar(this.size * (0.15 + (1 - (1 - Math.min(1, k)) ** 3) * 0.85))
    this.ring.material.opacity = Math.max(0, 1 - k)
  }

  clear(): void { this.ageMs = Infinity }
}

const PUFFS = 72

export interface DustSource { x: number, z: number, heading: number, speed: number, dry: boolean, onRoad: boolean, sliding: number, boosting: boolean }

/** Debu di belakang roda UGV. Makin tebal di tanah, saat selip, dan saat Boost. */
export class Dust {
  private mesh: InstancedMesh
  private puffs = Array.from({ length: PUFFS }, () => ({ x: 0, z: 0, dx: 0, dz: 0, ageMs: Infinity, lifeMs: 1, size: 0 }))
  private next = 0
  private dueMs = 0

  constructor(scene: Scene) {
    this.mesh = new InstancedMesh(new SphereGeometry(0.5, 7, 5), new MeshBasicMaterial({ color: '#E2D3AF', transparent: true, opacity: 0.2, depthWrite: false }), PUFFS)
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
  }

  /** source null berarti tanpa kepulan baru, misalnya saat Reduced Motion aktif. */
  update(source: DustSource | null, dtMs: number): void {
    this.dueMs -= dtMs
    if (source && source.dry && source.speed > 2.4 && this.dueMs <= 0) {
      const { x, z, heading, speed, onRoad, sliding, boosting } = source
      const heavy = (onRoad ? 0.75 : 1.15) * (boosting ? 1.35 : 1) + Math.min(1, sliding / 5) * 0.8
      this.dueMs = 420 / speed / heavy
      const side = this.next % 2 ? 0.95 : -0.95
      const [fx, fz] = [Math.sin(heading), -Math.cos(heading)]
      const drift = 0.6 + speed * 0.07
      this.puffs[this.next] = { x: x - fx * 1.3 - fz * side, z: z - fz * 1.3 + fx * side, dx: -fx * drift, dz: -fz * drift, ageMs: 0, lifeMs: 620 + heavy * 260, size: (0.7 + speed * 0.075) * Math.min(1.7, heavy) }
      this.next = (this.next + 1) % PUFFS
    }
    const m = new Matrix4()
    const still = new Quaternion()
    this.puffs.forEach((p, i) => {
      p.ageMs += dtMs
      const k = p.ageMs / p.lifeMs
      const s = k < 1 ? p.size * (0.4 + k * 1.5) * Math.min(1, (1 - k) * 2.2) : 0
      this.mesh.setMatrixAt(i, m.compose(new Vector3(p.x + p.dx * k, 0.25 + k * 0.9, p.z + p.dz * k), still, new Vector3(s, s * 0.75, s)))
    })
    this.mesh.instanceMatrix.needsUpdate = true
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

  update(x: number, z: number, heading: number, marking: boolean): void {
    if (!marking) { this.last = null; return }
    if (this.last) {
      const [dx, dz] = [x - this.last.x, z - this.last.z]
      const length = Math.hypot(dx, dz)
      if (length < 0.35) return
      if (length < 4) {
        const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-dx, -dz))
        const [cx, cz] = [Math.cos(heading), Math.sin(heading)]
        for (const side of [-0.95, 0.95]) {
          this.mesh.setMatrixAt(this.next, new Matrix4().compose(new Vector3(x - dx / 2 + cx * side, 0.1, z - dz / 2 + cz * side), turn, new Vector3(0.34, 1, length * 1.08)))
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

export const COVERAGE_COLOR = { none: t.loss, one: '#F0EDC0', many: t.signal, sik: t.air } as const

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
      this.mesh.setMatrixAt(i, m.makeTranslation(c.x, 0.12, c.z))
      this.mesh.setColorAt(i++, color.set(c.usable === 0 ? COVERAGE_COLOR.none : vehicle === 'uav' ? COVERAGE_COLOR.sik : c.usable === 1 ? COVERAGE_COLOR.one : COVERAGE_COLOR.many))
    }
    this.mesh.count = i
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
}
