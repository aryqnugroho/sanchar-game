import type { Run } from '../../src/core/run'
import type { ControlInput, NodeId } from '../../src/core/types'
import type { Point } from '../../src/world/level'
import { route } from '../../src/world/route'

export { route }

export const FORWARD: ControlInput = { frame: 'body', x: 0, y: 1, climb: 0, brake: false }
export const REVERSE: ControlInput = { ...FORWARD, y: -1 }
export const STOP: ControlInput = { ...FORWARD, y: 0, brake: true }

export const stepSeconds = (run: Run, s: number): void => { for (let i = 0; i < s * 60; i++) run.step() }
export const seconds = (run: Run): number => run.tick / 60

/** Memajukan run sampai syarat terpenuhi. onStep boleh mengirim perintah tiap tick. */
export function until(run: Run, done: () => boolean, timeoutS: number, onStep?: () => void): void {
  const limit = run.tick + timeoutS * 60
  while (!done()) {
    if (run.tick >= limit || run.outcome.status !== 'RUNNING') {
      const s = run.snapshot()
      throw new Error(`Syarat tidak tercapai pada ${seconds(run).toFixed(0)} s (${JSON.stringify(run.outcome)}). UGV ${s.ugv.x.toFixed(0)},${s.ugv.z.toFixed(0)} UAV ${s.uav.phase} ${s.uav.x.toFixed(0)},${s.uav.y.toFixed(0)},${s.uav.z.toFixed(0)} SiK ${s.sik.state} base ${s.base.reason} node ${s.nodes.map((n) => `${n.data}/${n.delivery}/${n.done}`).join(' ')}`)
    }
    onStep?.()
    run.step()
  }
}

const toward = (from: Point, to: Point, speed = 1): Pick<ControlInput, 'x' | 'y'> => {
  const d = Math.hypot(to.x - from.x, to.z - from.z) || 1
  return { x: ((to.x - from.x) / d) * speed, y: (-(to.z - from.z) / d) * speed }
}

/** Mengemudi memakai perintah yang sama dengan joystick pemain. */
export function driveThrough(run: Run, points: Point[], timeoutS = 240): void {
  for (const [i, p] of points.entries()) {
    const near = i === points.length - 1 ? 1.2 : 2.2
    until(run, () => { const u = run.poses().ugv; return Math.hypot(p.x - u.x, p.z - u.z) < near }, timeoutS, () => {
      run.enqueue({ type: 'control', input: { frame: 'world', ...toward(run.poses().ugv, p), climb: 0, brake: false } })
    })
  }
  run.enqueue({ type: 'control', input: STOP })
}

export const driveTo = (run: Run, p: Point): void => driveThrough(run, route(run.config.mission.level, run.poses().ugv, p))

export const context = (run: Run): void => { run.enqueue({ type: 'context' }); run.step() }
export const switchVehicle = (run: Run): void => { run.enqueue({ type: 'switch' }); run.step() }

/** Mengarahkan UAV aktif ke satu titik dan ketinggian. */
export function steerUav(run: Run, p: Point, altitude: number): void {
  const { uav } = run.poses()
  const d = Math.hypot(p.x - uav.x, p.z - uav.z)
  const speed = run.config.uav === 'fixedwing' ? 1 : d < 1 ? 0 : Math.min(1, d / 15)
  run.enqueue({ type: 'control', input: { frame: 'world', ...toward(uav, p, speed), climb: Math.max(-1, Math.min(1, (altitude - uav.y) / 4)), brake: false } })
}

export function launch(run: Run): void {
  if (run.snapshot().active === 'ugv') switchVehicle(run)
  context(run)
  until(run, () => run.snapshot().uav.phase === 'FLY', 30)
}

export const hasOnUav = (run: Run, ids: NodeId[]): boolean => run.snapshot().nodes.every((n) => !ids.includes(n.id) || n.delivery !== 'NONE')

/** Terbang ke arah UGV sampai laporan yang diminta berada di UAV. */
export function fetchReports(run: Run, ids: NodeId[], altitude: number): void {
  until(run, () => hasOnUav(run, ids), 200, () => {
    if (run.snapshot().uav.phase === 'LOITER') return
    steerUav(run, run.poses().ugv, altitude)
  })
}

export function returnToBase(run: Run, altitude: number, done: () => boolean): void {
  until(run, done, 240, () => steerUav(run, run.config.mission.level.basecamp, altitude))
}

/** Pulang dan mendarat, multirotor maupun fixed-wing. */
export function land(run: Run, altitude: number, done?: () => boolean): void {
  const offered = () => { const c = run.snapshot().context; return c === 'LAND' || c === 'APPROACH' }
  returnToBase(run, altitude, () => offered() || (done?.() ?? false))
  if (done?.()) return
  context(run)
  until(run, () => run.snapshot().uav.phase === 'PAD', 180)
}

export const complete = (run: Run): boolean => run.outcome.status === 'COMPLETE'
