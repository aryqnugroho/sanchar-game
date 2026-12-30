/** Dorongan sesaat dengan muatan sendiri. Angka permainan, bukan kemampuan perangkat riset. */
export const BOOST = { drainS: 2.6, refillS: 7, driftRefillS: 2.4, energyPerS: 0.35, minStart: 0.12 } as const

export interface BoostState {
  /** Muatan tersisa, 0 sampai 1 */
  boost: number
  boosting: boolean
}

/**
 * Memajukan muatan satu tick dan mengembalikan true selama dorongan aktif.
 * Setelah habis, muatan harus pulih sedikit dahulu agar dorongan tidak berkedip.
 */
export function stepBoost(s: BoostState, wanted: boolean, refillS: number, dt: number): boolean {
  s.boosting = wanted && s.boost > (s.boosting ? 0 : BOOST.minStart)
  s.boost = s.boosting ? Math.max(0, s.boost - dt / BOOST.drainS) : Math.min(1, s.boost + dt / refillS)
  return s.boosting
}
