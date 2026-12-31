import type { ControlInput } from '../core/types'
import type { GroundMover } from '../world/physics'
import { MAX_CLIMB } from '../world/relief'
import { BOOST, stepBoost, type BoostState } from './boost'

/** Parameter permainan GDD §4, bukan spesifikasi UGV riset. Energi juga bukan endurance perangkat. */
export const UGV = {
  radiusM: 1.2,
  maxForward: 12,
  maxBoost: 17,
  maxReverse: 5,
  accel: 9,
  boostAccel: 16,
  coast: 5,
  brake: 20,
  /** Laju belok saat pelan dan saat melaju penuh, rad/s */
  turnSlow: (150 * Math.PI) / 180,
  turnFast: (104 * Math.PI) / 180,
  turnAccel: 16,
  /** Peredaman selip samping per detik. Makin kecil makin meluncur. */
  grip: { road: 8.5, ground: 4.2, handbrake: 1.7 },
  handbrake: 7,
  /** Kelajuan puncak di luar jalan */
  groundFactor: 0.74,
  driftM: 2.2,
  antennaM: 1,
  energyIdle: 0.025,
  energyPerSpeed: 0.018,
  /** Laju yang hilang per satuan tanjakan, dan tambahan energi per meter naik */
  climbLoss: 1.5,
  energyPerRise: 0.08,
} as const

export interface UgvState extends BoostState {
  x: number
  z: number
  /** Radian searah jarum jam dari utara (−Z) */
  heading: number
  /** Kecepatan maju bertanda, m/s */
  speed: number
  /** Selip ke kanan badan, m/s */
  slip: number
  /** Laju belok, rad/s */
  yawRate: number
  /** Kelajuan perpindahan sebenarnya, m/s */
  groundSpeed: number
  energy: number
}

/** Medan di bawah UGV. drag mengalikan kelajuan puncak. */
export interface Ground {
  onRoad: boolean
  drag: number
  /** Pengali cengkeraman dan rem, 1 saat kering */
  grip?: number
  brake?: number
  /** Kenaikan tanah per meter ke timur dan ke selatan */
  slope?: { x: number, z: number }
}

export const createUgvState = (at: { x: number, z: number, heading: number }): UgvState =>
  ({ x: at.x, z: at.z, heading: at.heading, speed: 0, slip: 0, yawRate: 0, groundSpeed: 0, energy: 100, boost: 1, boosting: false })

const approach = (value: number, target: number, step: number): number =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step)

/** Joystick menunjuk arah dunia: UGV berputar ke sana, lalu melaju. Keyboard langsung mengatur gas dan kemudi. */
function resolveDrive(heading: number, c: ControlInput): { throttle: number, steer: number } {
  if (c.frame === 'body') return { throttle: c.y, steer: c.y < 0 ? -c.x : c.x }
  const push = Math.min(1, Math.hypot(c.x, c.y))
  if (push === 0) return { throttle: 0, steer: 0 }
  const wanted = Math.atan2(c.x, c.y)
  const error = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading))
  return { throttle: push * Math.max(0, Math.cos(error)) ** 2, steer: Math.max(-1, Math.min(1, error * 3.5)) }
}

/** Langkah terpanjang per panggilan mesin fisika, lebih pendek dari jarak aman kontaknya. */
const STEP_M = 0.08

/** Memajukan UGV satu tick dan mengembalikan ID rintangan yang menahan gerak. */
export function stepUgv(s: UgvState, control: ControlInput, dt: number, ground: Ground, mover: GroundMover): string | null {
  const powered = s.energy > 0
  const { throttle, steer } = powered ? resolveDrive(s.heading, control) : { throttle: 0, steer: 0 }
  const braking = !powered || control.brake
  const drifting = Math.abs(s.slip) > UGV.driftM
  const boosting = stepBoost(s, powered && !braking && throttle > 0.3 && control.boost === true, drifting ? BOOST.driftRefillS : BOOST.refillS, dt)

  // Badan berputar, sedangkan arah laju mengejar. Selisihnya menjadi selip samping.
  const pace = Math.min(1, Math.abs(s.speed) / UGV.maxForward)
  s.yawRate = approach(s.yawRate, steer * (UGV.turnSlow + (UGV.turnFast - UGV.turnSlow) * pace), UGV.turnAccel * dt)
  const turn = s.yawRate * dt
  s.heading += turn
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  ;[s.speed, s.slip] = [s.speed * cos + s.slip * sin, s.slip * cos - s.speed * sin]
  const handbrake = braking && powered && steer !== 0 && Math.abs(s.speed) > 4
  s.slip *= Math.exp(-(handbrake ? UGV.grip.handbrake : ground.onRoad ? UGV.grip.road : UGV.grip.ground) * (ground.grip ?? 1) * dt)

  const top = throttle > 0 ? (boosting ? UGV.maxBoost : UGV.maxForward) : UGV.maxReverse
  let target = braking ? 0 : throttle * top * ground.drag
  const { slope } = ground
  // Tanjakan searah badan. Rem tetap menahan kendaraan di lereng.
  const grade = slope ? slope.x * Math.sin(s.heading) - slope.z * Math.cos(s.heading) : 0
  if (slope && !braking) {
    const climb = grade * Math.sign(target)
    if (climb > MAX_CLIMB) target = -Math.sign(target) * 3
    else if (target !== 0) target *= climb > 0 ? 1 - (boosting ? 0.6 : 1) * UGV.climbLoss * climb : 1 - 0.5 * Math.max(-0.4, climb)
    else if (Math.abs(grade) > 0.12) target = -grade * 9
    if (!ground.onRoad) s.slip -= 5 * (slope.x * Math.cos(s.heading) + slope.z * Math.sin(s.heading)) * dt
  }
  const stopping = UGV.brake * (ground.brake ?? 1)
  const rate = handbrake ? UGV.handbrake
    : braking || s.speed * target < 0 ? stopping
    : Math.abs(target) < Math.abs(s.speed) ? (throttle === 0 ? UGV.coast : stopping * 0.6)
    // Tarikan penuh saat pelan, lalu melandai menjelang kelajuan puncak.
    : (boosting ? UGV.boostAccel : UGV.accel) * (1.25 - 0.8 * Math.min(1, Math.abs(s.speed) / Math.max(1, Math.abs(target))))
  s.speed = approach(s.speed, target, rate * dt)

  let hitId: string | null = null
  s.groundSpeed = 0
  const asked = Math.hypot(s.speed, s.slip)
  if (asked < 0.02 && target === 0) s.speed = s.slip = 0
  else {
    const [fx, fz] = [Math.sin(s.heading), -Math.cos(s.heading)]
    const parts = Math.ceil((asked * dt) / STEP_M)
    const dx = ((fx * s.speed - fz * s.slip) * dt) / parts
    const dz = ((fz * s.speed + fx * s.slip) * dt) / parts
    const from = { x: s.x, z: s.z }
    for (let i = 0; i < parts; i++) {
      const next = mover.move(s, dx, dz)
      s.x = next.x
      s.z = next.z
      hitId = next.hitId ?? hitId
    }
    s.groundSpeed = Math.hypot(s.x - from.x, s.z - from.z) / dt
    if (hitId) {
      // Komponen yang menembus dinding hilang tanpa pantulan. Batas sebanding dengan gerak yang lolos,
      // sehingga tabrakan tegak lurus berhenti dan serempetan tetap meluncur.
      const limit = (s.speed > 0 ? UGV.maxForward : UGV.maxReverse) * (s.groundSpeed / asked)
      s.speed = Math.sign(s.speed) * Math.min(Math.abs(s.speed), limit)
      s.slip = 0
    }
  }
  if (powered) s.energy = Math.max(0, s.energy - (UGV.energyIdle + UGV.energyPerSpeed * s.groundSpeed + (boosting ? BOOST.energyPerS : 0)) * dt)
  if (powered && slope) s.energy = Math.max(0, s.energy - UGV.energyPerRise * Math.max(0, grade * s.speed) * dt)
  return hitId
}
