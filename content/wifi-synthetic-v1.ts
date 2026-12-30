import type { RfProfile } from '../src/simulation/rf/propagation'

/** Profil SYNTHETIC dari GDD §5.1. Untuk menguji permainan, bukan hasil pengukuran lapangan. */
export const wifiSyntheticV1: RfProfile = {
  id: 'wifi-synthetic-v1',
  source: 'SIMULATED',
  kind: 'SYNTHETIC',
  hop: 'wifi',
  d0M: 1,
  p0Dbm: -35,
  pathLossExponent: 2.8,
  noiseDbm: -95,
  snr50Db: 12,
  transitionDb: 2,
  lossDb: { concrete: 16, vegetation: 5, hill: 22 },
  sigmaDb: 2,
  rho: 0.9,
  transitMs: 30,
}
