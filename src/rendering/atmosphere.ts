import { Color, Vector3 } from 'three'
import type { Conditions, TimeOfDay } from '../world/weather'

/** Cahaya dan warna udara satu saat. lamps 0…1 menyalakan lampu, mist 0…1 menebalkan kabut lembah. */
export interface Atmosphere {
  sun: Color
  sunPower: number
  /** Letak matahari atau bulan terhadap titik pandang */
  from: Vector3
  sky: Color
  earth: Color
  skyPower: number
  /** Warna latar dan kabut jauh */
  air: Color
  exposure: number
  env: number
  lamps: number
  mist: number
  /** Kekuatan bayangan awan yang bergerak */
  cloud: number
}

const at = (sun: string, sunPower: number, from: [number, number, number], sky: string, earth: string, skyPower: number, air: string, exposure: number, env: number, lamps: number, mist: number, cloud: number): Atmosphere =>
  ({ sun: new Color(sun), sunPower, from: new Vector3(...from), sky: new Color(sky), earth: new Color(earth), skyPower, air: new Color(air), exposure, env, lamps, mist, cloud })

const DAY = at('#FFE4B8', 2.45, [-150, 210, -105], '#C6DFEE', '#9E8968', 1.28, '#7F9263', 1.02, 0.36, 0, 0, 0.2)
const NIGHT = at('#8FB0F5', 0.72, [-120, 210, -90], '#5F82CF', '#2A3348', 0.62, '#18222E', 1.08, 0.1, 1, 0, 0.12)

/** Keadaan awal dan akhir. Misi bergerak dari yang pertama ke yang kedua. */
const KEYS: Record<TimeOfDay, [Atmosphere, Atmosphere]> = {
  Day: [DAY, DAY],
  Night: [NIGHT, NIGHT],
  Sunset: [
    at('#FF9F4E', 5, [-200, 105, -70], '#C3B4E0', '#96744F', 1.05, '#9A7F50', 1.06, 0.3, 0.35, 0, 0.22),
    at('#FF7E50', 2.5, [-215, 72, -50], '#8580CC', '#5E4F4A', 0.95, '#514B51', 1.04, 0.18, 1, 0.15, 0.1),
  ],
  Sunrise: [
    at('#C9A0C0', 0.85, [205, 80, -60], '#8398D0', '#4C4854', 0.9, '#434B59', 1.06, 0.14, 1, 1, 0),
    at('#FFCF92', 2.6, [185, 130, -75], '#CFDDEE', '#98815D', 1.16, '#87905F', 1.02, 0.34, 0, 0.45, 0.18),
  ],
}

const WET = { sun: new Color('#BCCAD8'), sky: new Color('#9DB1C4'), air: new Color('#56635F') }

export function cloneAtmosphere(a: Atmosphere): Atmosphere {
  return {
    ...a,
    sun: a.sun.clone(),
    from: a.from.clone(),
    sky: a.sky.clone(),
    earth: a.earth.clone(),
    air: a.air.clone(),
  }
}

/** Memadukan dua suasana secara mulus agar pergantian waktu atau cuaca di pratinjau tidak melompat. */
export function lerpAtmosphere(a: Atmosphere, b: Atmosphere, t: number): Atmosphere {
  const k = Math.max(0, Math.min(1, t))
  const mix = (x: number, y: number) => x + (y - x) * k
  return {
    sun: a.sun.clone().lerp(b.sun, k),
    sunPower: mix(a.sunPower, b.sunPower),
    from: a.from.clone().lerp(b.from, k),
    sky: a.sky.clone().lerp(b.sky, k),
    earth: a.earth.clone().lerp(b.earth, k),
    skyPower: mix(a.skyPower, b.skyPower),
    air: a.air.clone().lerp(b.air, k),
    exposure: mix(a.exposure, b.exposure),
    env: mix(a.env, b.env),
    lamps: mix(a.lamps, b.lamps),
    mist: mix(a.mist, b.mist),
    cloud: mix(a.cloud, b.cloud),
  }
}

/** progress 0…1 menyatakan perjalanan waktu misi. Tanpa conditions hasilnya siang tetap. */
export function atmosphereAt(c: Conditions | undefined, progress: number): Atmosphere {
  const [a, b] = KEYS[c?.time ?? 'Day']
  const k = Math.max(0, Math.min(1, progress))
  const mix = (x: number, y: number) => x + (y - x) * k
  const rain = c?.rain ?? 0
  return {
    sun: a.sun.clone().lerp(b.sun, k).lerp(WET.sun, rain * 0.7),
    sunPower: mix(a.sunPower, b.sunPower) * (1 - 0.7 * rain),
    from: a.from.clone().lerp(b.from, k),
    sky: a.sky.clone().lerp(b.sky, k).lerp(WET.sky, rain * 0.6),
    earth: a.earth.clone().lerp(b.earth, k),
    skyPower: mix(a.skyPower, b.skyPower) * (1 - 0.12 * rain),
    air: a.air.clone().lerp(b.air, k).lerp(WET.air, rain * 0.6),
    exposure: mix(a.exposure, b.exposure),
    env: mix(a.env, b.env),
    lamps: Math.max(mix(a.lamps, b.lamps), rain * 0.7),
    mist: Math.max(mix(a.mist, b.mist), rain * 0.25),
    cloud: mix(a.cloud, b.cloud) * (1 - 0.6 * rain),
  }
}
