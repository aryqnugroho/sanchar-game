import { CylinderGeometry, Group, Mesh, Quaternion, Vector3, type Material } from 'three'
import type { Structure } from '../world/level'
import { Mesher } from './mesher'

const UP = new Vector3(0, 1, 0)
const STEEL = '#A9B0AD'
const ALLOY = '#D9DEDB'
const DARK = '#2B302C'

/** Batang lurus di antara dua titik. */
export function rod(m: Mesher, color: string, a: Vector3, b: Vector3, radius: number, sides = 5): Mesher {
  const d = b.clone().sub(a)
  const g = new CylinderGeometry(radius, radius, d.length(), sides, 1, true).applyQuaternion(new Quaternion().setFromUnitVectors(UP, d.normalize()))
  return m.add(g, color, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)

/** Satu Yagi dengan boom sepanjang −Z: reflektor di belakang, dipol tersambung kabel, lalu pengarah yang makin pendek. */
function yagi(m: Mesher, x: number): void {
  rod(m, STEEL, v(x, 0, 0.95), v(x, 0, -2.2), 0.06)
  rod(m, ALLOY, v(x - 0.88, 0.05, 0.85), v(x + 0.88, 0.05, 0.85), 0.05, 4)
  for (const y of [0.03, 0.17]) rod(m, ALLOY, v(x - 0.78, y, 0.42), v(x + 0.78, y, 0.42), 0.045, 4)
  m.box(DARK, x, -0.06, 0.42, 0.18, 0.18, 0.16)
  for (let i = 0; i < 6; i++) rod(m, ALLOY, v(x - 0.72 + i * 0.035, 0.05, 0.05 - i * 0.42), v(x + 0.72 - i * 0.035, 0.05, 0.05 - i * 0.42), 0.045, 4)
}

/** Ujung link posko, sama dengan tinggi antena skenario di model radio. */
export const YAGI_DROP_M = 0.2

export interface RadioMast { group: Group, head: Group }

/**
 * Menara kisi dengan dua antena Yagi di puncak. Menara tetap di dalam volume tabrakan tiang.
 * Kepala antena hanya tampilan: arahnya tidak mengubah link budget maupun syarat link posko.
 */
export function createRadioMast(s: Structure, material: Material): RadioMast {
  const group = new Group()
  group.position.set((s.x0 + s.x1) / 2, s.base ?? 0, (s.z0 + s.z1) / 2)
  const top = s.height - YAGI_DROP_M
  const m = new Mesher()
  m.box('#A7A498', 0, 0, 0, 1, 0.32, 1)
  const H = top - 0.45
  const leg = (i: number, y: number) => {
    const a = (i / 3) * Math.PI * 2 + 0.5
    const r = 0.4 - 0.2 * (y / H)
    return v(Math.cos(a) * r, y, Math.sin(a) * r)
  }
  const BAYS = 7
  const step = (H - 0.3) / BAYS
  for (let i = 0; i < 3; i++) {
    rod(m, STEEL, leg(i, 0.3), leg(i, H), 0.042)
    for (let k = 0; k < BAYS; k++) {
      const y = 0.3 + k * step
      rod(m, STEEL, leg(i, y), leg((i + 1) % 3, y + step), 0.024, 4)
      rod(m, STEEL, leg(i, y + step), leg((i + 1) % 3, y + step), 0.022, 4)
    }
  }
  m.cylinder(DARK, 0, H - 0.05, 0, 0.15, 0.18, 0.36, 10) // rotor pelacak
  m.cylinder('#1F2422', 0.12, 0.3, 0.12, 0.035, 0.035, H - 0.3, 5) // kabel koaksial
  m.box('#E4E5DC', 0.1, 0.62, 0.34, 0.5, 0.72, 0.28).box('#C4F542', 0.24, 1.16, 0.49, 0.08, 0.08, 0.02) // kotak radio
  const tower = new Mesh(m.build(), material)

  const head = new Group()
  head.name = 'yagi'
  head.position.y = top
  const h = new Mesher()
  rod(h, STEEL, v(-1, 0, 0), v(1, 0, 0), 0.055, 6)
  yagi(h, -0.95)
  yagi(h, 0.95)
  h.cylinder(DARK, 0, -0.2, 0, 0.1, 0.1, 0.34, 8)
  const antennas = new Mesh(h.build(), material)
  head.add(antennas)
  for (const mesh of [tower, antennas]) mesh.castShadow = mesh.receiveShadow = true
  group.add(tower, head)
  return { group, head }
}
