import { CircleGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type BufferGeometry } from 'three'
import type { UavType } from '../core/types'
import { tokens as t } from '../ui/theme'
import { createVehicleMaterial, getContactShadowTexture } from './materials'
import { Mesher } from './mesher'
import { fixedwingBody, multirotorBody, ugvAntenna, ugvBody, ugvWheel } from './vehicle-bodies'

const DARK = '#2B302C'
const SHELL_DIM = '#D9D6CA'

/** dirt 0…1 mengatur debu dan lumpur pada bodi. */
const solid = (geometry: BufferGeometry, dirt = 0.1): Mesh => {
  const mesh = new Mesh(geometry, createVehicleMaterial(dirt))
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
  const body = solid(ugvBody(), 0.75)
  // Antena radio utama dipisah agar bisa melentur saat akselerasi, rem, belok, dan melewati lubang gempa.
  const antenna = new Group()
  antenna.position.set(0.46, 1.2, 0.72)
  antenna.add(solid(ugvAntenna(), 0))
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

  const wheelShape = ugvWheel()
  const wheels = ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([sx, sz]) => {
    const wheel = solid(wheelShape, 0.6)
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
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const r = rotor(0.62, sx === sz ? 1 : -1, SHELL_DIM) // motor diagonal berputar searah
      r.group.position.set(sx * MOTOR, 0.76, sz * MOTOR)
      r.group.rotation.y = Math.atan2(-sz, sx) + Math.PI / 2 // bilah diam melintang terhadap lengan
      rotors.push(r)
      group.add(r.group)
    }
    group.add(solid(multirotorBody(MOTOR), 0.12))
    group.scale.setScalar(2)
  } else {
    group.add(solid(fixedwingBody(), 0.1))
    const r = rotor(0.36, 1, DARK)
    r.group.rotation.x = Math.PI / 2
    r.group.position.set(0, 0.34, -1.08)
    group.add(r.group)
    rotors.push(r)
    group.scale.setScalar(3.6)
  }
  return { group, rotors }
}
