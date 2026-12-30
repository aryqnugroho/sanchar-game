import { describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { m03 } from '../../content/m03'
import { Mesher } from '../../src/rendering/mesher'
import { paintStructure } from '../../src/rendering/models'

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
})
