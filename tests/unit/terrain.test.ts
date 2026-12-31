import { describe, expect, it } from 'vitest'
import { missions, profiles } from '../../content/missions'
import { PRESETS } from '../../content/weather-synthetic-v1'
import { evaluateLink } from '../../src/simulation/rf/propagation'
import { createUgvState, stepUgv, type Ground } from '../../src/vehicles/ugv'
import { FIXEDWING, createUav, stepUav } from '../../src/vehicles/uav'
import { createAirspace, createRfGeometry } from '../../src/world/geometry'
import { validateLevel, type Level } from '../../src/world/level'
import { MAX_ROAD_GRADE, heightAt, maxGrade, moundHeight, type Mound } from '../../src/world/relief'
import { Weather } from '../../src/world/weather'

const mound: Mound = { id: 'h', x: 100, z: 100, rx: 60, rz: 50, top: 0.2, height: 25 }
const free = { move: (p: { x: number, z: number }, dx: number, dz: number) => ({ x: p.x + dx, z: p.z + dz, hitId: null }) } as unknown as Parameters<typeof stepUgv>[4]
const GAS = { frame: 'body', x: 0, y: 1, climb: 0, brake: false } as const

/** Mengemudi lurus ke utara. slopeZ negatif berarti menanjak ke utara. */
const drive = (ground: Ground, s = 6, input: Parameters<typeof stepUgv>[1] = GAS, state = createUgvState({ x: 0, z: 0, heading: 0 })) => {
  for (let i = 0; i < s * 60; i++) stepUgv(state, input, 1 / 60, ground, free)
  return state
}
const flat: Ground = { onRoad: true, drag: 1 }
const uphill = (grade: number): Ground => ({ ...flat, slope: { x: 0, z: -grade } })

describe('medan bertinggi', () => {
  it('0 di tepi, penuh di puncak, dan menerus di antaranya', () => {
    expect(moundHeight(mound, 160, 100)).toBe(0)
    expect(moundHeight(mound, 100, 100)).toBe(25)
    for (let x = 40; x < 160; x += 0.5) expect(Math.abs(moundHeight(mound, x + 0.5, 100) - moundHeight(mound, x, 100))).toBeLessThan(0.5)
    expect(heightAt({}, 100, 100)).toBe(0)
  })

  it.each(missions.filter((m) => m.level.relief).map((m) => [m.id, m.level] as const))('%s: jalan, posko, dan air sesuai medannya', (_, level) => {
    expect(() => validateLevel(level)).not.toThrow()
    for (const r of level.roads) expect(maxGrade(level, r.points), r.id).toBeLessThanOrEqual(MAX_ROAD_GRADE)
  })

  it('menolak jalan yang menembus lereng terjal', () => {
    const level = { ...missions[5]!.level, relief: [{ ...missions[5]!.level.relief![0]!, height: 90 }] } as Level
    expect(() => validateLevel(level)).toThrow(/terjal/)
  })

  it('tanjakan memperlambat dan menguras, turunan mempercepat, Boost membantu, lereng curam merosot', () => {
    const [level, up, down] = [drive(flat), drive(uphill(0.25)), drive(uphill(-0.25))]
    expect(up.speed).toBeLessThan(level.speed * 0.8)
    expect(up.speed).toBeGreaterThan(5)
    expect(up.energy).toBeLessThan(level.energy)
    expect(down.speed).toBeGreaterThan(level.speed)
    expect(drive(uphill(0.25), 2, { ...GAS, boost: true }).speed).toBeGreaterThan(up.speed * 1.2)
    expect(drive(uphill(0.8)).speed).toBeLessThan(0)
    expect(Math.abs(drive(uphill(0.4), 3, { ...GAS, y: 0, brake: true }).speed)).toBeLessThan(0.01)
  })

  it('bukit memutus LOS sekali saja, dan UAV yang naik memulihkannya', () => {
    const g = createRfGeometry([], [mound])
    const a = { x: 30, y: 1, z: 100 }
    expect(g.hits(a, { x: 170, y: 10, z: 100 })).toEqual([{ volumeId: 'h', material: 'hill' }])
    expect(g.hits(a, { x: 170, y: 90, z: 100 })).toEqual([])
  })
})

describe('cuaca', () => {
  const storm = PRESETS.Storm

  it('jalan basah memperpanjang jarak rem tanpa menurunkan laju puncak', () => {
    const stop = (ground: Ground) => { const s = drive(ground); const z = s.z; drive(ground, 4, { ...GAS, y: 0, brake: true }, s); return z - s.z }
    const wet = { ...flat, grip: 0.5, brake: 0.55 }
    expect(stop(wet)).toBeGreaterThan(stop(flat) * 1.5)
    expect(drive(wet).speed).toBeCloseTo(drive(flat).speed, 3)
  })

  it('petir dan embusan sama untuk seed yang sama, dan berbeda untuk seed lain', () => {
    const play = (seed: number) => {
      const w = new Weather(storm, seed, 1000)
      return JSON.stringify(Array.from({ length: 60 * 60 }, (_, t) => [w.step(t, (t * 1000) / 60), t % 60 ? 0 : { ...w.wind.gust }]).filter(([s], t) => s || t % 60 === 0))
    }
    expect(play(4)).toBe(play(4))
    expect(play(4)).not.toBe(play(5))
  })

  it('hujan meredam sebanding jarak, petir menaikkan derau sesaat', () => {
    const w = new Weather(storm, 1, 1000)
    const at = (x: number, air?: ReturnType<Weather['air']>) => evaluateLink({ x: 0, y: 30, z: 0 }, { x, y: 1, z: 0 }, createRfGeometry([]), profiles.sik, 0, air)
    const loss = (x: number) => at(x).rssiDbm - at(x, w.air('sik', 0)).rssiDbm
    expect(loss(300)).toBeGreaterThan(5)
    expect(loss(300) / loss(150)).toBeCloseTo(2, 0)
    let t = 0
    while (!w.step(t, (t * 1000) / 60)) t++
    const now = (t * 1000) / 60
    expect(w.air('sik', now).noiseDb).toBeGreaterThan(20)
    expect(at(200, w.air('sik', now)).probability).toBeLessThan(0.2)
    expect(w.air('sik', now + 1000).noiseDb).toBe(0)
    expect(at(200, w.air('sik', now + 1000)).probability).toBeGreaterThan(0.6)
  })

  it('angin menghanyutkan sayap tetap, dan Loiter tetap bertahan di sekitar pusatnya', () => {
    const { level } = missions[8]!
    const wind = new Weather(storm, 1, 1000).wind
    const world = { level, airspace: createAirspace([]), wind }
    const fly = (w: typeof world | Omit<typeof world, 'wind'>, orbit: boolean) => {
      const s = Object.assign(createUav('fixedwing', level), { phase: orbit ? 'LOITER' : 'FLY', x: 500, z: 500, y: 60, heading: 0, groundSpeed: 30 })
      if (orbit) s.orbit = { x: 560, z: 500, radius: FIXEDWING.loiterRadius, direction: 1 }
      for (let i = 0; i < (orbit ? 60 : 4) * 60; i++) stepUav(s, { ...GAS, y: 0 }, 1 / 60, w)
      return s
    }
    const { wind: _, ...calm } = world
    expect(fly(world, false).x - fly(calm, false).x).toBeGreaterThan(8)
    const s = fly(world, true)
    expect(Math.abs(Math.hypot(s.x - 560, s.z - 500) - 60)).toBeLessThan(25)
  })

  it('multirotor memuat batas bawah terbang mengikuti bukit', () => {
    const { level } = missions[5]!
    const s = Object.assign(createUav('multirotor', level), { phase: 'FLY', x: 120, z: 235, y: 9 })
    let clear = Infinity
    for (let i = 0; i < 20 * 60; i++) {
      stepUav(s, { frame: 'world', x: s.x < 265 ? 1 : 0, y: 0, climb: 0, brake: false }, 1 / 60, { level, airspace: createAirspace([]) })
      clear = Math.min(clear, s.y - heightAt(level, s.x, s.z))
    }
    expect(s.x).toBeGreaterThan(250)
    expect(clear).toBeGreaterThan(2)
  })
})
