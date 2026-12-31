import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { missions } from '../../content/missions'
import type { UavType } from '../../src/core/types'
import { initPhysics } from '../../src/world/physics'
import { solve } from './solve'

beforeAll(initPhysics)

/** Sidik jari event, skor, dan energi sebelum medan berbukit dan cuaca ditambahkan pada v1.3. */
const BEFORE: Record<string, string> = {
  'M01/multirotor': '71114fc1259abed2',
  'M02/multirotor': '3295ded29fa1fabc',
  'M03/multirotor': '16b3c8c3b73689d5',
  'M04/fixedwing': 'c7b95bd8c0012b2a',
  'M05/multirotor': '8c7eba1b0bc9e33c',
  'M05/fixedwing': '1d5d843b7eaf4cb5',
}

describe('misi lama tidak berubah oleh medan dan cuaca v1.3', () => {
  const cases = missions.slice(0, 5).flatMap((m) => m.uavOptions.map((u) => [`${m.id}/${u}`, m, u] as const))
  it.each(cases)('%s', (key, mission, uav: UavType) => {
    const run = solve(mission, uav)
    const { nodes, ugv, uav: air } = run.snapshot()
    const hash = createHash('sha1').update(JSON.stringify([run.tick, run.events, run.score(), nodes, ugv.x, ugv.z, ugv.energy, air.x, air.y, air.z, air.energy])).digest('hex').slice(0, 16)
    run.dispose()
    expect(hash).toBe(BEFORE[key])
  })
})
