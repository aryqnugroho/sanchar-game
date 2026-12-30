import { beforeAll, describe, expect, it } from 'vitest'
import { missions, profiles } from '../../content/missions'
import { m05 } from '../../content/m05'
import { training } from '../../content/training'
import { Run } from '../../src/core/run'
import { createRfGeometry, segmentHitsBox } from '../../src/world/geometry'
import { initPhysics } from '../../src/world/physics'
import { fetchReports, launch, returnToBase, stepSeconds } from './driver'
import { collect } from './solve'

beforeAll(initPhysics)

describe('First Signal · eksplorasi bebas', () => {
  it('jalur baru bebas collider dan kampanye tetap terpisah', () => {
    expect(missions).not.toContain(training)
    expect(training.level.size).toBe(1000)
    expect(training.level.roads.length).toBeGreaterThan(m05.level.roads.length)
    expect(m05.nodeDeadlineMs[3]).toBe(90_000)
    for (const road of training.level.roads.slice(m05.level.roads.length)) {
      for (let i = 1; i < road.points.length; i++) {
        const a = { ...road.points[i - 1]!, y: 0 }
        const b = { ...road.points[i]!, y: 0 }
        const hits = training.level.structures.filter(s => s.collider && segmentHitsBox(a, b, {
          x0: s.x0 - 2, x1: s.x1 + 2, z0: s.z0 - 2, z1: s.z1 + 2, height: s.height,
        }))
        expect(hits.map(s => s.id), road.id).toEqual([])
      }
    }
  })

  it('rute klinik memperlihatkan bayang-bayang pohon dan bangunan, naik dapat membuka LOS', () => {
    const radio = createRfGeometry(training.level.structures)
    const node = { ...training.level.nodes[2]!, y: 1 }
    expect(radio.hits({ ...training.level.spawn, y: 1 }, node).some(h => h.material === 'vegetation')).toBe(true)
    const car = { x: 658, y: 1, z: 300 }
    const drone = { x: 718, y: 12, z: 300 }
    expect(radio.hits(car, drone).some(h => h.volumeId === 'clinic')).toBe(true)
    expect(radio.hits(car, { ...drone, y: 60 })).toEqual([])
  })

  it('tetap dapat terbang setelah ketiga laporan diterima dan melewati durasi M05', () => {
    const run = new Run({ mission: training, uav: 'multirotor', profiles, runId: 'free' })
    try {
      collect(run, [[3, { x: 658, z: 318 }], [2, { x: 585, z: 271 }], [1, { x: 743, z: 396 }]])
      launch(run)
      fetchReports(run, [1, 2, 3], 60)
      returnToBase(run, 60, () => run.snapshot().nodes.every(n => n.done))
      const tick = run.tick
      stepSeconds(run, 665)
      expect(run.tick).toBe(tick + 665 * 60)
      expect(run.recording).toHaveLength(0)
      expect(run.log.series.length).toBeLessThanOrEqual(660)
      expect(run.log.track.length).toBeLessThanOrEqual(1320)
      expect(run.snapshot()).toMatchObject({
        outcome: { status: 'RUNNING' }, uav: { energy: 100, airborne: true }, ugv: { energy: 100 },
      })
      expect(run.events.some(e => e.kind === 'MISSION_COMPLETE' || e.kind === 'MISSION_FAILED')).toBe(false)
    } finally { run.dispose() }
  })

  it('fixed-wing dapat diluncurkan dan dilatih dalam orbit', () => {
    const run = new Run({ mission: training, uav: 'fixedwing', profiles, runId: 'free-wing' })
    try {
      launch(run)
      run.enqueue({ type: 'loiter' })
      stepSeconds(run, 30)
      expect(run.snapshot().uav).toMatchObject({ phase: 'LOITER', energy: 100 })
    } finally { run.dispose() }
  })

  it('swapUav mengganti pesawat di pad tanpa mengubah UGV maupun data, dan ditolak pada kampanye', () => {
    const run = new Run({ mission: training, uav: 'multirotor', profiles, runId: 'free-swap' })
    const campaign = new Run({ mission: m05, uav: 'multirotor', profiles, runId: 'camp-swap' })
    try {
      collect(run, [[3, { x: 658, z: 318 }]])
      launch(run)
      stepSeconds(run, 5)
      const before = run.snapshot()
      expect(run.swapUav('fixedwing')).toBe(true)
      const after = run.snapshot()
      expect(after.uav).toMatchObject({ type: 'fixedwing', phase: 'PAD', energy: 100, x: training.level.basecamp.x, z: training.level.basecamp.z })
      expect(after.ugv.x).toBeCloseTo(before.ugv.x, 4)
      expect(after.ugv.z).toBeCloseTo(before.ugv.z, 4)
      expect(after.nodes[2]!.report).toEqual(before.nodes[2]!.report)
      expect(run.swapUav('fixedwing')).toBe(false)
      expect(run.swapUav('multirotor')).toBe(true)
      expect(run.snapshot().uav.type).toBe('multirotor')
      expect(campaign.swapUav('fixedwing')).toBe(false)
      expect(campaign.snapshot().uav.type).toBe('multirotor')
    } finally { run.dispose(); campaign.dispose() }
  })
})
