import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { tokens as t } from '../ui/theme'
import { Mesher } from './mesher'
import { rod } from './yagi'

/** Bodi kendaraan berdetail dengan normal halus. Anggaran tiap kendaraan 12 ribu segitiga (ASSET_GUIDE). */

const DARK = '#23282A'
const FRAME = '#4B524C'
const SHELL = '#F4F1E7'
const DIM = '#D9D6CA'
const LIME = t.signal
const METAL = '#A7AEAC'
const v = (a: number, b: number, c: number) => new Vector3(a, b, c)
const rb = (w: number, h: number, d: number, r = 0.04) => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
const tube = (m: Mesher, color: string, pts: [number, number, number][], r: number) => m.add(new TubeGeometry(new CatmullRomCurve3(pts.map((p) => v(...p))), 10, r, 5), color)

/** Spatbor: busur tebal di atas roda. */
function fender(): BufferGeometry {
  const arc = new Shape(), a0 = 0.55, a1 = Math.PI - 0.55
  arc.absarc(0, 0, 0.55, a0, a1, false); arc.absarc(0, 0, 0.525, a1, a0, true)
  return new ExtrudeGeometry(arc, { depth: 0.38, bevelEnabled: false, curveSegments: 9 }).translate(0, 0, -0.19).rotateY(Math.PI / 2)
}

export function ugvBody(): BufferGeometry {
  const m = new Mesher()
  // Rangka, as, dan lengan suspensi
  m.add(rb(0.92, 0.16, 2.12, 0.03), FRAME, 0, 0.5, 0)
  for (const z of [-0.72, 0.72]) {
    rod(m, METAL, v(-0.62, 0.42, z), v(0.62, 0.42, z), 0.045, 8)
    for (const s of [-1, 1]) {
      rod(m, FRAME, v(s * 0.36, 0.56, z - 0.2), v(s * 0.6, 0.42, z), 0.032); rod(m, FRAME, v(s * 0.36, 0.56, z + 0.2), v(s * 0.6, 0.42, z), 0.032)
      rod(m, LIME, v(s * 0.42, 0.9, z), v(s * 0.58, 0.46, z), 0.022, 6); m.add(new CylinderGeometry(0.05, 0.05, 0.26, 8), '#2C3234', s * 0.49, 0.72, z, { z: s * 0.35 })
    }
  }
  // Cangkang utama, hidung, panel samping, dan sambungan panel
  m.add(rb(1.2, 0.36, 1.56, 0.09), SHELL, 0, 0.82, 0.16)
  m.add(rb(1.06, 0.25, 0.62, 0.08), SHELL, 0, 0.73, -0.78, { x: 0.16 })
  m.add(rb(0.94, 0.17, 0.9, 0.05), DIM, 0, 1.08, 0.36)
  for (const s of [-1, 1]) {
    m.add(rb(0.03, 0.2, 0.92, 0.012), '#5A6365', s * 0.602, 0.82, 0.2)
    m.add(new BoxGeometry(0.012, 0.3, 0.012), DARK, s * 0.603, 0.82, -0.36).add(new BoxGeometry(0.012, 0.3, 0.012), DARK, s * 0.603, 0.82, 0.74)
    for (let i = 0; i < 5; i++) m.add(new BoxGeometry(0.012, 0.11, 0.05), DARK, s * 0.62, 0.82, 0.32 + i * 0.09)
    m.add(new BoxGeometry(0.012, 0.045, 0.34), LIME, s * 0.62, 0.87, -0.06)
    // Spatbor melengkung
    for (const z of [-0.72, 0.72]) m.add(fender(), '#30373A', s * 0.78, 0.46, z)
    for (const z of [-0.5, -0.1, 0.4, 0.8]) m.add(new CylinderGeometry(0.018, 0.018, 0.012, 5), '#747D7E', s * 0.54, 1.003, z)
    // Rak pipa atas
    tube(m, FRAME, [[s * 0.55, 0.98, 0.86], [s * 0.55, 1.16, 0.84], [s * 0.55, 1.18, 0.4], [s * 0.55, 1.16, -0.08], [s * 0.55, 0.98, -0.12]], 0.02)
  }
  // Panel surya dengan sel
  m.add(rb(0.88, 0.045, 0.82, 0.012), '#8E9798', 0, 1.2, 0.36).add(new BoxGeometry(0.82, 0.02, 0.76), '#16304C', 0, 1.222, 0.36)
  for (let i = 0; i <= 4; i++) m.add(new BoxGeometry(0.008, 0.006, 0.76), '#93A5B3', -0.41 + i * 0.205, 1.235, 0.36).add(new BoxGeometry(0.82, 0.006, 0.008), '#93A5B3', 0, 1.235, -0.02 + i * 0.19)
  m.add(new BoxGeometry(0.98, 0.012, 0.14), LIME, 0, 1.0, -0.4)
  // Bemper pipa, winch, dan lampu bulat
  tube(m, DARK, [[-0.5, 0.52, -0.95], [-0.52, 0.55, -1.16], [-0.3, 0.6, -1.24], [0.3, 0.6, -1.24], [0.52, 0.55, -1.16], [0.5, 0.52, -0.95]], 0.034)
  tube(m, DARK, [[-0.3, 0.6, -1.24], [-0.28, 0.86, -1.2], [0.28, 0.86, -1.2], [0.3, 0.6, -1.24]], 0.024)
  m.add(rb(0.92, 0.17, 0.09, 0.03), DARK, 0, 0.72, -1.05)
  for (const s of [-1, 1]) for (const o of [0, 1]) {
    const x = s * (0.36 - o * 0.16), r = o ? 0.05 : 0.075
    m.add(new CylinderGeometry(r, r * 0.86, 0.07, 10).rotateX(-Math.PI / 2), '#5A6264', x, 0.73, -1.1).add(new SphereGeometry(r * 0.82, 10, 6).scale(1, 1, 0.35), '#FFF6DA', x, 0.73, -1.135)
  }
  m.add(new CylinderGeometry(0.06, 0.06, 0.3, 8).rotateZ(Math.PI / 2), METAL, 0, 0.55, -1.12)
  // Kepala kamera dengan gimbal
  m.add(new CylinderGeometry(0.075, 0.1, 0.12, 10), FRAME, 0, 1.04, -0.18); rod(m, FRAME, v(0, 1.05, -0.18), v(0, 1.42, -0.18), 0.036, 8)
  for (const s of [-1, 1]) m.add(rb(0.035, 0.2, 0.09, 0.015), FRAME, s * 0.195, 1.48, -0.2)
  m.add(rb(0.34, 0.2, 0.27, 0.05), DARK, 0, 1.5, -0.24).add(rb(0.36, 0.022, 0.32, 0.01), SHELL, 0, 1.615, -0.25)
  for (const [x, r] of [[-0.075, 0.066], [0.085, 0.045]] as const) m.add(new CylinderGeometry(r, r, 0.06, 10).rotateX(Math.PI / 2), '#141819', x, 1.5, -0.39).add(new SphereGeometry(r * 0.8, 10, 6).scale(1, 1, 0.4), '#24476B', x, 1.5, -0.415)
  // GPS, dudukan antena, kotak radio, dan kabel
  m.add(new CylinderGeometry(0.075, 0.085, 0.05, 10), SHELL, -0.4, 1.19, -0.16); m.add(rb(0.28, 0.12, 0.2, 0.025), '#2E3638', 0.32, 1.05, 0.88)
  for (const s of [-1, 1]) m.add(new CylinderGeometry(0.045, 0.06, 0.09, 8), METAL, s * 0.46, 1.2, 0.72)
  rod(m, '#1A1E1F', v(-0.46, 1.22, 0.72), v(-0.46, 2.0, 0.72), 0.013); m.add(new CylinderGeometry(0.024, 0.024, 0.22, 6), '#1A1E1F', -0.46, 1.36, 0.72)
  tube(m, '#15191A', [[0.32, 1.1, 0.8], [0.4, 1.28, 0.78], [0.46, 1.2, 0.76]], 0.012); tube(m, '#15191A', [[0, 1.4, -0.12], [0.12, 1.24, -0.02], [0.2, 1.17, 0.02], [0.24, 1.12, 0.3]], 0.012)
  // Peti muatan di belakang
  m.add(rb(0.62, 0.2, 0.28, 0.03), '#5F6D49', -0.1, 1.07, 0.93)
  for (const x of [-0.28, 0.08]) m.add(new BoxGeometry(0.035, 0.215, 0.295), '#1F2425', x, 1.07, 0.93)
  return m.build(false, true)
}

export function ugvAntenna(): BufferGeometry {
  const m = new Mesher()
  for (let i = 0; i < 4; i++) m.add(new TorusGeometry(0.026, 0.01, 4, 8).rotateX(Math.PI / 2), METAL, 0, 0.05 + i * 0.033, 0)
  rod(m, '#1A1E1F', v(0, 0.02, 0), v(0, 1.36, 0), 0.018)
  m.add(new CylinderGeometry(0.03, 0.03, 0.2, 12), LIME, 0, 1.4, 0).add(new SphereGeometry(0.03, 12, 8), LIME, 0, 1.5, 0)
  return m.build(false, true)
}

export function ugvWheel(): BufferGeometry {
  const m = new Mesher(), R = 0.42, W = 0.17
  const profile = [[0.25, -W * 0.82], [0.33, -W], [0.385, -W * 0.94], [0.402, -W * 0.7], [0.406, 0], [0.402, W * 0.7], [0.385, W * 0.94], [0.33, W], [0.25, W * 0.82]].map(([r, y]) => new Vector2(r!, y!))
  m.add(new LatheGeometry(profile, 26).rotateZ(Math.PI / 2), '#1D2021')
  // Kembang ban berselang-seling
  for (let i = 0; i < 14; i++) for (const s of [-1, 1]) {
    const a = ((i + (s > 0 ? 0.5 : 0)) / 14) * Math.PI * 2, g = new BoxGeometry(0.15, 0.036, 0.085).rotateY(s * 0.38).translate(s * 0.082, R - 0.006, 0)
    m.add(g, '#262A2B', 0, 0, 0, { x: a })
  }
  for (const s of [-1, 1]) {
    m.add(new TorusGeometry(0.255, 0.02, 5, 20).rotateY(Math.PI / 2), '#B4BAB8', s * 0.142, 0, 0)
    m.add(new CylinderGeometry(0.245, 0.245, 0.02, 20).rotateZ(Math.PI / 2), '#343B3D', s * 0.095, 0, 0)
    for (let i = 0; i < 6; i++) m.add(new BoxGeometry(0.035, 0.2, 0.062).translate(s * 0.125, 0.14, 0), '#AEB5B3', 0, 0, 0, { x: (i / 6) * Math.PI * 2 })
    m.add(new CylinderGeometry(0.07, 0.078, 0.06, 10).rotateZ(Math.PI / 2), '#8C9593', s * 0.135, 0, 0).add(new CylinderGeometry(0.036, 0.036, 0.075, 6).rotateZ(Math.PI / 2), LIME, s * 0.14, 0, 0)
  }
  return m.build(false, true)
}

export function multirotorBody(motor: number): BufferGeometry {
  const m = new Mesher()
  m.add(rb(0.58, 0.2, 0.98, 0.08), '#262C2E', 0, 0.44, 0).add(rb(0.62, 0.16, 0.9, 0.075), SHELL, 0, 0.6, 0.02).add(rb(0.3, 0.07, 0.42, 0.03), DIM, 0, 0.7, 0.14)
  m.add(rb(0.44, 0.02, 0.16, 0.008), LIME, 0, 0.685, -0.3).add(new CylinderGeometry(0.075, 0.085, 0.05, 10), DARK, 0, 0.75, 0.16)
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    rod(m, FRAME, v(sx * 0.16, 0.5, sz * 0.16), v(sx * motor, 0.52, sz * motor), 0.045, 8)
    m.add(new CylinderGeometry(0.105, 0.12, 0.17, 12), '#1D2223', sx * motor, 0.57, sz * motor).add(new CylinderGeometry(0.09, 0.09, 0.07, 12), sz < 0 ? LIME : METAL, sx * motor, 0.68, sz * motor)
    m.add(new SphereGeometry(0.035, 6, 4), sz < 0 ? '#FF6A55' : '#8CF7B0', sx * motor, 0.45, sz * motor)
  }
  for (const s of [-1, 1]) { tube(m, '#2A3032', [[s * 0.22, 0.38, -0.3], [s * 0.36, 0.16, -0.34], [s * 0.42, 0.02, -0.52], [s * 0.42, 0.02, 0], [s * 0.42, 0.02, 0.52], [s * 0.36, 0.16, 0.34], [s * 0.22, 0.38, 0.3]], 0.021) }
  // Gimbal kamera dan antena radio
  m.add(rb(0.26, 0.05, 0.18, 0.02), DARK, 0, 0.33, -0.36).add(new SphereGeometry(0.125, 12, 8), '#1D2223', 0, 0.22, -0.4).add(new CylinderGeometry(0.066, 0.066, 0.05, 10).rotateX(Math.PI / 2), '#5B6466', 0, 0.21, -0.52).add(new SphereGeometry(0.05, 8, 6).scale(1, 1, 0.4), '#24476B', 0, 0.21, -0.545)
  for (const s of [-1, 1]) rod(m, '#16191A', v(s * 0.16, 0.66, 0.42), v(s * 0.3, 1.02, 0.62), 0.014)
  return m.build(false, true)
}

/** Sayap meruncing dengan penampang aerofoil. */
function wing(span: number, root: number, tip: number, sweep: number, thick: number): BufferGeometry {
  const foil: [number, number][] = [[0, 0], [0.03, 0.42], [0.12, 0.8], [0.3, 1], [0.55, 0.78], [0.8, 0.36], [1, 0.02], [0.8, -0.12], [0.45, -0.3], [0.12, -0.34], [0.03, -0.22]]
  const p: number[] = [], n: number[] = [], S = 10
  const at = (i: number, k: number): Vector3 => { const u = -1 + (2 * i) / S, q = Math.abs(u), c = root + (tip - root) * q, [x, y] = foil[(k + foil.length) % foil.length]!; return v(u * span / 2, y * thick * (c / root) + q * q * 0.05, x * c - root * 0.32 + q * sweep) }
  const nor = (i: number, k: number) => { const a = at(i, k + 1).sub(at(i, k - 1)); return v(0, -a.z, a.y).normalize().multiplyScalar(-1) }
  for (let i = 0; i < S; i++) for (let k = 0; k < foil.length; k++) {
    const [a, b, c, d] = [at(i, k), at(i + 1, k), at(i, k + 1), at(i + 1, k + 1)], [na, nb, nc, nd] = [nor(i, k), nor(i + 1, k), nor(i, k + 1), nor(i + 1, k + 1)]
    for (const [q, m] of [[a, na], [c, nc], [b, nb], [b, nb], [c, nc], [d, nd]] as const) { p.push(q.x, q.y, q.z); n.push(m.x, m.y, m.z) }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3))
  return g
}

export function fixedwingBody(): BufferGeometry {
  const m = new Mesher(), hull = [[0.0, -0.92], [0.09, -0.9], [0.15, -0.8], [0.19, -0.55], [0.205, -0.2], [0.19, 0.2], [0.14, 0.6], [0.085, 1.0], [0.05, 1.34], [0, 1.36]].map(([r, z]) => new Vector2(r!, z!))
  m.add(new LatheGeometry(hull, 18).rotateX(Math.PI / 2), SHELL, 0, 0.36, 0)
  m.add(new LatheGeometry([[0.0, 0], [0.05, 0.02], [0.1, 0.1], [0.12, 0.2]].map(([r, z]) => new Vector2(r!, z!)), 14).rotateX(Math.PI / 2), LIME, 0, 0.36, -1.08)
  m.add(wing(3.35, 0.48, 0.27, 0.1, 0.062), SHELL, 0, 0.5, -0.12)
  for (const s of [-1, 1]) {
    m.add(rb(0.24, 0.05, 0.28, 0.02), LIME, s * 1.6, 0.56, -0.05).add(rb(0.03, 0.2, 0.3, 0.014), DIM, s * 1.68, 0.63, -0.02, { z: -s * 0.2 })
    m.add(new BoxGeometry(0.62, 0.006, 0.012), '#5B6466', s * 1.12, 0.556, 0.1).add(new BoxGeometry(0.5, 0.006, 0.01), '#7C8587', s * 0.5, 0.566, 0.12)
    for (const x of [0.36, 0.78, 1.4]) m.add(new BoxGeometry(0.008, 0.005, 0.3), '#9AA2A1', s * x, 0.572, -0.08)
    m.add(new SphereGeometry(0.03, 6, 4), s < 0 ? '#FF6A55' : '#8CF7B0', s * 1.72, 0.56, -0.16)
  }
  m.add(new BoxGeometry(0.44, 0.006, 0.16), LIME, 0, 0.574, -0.1)
  m.add(wing(1.12, 0.3, 0.2, 0.06, 0.03), SHELL, 0, 0.42, 1.2)
  const fin = new Shape(); fin.moveTo(0, 0); fin.lineTo(0.36, 0); fin.lineTo(0.4, 0.5); fin.lineTo(0.22, 0.5); fin.closePath()
  m.add(new ExtrudeGeometry(fin, { depth: 0.022, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).translate(-0.05, 0, -0.011).rotateY(-Math.PI / 2), SHELL, 0, 0.42, 1.0).add(rb(0.05, 0.1, 0.2, 0.012), LIME, 0, 0.9, 1.3)
  // Kaca elektronik, bola kamera, dan antena
  m.add(new SphereGeometry(0.15, 12, 8).scale(0.85, 0.62, 1.7), '#1B2A35', 0, 0.5, -0.5).add(new SphereGeometry(0.1, 12, 8), DARK, 0, 0.16, -0.42).add(new SphereGeometry(0.045, 8, 6), '#24476B', 0, 0.12, -0.5)
  rod(m, '#16191A', v(0, 0.54, 0.45), v(0, 0.86, 0.55), 0.012)
  return m.build(false, true)
}
