import { profiles } from '../../content/missions'
import { Run } from '../../src/core/run'
import type { UavType } from '../../src/core/types'
import type { Mission, Point } from '../../src/world/level'
import { complete, driveTo, fetchReports, hasOnUav, land, launch, returnToBase, steerUav, switchVehicle, until } from './driver'

type Stop = [id: number, at: Point]
export const M01_STOPS: Stop[] = [[1, { x: 58, z: 142 }], [2, { x: 180, z: 101 }], [3, { x: 194, z: 122 }]]

/** Mengunjungi titik penerimaan dan menunggu laporan node. Berhenti bila misi selesai di jalan. */
export function collect(run: Run, stops: Stop[]): void {
  for (const [id, at] of stops) {
    if (run.outcome.status !== 'RUNNING') return
    try { driveTo(run, at) } catch (e) { if (!complete(run)) throw e; return }
    until(run, () => run.snapshot().nodes[id - 1]!.report !== null, 60)
  }
}

/** M01 rute A: UAV ditahan di antara UGV dan posko sebagai relay langsung. */
export function solveRelay(run: Run): void {
  const relay = { x: 105, z: 160 }
  launch(run)
  until(run, () => Math.hypot(run.poses().uav.x - relay.x, run.poses().uav.z - relay.z) < 2, 60, () => steerUav(run, relay, 45))
  switchVehicle(run)
  collect(run, M01_STOPS)
  if (!complete(run)) until(run, () => complete(run), 60)
}

/** M01 rute B: kumpulkan semua, terima dari cache UGV, lalu mendarat. */
export function solveByLanding(run: Run): void {
  collect(run, M01_STOPS)
  launch(run)
  fetchReports(run, [1, 2, 3], 30)
  land(run, 30)
  until(run, () => complete(run), 5)
}

/** Menyelesaikan satu misi dengan konfigurasi normal, hanya lewat perintah yang tersedia bagi pemain. */
export function solve(mission: Mission, uav: UavType, runId = 'bot'): Run {
  const run = new Run({ mission, uav, profiles, runId })
  const loiter = () => { run.enqueue({ type: 'loiter' }); run.step() }
  switch (mission.id) {
    case 'M01':
      solveRelay(run)
      break
    case 'M02':
      collect(run, [[3, { x: 354, z: 380 }], [2, { x: 385, z: 96 }], [1, { x: 205, z: 192 }]])
      launch(run)
      fetchReports(run, [1, 2, 3], 35)
      returnToBase(run, 35, () => complete(run))
      break
    case 'M03':
      collect(run, [[1, { x: 141, z: 334 }], [3, { x: 229, z: 205 }], [2, { x: 160, z: 122 }]])
      launch(run)
      fetchReports(run, [1, 2, 3], 30)
      land(run, 30)
      until(run, () => complete(run), 5)
      break
    case 'M04':
      launch(run)
      switchVehicle(run) // fixed-wing mulai loiter otomatis selama UGV mengumpulkan data
      collect(run, [[1, { x: 1290, z: 582 }], [2, { x: 1450, z: 511 }], [3, { x: 1502, z: 690 }]])
      switchVehicle(run)
      loiter()
      until(run, () => run.snapshot().sik.state === 'CONNECTED', 120, () => steerUav(run, run.poses().ugv, 60))
      loiter()
      until(run, () => hasOnUav(run, [1, 2, 3]) && run.snapshot().goals.loiter === true, 60)
      loiter()
      returnToBase(run, 60, () => complete(run))
      break
    case 'M05':
      collect(run, [[3, { x: 658, z: 318 }]])
      launch(run)
      fetchReports(run, [3], 60)
      returnToBase(run, 60, () => run.snapshot().nodes[2]!.done)
      switchVehicle(run)
      collect(run, [[2, { x: 585, z: 271 }], [1, { x: 743, z: 396 }]])
      switchVehicle(run)
      if (uav === 'fixedwing') loiter()
      fetchReports(run, [1, 2, 3], 60)
      returnToBase(run, 60, () => complete(run))
      break
    default: throw new Error(`Belum ada solusi bot untuk ${mission.id}`)
  }
  return run
}
