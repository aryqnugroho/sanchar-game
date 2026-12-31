import type { ControlInput, UavType } from '../core/types'
import type { Airspace } from '../world/geometry'
import type { Level, Point } from '../world/level'
import { heightAt } from '../world/relief'
import type { Wind } from '../world/weather'
import { BOOST, stepBoost, type BoostState } from './boost'

/** Parameter permainan GDD §4, bukan kemampuan UAV riset. */
export const MULTIROTOR = { maxSpeed: 23, maxBoost: 33, cruise: 16, accel: 15, climb: 10, minAlt: 8, maxAlt: 100, takeoffAlt: 12, radiusM: 1.2 } as const
export const FIXEDWING = { minSpeed: 18, maxSpeed: 46, cruise: 30, turnRadius: 45, loiterRadius: 60, climb: 9, minAlt: 45, maxAlt: 130, takeoffAlt: 60, edgeM: 105 } as const
export const PAD_RADIUS_M = 12
export const APPROACH_OFFER_M = 120
const FINAL_M = 220
const ABEAM_M = 90

export type UavPhase = 'PAD' | 'TAKEOFF' | 'FLY' | 'LOITER' | 'APPROACH' | 'LANDING' | 'DOWN'

export interface UavState extends BoostState {
  type: UavType
  phase: UavPhase
  x: number
  y: number
  z: number
  heading: number
  vx: number
  vz: number
  vy: number
  /** Kelajuan horizontal, m/s */
  groundSpeed: number
  /** Kecepatan yang diminta fixed-wing */
  targetSpeed: number
  /** Laju belok terakhir, rad/s, untuk kemiringan visual */
  turnRate: number
  energy: number
  orbit: (Point & { radius: number, direction: 1 | -1 }) | null
  blockedId: string | null
  /** Tahap pendekatan fixed-wing: 0 sejajar pad, 1 ujung downwind, 2 final */
  leg: number
  side: 1 | -1
}

export const createUav = (type: UavType, level: Level): UavState => ({
  type, phase: 'PAD', x: level.basecamp.x, y: 0, z: level.basecamp.z,
  heading: type === 'fixedwing' ? level.basecamp.heading : 0,
  vx: 0, vz: 0, vy: 0, groundSpeed: 0, targetSpeed: FIXEDWING.cruise, turnRate: 0, energy: 100,
  orbit: null, blockedId: null, leg: 0, side: 1, boost: 1, boosting: false,
})

export const isAirborne = (s: UavState): boolean => s.phase !== 'PAD' && s.phase !== 'DOWN'

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const approach = (v: number, target: number, step: number) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step))

export interface UavWorld { level: Level, airspace: Airspace, wind?: Wind }

/** Jarak terendah multirotor ke lereng di depannya */
const TERRAIN_CLEAR_M = 3
/** Porsi angin yang tidak terlawan: rata-rata saat bergerak, embusan saat melayang, dan seluruhnya pada sayap tetap */
const DRIFT = { moving: 0.35, hover: 0.16, wing: 0.6 }

export function takeOff(s: UavState): void {
  s.phase = 'TAKEOFF'
  s.targetSpeed = FIXEDWING.cruise
}

export function beginLanding(s: UavState, level: Level): void {
  if (s.type === 'multirotor') {
    s.phase = 'LANDING'
    return
  }
  // Sisi downwind dipilih ke arah pusat peta agar lintasan tetap di dalam arena.
  const { x, z, heading } = level.basecamp
  const right = { x: Math.cos(heading), z: Math.sin(heading) }
  s.side = (level.size / 2 - x) * right.x + (level.size / 2 - z) * right.z >= 0 ? 1 : -1
  s.phase = 'APPROACH'
  s.leg = 0
  s.orbit = null
}

/** Masuk orbit secara tangensial dari posisi sekarang bila muat di peta, atau ke orbit aman terdekat. */
export function beginLoiter(s: UavState, level: Level): void {
  if (s.type !== 'fixedwing') return
  const r = FIXEDWING.loiterRadius
  const margin = r + 20
  const candidates = ([1, -1] as const).map((direction) => ({
    x: s.x + Math.cos(s.heading) * r * direction,
    z: s.z + Math.sin(s.heading) * r * direction,
    radius: r, direction,
  }))
  const centre = { x: level.size / 2, z: level.size / 2 }
  const fits = candidates.filter((c) => Math.min(c.x, c.z) >= margin && Math.max(c.x, c.z) <= level.size - margin)
  const nearCentre = (a: Point, b: Point) => Math.hypot(a.x - centre.x, a.z - centre.z) - Math.hypot(b.x - centre.x, b.z - centre.z)
  const best = (fits.length > 0 ? fits : candidates).sort(nearCentre)[0]!
  s.orbit = { ...best, x: clamp(best.x, margin, level.size - margin), z: clamp(best.z, margin, level.size - margin) }
  s.phase = 'LOITER'
}

/** Memajukan UAV satu tick. Mengembalikan true pada saat mendarat di pad. */
export function stepUav(s: UavState, input: ControlInput, dt: number, world: UavWorld): boolean {
  if (!isAirborne(s)) return false
  if (s.energy <= 0) {
    Object.assign(s, { phase: 'DOWN', vx: 0, vz: 0, vy: 0, groundSpeed: 0, y: heightAt(world.level, s.x, s.z), boosting: false })
    return false
  }
  const boosting = stepBoost(s, s.type === 'multirotor' && s.phase === 'FLY' && input.boost === true && Math.hypot(input.x, input.y) > 0.3, BOOST.refillS, dt)
  const landed = s.type === 'multirotor' ? stepMultirotor(s, input, dt, world) : stepFixedWing(s, input, dt, world)
  const use = s.type === 'multirotor' ? { idle: 0.16, v: 0.004, u: 0.015 } : { idle: 0.08, v: 0.002, u: 0.01 }
  s.energy = Math.max(0, s.energy - (use.idle + use.v * s.groundSpeed + use.u * Math.max(0, s.vy) + (boosting ? BOOST.energyPerS : 0)) * dt)
  // Melawan angin memakan daya tambahan.
  if (world.wind) s.energy = Math.max(0, s.energy - 0.008 * Math.hypot(world.wind.mean.x + world.wind.gust.x, world.wind.mean.z + world.wind.gust.z) * dt)
  return landed
}

function touchDown(s: UavState, pad: Point): true {
  Object.assign(s, { phase: 'PAD', x: pad.x, y: 0, z: pad.z, vx: 0, vz: 0, vy: 0, groundSpeed: 0, turnRate: 0, orbit: null, blockedId: null })
  return true
}

function stepMultirotor(s: UavState, input: ControlInput, dt: number, { level, airspace, wind }: UavWorld): boolean {
  const M = MULTIROTOR
  const pad = level.basecamp
  let wantX = 0
  let wantZ = 0
  let wantClimb = 0
  if (s.phase === 'TAKEOFF') {
    wantClimb = 7
  } else if (s.phase === 'LANDING') {
    const dx = pad.x - s.x
    const dz = pad.z - s.z
    const d = Math.hypot(dx, dz)
    if (d > 0.05) {
      const v = Math.min(9, d * 1.8)
      wantX = (dx / d) * v
      wantZ = (dz / d) * v
    }
    // Turun cepat, lalu melunak menjelang pad.
    wantClimb = d < 1.5 ? -Math.min(8, 1.8 + s.y * 0.7) : 0
  } else {
    const push = Math.max(1, Math.hypot(input.x, input.y))
    const top = s.boosting ? M.maxBoost : M.maxSpeed
    wantX = (input.x / push) * top
    wantZ = (-input.y / push) * top
    wantClimb = input.climb * M.climb
    if (wind) {
      // Pengendali menahan angin rata-rata saat melayang, sehingga hanya embusan yang menggeser.
      const k = push > 1 || input.x !== 0 || input.y !== 0 ? DRIFT.moving : 0
      wantX += wind.mean.x * k + wind.gust.x * (k || DRIFT.hover)
      wantZ += wind.mean.z * k + wind.gust.z * (k || DRIFT.hover)
    }
    // Mengikuti lereng: naik sendiri bila terlalu dekat dengan tanah.
    if (level.relief && s.y < heightAt(level, s.x, s.z) + M.minAlt) wantClimb = M.climb
  }

  const dvx = wantX - s.vx
  const dvz = wantZ - s.vz
  const dv = Math.hypot(dvx, dvz)
  // Melepas kendali mengerem lebih kuat, sehingga UAV mudah dihentikan di atas titik yang dituju.
  const accel = M.accel * (s.boosting ? 1.5 : wantX === 0 && wantZ === 0 ? 1.2 : 1)
  const k = dv > 0 ? Math.min(1, (accel * dt) / dv) : 0
  s.vx += dvx * k
  s.vz += dvz * k

  // Penghindaran: komponen gerak menuju penghalang ditahan, tanpa pantulan.
  s.blockedId = null
  const oldX = s.x
  const oldZ = s.z
  const tryMove = (x: number, z: number) => {
    const hit = airspace.topAt(x, z, M.radiusM)
    if (level.relief && s.phase === 'FLY' && heightAt(level, x, z) + TERRAIN_CLEAR_M > s.y) {
      s.blockedId = 'terrain'
      return false
    }
    if (hit.height + 1 <= s.y || s.phase === 'LANDING' || s.phase === 'TAKEOFF') return true
    s.blockedId = hit.id
    return false
  }
  const nx = clamp(s.x + s.vx * dt, 2, level.size - 2)
  if (tryMove(nx, s.z)) s.x = nx
  else s.vx = 0
  const nz = clamp(s.z + s.vz * dt, 2, level.size - 2)
  if (tryMove(s.x, nz)) s.z = nz
  else s.vz = 0
  s.groundSpeed = Math.hypot(s.x - oldX, s.z - oldZ) / dt

  s.vy = approach(s.vy, wantClimb, 22 * dt)
  const floor = s.phase === 'FLY' ? Math.max(heightAt(level, s.x, s.z) + M.minAlt, airspace.topAt(s.x, s.z, M.radiusM).height + 1.5) : 0
  const y = clamp(s.y + s.vy * dt, Math.min(floor, s.y), M.maxAlt)
  s.vy = (y - s.y) / dt
  s.y = y

  if (s.groundSpeed > 0.8) {
    const error = wrap(Math.atan2(s.vx, -s.vz) - s.heading)
    s.turnRate = clamp(error * 5, -4.5, 4.5)
    s.heading += s.turnRate * dt
  } else s.turnRate = 0

  if (s.phase === 'TAKEOFF' && s.y >= M.takeoffAlt) s.phase = 'FLY'
  return s.phase === 'LANDING' && s.y <= 0 ? touchDown(s, pad) : false
}

function stepFixedWing(s: UavState, input: ControlInput, dt: number, { level, wind }: UavWorld): boolean {
  const F = FIXEDWING
  const pad = level.basecamp
  const dir = { x: Math.sin(pad.heading), z: -Math.cos(pad.heading) }
  const right = { x: -dir.z, z: dir.x }
  const at = (along: number, across: number): Point => ({ x: pad.x + dir.x * along + right.x * across * s.side, z: pad.z + dir.z * along + right.z * across * s.side })
  const bearing = (p: Point) => Math.atan2(p.x - s.x, -(p.z - s.z))
  /** Kemudi −1…1 menuju arah tertentu */
  const steerTo = (heading: number) => clamp(wrap(heading - s.heading) * 2.5, -1, 1)

  let steer = 0
  let climb = 0
  let speed = s.targetSpeed
  let accel = 9

  switch (s.phase) {
    case 'TAKEOFF':
      steer = steerTo(pad.heading)
      climb = s.groundSpeed >= F.minSpeed ? F.climb : 0
      speed = F.cruise
      accel = 12
      if (s.y >= F.minAlt) s.phase = 'FLY'
      break
    case 'FLY': {
      if (input.frame === 'world') {
        const push = Math.min(1, Math.hypot(input.x, input.y))
        if (push > 0) {
          steer = steerTo(Math.atan2(input.x, input.y))
          s.targetSpeed = F.minSpeed + push * (F.maxSpeed - F.minSpeed)
        }
      } else {
        steer = clamp(input.x, -1, 1)
        s.targetSpeed = clamp(s.targetSpeed + input.y * 16 * dt, F.minSpeed, F.maxSpeed)
      }
      speed = s.targetSpeed
      climb = input.climb * F.climb
      // Belok pelindung sebelum batas peta. Radius 45 m selalu cukup di dalam margin ini.
      const vx = Math.sin(s.heading)
      const vz = -Math.cos(s.heading)
      const leaving = (s.x < F.edgeM && vx < 0) || (s.x > level.size - F.edgeM && vx > 0) || (s.z < F.edgeM && vz < 0) || (s.z > level.size - F.edgeM && vz > 0)
      if (leaving) steer = Math.sign(wrap(bearing({ x: level.size / 2, z: level.size / 2 }) - s.heading)) || 1
      s.blockedId = leaving ? 'boundary' : null
      break
    }
    case 'LOITER': {
      const o = s.orbit!
      const dx = s.x - o.x
      const dz = s.z - o.z
      const d = Math.max(1, Math.hypot(dx, dz))
      // Garis singgung orbit, dikoreksi menuju radius yang diminta.
      const tangent = Math.atan2(-dz * o.direction, -dx * o.direction)
      const inward = clamp((d - o.radius) / 30, -1.2, 1.2) * o.direction
      steer = clamp(wrap(tangent + inward - s.heading) * 2.5 + (F.turnRadius / o.radius) * o.direction * (Math.abs(d - o.radius) < 25 ? 1 : 0), -1, 1)
      speed = F.cruise
      climb = input.climb * F.climb
      break
    }
    default: {
      const along = (pad.x - s.x) * dir.x + (pad.z - s.z) * dir.z
      const across = (s.x - pad.x) * right.x + (s.z - pad.z) * right.z
      speed = F.minSpeed + 2
      if (s.leg < 2) {
        const target = s.leg === 0 ? at(0, ABEAM_M) : at(-FINAL_M, ABEAM_M)
        steer = steerTo(bearing(target))
        climb = clamp((F.minAlt - s.y) * 0.5, -F.climb, F.climb)
        if (Math.hypot(target.x - s.x, target.z - s.z) < 32) s.leg++
      } else {
        const aligned = Math.abs(wrap(pad.heading - s.heading)) < 0.35 && Math.abs(across) < 6
        steer = steerTo(pad.heading + clamp(-across / 30, -0.9, 0.9))
        if (Math.abs(wrap(pad.heading - s.heading)) > 1.6) steer = s.side // belok dasar menuju garis final
        // Lereng luncur berujung 25 m sebelum pad, cukup untuk menggelinding dan berhenti di pad.
        const slope = F.minAlt / (FINAL_M - 25)
        const glide = Math.min(F.minAlt, (along - 25) * slope)
        climb = clamp((glide - s.y) * 0.8 - (glide < F.minAlt ? slope * s.groundSpeed : 0), -F.climb, F.climb)
        speed = F.minSpeed
        if (!aligned && along < 110 && s.y > 0.5) s.leg = 0 // ulangi pendekatan
        if (s.y <= 0.05) {
          // Menggelinding di landasan sampai berhenti tepat di pad.
          s.y = 0
          climb = 0
          steer = steerTo(bearing(pad))
          speed = along > 0 ? Math.sqrt(2 * 9 * Math.max(0, along)) : 0
          accel = 60
          if (along < 0.6) return touchDown(s, pad)
          speed = Math.min(speed, s.groundSpeed)
        }
      }
    }
  }

  s.groundSpeed = approach(s.groundSpeed, speed, accel * dt)
  if (s.y > 0) s.groundSpeed = Math.max(F.minSpeed, s.groundSpeed)
  s.turnRate = s.groundSpeed > 0 ? steer * (s.groundSpeed / F.turnRadius) : 0
  s.heading += s.turnRate * dt
  s.vx = Math.sin(s.heading) * s.groundSpeed
  s.vz = -Math.cos(s.heading) * s.groundSpeed
  s.x += s.vx * dt
  s.z += s.vz * dt
  // Lepas landas dan pendekatan otomatis sudah mengoreksi angin sendiri.
  if (wind && (s.phase === 'FLY' || s.phase === 'LOITER')) {
    s.x += (wind.mean.x + wind.gust.x) * DRIFT.wing * dt
    s.z += (wind.mean.z + wind.gust.z) * DRIFT.wing * dt
  }
  s.vy = approach(s.vy, climb, 14 * dt)
  const low = s.phase === 'FLY' || s.phase === 'LOITER' ? Math.min(F.minAlt, s.y) : 0
  const y = clamp(s.y + s.vy * dt, low, F.maxAlt)
  s.vy = (y - s.y) / dt
  s.y = y
  return false
}
