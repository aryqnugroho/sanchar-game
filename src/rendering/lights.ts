import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, Points, ShaderMaterial, SpotLight, type Object3D } from 'three'
import type { Graphics } from '../storage/save'
import { heightAt } from '../world/relief'
import type { Level, Point } from '../world/level'

const WARM = '#FFD59A'
const NODE = '#C4F542'
const TMP_COL = new Color()

/** Titik cahaya lembut berukuran meter. Satu kali gambar untuk semua titik. */
export function glowMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uPxPerM: { value: 10 }, uPower: { value: 1 } },
    vertexShader: `
      attribute vec3 tint; attribute float size;
      uniform float uPxPerM; varying vec3 vTint;
      void main() {
        vTint = tint;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size <= 0.0 ? 0.0 : clamp(size * uPxPerM, 5.0, 220.0);
      }`,
    fragmentShader: `
      uniform float uPower; varying vec3 vTint;
      void main() {
        float r = length(gl_PointCoord * 2.0 - 1.0);
        float a = pow(max(0.0, 1.0 - r), 2.2) * 0.75 + smoothstep(0.2, 0.0, r) * 0.6;
        gl_FragColor = vec4(vTint * a * uPower, a * uPower);
      }`,
  })
}

export function glowPoints(list: { x: number, y: number, z: number, color: string, size: number }[], material: ShaderMaterial): Points {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(list.flatMap((p) => [p.x, p.y, p.z])), 3))
  g.setAttribute('tint', new BufferAttribute(new Float32Array(list.flatMap((p) => TMP_COL.set(p.color).toArray())), 3))
  g.setAttribute('size', new BufferAttribute(new Float32Array(list.map((p) => p.size)), 1))
  const points = new Points(g, material)
  points.frustumCulled = false
  points.renderOrder = 4
  return points
}

/** Layar menyimpan warna dalam sRGB, jadi pudar yang tampak rata harus lebih curam pada warna linear. */
const fade = (k: number): number => (k * k * (3 - 2 * k)) ** 2.2

/** Genangan cahaya di tanah: cakram yang memudar ke tepi dan mengikuti lereng. */
export function lightPools(level: Level, at: (Point & { radius: number, color: string })[]): Mesh<BufferGeometry, MeshBasicMaterial> {
  const pos: number[] = []
  const col: number[] = []
  const sides = 18
  const rings = [0, 0.12, 0.26, 0.42, 0.6, 0.8, 1].map((r) => [r, fade(1 - r)] as const)
  for (const p of at) {
    TMP_COL.set(p.color)
    const vertex = (i: number, r: number, k: number) => {
      const x = p.x + Math.cos((i / sides) * Math.PI * 2) * r
      const z = p.z + Math.sin((i / sides) * Math.PI * 2) * r
      pos.push(x, heightAt(level, x, z) + 0.24, z)
      col.push(TMP_COL.r * k, TMP_COL.g * k, TMP_COL.b * k)
    }
    for (let r = 1; r < rings.length; r++) for (let i = 0; i < sides; i++) {
      const [[r0, k0], [r1, k1]] = [rings[r - 1]!, rings[r]!]
      vertex(i, r0 * p.radius, k0); vertex(i + 1, r1 * p.radius, k1); vertex(i, r1 * p.radius, k1)
      vertex(i, r0 * p.radius, k0); vertex(i + 1, r0 * p.radius, k0); vertex(i + 1, r1 * p.radius, k1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  const mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }))
  mesh.renderOrder = 2
  return mesh
}

export interface LampFrame {
  /** 0…1 dari atmosphere */
  power: number
  timeS: number
  calm: boolean
  pxPerM: number
  ugv: { x: number, y: number, z: number, heading: number, on: boolean }
  uav: { x: number, y: number, z: number, heading: number, surfaceY: number, span: number, on: boolean, active: boolean }
}

/**
 * Lampu kendaraan, node, dan posko. Jumlah lampu asli tetap selama satu peta agar shader tidak dikompilasi ulang.
 * Hanya sorot UGV dan UAV yang berupa lampu asli, karena setiap lampu dihitung pada seluruh layar.
 * Low hanya memakai sorot UGV.
 */
export class Lamps {
  private group = new Group()
  private head = new SpotLight('#FFE9C4', 0, 58, 0.52, 0.75, 1.1)
  private down = new SpotLight('#DCE9FF', 0, 0, 0.42, 0.8, 2)
  private pools: Mesh<BufferGeometry, MeshBasicMaterial> | null = null
  private glows: Points
  private material = glowMaterial()
  private cone: Mesh<BufferGeometry, MeshBasicMaterial>
  private rich = false

  constructor(private scene: Object3D) {
    this.glows = glowPoints(Array.from({ length: 11 }, () => ({ x: 0, y: 0, z: 0, color: '#000000', size: 0 })), this.material)
    const pos: number[] = []
    const col: number[] = []
    const corner = (row: number, side: number) => {
      const t = row / 6
      pos.push(side * (0.5 + 5.6 * t), 0, -17 * t)
      const k = fade(1 - t) * fade(1 - Math.abs(side))
      col.push(k, k * 0.9, k * 0.7)
    }
    for (let row = 0; row < 6; row++) for (let i = -4; i < 4; i++) {
      const [l, r] = [i / 4, (i + 1) / 4]
      corner(row, l); corner(row, r); corner(row + 1, r)
      corner(row, l); corner(row + 1, r); corner(row + 1, l)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
    this.cone = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }))
    this.cone.renderOrder = 3
  }

  /** needed false melepas semua lampu dari dunia, sehingga peta siang tidak menanggung biayanya. */
  load(level: Level, needed: boolean, quality: Graphics): void {
    this.scene.remove(this.group)
    this.group.clear()
    this.pools?.geometry.dispose()
    this.pools?.material.dispose()
    this.pools = null
    this.rich = quality !== 'Low'
    if (!needed) return
    this.group.add(this.head, this.head.target, this.glows, this.cone)
    if (this.rich) this.group.add(this.down, this.down.target)
    const spots = [...level.nodes.map((n) => ({ x: n.x, z: n.z })), { x: level.basecamp.x - 7, z: level.basecamp.z + 15 }]
    this.pools = lightPools(level, spots.map((p, i) => ({ x: p.x, z: p.z, radius: i < 3 ? 9 : 17, color: i < 3 ? NODE : WARM })))
    this.group.add(this.pools)
    spots.forEach((p, i) => this.set(i, p.x, heightAt(level, p.x, p.z) + (i < 3 ? 1.6 : 6.2), p.z, i < 3 ? NODE : '#FF9A6B', 0))
    this.commitGlows()
    this.scene.add(this.group)
  }

  private set(i: number, x: number, y: number, z: number, color: string, size: number): void {
    const { position, tint, size: s } = this.glows.geometry.attributes as Record<string, BufferAttribute>
    position!.setXYZ(i, x, y, z)
    TMP_COL.set(color)
    tint!.setXYZ(i, TMP_COL.r, TMP_COL.g, TMP_COL.b)
    s!.setX(i, size)
  }

  private commitGlows(): void {
    const { position, tint, size: s } = this.glows.geometry.attributes as Record<string, BufferAttribute>
    position!.needsUpdate = tint!.needsUpdate = s!.needsUpdate = true
  }

  update({ power, timeS, calm, pxPerM, ugv, uav }: LampFrame): void {
    if (!this.group.parent) return
    const lit = power > 0.004
    this.glows.visible = lit
    if (this.pools) this.pools.visible = lit
    if (!lit) {
      this.head.intensity = 0
      this.down.intensity = 0
      this.cone.visible = false
      return
    }
    this.material.uniforms.uPxPerM!.value = pxPerM
    this.material.uniforms.uPower!.value = 1
    const [fx, fz] = [Math.sin(ugv.heading), -Math.cos(ugv.heading)]
    const [rx, rz] = [-fz, fx]
    const beam = ugv.on ? power : 0
    this.head.intensity = 95 * beam
    this.head.position.set(ugv.x + fx * 0.6, ugv.y + 3.2, ugv.z + fz * 0.6)
    this.head.target.position.set(ugv.x + fx * 17, ugv.y - 0.5, ugv.z + fz * 17)
    this.cone.visible = beam > 0.02
    this.cone.position.set(ugv.x + fx * 1.4, ugv.y + 0.95, ugv.z + fz * 1.4)
    this.cone.rotation.y = -ugv.heading
    this.cone.material.opacity = 0.3 * beam
    for (const [i, side] of [-0.42, 0.42].entries()) this.set(4 + i, ugv.x + fx * 1.35 + rx * side, ugv.y + 1, ugv.z + fz * 1.35 + rz * side, '#FFE6B8', 2.4 * beam)

    const agl = Math.max(2, uav.y - uav.surfaceY)
    this.down.intensity = uav.on ? power * 3.2 * Math.min(agl, 60) ** 2 : 0
    this.down.position.set(uav.x, uav.y, uav.z)
    this.down.target.position.set(uav.x, uav.surfaceY, uav.z)
    const [ax, az] = [Math.cos(uav.heading), Math.sin(uav.heading)]
    const strobe = calm ? 0.5 : (timeS * 0.8) % 1 < 0.12 ? 1 : 0.15
    const nav = uav.on ? (0.35 + 0.65 * power) * Math.min(1, power * 3) : 0
    this.set(6, uav.x - ax * uav.span, uav.y + 1, uav.z - az * uav.span, '#FF4B3E', 3.4 * nav)
    this.set(7, uav.x + ax * uav.span, uav.y + 1, uav.z + az * uav.span, '#46F07A', 3.4 * nav)
    this.set(8, uav.x, uav.y + 0.6, uav.z, '#EAF2FF', 5 * strobe * nav)

    this.pools!.material.opacity = power * (calm ? 0.45 : 0.4 + 0.12 * Math.sin(timeS * 2.4))
    const sizeAttr = this.glows.geometry.getAttribute('size') as BufferAttribute
    for (let i = 0; i < 4; i++) {
      const pulse = calm ? 0.8 : 0.6 + 0.4 * Math.sin(timeS * 2.4 + i * 1.9)
      sizeAttr.setX(i, power * (i < 3 ? 6 : 5) * pulse)
    }
    this.commitGlows()
  }
}
