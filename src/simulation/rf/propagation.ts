import type { Rng } from '../../core/rng'
import type { Hop, Vec3 } from '../../core/types'

export type RfMaterial = 'concrete' | 'vegetation' | 'hill'

export interface RfProfile {
  id: string
  source: 'SIMULATED'
  kind: 'SYNTHETIC' | 'CALIBRATED'
  hop: Hop
  d0M: number
  /** Daya terima acuan pada d0, sudah mencakup daya pancar dan antena. */
  p0Dbm: number
  pathLossExponent: number
  noiseDbm: number
  snr50Db: number
  transitionDb: number
  lossDb: Record<RfMaterial, number>
  sigmaDb: number
  rho: number
  transitMs: number
}

export interface RfHit { volumeId: string, material: RfMaterial }

/** Batas ke dunia. Fixture dapat menyuntikkan hasil tanpa fisika atau GPU. */
export interface RfGeometry { hits(a: Vec3, b: Vec3): RfHit[] }

export interface LinkSample {
  distanceM: number
  obstacleIds: string[]
  rssiDbm: number
  snrDb: number
  probability: number
  /** Redaman tambahan oleh hujan. Hanya ada pada misi bercuaca. */
  rainLossDb?: number
  noiseDb?: number
}

/** Pengaruh udara pada satu hop saat ini. */
export interface AirLoss { dbPerM: number, vegetationDb: number, noiseDb: number }

export function validateProfile(p: RfProfile): void {
  const numbers = [p.d0M, p.p0Dbm, p.pathLossExponent, p.noiseDbm, p.snr50Db, p.transitionDb,
    p.sigmaDb, p.rho, p.transitMs, ...Object.values(p.lossDb)]
  if (!numbers.every(Number.isFinite)) throw new Error(`Profil RF ${p.id}: semua angka harus terbatas`)
  if (p.d0M <= 0 || p.transitionDb <= 0) throw new Error(`Profil RF ${p.id}: d0M dan transitionDb harus positif`)
  if (Math.abs(p.rho) >= 1) throw new Error(`Profil RF ${p.id}: |rho| harus < 1`)
  if (p.sigmaDb < 0 || p.transitMs < 0) throw new Error(`Profil RF ${p.id}: sigmaDb dan transitMs tidak boleh negatif`)
}

export const successProbability = (snrDb: number, p: RfProfile): number =>
  1 / (1 + Math.exp(-(snrDb - p.snr50Db) / p.transitionDb))

/** U harus lebih kecil dari p. U = p berarti gagal (RF04). */
export const isDelivered = (u: number, probability: number): boolean => u < probability

/** GDD §5.1: log-distance path loss, satu penalti per volume unik, dan shadowing. */
export function evaluateLink(a: Vec3, b: Vec3, geometry: RfGeometry, p: RfProfile, shadowDb: number, air?: AirLoss): LinkSample {
  const distanceM = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z))
  const volumes = new Map(geometry.hits(a, b).map((h) => [h.volumeId, h.material]))
  let loss = 0
  for (const material of volumes.values()) loss += p.lossDb[material]
  if (air) {
    const wet = [...volumes.values()].filter((m) => m === 'vegetation').length
    const rainLossDb = air.dbPerM * distanceM + air.vegetationDb * wet
    const rssiDbm = p.p0Dbm - 10 * p.pathLossExponent * Math.log10(distanceM / p.d0M) - loss - rainLossDb + shadowDb
    const snrDb = rssiDbm - p.noiseDbm - air.noiseDb
    return { distanceM, obstacleIds: [...volumes.keys()], rssiDbm, snrDb, probability: successProbability(snrDb, p), rainLossDb, noiseDb: air.noiseDb }
  }
  const rssiDbm = p.p0Dbm - 10 * p.pathLossExponent * Math.log10(distanceM / p.d0M) - loss + shadowDb
  const snrDb = rssiDbm - p.noiseDbm
  return { distanceM, obstacleIds: [...volumes.keys()], rssiDbm, snrDb, probability: successProbability(snrDb, p) }
}

/** Shadowing AR(1), diperbarui setiap 100 ms. */
export const nextShadow = (x: number, p: RfProfile, rng: Rng): number =>
  p.rho * x + p.sigmaDb * Math.sqrt(1 - p.rho ** 2) * rng.normal()
