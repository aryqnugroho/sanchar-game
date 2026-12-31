import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, IcosahedronGeometry, Vector3 } from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRng, type Rng } from '../core/rng'

/** Daun tunggal berwarna per titik. Normalnya mengikuti bentuk tajuk, sehingga cahaya terbaca lembut walau daunnya sedikit. */
class Leaves {
  private positions: number[] = []
  private normals: number[] = []
  private colors: number[] = []

  tri(a: Vector3, b: Vector3, c: Vector3, normal: Vector3, ca: Color, cb = ca, cc = ca): void {
    this.positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    for (const k of [ca, cb, cc]) {
      this.normals.push(normal.x, normal.y, normal.z)
      this.colors.push(k.r, k.g, k.b)
    }
  }

  build(...solids: BufferGeometry[]): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3))
    const merged = mergeGeometries([g, ...solids])
    for (const part of [g, ...solids]) part.dispose()
    return merged
  }
}

/** Bentuk padat berwarna. foot menggelapkan pangkalnya sampai ketinggian 2 m. */
function solid(geometry: BufferGeometry, color: string, foot = 1): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.deleteAttribute('uv')
  const c = new Color(color)
  const p = g.getAttribute('position')
  const colors = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const k = foot + (1 - foot) * Math.min(1, Math.max(0, p.getY(i)) / 2)
    colors.set([c.r * k, c.g * k, c.b * k], i * 3)
  }
  g.setAttribute('color', new BufferAttribute(colors, 3))
  return g
}

interface Crown { at: [number, number, number], size: [number, number, number], leaves: number }

/** Rumpun daun di permukaan elipsoid. Sisi bawah dan dalam lebih gelap. */
function crown(m: Leaves, rng: Rng, { at, size, leaves }: Crown, leaf: number, light: Color, dark: Color, y0: number, y1: number): void {
  const centre = new Vector3(...at)
  const radii = new Vector3(...size)
  for (let i = 0; i < leaves; i++) {
    const u = rng.uniform() * 2 - 1
    const a = rng.uniform() * Math.PI * 2
    const q = Math.sqrt(1 - u * u)
    const out = new Vector3(q * Math.cos(a), u, q * Math.sin(a))
    const shell = 0.76 + 0.3 * rng.uniform()
    const base = out.clone().multiply(radii).multiplyScalar(shell).add(centre)
    const along = new Vector3(rng.uniform() - 0.5, rng.uniform() * 0.7 - 0.5, rng.uniform() - 0.5).addScaledVector(out, 0.35).normalize()
    const across = new Vector3().crossVectors(along, out).normalize()
    const normal = out.clone().add(new Vector3(0, 0.45, 0)).normalize()
    const length = leaf * (0.7 + 0.6 * rng.uniform())
    const lit = Math.min(1, Math.max(0, (base.y - y0) / (y1 - y0))) * 0.75 + 0.25 * rng.uniform()
    const color = dark.clone().lerp(light, lit * Math.min(1, shell * shell))
    const bright = color.clone().multiplyScalar(1.16)
    const middle = base.clone().addScaledVector(along, length * 0.45)
    const tip = base.clone().addScaledVector(along, length)
    const left = middle.clone().addScaledVector(across, length * 0.4)
    const right = middle.clone().addScaledVector(across, -length * 0.4)
    m.tri(base, left, tip, normal, color, color, bright)
    m.tri(base, tip, right, normal, color, bright, color)
  }
}

function palm(): BufferGeometry {
  const rng = createRng(91, 'cosmetic/palm')
  const m = new Leaves()
  const lean = (y: number) => 0.52 * (y / 5.8) ** 1.7
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 5; i++) {
    const w = 0.2 - 0.014 * i
    parts.push(solid(new CylinderGeometry(w * 0.86, w * 1.08, 1.2, 6, 1, true).rotateZ(-0.09).translate(lean(i * 1.16 + 0.58), i * 1.16 + 0.58, 0), i % 2 ? '#8E7C63' : '#7A6A54', 0.7))
  }
  const top = new Vector3(lean(5.8), 5.75, 0)
  const FRONDS = 11
  const LEAFLETS = 9
  for (let f = 0; f < FRONDS; f++) {
    const a = f * 2.399
    const up = 1.05 - (f / FRONDS) * 1.15
    const length = 2.9 + rng.uniform() * 0.7
    const dir = new Vector3(Math.cos(a), 0, Math.sin(a))
    const side = new Vector3(-dir.z, 0, dir.x)
    const at = (u: number) => top.clone().addScaledVector(dir, length * u * (0.96 - 0.16 * u)).add(new Vector3(0, up * u * 1.6 - (1.5 + (1 - up) * 0.5) * u * u * 1.35, 0))
    const base = new Color(['#6C8842', '#7C9A4B', '#5C7A3C'][f % 3]!)
    const pale = base.clone().lerp(new Color('#B7BC66'), 0.32)
    for (let i = 0; i < LEAFLETS; i++) {
      const u = 0.06 + (i / LEAFLETS) * 0.94
      const [p, q] = [at(u), at(Math.min(1, u + 0.092))]
      const l = 0.86 * Math.sin(Math.PI * Math.min(1, 0.18 + u * 0.8)) ** 0.7
      for (const s of [-1, 1]) {
        const tip = p.clone().addScaledVector(side, s * l * 0.86).addScaledVector(dir, l * 0.45).add(new Vector3(0, -l * (0.36 + 0.25 * rng.uniform()), 0))
        m.tri(p, q, tip, new Vector3(0, 0.9, 0).addScaledVector(side, s * 0.5).addScaledVector(dir, 0.25).normalize(), base, base, pale)
      }
    }
  }
  for (const a of [0.2, 2.3, 4.4]) parts.push(solid(new IcosahedronGeometry(0.19, 0).translate(top.x + Math.sin(a) * 0.24, 5.5, Math.cos(a) * 0.24), a > 4 ? '#8E8B45' : '#7C5B34'))
  return m.build(...parts)
}

function broadleaf(): BufferGeometry {
  const rng = createRng(37, 'cosmetic/broadleaf')
  const m = new Leaves()
  const parts = [solid(new CylinderGeometry(0.17, 0.32, 2.6, 6, 1, true).translate(0, 1.3, 0), '#6F5C47', 0.65)]
  const light = new Color('#9DB45E')
  const dark = new Color('#4F6832')
  const crowns: Crown[] = [
    { at: [0, 3.55, 0], size: [1.75, 1.25, 1.65], leaves: 40 },
    { at: [-0.95, 4.35, 0.45], size: [1.25, 0.95, 1.2], leaves: 28 },
    { at: [1.1, 3.45, 0.8], size: [1.15, 0.9, 1.1], leaves: 24 },
    { at: [0.7, 4.65, -0.5], size: [1.15, 0.9, 1.15], leaves: 26 },
    { at: [0, 5.15, 0], size: [0.95, 0.72, 0.95], leaves: 20 },
  ]
  for (const c of crowns) {
    crown(m, rng, c, 0.95, light, dark, 2.4, 5.7)
    // Inti gelap menutup celah di antara daun.
    parts.push(solid(new IcosahedronGeometry(1, 0).scale(c.size[0] * 0.84, c.size[1] * 0.82, c.size[2] * 0.84).translate(...c.at), '#5A7439'))
  }
  return m.build(...parts)
}

function banana(): BufferGeometry {
  const rng = createRng(12, 'cosmetic/banana')
  const m = new Leaves()
  const LEAVES = 8
  const STEPS = 5
  for (let i = 0; i < LEAVES; i++) {
    const a = i * 2.399
    const dir = new Vector3(Math.cos(a), 0, Math.sin(a))
    const side = new Vector3(-dir.z, 0, dir.x)
    const length = 1.9 + rng.uniform() * 0.6
    const rise = 1.5 - (i / LEAVES) * 1.1
    const at = (u: number) => new Vector3(0, 2.1 + rise * u - 1.7 * u * u, 0).addScaledVector(dir, length * u)
    const width = (u: number) => 0.38 * Math.sin(Math.PI * Math.min(1, u)) ** 0.55
    const color = new Color(i % 2 ? '#88A84A' : '#739540')
    const edge = color.clone().lerp(new Color('#C3C46A'), 0.35)
    for (let k = 0; k < STEPS; k++) {
      const [u, v] = [0.1 + (k / STEPS) * 0.9, 0.1 + ((k + 0.9) / STEPS) * 0.9]
      const [p, q] = [at(u), at(v)]
      for (const s of [-1, 1]) {
        const o0 = p.clone().addScaledVector(side, s * width(u)).add(new Vector3(0, -width(u) * 0.35, 0))
        const o1 = q.clone().addScaledVector(side, s * width(v)).add(new Vector3(0, -width(v) * (0.35 + 0.3 * rng.uniform()), 0))
        const n = new Vector3(0, 1, 0).addScaledVector(side, s * 0.35).addScaledVector(dir, 0.3 * u).normalize()
        m.tri(p, q, o1, n, color, color, edge)
        m.tri(p, o1, o0, n, color, edge, edge)
      }
    }
  }
  return m.build(solid(new CylinderGeometry(0.12, 0.2, 2.2, 6, 1, true).translate(0, 1.1, 0), '#8E9455', 0.7))
}

/** Kelapa, pohon rindang, dan pisang. Titik asal di pangkal batang. */
export const treeGeometries = (): BufferGeometry[] => [palm(), broadleaf(), banana()]

function tuft(m: Leaves, rng: Rng, blades: number, height: number, spread: number, light: string, dark: string): void {
  const [top, root] = [new Color(light), new Color(dark)]
  for (let i = 0; i < blades; i++) {
    const a = rng.uniform() * Math.PI * 2
    const dir = new Vector3(Math.cos(a), 0, Math.sin(a))
    const side = new Vector3(-dir.z, 0, dir.x)
    const h = height * (0.6 + 0.55 * rng.uniform())
    const lean = h * (0.25 + 0.55 * rng.uniform())
    const base = dir.clone().multiplyScalar(spread * rng.uniform())
    const middle = base.clone().addScaledVector(dir, lean * 0.35).setY(h * 0.6)
    const tip = base.clone().addScaledVector(dir, lean).setY(h)
    const n = new Vector3(dir.x * 0.25, 1, dir.z * 0.25).normalize()
    const mid = root.clone().lerp(top, 0.62)
    const w = 0.045
    m.tri(base.clone().addScaledVector(side, w), base.clone().addScaledVector(side, -w), middle, n, root, root, mid)
    m.tri(middle.clone().addScaledVector(side, w * 0.8), middle.clone().addScaledVector(side, -w * 0.8), tip, n, mid, mid, top)
  }
}

/** Batu lonjong tak beraturan dengan permukaan halus. */
function stone(seed: number, x: number, z: number, size: number, color: string): BufferGeometry {
  const g = mergeVertices(new IcosahedronGeometry(0.5, 1).deleteAttribute('uv').deleteAttribute('normal'), 0.001)
  const p = g.getAttribute('position')
  const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const k = (1 + 0.16 * Math.sin(v.x * 6 + seed) * Math.cos(v.z * 7 + seed) - 0.14 * Math.max(0, Math.sin(v.x * 3 - v.z * 4 + seed * 2))) * size
    p.setXYZ(i, v.x * k + x, v.y * k * 0.62 + 0.12 * size, v.z * k * 0.8 + z)
  }
  g.computeVertexNormals()
  return solid(g, color, 0.6)
}

/** Rumput, semak, batu, dan bunga. */
export function smallGeometries(): BufferGeometry[] {
  const rng = createRng(5, 'cosmetic/small')
  const grass = new Leaves()
  tuft(grass, rng, 13, 0.5, 0.28, '#BCC574', '#66783A')

  const shrub = new Leaves()
  const [light, dark] = [new Color('#9AB058'), new Color('#4C6330')]
  crown(shrub, rng, { at: [0, 0.45, 0], size: [0.78, 0.52, 0.7], leaves: 28 }, 0.5, light, dark, 0, 1)
  crown(shrub, rng, { at: [0.55, 0.34, 0.3], size: [0.5, 0.38, 0.5], leaves: 14 }, 0.42, light, dark, 0, 1)
  const core = solid(new IcosahedronGeometry(1, 0).scale(0.66, 0.44, 0.6).translate(0, 0.42, 0), '#536A34')

  const rock = mergeGeometries([stone(1, 0, 0, 0.95, '#A5A498'), stone(4, 0.5, 0.22, 0.48, '#94928A')])

  const flower = new Leaves()
  tuft(flower, rng, 8, 0.4, 0.18, '#A9BC66', '#5C6E34')
  const bud = (x: number, y: number, z: number, color: string) => solid(new IcosahedronGeometry(0.085, 0).scale(1, 0.7, 1).translate(x, y, z), color)
  return [grass.build(), shrub.build(core), rock, flower.build(bud(0.04, 0.44, 0.02, '#F2E9C9'), bud(0.2, 0.36, 0.1, '#E9C46F'))]
}
