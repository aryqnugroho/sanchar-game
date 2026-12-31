import type { Snapshot } from '../core/run'
import type { SimEvent } from '../core/types'
import type { Mission } from '../world/level'
import { hint } from './strings'

export interface Hint { kind: 'alert' | 'obstacle' | 'tutorial', text: string }

export interface HintContext {
  mission: Mission
  tutorial: boolean
  training?: import('./training').TrainingLog | null
  panel?: import('./panel').PanelKind | null
  touch: boolean
  /** Event terakhir per jenis pada run ini */
  last: Partial<Record<SimEvent['kind'], SimEvent>>
  /** Jarak yang sudah ditempuh UGV dari titik awal */
  movedM: number
}

/** Satu petunjuk pada satu waktu: energi dan tenggat, lalu hambatan, lalu tutorial (GDD §3). */
export function selectHint(s: Snapshot, c: HintContext): Hint | null {
  const { mission, last } = c
  const since = (kind: SimEvent['kind']) => (last[kind] ? s.timeMs - last[kind].timeMs : Infinity)
  const alert = (text: string): Hint => ({ kind: 'alert', text })
  const obstacle = (text: string): Hint => ({ kind: 'obstacle', text })
  const teach = (text: string): Hint => ({ kind: 'tutorial', text })
  const { uav, ugv } = s
  const carrying = s.nodes.some((n) => n.delivery === 'ON_UAV' || n.delivery === 'PENDING_ACK')

  if (ugv.sinking) return alert(hint.sinking)
  if (last.RECOVER?.reason === 'SUBMERGED_RESET' && since('RECOVER') < 5000) return obstacle(hint.sunkReset)
  if (uav.airborne && uav.energy <= 25) return alert(hint.uavLow)
  if (uav.airborne && uav.returnCost !== null && uav.energy < uav.returnCost + 5) return alert(hint.uavReturn)
  if (ugv.energy <= 25 && s.nodes.some((n) => !n.done)) return alert(hint.ugvLow)
  for (const n of s.nodes) {
    const limit = mission.nodeDeadlineMs[n.id]
    if (limit !== undefined && !n.done && limit - s.timeMs < 30_000) return alert(hint.nodeDeadline)
  }
  if (s.remainingMs < 60_000) return alert(hint.deadline)

  if (s.context === 'RECOVER') return obstacle(hint.recover)
  if (s.active === 'ugv' && last.COLLISION && since('COLLISION') < 4000 && !last.COLLISION.reason?.startsWith('avoid')) {
    const id = last.COLLISION.reason ?? ''
    return obstacle(id.includes('rubble') ? hint.rubble : id === 'river' || id === 'sea' ? hint.river : id.startsWith('boundary') ? hint.boundary : hint.collision)
  }
  if (s.active === 'ugv' && Math.abs(ugv.grade) > 0.55 && ugv.groundSpeed < 4) return obstacle(hint.steep)
  if (s.active === 'uav' && uav.blockedId) return obstacle(uav.blockedId === 'boundary' ? hint.boundary : hint.uavBlocked)
  if (s.base.handover !== null) return teach(hint.handover)

  if (c.training) {
    const text = c.training.hint(s, c.touch, c.panel ?? null)
    return text ? teach(text) : null
  }
  if (!c.tutorial) return null
  if (last.SERVER_INGEST && s.nodes.some((n) => !n.done) && since('SERVER_INGEST') < 5000 && s.nodes.filter((n) => n.serverSeq !== null).length === 1) return teach(hint.first)
  if (c.movedM < 5 && s.active === 'ugv' && !last.RX) return teach(c.touch ? hint.startTouch : hint.startKeyboard)
  if (!s.nodes.some((n) => n.report) && s.nodes.some((n) => n.link === 'CONNECTED')) return teach(hint.wait)

  const shm = s.nodes[0]!
  if (mission.minSampledMs[1] && s.timeMs < mission.minSampledMs[1] && shm.link === 'CONNECTED') return teach(hint.second)

  if (s.active === 'uav' && uav.airborne) {
    if (s.nodes.some((n) => n.report) && s.sik.state !== 'CONNECTED' && since('TAKE_OFF') > 6000 && !carrying) return teach(s.sik.obstacleIds.length > 0 ? hint.sikBlocked : hint.sikLost)
    if (mission.needsLoiter && s.goals.loiter === false && s.sik.state === 'CONNECTED' && uav.phase === 'FLY') return teach(hint.loiter)
    if (carrying && !s.base.up) return teach(s.base.reason === 'OUTAGE' ? hint.carryLocal : hint.carry)
  }
  const w = s.weather
  if (w && since('LIGHTNING') < 3500 && (w.strike?.index ?? 9) <= 2) return teach(hint.lightning)
  if (s.active === 'ugv' && ugv.grade > 0.13 && !ugv.boosting && ugv.groundSpeed < 10) return teach(c.touch ? hint.climbTouch : hint.climbKeyboard)
  if (w && w.rain > 0 && s.active === 'ugv' && c.movedM > 25 && c.movedM < 110) return teach(hint.slippery)
  if (w && s.active === 'uav' && uav.phase === 'FLY' && Math.hypot(w.wind.x, w.wind.z) > 3 && since('TAKE_OFF') < 11_000) return teach(hint.wind)
  if (since('NODE_STALE') < 5000 && s.active === 'ugv') {
    const node = s.nodes.find((n) => `N${n.id}` === last.NODE_STALE?.txId)
    return teach(node && node.obstacleIds.length > 0 ? hint.blocked : hint.stale)
  }
  if (uav.phase === 'PAD' && uav.energy > 0 && s.nodes.some((n) => !n.done && n.report && n.report.seq !== n.serverSeq)) {
    if (s.context === 'TAKE_OFF') return teach(c.touch ? hint.takeOffTouch : hint.takeOffKeyboard)
    if (s.active === 'ugv') return teach(c.touch ? hint.launchTouch : hint.launchKeyboard)
  }
  return null
}
