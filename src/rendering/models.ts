import { Mesh, MeshLambertMaterial, type BufferGeometry } from 'three'
import { createRng, type Rng } from '../core/rng'
import type { Level, Structure } from '../world/level'
import { tokens as t } from '../ui/theme'
import { noise } from './ground'
import { Mesher } from './mesher'

const PLASTER = '#E2D8C0'
const PLASTER_DIM = '#CDC2A8'
const WINDOW = '#46524F'
const DARK = '#2B302C'
const TIMBER = '#8A6B4E'
const ROOFS = ['#B0755A', '#BD8264', '#9C6650', t.roof]

type Painter = (m: Mesher, s: Structure, rng: Rng, level: Level) => void

const mid = (s: Structure) => ({ x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, w: s.x1 - s.x0, d: s.z1 - s.z0 })
const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng.uniform() * list.length)]!

/** Deretan jendela pada sisi selatan (z1) dan barat (x0), dua sisi yang menghadap kamera. */
function windows(m: Mesher, s: Structure, inset: number, y: number, h: number, pitch: number, skipSouth: (i: number, n: number) => boolean = () => false): void {
  const { x, z, w, d } = mid(s)
  const nx = Math.max(1, Math.floor((w - 2) / pitch))
  for (let i = 0; i < nx; i++) if (!skipSouth(i, nx)) m.box(WINDOW, x + (i - (nx - 1) / 2) * pitch, y, s.z1 - inset, pitch * 0.58, h, 0.16)
  const nz = Math.max(1, Math.floor((d - 2) / pitch))
  for (let i = 0; i < nz; i++) m.box(WINDOW, s.x0 + inset, y, z + (i - (nz - 1) / 2) * pitch, 0.16, h, pitch * 0.58)
}

/** Bukit berteras: tumpukan bidang membulat yang mengecil, dengan dinding tanah dan permukaan hijau. */
function terraces(m: Mesher, s: Structure, rng: Rng): void {
  const { x, z, w, d } = mid(s)
  const layers = Math.max(4, Math.round(s.height / 3.2))
  const sides = 30
  const seed = Math.floor(rng.uniform() * 1000)
  const peak = { x: (rng.uniform() - 0.5) * 0.24, z: (rng.uniform() - 0.5) * 0.2 }
  const tops = ['#9DAF6C', '#8EA364', '#A9B878', '#7F9560', '#B4BF82']
  const ring = (layer: number, i: number): [number, number] => {
    const a = ((i % sides) / sides) * Math.PI * 2
    const k = (1 - (layer / layers) ** 1.15 * 0.86) * (0.82 + 0.18 * noise(Math.cos(a) * 1.6 + layer * 0.25 + 5, Math.sin(a) * 1.6 + 5, seed))
    const flat = (v: number) => Math.sign(v) * Math.abs(v) ** 0.72
    return [x + (flat(Math.cos(a)) * k + peak.x * (layer / layers)) * (w / 2), z + (flat(Math.sin(a)) * k + peak.z * (layer / layers)) * (d / 2)]
  }
  const h = s.height / layers
  for (let l = 0; l < layers; l++) {
    const y0 = l * h
    const y1 = y0 + h
    for (let i = 0; i < sides; i++) {
      const [ax, az] = ring(l, i)
      const [bx, bz] = ring(l, i + 1)
      const wall = i % 3 === 0 ? '#A98F66' : '#9E845E'
      m.face(wall, [ax, y0, az, ax, y1, az, bx, y0, bz, bx, y0, bz, ax, y1, az, bx, y1, bz])
      m.face(tops[(l + Math.floor(i / 7)) % tops.length]!, [x + peak.x * w * 0.4, y1, z + peak.z * d * 0.4, bx, y1, bz, ax, y1, az])
    }
  }
}

/** Mesh selalu berada di dalam jejak collider. Bagian rusak hanya visual. */
const painters: Partial<Record<Structure['kind'], Painter>> = {
  school(m, s, rng) {
    const { x, z, w, d } = mid(s)
    const wall = 7.6
    m.box(PLASTER, x, 0, z, w - 0.6, wall, d - 0.3)
    m.box('#8FA37A', x, 0, z, w - 0.45, 1.2, d - 0.15)
    m.box(PLASTER_DIM, x, 3.7, z, w - 0.2, 0.32, d)
    windows(m, s, 0.2, 1.7, 1.6, 3.5, (i, n) => Math.abs(i - (n - 1) / 2) < 1)
    windows(m, s, 0.2, 4.9, 1.6, 3.5)
    m.box(DARK, x, 0, s.z1 - 0.15, 4, 3, 0.18)
    m.box('#C46B4C', x, 3.1, s.z1 - 0.6, 5.4, 0.2, 1.1)
    // Retakan pada fasad
    for (const [ox, cy, a, l] of [[-4.9, 3.2, 0.5, 2.2], [-4, 5.1, -0.35, 2.3], [7.1, 0.3, 0.3, 2.6], [6.4, 2.7, -0.5, 1.9]] as const) m.box(DARK, x + ox, cy, s.z1 - 0.12, 0.14, l, 0.2, { z: a })
    for (const [oz, cy, a, l] of [[6, 2.6, 0.45, 2.4], [7, 4.8, -0.4, 2]] as const) m.box(DARK, s.x0 + 0.26, cy, z + oz, 0.2, l, 0.14, { x: a })
    // Atap utuh di utara, ruas selatan runtuh
    const intact = d * 0.64
    m.gable(ROOFS[0]!, x, wall, s.z0 + intact / 2, intact, w, s.height - wall, { y: Math.PI / 2 })
    m.box(ROOFS[2]!, x, s.height - 0.14, s.z0 + intact / 2, 0.5, 0.2, intact)
    m.flat('#77705F', x, wall + 0.02, s.z1 - (d - intact) / 2, w - 1.6, d - intact - 1)
    m.box(PLASTER_DIM, x, wall, s.z1 - 0.4, w - 0.6, 0.7, 0.5)
    for (const side of [-1, 1]) m.box(PLASTER_DIM, x + side * (w / 2 - 0.55), wall, s.z1 - (d - intact) / 2, 0.5, 0.7, d - intact)
    m.box(ROOFS[2]!, x - 6, wall + 0.6, s.z1 - 7, 8, 0.24, 6, { x: 0.16, y: 0.2, z: 0.32 })
    m.box(ROOFS[1]!, x + 5, wall + 0.5, s.z1 - 9, 7, 0.24, 5, { x: -0.12, y: -0.3, z: -0.24 })
    for (let i = 0; i < 6; i++) m.box(TIMBER, x - 8 + i * 3.4, wall + 0.1, s.z1 - 4 - rng.uniform() * 7, 0.25, 0.25, 6, { y: rng.uniform() * 3 })
  },

  clinic(m, s) {
    const { x, z, w, d } = mid(s)
    const top = s.height - 1.4
    m.box('#DDDED3', x, 0, z, w - 0.5, top, d - 0.4)
    for (let f = 0; f < 4; f++) {
      const y = 1.3 + f * 4.1
      m.box('#A3AAA0', x, y - 0.8, z, w - 0.1, 0.35, d)
      windows(m, s, 0.2, y, 1.9, 3.8, (i, n) => f === 0 && Math.abs(i - (n - 1) / 2) < 1)
    }
    m.box(DARK, x, 0, s.z1 - 0.15, 5, 3, 0.2)
    m.box('#6F9184', x, 3.1, s.z1 - 0.7, 6.4, 0.3, 1.3)
    m.box('#BFC4B8', x, top, z, w - 0.6, 0.12, d - 0.4)
    for (const [bx, bz, bw, bd] of [[x, s.z1 - 0.4, w, 0.6], [x, s.z0 + 0.4, w, 0.6], [s.x0 + 0.3, z, 0.6, d], [s.x1 - 0.3, z, 0.6, d]] as const) m.box('#CDD0C5', bx, top, bz, bw, 0.8, bd)
    // Palang medis datar di atap agar klinik mudah dikenali dari udara
    m.box('#F4F1E7', x, top + 0.13, z + 4, 9, 0.06, 9)
    m.box('#B4574F', x, top + 0.2, z + 4, 6.6, 0.06, 2).box('#B4574F', x, top + 0.21, z + 4, 2, 0.06, 6.6)
    m.box(t.rubble, x - 5, top, z - 9, 6, 1.4, 7)
    m.cylinder('#D98A4A', x + 7, top, z - 8, 1.5, 1.5, 1.4, 10)
  },

  house(m, s, rng) {
    const { x, z, w, d } = mid(s)
    const roof = pick(ROOFS, rng)
    const wall = pick([PLASTER, '#D5D8C6', '#D9C7B0', '#C6D2CB'], rng)
    const ruined = rng.uniform() < 0.3
    m.box('#A09F92', x, 0, z, w - 0.2, 0.3, d - 0.1)
    m.box(wall, x, 0.3, z - 0.5, w - 1.4, 2.5, d - 2.1)
    const front = s.z1 - 1.55
    m.box(TIMBER, x - w * 0.1, 0.3, front, 1.15, 2, 0.16)
    for (const ox of [-0.32, 0.18]) m.box(WINDOW, x + w * ox, 1.15, front, 1.3, 1, 0.16)
    m.box(WINDOW, s.x0 + 0.7, 1.15, z - 0.8, 0.16, 1, 1.4)
    for (const k of [-1, -0.33, 0.33, 1]) m.box(TIMBER, x + k * (w / 2 - 0.6), 0.3, s.z1 - 0.5, 0.18, 2.4, 0.18)
    const h = s.height - 2.7
    if (ruined) {
      // Separuh atap runtuh, rangka kayu terbuka
      m.gable(roof, x - w * 0.22, 2.7, z, w * 0.56, d, h)
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) m.box(TIMBER, x + w * (0.12 + i * 0.1), 2.7, z + side * d * 0.25, 0.14, Math.hypot(h, d / 2), 0.14, { x: -side * Math.atan2(d / 2, h) })
      m.box(roof, x + w * 0.24, 0.35, z + d * 0.1, 2.6, 0.16, 2, { x: 0.2, y: 0.5, z: 0.16 })
    } else {
      m.gable(roof, x, 2.7, z, w, d, h)
      m.box(ROOFS[2]!, x, s.height - 0.16, z, w, 0.2, 0.5)
    }
  },

  block(m, s, rng) {
    const { x, z, w, d } = mid(s)
    const color = pick(['#CDCABB', '#C3BBA6', '#BDC2B7', '#D3C5AB', '#BFAE9C'], rng)
    const parapet = 0.9
    const top = s.height - parapet
    m.box(color, x, 0, z, w, top, d)
    for (let y = 3; y < top - 0.5; y += 3) m.box('#A9AA9E', x, y - 0.12, z, w + 0.02, 0.22, d + 0.02)
    for (let y = 0.9; y < top - 1.5; y += 3) windows(m, s, 0, y, 1.3, 3.1, () => rng.uniform() < 0.22)
    m.flat('#ABAA9C', x, top + 0.02, z, w, d)
    // Parapet patah di beberapa ruas
    for (let i = 0; i < 6; i++) {
      const k = (i + 0.5) / 6 - 0.5
      for (const side of [-1, 1]) {
        if (rng.uniform() > 0.24) m.box(color, x + k * w, top, z + side * (d / 2 - 0.2), w / 6, parapet * (0.5 + rng.uniform() * 0.5), 0.4)
        if (rng.uniform() > 0.24) m.box(color, x + side * (w / 2 - 0.2), top, z + k * d, 0.4, parapet * (0.5 + rng.uniform() * 0.5), d / 6)
      }
    }
    if (rng.uniform() < 0.6) m.cylinder(pick(['#D98A4A', '#6C8FA3'], rng), x + w * 0.22, top, z - d * 0.2, 0.75, 0.75, parapet, 9)
    if (rng.uniform() < 0.5) for (let i = 0; i < 5; i++) m.box(pick([t.rubble, ROOFS[2]!, color], rng), x + (rng.uniform() - 0.5) * w * 0.5, top, z + (rng.uniform() - 0.5) * d * 0.5, 1 + rng.uniform() * 1.6, 0.4, 1 + rng.uniform(), { y: rng.uniform() * 3, z: 0.14 })
  },

  wall(m, s, rng) {
    const { x, z, w, d } = mid(s)
    const along = w > d
    const n = Math.max(3, Math.round(Math.max(w, d) / 2.2))
    for (let i = 0; i < n; i++) {
      const k = ((i + 0.5) / n - 0.5) * (along ? w : d)
      const h = s.height * (0.45 + 0.55 * noise(i * 0.8, s.x0, 3)) * (rng.uniform() < 0.12 ? 0.4 : 1)
      m.box(i % 2 ? '#C9C2AE' : '#BEB8A6', x + (along ? k : 0), 0, z + (along ? 0 : k), along ? w / n : w, h, along ? d : d / n)
    }
  },

  rubble(m, s, rng) {
    const { x, z, w, d } = mid(s)
    m.flat('#AEA287', x, 0.067, z, w, d)
    const shades = [t.rubble, '#ABAFA4', '#858A80', PLASTER_DIM, ROOFS[2]!, '#C7C2B2']
    const count = Math.round(Math.min(170, (w * d) / 2.4))
    for (let i = 0; i < count; i++) {
      const size = 0.7 + rng.uniform() * 2
      const px = s.x0 + size + rng.uniform() * Math.max(0, w - 2 * size)
      const pz = s.z0 + size + rng.uniform() * Math.max(0, d - 2 * size)
      const edge = Math.min(px - s.x0, s.x1 - px, pz - s.z0, s.z1 - pz)
      m.box(shades[i % shades.length]!, px, Math.min(0.8, edge * 0.14) * rng.uniform(), pz, size, 0.25 + rng.uniform() * 0.75, size * (0.4 + rng.uniform() * 0.6),
        { x: (rng.uniform() - 0.5) * 0.5, y: rng.uniform() * 3, z: (rng.uniform() - 0.5) * 0.5 })
    }
    for (let i = 0; i < 7; i++) m.cylinder(TIMBER, x + (rng.uniform() - 0.5) * w * 0.5, 0.7, z + (rng.uniform() - 0.5) * d * 0.5, 0.09, 0.09, 3, 5, { y: rng.uniform() * 3, z: 1.35 })
  },

  tent(m, s) {
    const { x, z, w, d } = mid(s)
    m.gable('#F0EBDA', x, 0, z, w, d, s.height)
    m.gable('#7F9A83', x, 0.03, z, w * 0.24, d, s.height)
    m.box('#39423C', s.x0 + 0.03, 0, z, 0.08, 2.3, 1.8)
    m.box('#A98A65', s.x0 + 2, 0, s.z1 - 0.6, 1.2, 0.9, 1).box('#7F8C6B', s.x0 + 3.4, 0, s.z1 - 0.6, 1.3, 0.7, 1)
  },

  mast(m, s) {
    const { x, z } = mid(s)
    m.box(t.rubble, x, 0, z, 1, 0.4, 1)
    m.cylinder('#5C645E', x, 0.4, z, 0.08, 0.15, s.height - 0.4, 6)
    for (const y of [3.4, 4.5, 5.5]) m.box('#F0EBDA', x, y, z, 1 - (y - 3.4) * 0.2, 0.1, 0.1).box('#F0EBDA', x, y + 0.14, z, 0.1, 0.1, 1 - (y - 3.4) * 0.2)
    m.box('#C8584C', x, s.height - 0.2, z, 0.26, 0.2, 0.26)
  },

  sensor(m, s) {
    const { x, z } = mid(s)
    m.disc('#DDCFA9', x, 0.08, z, 1.9, 10)
    for (const a of [0.4, 2.5, 4.6]) m.box('#5C645E', x + Math.sin(a) * 0.24, 0, z + Math.cos(a) * 0.24, 0.08, 1.1, 0.08, { x: -Math.cos(a) * 0.4, z: Math.sin(a) * 0.4 })
    m.box('#F4F1E7', x, 0.8, z, 0.6, 0.56, 0.44)
    m.box(t.signal, x, 0.95, z + 0.23, 0.3, 0.16, 0.03).box(t.signal, x - 0.31, 0.95, z, 0.03, 0.16, 0.2)
    m.box('#34506B', x, 1.52, z, 1.05, 0.06, 0.72, { x: 0.35 })
  },

  hill: terraces,

  river(m, s, rng, level) {
    const { x, z, w, d } = mid(s)
    m.flat('#B9A578', x, 0.064, z, w + (w > 60 ? 0 : 5), d)
    if (w > 60) m.flat('#DCC99C', s.x0 - 5, 0.066, z, 12, d) // pantai
    m.flat(t.water, x, 0.075, z, w, d)
    m.flat('#668B95', x, 0.082, z, w - 5, d)
    if (w > 60) for (const [k, o] of [[1.2, '#DCE6E4'], [4.5, '#A9C3C6']] as const) for (let i = 0; i < d / 9; i++) m.flat(o, s.x0 + k + Math.sin(i * 1.7) * 0.7, 0.09, s.z0 + i * 9 + 4.5, 0.5, 7.5, Math.sin(i) * 0.06)
    for (let i = 0; i < (w * d) / 90; i++) m.flat(i % 3 ? '#7FA2AB' : '#94B5BC', s.x0 + 2 + rng.uniform() * (w - 4), 0.092, s.z0 + rng.uniform() * d, 0.22, 2 + rng.uniform() * 4)
    // Jembatan putus di setiap ujung jalan yang berhenti di tepi air
    for (const road of level.roads) for (const p of [road.points[0]!, road.points.at(-1)!]) {
      const side = Math.abs(p.x - s.x0) < 5 ? 1 : Math.abs(p.x - s.x1) < 5 ? -1 : 0
      if (!side) continue
      const from = side > 0 ? s.x0 - 3 : s.x1 + 3
      for (let i = 0; i < 6; i++) m.box(i % 2 ? '#9B7A58' : '#AB8A66', from + side * (i * 1.25 + 0.6), 0.2, p.z + (i > 3 ? (rng.uniform() - 0.5) * 1.4 : 0), 1.1, 0.24, i > 3 ? 4.4 - i * 0.3 : 6.6, { y: i > 3 ? (rng.uniform() - 0.5) * 0.5 : 0, z: i > 4 ? -side * 0.3 : 0 })
      for (const o of [-3.2, 3.2]) for (let i = 0; i < 3; i++) m.box(TIMBER, from + side * (0.5 + i * 2), 0, p.z + o, 0.3, 1.5, 0.3)
      m.box('#D86A4C', from - side * 1.4, 0.6, p.z, 0.25, 0.9, 6.4).box('#F4F1E7', from - side * 1.42, 0.85, p.z, 0.28, 0.35, 6.4)
    }
  },
}

export interface BuiltStructure { structure: Structure, mesh: Mesh, material: MeshLambertMaterial }

/** Bangunan yang dapat menutup kendaraan memperoleh material sendiri agar bisa memudar. */
export const canHide = (s: Structure): boolean => s.height > 3 && ['school', 'clinic', 'house', 'block', 'tent', 'hill'].includes(s.kind)

export function paintStructure(m: Mesher, s: Structure, level: Level): void {
  painters[s.kind]?.(m, s, createRng(7, `cosmetic/${s.id}`), level)
}

export function createStructure(s: Structure, level: Level): BuiltStructure {
  const m = new Mesher()
  paintStructure(m, s, level)
  const material = new MeshLambertMaterial({ vertexColors: true })
  const mesh = new Mesh(m.build(true), material)
  mesh.castShadow = mesh.receiveShadow = true
  return { structure: s, mesh, material }
}

/** Kelapa, pohon rindang, dan pisang. Titik asal di pangkal batang. */
export function treeGeometries(): BufferGeometry[] {
  const palm = new Mesher()
  for (let i = 0; i < 4; i++) palm.cylinder(i % 2 ? '#99835F' : '#8B7556', i * 0.13, i * 1.45, 0, 0.13 + (3 - i) * 0.02, 0.17 + (3 - i) * 0.03, 1.5, 6, { z: -0.09 })
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.2
    const c = ['#7E9A55', '#6B8749', '#90A963'][i % 3]!
    const [sx, sz] = [Math.sin(a), Math.cos(a)]
    const p = (r: number, y: number, side: number) => [0.5 + sx * r + sz * side, 5.7 + y, sz * r - sx * side]
    for (const flip of [1, -1]) palm.face(c, flip > 0
      ? [...p(0, 0.1, 0), ...p(1.5, 0.45, 0.42), ...p(1.5, 0.45, -0.42), ...p(1.5, 0.45, -0.42), ...p(1.5, 0.45, 0.42), ...p(3.2, -0.75, 0)]
      : [...p(0, 0.1, 0), ...p(1.5, 0.45, -0.42), ...p(1.5, 0.45, 0.42), ...p(1.5, 0.45, 0.42), ...p(1.5, 0.45, -0.42), ...p(3.2, -0.75, 0)])
  }
  for (const a of [0, 2, 4]) palm.blob('#8A6B3E', 0.5 + Math.sin(a) * 0.25, 5.5, Math.cos(a) * 0.25, 0.4, 0.45, 0.4)

  const broad = new Mesher()
    .cylinder(TIMBER, 0, 0, 0, 0.2, 0.32, 2.6, 6)
    .blob('#7D9458', 0, 3.4, 0, 4, 2.9, 3.8)
    .blob('#8FA566', -0.7, 4.4, 0.4, 2.8, 2.1, 2.7, { y: 0.7 })
    .blob('#6E8650', 1, 3.1, 0.7, 2.5, 2, 2.4, { y: 1.6 })
    .blob('#A0B476', -0.2, 5.2, -0.3, 1.7, 1.3, 1.6, { y: 0.3 })

  const banana = new Mesher().cylinder('#A3A468', 0, 0, 0, 0.16, 0.26, 2.1, 6)
  for (let i = 0; i < 7; i++) banana.add(new Mesher().box(i % 2 ? '#9DB861' : '#88A653', 0, 0, -0.8, 0.62, 0.05, 1.7, { x: 0.5 }).box('#93AF5A', 0, 0.42, -2.0, 0.5, 0.05, 1.1, { x: -0.4 }).build(), i % 2 ? '#9DB861' : '#88A653', 0, 2.1, 0, { y: (i / 7) * Math.PI * 2 })
  return [palm.build(true), broad.build(true), banana.build(true)]
}

export function smallGeometries(): BufferGeometry[] {
  return [
    new Mesher().cylinder('#C1C98C', 0, 0, 0, 0, 0.13, 0.62, 4).cylinder('#AEBB79', 0.22, 0, 0.08, 0, 0.11, 0.46, 4, { z: -0.35 }).cylinder('#CCD099', -0.2, 0, 0.1, 0, 0.11, 0.48, 4, { z: 0.35 }).build(),
    new Mesher().blob('#859C5F', 0, 0.45, 0, 1.6, 1.1, 1.4).blob('#99AD6E', 0.5, 0.35, 0.3, 1, 0.8, 1, { y: 0.8 }).build(true),
    new Mesher().blob('#A8AB9F', 0, 0.16, 0, 0.9, 0.5, 0.7, { y: 0.5 }).blob('#969A8F', 0.45, 0.1, 0.2, 0.5, 0.3, 0.4).build(true),
    new Mesher().cylinder('#9CAE68', 0, 0, 0, 0, 0.1, 0.42, 4).blob('#F2E9C9', 0, 0.44, 0, 0.2, 0.16, 0.2).cylinder('#A8B872', 0.26, 0, 0.14, 0, 0.1, 0.34, 4).blob('#E9C46F', 0.26, 0.36, 0.14, 0.17, 0.14, 0.17).build(),
  ]
}
