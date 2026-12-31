import { beforeAll, describe, expect, it } from 'vitest'
import { missions } from '../../content/missions'
import { createRfGeometry } from '../../src/world/geometry'
import { initPhysics } from '../../src/world/physics'
import { heightAt } from '../../src/world/relief'
import { complete, route } from './driver'
import { solve } from './solve'

beforeAll(initPhysics)

describe('T15: sektor berbukit dan bercuaca', () => {
  const cases = missions.filter((m) => m.conditions).flatMap((m) => m.uavOptions.map((uav) => [m.id, uav, m] as const))

  it.each(cases)('%s dengan %s selesai dengan sisa waktu', (_, uav, m) => {
    const run = solve(m, uav)
    expect(complete(run)).toBe(true)
    expect(run.tick / 60, 'waktu selesai').toBeLessThan((m.deadlineMs / 1000) * 0.72)
  })

  it('M06: bukit memutus radio N1 dari kaki timur, dan rutenya memang menanjak', () => {
    const { level } = missions.find((m) => m.id === 'M06')!
    const heights = route(level, level.spawn, { x: 265, z: 243 }).map((p) => heightAt(level, p.x, p.z))
    expect(Math.max(...heights)).toBeGreaterThan(28)
    const [, , east] = level.nodes
    expect(createRfGeometry(level.structures, level.relief).hits({ x: 122, y: 1, z: 200 }, { ...east!, y: 1 }).some((h) => h.material === 'hill')).toBe(true)
  })
})
