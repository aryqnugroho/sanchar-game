import type { RfProfile } from '../src/simulation/rf/propagation'

/** Profil SYNTHETIC dari GDD §5.1. Untuk menguji permainan, bukan hasil pengukuran lapangan. */
export const sikSyntheticV1: RfProfile = {
  id: 'sik-synthetic-v1',
  source: 'SIMULATED',
  kind: 'SYNTHETIC',
  hop: 'sik',
  d0M: 1,
  p0Dbm: -30,
  pathLossExponent: 2.4,
  noiseDbm: -108,
  snr50Db: 10,
  transitionDb: 3,
  lossDb: { concrete: 10, vegetation: 3, hill: 16 },
  sigmaDb: 2,
  rho: 0.9,
  transitMs: 150,
}
