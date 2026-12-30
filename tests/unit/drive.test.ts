import { beforeAll, describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { profiles } from '../../content/missions'
import { Run } from '../../src/core/run'
import { BOOST } from '../../src/vehicles/boost'
import { MULTIROTOR } from '../../src/vehicles/uav'
import { UGV } from '../../src/vehicles/ugv'
import { initPhysics } from '../../src/world/physics'
import { FORWARD, STOP, launch, stepSeconds, until } from './driver'

/** Arena terbuka: satu jalan lurus ke utara di x = 125, sisanya tanah. */
const open = (x: number, z = 240) => new Run({
  mission: { ...m01, deadlineMs: 5_000_000, level: { ...m01.level, structures: [], water: [], roads: [{ id: 'lurus', width: 8, points: [{ x: 125, z: 0 }, { x: 125, z: 250 }] }], spawn: { x, z, heading: 0 } } },
  uav: 'multirotor', profiles, runId: 'test',
})
const boost = { ...FORWARD, boost: true }

beforeAll(initPhysics)

describe('rasa berkendara UGV', () => {
  it('mencapai kelajuan puncak dalam 3 detik di jalan dan lebih pelan di tanah', () => {
    const road = open(125)
    road.enqueue({ type: 'control', input: FORWARD })
    stepSeconds(road, 3)
    expect(road.snapshot().ugv.speed).toBeCloseTo(UGV.maxForward, 1)
    const field = open(60)
    field.enqueue({ type: 'control', input: FORWARD })
    stepSeconds(field, 3)
    expect(field.snapshot().ugv).toMatchObject({ onRoad: false })
    expect(field.snapshot().ugv.speed).toBeCloseTo(UGV.maxForward * UGV.groundFactor, 1)
  })

  it('Boost menambah kelajuan, habis, lalu pulih, dengan biaya energi', () => {
    const plain = open(125)
    plain.enqueue({ type: 'control', input: FORWARD })
    stepSeconds(plain, 2)
    const run = open(125)
    run.enqueue({ type: 'control', input: boost })
    stepSeconds(run, 2)
    expect(run.snapshot().ugv.speed).toBeGreaterThan(UGV.maxForward + 3)
    expect(run.snapshot().ugv.energy).toBeLessThan(plain.snapshot().ugv.energy - 0.5)
    until(run, () => !run.snapshot().ugv.boosting, 3)
    expect(run.tick / 60).toBeCloseTo(BOOST.drainS, 0)
    run.enqueue({ type: 'control', input: STOP })
    stepSeconds(run, BOOST.refillS + 1)
    expect(run.snapshot().ugv).toMatchObject({ boost: 1, boosting: false, speed: 0 })
  })

  it('berbelok kencang membuat badan selip, lebih banyak di tanah daripada di jalan, lalu mencengkeram lagi', () => {
    const slide = (x: number) => {
      const run = open(x)
      run.enqueue({ type: 'control', input: FORWARD })
      stepSeconds(run, 2)
      run.enqueue({ type: 'control', input: { ...FORWARD, x: 1 } })
      let most = 0
      for (let i = 0; i < 20; i++) { run.step(); most = Math.max(most, Math.abs(run.snapshot().ugv.slip)) }
      run.enqueue({ type: 'control', input: FORWARD })
      stepSeconds(run, 1.5)
      expect(Math.abs(run.snapshot().ugv.slip)).toBeLessThan(0.1)
      return most
    }
    const road = slide(125)
    expect(road).toBeGreaterThan(0.8)
    expect(slide(60)).toBeGreaterThan(road)
  })

  it('berhenti dari kelajuan penuh dalam jarak pendek', () => {
    const run = open(125)
    run.enqueue({ type: 'control', input: FORWARD })
    stepSeconds(run, 3)
    const from = run.poses().ugv.z
    run.enqueue({ type: 'control', input: STOP })
    until(run, () => run.snapshot().ugv.groundSpeed === 0, 3)
    expect(from - run.poses().ugv.z).toBeLessThan(6)
  })
})

it('multirotor: Boost melampaui kelajuan biasa, lalu berhenti saat kendali dilepas', () => {
  const run = open(125)
  launch(run)
  run.enqueue({ type: 'control', input: { frame: 'world', x: 1, y: 0, climb: 0, brake: false, boost: true } })
  stepSeconds(run, 2.2)
  expect(run.snapshot().uav.groundSpeed).toBeGreaterThan(MULTIROTOR.maxSpeed + 4)
  run.enqueue({ type: 'control', input: { frame: 'world', x: 0, y: 0, climb: 0, brake: false } })
  stepSeconds(run, 2.5)
  expect(run.snapshot().uav.groundSpeed).toBeLessThan(0.1)
})
