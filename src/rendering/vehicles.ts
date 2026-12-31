import { CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type BufferGeometry } from 'three'
import type { UavType } from '../core/types'
import { tokens as t } from '../ui/theme'
import { createVehicleMaterial, getContactShadowTexture } from './materials'
import { Mesher } from './mesher'

const DARK = '#2B302C'
const FRAME = '#4B524C'
const SHELL = '#F4F1E7'
const SHELL_DIM = '#D9D6CA'

const solid = (geometry: BufferGeometry): Mesh => {
  const mesh = new Mesh(geometry, createVehicleMaterial())
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** body bersandar saat berbelok dan mengerem, roda tetap menapak, antena melentur mengikuti gerak. */
export interface UgvModel {
  group: Group
  body: Mesh
  wheels: Mesh[]
  antenna: Group
  brakeLights: MeshBasicMaterial
  contactShadow: Mesh<PlaneGeometry, MeshBasicMaterial>
}

/** Badan kotak terang, empat roda gelap, antena lentur, dan pita arah lime. Menghadap −Z. */
export function createUgv(): UgvModel {
  const group = new Group()
  const body = solid(new Mesher()
    .box(FRAME, 0, 0.42, 0, 1.0, 0.2, 2.1)
    .box(SHELL, 0, 0.6, 0.18, 1.36, 0.42, 1.5)
    .box(SHELL, 0, 0.6, -0.72, 1.16, 0.26, 0.5, { x: 0.12 })
    .box(SHELL_DIM, 0, 1.02, 0.36, 0.98, 0.2, 0.92)
    .box('#34506B', 0, 1.22, 0.36, 0.86, 0.04, 0.8) // panel surya
    .box(t.signal, 0, 1.022, -0.34, 1.1, 0.03, 0.2)
    .box(DARK, 0, 0.66, -1.0, 0.86, 0.14, 0.1)
    .box('#FFF3C9', -0.34, 0.72, -1.03, 0.2, 0.1, 0.08).box('#FFF3C9', 0.34, 0.72, -1.03, 0.2, 0.1, 0.08)
    .cylinder(FRAME, 0, 1.0, -0.18, 0.07, 0.09, 0.42, 6).box(DARK, 0, 1.4, -0.24, 0.36, 0.2, 0.26) // kamera
    .cylinder(DARK, -0.46, 1.2, 0.72, 0.025, 0.04, 0.8, 5)
    .build())
  // Antena radio utama dipisah agar bisa melentur saat akselerasi, rem, belok, dan melewati lubang gempa.
  const antenna = new Group()
  antenna.position.set(0.46, 1.2, 0.72)
  antenna.add(solid(new Mesher().cylinder(DARK, 0, 0, 0, 0.025, 0.04, 1.35, 5).box(t.signal, 0, 1.32, 0, 0.13, 0.13, 0.13).build()))
  body.add(antenna)
  // Lampu rem belakang menyala terang saat UGV mengerem atau mundur.
  const brakeLights = new MeshBasicMaterial({ color: '#632622' })
  const tailBar = new Mesh(new Mesher().box('#FFFFFF', -0.44, 0.72, 0.94, 0.24, 0.1, 0.05).box('#FFFFFF', 0.44, 0.72, 0.94, 0.24, 0.1, 0.05).build(), brakeLights)
  body.add(tailBar)
  group.add(body)

  // Bayangan kontak lembut di bawah bodi UGV agar kendaraan terasa menapak mantap pada semua preset grafis.
  const contactShadow = new Mesh(
    new PlaneGeometry(2.55, 3.15).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: getContactShadowTexture(), transparent: true, opacity: 0.56, depthWrite: false }),
  )
  contactShadow.position.y = 0.085
  contactShadow.renderOrder = 1
  group.add(contactShadow)

  const wheels = ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([sx, sz]) => {
    const wheel = solid(new Mesher()
      .add(new CylinderGeometry(0.42, 0.42, 0.34, 12).rotateZ(Math.PI / 2), DARK)
      .add(new CylinderGeometry(0.2, 0.2, 0.36, 8).rotateZ(Math.PI / 2), '#A9AFA8')
      .box('#6D746E', 0, -0.05, 0, 0.37, 0.1, 0.7)
      .build())
    wheel.position.set(sx * 0.78, 0.42, sz * 0.72)
    wheel.rotation.order = 'YXZ'
    group.add(wheel)
    return wheel
  })
  group.scale.setScalar(1.25)
  return { group, body, wheels, antenna, brakeLights, contactShadow }
}

/** still tampil saat rotor diam. blur dan disc menggantikannya saat berputar, sedangkan hub selalu tajam. */
export interface RotorModel { group: Group, still: Mesh, blur: Mesh, disc: Mesh, spin: 1 | -1 }
export interface UavModel { group: Group, rotors: RotorModel[] }

/** Baling-baling dua bilah: satu batang menerus melewati hub. */
function rotor(radius: number, spin: 1 | -1, color: string): RotorModel {
  const group = new Group()
  const bar = new Mesher().box(color, 0, 0, 0, radius * 2, 0.03, radius * 0.19).build()
  const still = solid(bar)
  const blur = new Mesh(bar, new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false }))
  const disc = new Mesh(new CircleGeometry(radius, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: t.ink, transparent: true, opacity: 0.26, depthWrite: false }))
  const hub = solid(new Mesher().cylinder(DARK, 0, -0.03, 0, radius * 0.1, radius * 0.13, 0.1, 8).build())
  group.add(still, blur, disc, hub)
  const model = { group, still, blur, disc, spin }
  setSpinning(model, false)
  return model
}

function setSpinning(r: RotorModel, on: boolean): void {
  r.still.visible = !on
  r.blur.visible = r.disc.visible = on
}

/** Dipanggil tiap bingkai. Tidak membuat objek baru. */
export function spinRotors(model: UavModel, airborne: boolean, dtMs: number): void {
  for (const r of model.rotors) {
    if (r.disc.visible !== airborne) setSpinning(r, airborne)
    if (airborne) r.group.rotateY(r.spin * dtMs * 0.045)
  }
}

/** Jarak hub ke motor pada tiap sumbu, satuan lokal model. */
const MOTOR = 0.95

export function createUavModel(type: UavType): UavModel {
  const group = new Group()
  const rotors: RotorModel[] = []
  if (type === 'multirotor') {
    const m = new Mesher()
      .box(DARK, 0, 0.3, 0, 0.62, 0.24, 1.0)
      .box(SHELL, 0, 0.5, 0, 0.7, 0.2, 1.08)
      .box(t.signal, 0, 0.7, -0.3, 0.5, 0.03, 0.28)
      .blob(DARK, 0, 0.22, -0.42, 0.34, 0.3, 0.34)
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      // Lengan dari hub ke motor. Rotasi Y positif Three.js memutar +X ke −Z, jadi sudutnya atan2(−z, x).
      m.box(FRAME, (sx * MOTOR) / 2, 0.5, (sz * MOTOR) / 2, Math.hypot(MOTOR, MOTOR), 0.09, 0.12, { y: Math.atan2(-sz, sx) })
      m.box(SHELL_DIM, (sx * MOTOR) / 2, 0.59, (sz * MOTOR) / 2, Math.hypot(MOTOR, MOTOR), 0.02, 0.05, { y: Math.atan2(-sz, sx) }) // terbaca di pad gelap
      m.cylinder(sz < 0 ? t.signal : SHELL, sx * MOTOR, 0.46, sz * MOTOR, 0.12, 0.14, 0.26, 8)
      m.box(DARK, sx * 0.36, 0, sz * 0.3, 0.05, 0.34, 0.05)
      const r = rotor(0.62, sx === sz ? 1 : -1, SHELL_DIM) // motor diagonal berputar searah
      r.group.position.set(sx * MOTOR, 0.76, sz * MOTOR)
      r.group.rotation.y = Math.atan2(-sz, sx) + Math.PI / 2 // bilah diam melintang terhadap lengan
      rotors.push(r)
      group.add(r.group)
    }
    for (const sx of [-1, 1]) m.box(DARK, sx * 0.36, 0, 0, 0.06, 0.05, 1.1)
    group.add(solid(m.build()))
    group.scale.setScalar(2)
  } else {
    group.add(solid(new Mesher()
      .add(new CylinderGeometry(0.16, 0.2, 1.1, 8).rotateX(Math.PI / 2), SHELL, 0, 0.34, -0.1)
      .add(new CylinderGeometry(0.02, 0.16, 0.42, 8).rotateX(-Math.PI / 2), t.signal, 0, 0.34, -0.86)
      .add(new CylinderGeometry(0.2, 0.07, 0.9, 8).rotateX(Math.PI / 2), SHELL_DIM, 0, 0.36, 0.9)
      .box(SHELL, 0, 0.46, -0.12, 3.3, 0.06, 0.46)
      .box(t.signal, -1.5, 0.47, -0.12, 0.34, 0.07, 0.47).box(t.signal, 1.5, 0.47, -0.12, 0.34, 0.07, 0.47)
      .box(FRAME, 0, 0.47, 0.1, 2.9, 0.045, 0.08)
      .box(SHELL, 0, 0.42, 1.2, 1.1, 0.05, 0.28)
      .box(SHELL, 0, 0.4, 1.22, 0.05, 0.46, 0.3, { x: -0.12 }).box(t.signal, 0, 0.78, 1.24, 0.06, 0.12, 0.28)
      .box(DARK, 0, 0.5, -0.36, 0.2, 0.1, 0.34)
      .build()))
    const r = rotor(0.36, 1, DARK)
    r.group.rotation.x = Math.PI / 2
    r.group.position.set(0, 0.34, -1.08)
    group.add(r.group)
    rotors.push(r)
    group.scale.setScalar(3.6)
  }
  return { group, rotors }
}
