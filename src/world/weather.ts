import { createRng, type Rng } from '../core/rng'
import type { AirLoss } from '../simulation/rf/propagation'
import type { Point } from './level'

export type TimeOfDay = 'Day' | 'Sunset' | 'Night' | 'Sunrise'

/** Koefisien permainan pada hujan penuh (rain = 1). Terpisah dari profil RF agar profil dasar tidak berubah. */
export interface WeatherProfile {
  id: string
  kind: 'SYNTHETIC'
  wifi: { rainDbPerM: number, wetVegetationDb: number, lightningNoiseDb: number }
  sik: { rainDbPerM: number, wetVegetationDb: number, lightningNoiseDb: number }
  /** Porsi jangkauan Hop 3 yang hilang */
  baseRangeLoss: number
  /** Porsi cengkeraman, daya rem, dan laju di luar jalan yang hilang */
  ugv: { grip: number, brake: number, mud: number }
}

export interface Conditions {
  time: TimeOfDay
  /** 0 cerah sampai 1 hujan lebat */
  rain: number
  lightning: boolean
  /** Arah tiup dalam radian searah jarum jam dari utara. Kecepatan rata-rata dan simpangan embusan, m/s. */
  wind: { toward: number, speed: number, gust: number } | null
  profile: WeatherProfile
}

export interface Strike extends Point { index: number, atMs: number }

export interface WeatherSnapshot {
  time: TimeOfDay
  rain: number
  lightning: boolean
  /** Angin sekarang termasuk embusan, m/s ke timur dan ke selatan */
  wind: Point
  strike: Strike | null
  /** Kenaikan derau SiK akibat petir saat ini, dB */
  noiseDb: number
}

export interface Wind { mean: Point, gust: Point }

const PERIOD_TICKS = 6
/** Embusan berubah perlahan dengan ingatan sekitar dua detik */
const GUST_RHO = 0.95
const BURST_MS = 700

export function conditionsLabel(c: Pick<Conditions, 'time' | 'rain' | 'lightning'> | undefined): string {
  if (!c) return 'Day · Clear'
  return `${c.time} · ${c.lightning ? 'Thunderstorm' : c.rain > 0 ? 'Rain' : 'Clear'}`
}

/** Cuaca berseed. Alirannya sendiri, sehingga undian radio yang lama tidak bergeser. */
export class Weather {
  readonly wind: Wind = { mean: { x: 0, z: 0 }, gust: { x: 0, z: 0 } }
  strike: Strike | null = null
  private nextStrikeMs: number
  private gusts: Rng
  private storm: Rng

  constructor(readonly conditions: Conditions, seed: number, private size: number, startMs = 0) {
    this.gusts = createRng(seed, 'weather/gust')
    this.storm = createRng(seed, 'weather/lightning')
    this.nextStrikeMs = conditions.lightning ? (startMs > 0 ? startMs + 1600 + 3200 * this.storm.uniform() : 6000 + 5000 * this.storm.uniform()) : Infinity
    const { wind } = conditions
    if (wind) this.wind.mean = { x: Math.sin(wind.toward) * wind.speed, z: -Math.cos(wind.toward) * wind.speed }
  }

  /** Mengembalikan sambaran baru pada tick kejadiannya. */
  step(tick: number, nowMs: number): Strike | null {
    const { wind } = this.conditions
    if (wind && tick % PERIOD_TICKS === 0) {
      const kick = wind.gust * Math.sqrt(1 - GUST_RHO ** 2)
      const { gust } = this.wind
      gust.x = GUST_RHO * gust.x + kick * this.gusts.normal()
      gust.z = GUST_RHO * gust.z + kick * this.gusts.normal()
    }
    if (nowMs < this.nextStrikeMs) return null
    this.strike = { index: (this.strike?.index ?? 0) + 1, atMs: nowMs, x: this.size * (0.1 + 0.8 * this.storm.uniform()), z: this.size * (0.1 + 0.8 * this.storm.uniform()) }
    this.nextStrikeMs = nowMs + 9000 + 12_000 * this.storm.uniform()
    return this.strike
  }

  /** Porsi derau petir yang tersisa, 1 saat sambaran lalu meluruh ke 0. */
  private burst(nowMs: number): number {
    return this.strike ? Math.max(0, 1 - (nowMs - this.strike.atMs) / BURST_MS) : 0
  }

  air(hop: 'wifi' | 'sik', nowMs: number): AirLoss {
    const { conditions: { rain, profile } } = this
    const p = profile[hop]
    return { dbPerM: p.rainDbPerM * rain, vegetationDb: p.wetVegetationDb * rain, noiseDb: p.lightningNoiseDb * this.burst(nowMs) }
  }

  get baseRange(): number { return 1 - this.conditions.profile.baseRangeLoss * this.conditions.rain }

  snapshot(nowMs: number): WeatherSnapshot {
    const { conditions: c, wind: { mean, gust } } = this
    return { time: c.time, rain: c.rain, lightning: c.lightning, wind: { x: mean.x + gust.x, z: mean.z + gust.z }, strike: this.strike, noiseDb: this.air('sik', nowMs).noiseDb }
  }
}
