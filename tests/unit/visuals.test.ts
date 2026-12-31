import { Box3, InstancedMesh, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry, type Object3D } from 'three'
import { describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { m06 } from '../../content/m06'
import { smallGeometries, treeGeometries } from '../../src/rendering/foliage'
import { createUavModel, createUgv } from '../../src/rendering/vehicles'
import { createWorld } from '../../src/rendering/world'
import { YAGI_DROP_M, createRadioMast } from '../../src/rendering/yagi'
import { heightAt } from '../../src/world/relief'

const triangles = (g: BufferGeometry): number => (g.index?.count ?? g.getAttribute('position').count) / 3
const total = (root: Object3D): number => {
  let n = 0
  root.traverse((o) => { if (o instanceof Mesh) n += triangles(o.geometry) })
  return n
}
const finite = (g: BufferGeometry): boolean => ['position', 'normal', 'color'].every((k) => Array.from(g.getAttribute(k).array).every(Number.isFinite))

describe('Anggaran geometri (ASSET_GUIDE)', () => {
  it('pohon paling banyak 500 segitiga, tanaman kecil 200, tanpa nilai rusak', () => {
    for (const g of treeGeometries()) { expect(triangles(g)).toBeLessThanOrEqual(500); expect(finite(g)).toBe(true) }
    for (const g of smallGeometries()) { expect(triangles(g)).toBeLessThanOrEqual(200); expect(finite(g)).toBe(true) }
  })

  it('tiap kendaraan paling banyak 12 ribu segitiga', () => {
    for (const model of [createUgv(), createUavModel('multirotor'), createUavModel('fixedwing')]) expect(total(model.group)).toBeLessThanOrEqual(12_000)
  })
})

describe('Tiang Yagi posko', () => {
  const mast = m01.level.structures.find((s) => s.kind === 'mast')!

  it('menara tetap di dalam volume tabrakan dan antena berada di ujung link posko', () => {
    const { group, head } = createRadioMast(mast, new MeshStandardMaterial())
    group.updateMatrixWorld(true)
    const { min, max } = new Box3().setFromObject(group.children[0]!)
    expect(min.x).toBeGreaterThanOrEqual(mast.x0 - 0.01)
    expect(max.x).toBeLessThanOrEqual(mast.x1 + 0.01)
    expect(min.z).toBeGreaterThanOrEqual(mast.z0 - 0.01)
    expect(max.z).toBeLessThanOrEqual(mast.z1 + 0.01)
    expect(max.y).toBeLessThanOrEqual(mast.height)
    expect(head.getWorldPosition(new Vector3()).y).toBeCloseTo((mast.base ?? 0) + mast.height - YAGI_DROP_M)
  })

  it('boom mengarah ke UAV, kembali saat mendarat, dan langsung mengarah pada mode tenang', () => {
    const world = createWorld(m01.level, 0.35, false)
    const heads: Object3D[] = []
    world.group.traverse((o) => { if (o.name === 'yagi') heads.push(o) })
    expect(heads).toHaveLength(1)
    const head = heads[0]!
    const at = { x: mast.x0 + 60, z: mast.z0 + 35 }
    const error = () => {
      const centre = head.parent!.position
      const boom = new Vector3(0, 0, -1).applyEuler(head.rotation)
      return boom.angleTo(new Vector3(at.x - centre.x, 0, at.z - centre.z))
    }
    world.aimMast(at, 16, false)
    expect(error()).toBeGreaterThan(0.2) // berputar bertahap, bukan melompat
    for (let i = 0; i < 300; i++) world.aimMast(at, 16, false)
    expect(error()).toBeLessThan(0.01)
    world.aimMast(null, 16, true)
    expect(error()).toBeGreaterThan(0.2)
    world.aimMast(at, 0, true)
    expect(error()).toBeLessThan(0.01)
    world.dispose()
  })
})

describe('Bayangan kontak', () => {
  it('satu draw call dan mengikuti tanah, termasuk di bukit', () => {
    for (const level of [m01.level, m06.level]) {
      const world = createWorld(level, 0.35, false)
      const found = world.group.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh && o.geometry.hasAttribute('shape'))
      expect(found).toHaveLength(1)
      const mesh = found[0]!
      const p = mesh.instanceMatrix.array
      expect(mesh.count).toBeGreaterThan(50)
      for (let i = 0; i < mesh.count; i++) {
        const [x, y, z] = [p[i * 16 + 12]!, p[i * 16 + 13]!, p[i * 16 + 14]!]
        const above = y - heightAt(level, x, z)
        expect(above).toBeGreaterThan(0)
        expect(above).toBeLessThan(0.35)
      }
      world.dispose()
    }
  })
})
