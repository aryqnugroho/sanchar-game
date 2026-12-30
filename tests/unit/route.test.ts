import { describe, expect, it } from 'vitest'
import { missions } from '../../content/missions'
import { planRoute } from '../../src/world/route'

describe('rencana rute briefing', () => {
  it.each(missions.map((m) => [m.id, m] as const))('%s: bersambung, bebas rintangan, dan berakhir di sekitar tiap area', (_, m) => {
    const { order, legs } = planRoute(m)
    expect([...order].sort()).toEqual([1, 2, 3])
    let last = { x: m.level.spawn.x, z: m.level.spawn.z }
    for (const leg of legs) {
      expect(leg.points[0]).toEqual(last)
      for (const p of leg.points.slice(1)) {
        expect(m.level.structures.some((s) => s.collider && p.x > s.x0 && p.x < s.x1 && p.z > s.z0 && p.z < s.z1)).toBe(false)
      }
      last = leg.points.at(-1)!
      const { area } = m.level.nodes.find((n) => n.id === leg.to)!
      // N3 pada M03 berada di seberang sungai, sehingga rute berhenti di tepi terdekat.
      expect(Math.hypot(last.x - area.x, last.z - area.z)).toBeLessThan(m.id === 'M03' && leg.to === 3 ? 45 : 18)
    }
  })

  it('mendahulukan node bertenggat dan mengakhirkan node yang menunggu inspeksi kedua', () => {
    expect(planRoute(missions.find((m) => m.id === 'M05')!).order[0]).toBe(3)
    expect(planRoute(missions.find((m) => m.id === 'M02')!).order[2]).toBe(1)
  })
})
