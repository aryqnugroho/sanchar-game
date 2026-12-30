import { describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { wifiSyntheticV1 } from '../../content/wifi-synthetic-v1'
import { createRng } from '../../src/core/rng'
import { evaluateLink, isDelivered, nextShadow, successProbability, validateProfile, type RfGeometry } from '../../src/simulation/rf/propagation'
import { createRfGeometry, segmentHitsBox } from '../../src/world/geometry'

const p = { ...wifiSyntheticV1, id: 'wifi-test-v1', sigmaDb: 0 }
const at = (x: number, y = 1, z = 0) => ({ x, y, z })
const open: RfGeometry = { hits: () => [] }

describe('RF_MODEL fixture', () => {
  it('RF01: 10 m LOS', () => {
    const s = evaluateLink(at(0), at(10), open, p, 0)
    expect(s.rssiDbm).toBeCloseTo(-63, 3)
    expect(s.snrDb).toBeCloseTo(32, 3)
    expect(s.probability).toBeCloseTo(0.999955, 5)
  })

  it('RF02: dua segitiga dari satu blok beton hanya dihitung sekali', () => {
    const twoTriangles: RfGeometry = { hits: () => [{ volumeId: 'b', material: 'concrete' }, { volumeId: 'b', material: 'concrete' }] }
    const s = evaluateLink(at(0), at(10), twoTriangles, p, 0)
    expect(s.rssiDbm).toBeCloseTo(-79, 3)
    expect(s.snrDb).toBeCloseTo(16, 3)
    expect(s.probability).toBeCloseTo(0.880797, 5)
    expect(s.obstacleIds).toEqual(['b'])
  })

  it('RF04: U = p gagal', () => {
    const probability = successProbability(p.snr50Db, p)
    expect(probability).toBe(0.5)
    expect(isDelivered(0.5, probability)).toBe(false)
    expect(isDelivered(0.4999, probability)).toBe(true)
  })

  it('jarak memakai norma 3D dan minimum 1 m', () => {
    expect(evaluateLink(at(0, 1), at(30, 41), open, p, 0).distanceM).toBeCloseTo(50, 9)
    expect(evaluateLink(at(0), at(0), open, p, 0).rssiDbm).toBeCloseTo(-35, 9)
  })

  it('menolak profil tidak valid', () => {
    expect(() => validateProfile(p)).not.toThrow()
    for (const bad of [{ d0M: 0 }, { transitionDb: 0 }, { rho: 1 }, { p0Dbm: NaN }]) {
      expect(() => validateProfile({ ...p, ...bad })).toThrow()
    }
  })

  it('shadowing memiliki simpangan mendekati sigma dan nol saat sigma nol', () => {
    const rng = createRng(1, 't')
    let x = 0
    let sum = 0
    let squares = 0
    const n = 100_000
    for (let i = 0; i < n; i++) {
      x = nextShadow(x, wifiSyntheticV1, rng)
      sum += x
      squares += x * x
    }
    expect(Math.abs(sum / n)).toBeLessThan(0.1)
    expect(Math.sqrt(squares / n)).toBeCloseTo(2, 1)
    expect(nextShadow(0, p, rng)).toBe(0)
  })
})

describe('T03: penghalang M01', () => {
  const geometry = createRfGeometry(m01.level.structures)
  const n1 = at(62, 1, 130)

  it('jarak sama dan noise identik: redaman hanya muncul saat segmen memotong sekolah', () => {
    const west = evaluateLink(n1, at(22, 1, 130), geometry, p, 0.7)
    const east = evaluateLink(n1, at(102, 1, 130), geometry, p, 0.7)
    expect(west.distanceM).toBe(east.distanceM)
    expect(west.obstacleIds).toEqual([])
    expect(east.obstacleIds).toEqual(['school'])
    expect(west.rssiDbm - east.rssiDbm).toBeCloseTo(16, 9)
  })

  it('menaikkan antena di atas atap memulihkan LOS', () => {
    expect(geometry.hits(n1, at(110, 1, 130))).toHaveLength(1)
    expect(geometry.hits(n1, at(110, 45, 130))).toHaveLength(0)
  })

  it('collider tanpa material RF tidak meredam', () => {
    expect(geometry.hits(at(121, 1, 150), at(121, 1, 178))).toEqual([]) // menembus puing
  })

  it('uji slab menangani segmen sejajar sumbu dan segmen pendek', () => {
    const box = { x0: 0, x1: 2, z0: 0, z1: 2, height: 3 }
    expect(segmentHitsBox(at(1, 1, -5), at(1, 1, 5), box)).toBe(true)
    expect(segmentHitsBox(at(3, 1, -5), at(3, 1, 5), box)).toBe(false)
    expect(segmentHitsBox(at(1, 1, -5), at(1, 1, -1), box)).toBe(false)
    expect(segmentHitsBox(at(1, 4, -5), at(1, 4, 5), box)).toBe(false)
  })
})
