import { InstancedMesh, Matrix4, Mesh, Scene, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { m03 } from '../../content/m03'
import { training } from '../../content/training'
import { AmbientLife, DOWNWASH_MAX_AGL, ImpactBurst, PaddySpray, RotorDownwash, WaterSplash } from '../../src/rendering/effects'
import { Mesher } from '../../src/rendering/mesher'
import { paintStructure } from '../../src/rendering/models'
import { createWorld } from '../../src/rendering/world'
import { getLevelTerrainHazards, sampleTerrainBump } from '../../src/world/fissures'

describe('Diorama', () => {
  it('genteng dan kasau rumah tetap di dalam volume bangunan', () => {
    for (const s of m01.level.structures.filter((s) => s.kind === 'house')) {
      const m = new Mesher()
      paintStructure(m, s, m01.level)
      const mesh = m.build()
      mesh.computeBoundingBox()
      const { min, max } = mesh.boundingBox!
      expect(min.x).toBeGreaterThanOrEqual(s.x0 - 0.001)
      expect(min.z).toBeGreaterThanOrEqual(s.z0 - 0.001)
      expect(max.x).toBeLessThanOrEqual(s.x1 + 0.001)
      expect(max.z).toBeLessThanOrEqual(s.z1 + 0.001)
      expect(max.y).toBeLessThanOrEqual(s.height + 0.001)
      mesh.dispose()
    }
  })

  it('arus dan riak mengikuti batas sungai sepanjang arena', () => {
    const river = m03.level.structures.find((s) => s.kind === 'river')!
    const m = new Mesher()
    paintStructure(m, river, m03.level)
    const mesh = m.build()
    mesh.computeBoundingBox()
    expect(mesh.boundingBox!.min.z).toBe(river.z0)
    expect(mesh.boundingBox!.max.z).toBe(river.z1)
    mesh.dispose()
  })

  it('dunia M01 dan M03 membangun permukaan air animasi dan menghormati mode tenang', () => {
    for (const level of [m01.level, m03.level]) {
      const world = createWorld(level, 0.35, false)
      expect(world.group.children.length).toBeGreaterThan(3)
      expect(() => world.update(1.5, false)).not.toThrow()
      expect(() => world.update(2.5, true)).not.toThrow()
      world.dispose()
    }
  })

  it('downwash multirotor hanya aktif di bawah batas ketinggian rendah dan mati saat terlalu tinggi', () => {
    const scene = new Scene()
    const wash = new RotorDownwash(scene)
    const activeCount = () => {
      const m = new Matrix4()
      const s = new Vector3()
      let n = 0
      for (const child of scene.children) {
        if (!(child instanceof InstancedMesh)) continue
        for (let i = 0; i < child.count; i++) {
          child.getMatrixAt(i, m)
          s.setFromMatrixScale(m)
          if (s.x > 0.01) n++
        }
      }
      return n
    }

    // Ketinggian di atas ambang tidak boleh memunculkan partikel.
    const vortex = scene.children.find((c): c is Mesh => c instanceof Mesh && !(c instanceof InstancedMesh))!
    for (let i = 0; i < 20; i++) wash.update({ x: 10, z: 10, surfaceY: 0, agl: DOWNWASH_MAX_AGL + 4, overWater: true }, 40)
    expect(activeCount()).toBe(0)
    expect(vortex.visible).toBe(false)

    // Ketinggian rendah memunculkan hembusan terbatas + cakram pusaran di atas tanah, sawah, maupun air.
    for (let i = 0; i < 16; i++) wash.update({ x: 10, z: 10, surfaceY: 0, agl: 9, overWater: true }, 40)
    const lowCount = activeCount()
    expect(lowCount).toBeGreaterThan(0)
    expect(lowCount).toBeLessThanOrEqual(22)
    expect(vortex.visible).toBe(true)

    // Naik lagi ke atas ambang: efek lama meluruh habis dan tidak bertambah lagi.
    for (let i = 0; i < 40; i++) wash.update({ x: 10, z: 10, surfaceY: 0, agl: DOWNWASH_MAX_AGL + 8, overWater: false }, 40)
    expect(activeCount()).toBe(0)
    expect(vortex.visible).toBe(false)
  })

  it('percikan sawah, lubang gempa, buih tenggelam, dan ambient life aktif serta bersih saat di-clear', () => {
    for (const level of [m01.level, m03.level, training.level]) {
      const hazards = getLevelTerrainHazards(level)
      expect(hazards.fissures.length).toBeGreaterThanOrEqual(2)
      expect(hazards.fissures.length).toBeLessThanOrEqual(16)
      expect(hazards.potholes.length).toBeGreaterThan(2)
      const firstHole = hazards.potholes[0]!
      const hit = sampleTerrainBump(level, { x: firstHole.x, z: firstHole.z })
      expect(hit).not.toBeNull()
      expect(hit!.intensity).toBeGreaterThan(0.4)
    }

    const scene = new Scene()
    const paddy = new PaddySpray(scene)
    const splash = new WaterSplash(scene)
    const impact = new ImpactBurst(scene)
    const ambient = new AmbientLife(scene)
    paddy.update({ x: 20, z: 20, heading: 0, speed: 8, boosting: false }, 50)
    splash.plunge(240, 300, Math.PI / 2, 7)
    splash.sinkTrail(241, 301, 0.4, 60)
    splash.update(null, 50)
    impact.bump(50, 50, 0, 0.8)
    impact.update(50)
    ambient.update(50, 50, 50, false)

    const countVisible = () => {
      const m = new Matrix4()
      const s = new Vector3()
      let n = 0
      for (const child of scene.children) {
        if (!(child instanceof InstancedMesh) || !child.visible) continue
        for (let i = 0; i < child.count; i++) {
          child.getMatrixAt(i, m)
          s.setFromMatrixScale(m)
          if (s.x > 0.01) n++
        }
      }
      return n
    }
    expect(countVisible()).toBeGreaterThan(40)
    ambient.update(50, 50, 50, true)
    paddy.clear()
    splash.clear()
    impact.clear()
    expect(countVisible()).toBe(0)
  })

  it('percikan air UGV dan serpihan benturan aktif lalu meluruh bersih', () => {
    const scene = new Scene()
    const splash = new WaterSplash(scene)
    const impact = new ImpactBurst(scene)
    splash.burst(140, 180, 0, 8)
    splash.update({ x: 140, z: 179, heading: 0, speed: 6.5, boosting: false }, 50)
    impact.fire(120, 173, 0, 1, 0.85, 'concrete')
    impact.fire(100, 100, 1, 0, 0.6, 'wood')
    impact.scrape(120, 173, 3, 0, 'metal')
    impact.update(50)

    const countVisible = () => {
      const m = new Matrix4()
      const s = new Vector3()
      let n = 0
      for (const child of scene.children) {
        if (!(child instanceof InstancedMesh)) continue
        for (let i = 0; i < child.count; i++) {
          child.getMatrixAt(i, m)
          s.setFromMatrixScale(m)
          if (s.x > 0.01) n++
        }
      }
      return n
    }
    expect(countVisible()).toBeGreaterThan(15)
    splash.clear()
    impact.clear()
    expect(countVisible()).toBe(0)
  })
})
