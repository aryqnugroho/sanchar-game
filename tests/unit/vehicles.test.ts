import { Box3, Color, Mesh, Vector3, type Object3D } from 'three'
import { describe, expect, it } from 'vitest'
import { createUavModel, spinRotors } from '../../src/rendering/vehicles'

/** Titik sudut model per warna, dalam koordinat model sebelum skala. */
function vertices(root: Object3D, hex: string): Vector3[] {
  const want = new Color(hex)
  const out: Vector3[] = []
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    if (!(o instanceof Mesh) || !o.geometry.hasAttribute('color')) return
    const [p, c] = [o.geometry.getAttribute('position'), o.geometry.getAttribute('color')]
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(c.getX(i) - want.r) + Math.abs(c.getY(i) - want.g) + Math.abs(c.getZ(i) - want.b) > 1e-3) continue
      out.push(root.worldToLocal(new Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)))
    }
  })
  return out
}

describe('A01: geometri multirotor', () => {
  const model = createUavModel('multirotor')
  const arms = vertices(model.group, '#4B524C')

  it.each([0, 1, 2, 3])('lengan %i menerus dari badan sampai motor', (i) => {
    const motor = model.rotors[i]!.group.position
    const reach = Math.hypot(motor.x, motor.z)
    const [ux, uz] = [motor.x / reach, motor.z / reach]
    // Sudut lengan yang berada di kuadran motor ini, dinyatakan sepanjang dan melintang garis hub–motor.
    const mine = arms.filter((v) => v.x * ux + v.z * uz > 0.2 && Math.sign(v.x) === Math.sign(motor.x) && Math.sign(v.z) === Math.sign(motor.z))
    expect(mine.length).toBeGreaterThan(0)
    for (const v of mine) expect(Math.abs(v.x * -uz + v.z * ux)).toBeLessThan(0.08)
    const tip = Math.max(...mine.map((v) => v.x * ux + v.z * uz))
    expect(Math.abs(tip - reach)).toBeLessThan(0.14) // di dalam jari-jari motor
  })

  it('pangkal keempat lengan berada di dalam badan', () => {
    const inner = arms.filter((v) => Math.hypot(v.x, v.z) < 0.3)
    expect(inner.length).toBeGreaterThanOrEqual(4)
    const body = new Box3().setFromPoints(vertices(model.group, '#F4F1E7').filter((v) => Math.hypot(v.x, v.z) < 0.75))
    for (const v of inner) expect(v.x > body.min.x && v.x < body.max.x && v.z > body.min.z && v.z < body.max.z).toBe(true)
  })

  it('hanya motor diagonal yang berputar searah', () => {
    const [a, b, c, d] = model.rotors
    for (const r of model.rotors) for (const q of model.rotors) {
      const diagonal = r.group.position.x === -q.group.position.x && r.group.position.z === -q.group.position.z
      if (r !== q) expect(r.spin === q.spin).toBe(diagonal)
    }
    expect(a!.spin + b!.spin + c!.spin + d!.spin).toBe(0)
  })
})

describe.each(['multirotor', 'fixedwing'] as const)('A06: baling-baling %s', (type) => {
  it('dua bilah segaris, solid saat diam dan berupa disk saat terbang', () => {
    const model = createUavModel(type)
    for (const r of model.rotors) {
      r.still.geometry.computeBoundingBox()
      const size = r.still.geometry.boundingBox!.getSize(new Vector3())
      expect(size.z).toBeLessThan(size.x * 0.2) // satu batang, bukan silang
      expect([r.still.visible, r.disc.visible]).toEqual([true, false])
    }
    spinRotors(model, true, 16)
    for (const r of model.rotors) expect([r.still.visible, r.disc.visible, r.blur.visible]).toEqual([false, true, true])
    spinRotors(model, false, 16)
    for (const r of model.rotors) expect([r.still.visible, r.disc.visible]).toEqual([true, false])
  })
})
