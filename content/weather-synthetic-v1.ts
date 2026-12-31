import type { Conditions, WeatherProfile } from '../src/world/weather'

/**
 * Pengaruh cuaca untuk permainan, bukan hasil pengukuran. Redaman hujan nyata pada 2,4 GHz dan 433 MHz
 * hanya sekitar 0,01 dB/km, jadi nilai di sini sengaja diperbesar agar terasa pada jarak permainan.
 */
export const weatherSyntheticV1: WeatherProfile = {
  id: 'weather-synthetic-v1',
  kind: 'SYNTHETIC',
  wifi: { rainDbPerM: 0.09, wetVegetationDb: 3, lightningNoiseDb: 16 },
  sik: { rainDbPerM: 0.04, wetVegetationDb: 2, lightningNoiseDb: 24 },
  baseRangeLoss: 0.3,
  ugv: { grip: 0.5, brake: 0.45, mud: 0.14 },
}

const make = (time: Conditions['time'], rain = 0, lightning = false, wind: Conditions['wind'] = null): Conditions =>
  ({ time, rain, lightning, wind, profile: weatherSyntheticV1 })

/** Suasana siap pakai, juga menjadi pilihan di Training. Day tidak memakai cuaca sama sekali. */
export const PRESETS = {
  Day: undefined,
  Sunset: make('Sunset'),
  Night: make('Night'),
  Sunrise: make('Sunrise'),
  Rain: make('Day', 0.7, false, { toward: 1.9, speed: 4, gust: 1.4 }),
  Storm: make('Sunset', 1, true, { toward: 2.2, speed: 8, gust: 3 }),
} as const satisfies Record<string, Conditions | undefined>

export type Preset = keyof typeof PRESETS
