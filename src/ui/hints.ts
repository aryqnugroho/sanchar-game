import type { Snapshot } from '../core/run'
import type { SimEvent } from '../core/types'
import type { Mission } from '../world/level'
import { hint } from './strings'

export interface Hint { kind: 'alert' | 'obstacle' | 'tutorial', text: string }

export interface HintContext {
  mission: Mission
  tutorial: boolean
  training?: boolean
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
  if (s.active === 'uav' && uav.blockedId) return obstacle(uav.blockedId === 'boundary' ? hint.boundary : hint.uavBlocked)
  if (s.base.handover !== null) return teach(hint.handover)

  if (c.training) {
    const pick = (key: string, tap: string) => c.touch ? tap : key
    if (carrying) {
      if (s.base.up) return teach('3/3 · Posko terhubung. Tunggu paket tiba di server.')
      if (s.active === 'ugv') return teach(pick('3/3 · Tekan V. Bawa UAV ke posko.', '3/3 · Pilih UAV dan kembali ke posko.'))
      return teach(s.context === 'LAND' ? pick('3/3 · Tekan F untuk mendarat di posko.', '3/3 · Pilih Land di posko.') : '3/3 · Ikuti Basecamp. Dekati posko untuk mengirim data.')
    }
    if (!s.nodes.some(n => n.report)) {
      if (s.active === 'uav') return teach(pick('1/3 · Tekan V. Dekati N1 dengan UGV.', '1/3 · Pilih UGV. Dekati N1.'))
      if (s.nodes.some(n => n.link === 'CONNECTED')) return teach('1/3 · Wi-Fi aktif. Tunggu paket sensor.')
      return teach(pick('1/3 · W maju, A/D belok. Ikuti panah ke sensor.', '1/3 · Geser joystick mengikuti panah ke sensor.'))
    }
    if (s.active === 'ugv') return teach(pick('2/3 · Data tersimpan. Tekan V untuk memilih UAV.', '2/3 · Data tersimpan. Ketuk UAV.'))
    if (s.context === 'TAKE_OFF') return teach(pick('2/3 · Tekan F agar UAV menerima data lewat SiK.', '2/3 · Ketuk Take Off untuk menerima data lewat SiK.'))
    if (s.sik.obstacleIds.length) return teach(pick('2/3 · Tahan E untuk naik melewati penghalang.', '2/3 · Naikkan UAV melewati penghalang.'))
    return teach(s.sik.state === 'CONNECTED' ? '2/3 · SiK aktif. Tunggu transfer dari UGV.' : '2/3 · Dekati UGV agar radio SiK tersambung.')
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
