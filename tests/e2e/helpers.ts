import { expect, type BrowserContext, type CDPSession, type Page } from '@playwright/test'
import { m01 } from '../../content/m01'
import type { Snapshot } from '../../src/core/run'
import type { Action, Command, SimEvent, UavType } from '../../src/core/types'
import { VIEW_YAW } from '../../src/rendering/axes'
import type { SaveData, SaveState } from '../../src/storage/save'
import type { Mission, Point } from '../../src/world/level'
import { route } from '../unit/driver'

interface AudioInfo {
  playing: boolean, step: number, context: AudioContextState
  cues: { cue: string, at: number }[]
  gains: Record<'master' | 'world' | 'motor' | 'base' | 'pulse' | 'harmony', number>
}
interface TestHook {
  snapshot(): Snapshot
  events(): SimEvent[]
  ledger(): unknown[]
  stats(): { calls: number, triangles: number }
  mode(): string
  mission(): Mission
  save(): SaveData
  saveState(): SaveState
  exports(): { json: string, csv: string }
  audio(): AudioInfo | null
  measurePeak(): Promise<{ peakDb: number, rmsDb: number, loopJumpDb: number }>
  advance(ticks: number): void
  enqueue(action: Action, tick?: number): void
}
declare global { interface Window { __sancharTest: TestHook } }

export const SHOTS = 'test-results/shots'
export const snapshot = (page: Page) => page.evaluate(() => window.__sancharTest.snapshot())
export const mode = (page: Page) => page.evaluate(() => window.__sancharTest.mode())
export const audio = (page: Page) => page.evaluate(() => window.__sancharTest.audio())
export const sheet = (page: Page, name: string) => page.locator(`#sheet[data-name="${name}"]`)
/** Panel peta atau telemetri yang terbuka di atas permainan berjalan */
export const panel = (page: Page, name: string) => page.locator(`#panel[data-name="${name}"]`)
export const act = (page: Page, action: string, arg?: string) => page.locator(`#sheet [data-action="${action}"]${arg ? `[data-arg="${arg}"]` : ''}`)

/** Mengisi simpanan sebelum aplikasi membacanya, seperti kunjungan kedua. */
export async function seedSave(page: Page, value: unknown): Promise<void> {
  await page.goto('/')
  await act(page, 'start').waitFor()
  await page.evaluate((v) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('sanchar', 1)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('save', 'readwrite')
      tx.objectStore('save').put(v, 'main')
      tx.oncomplete = () => { open.result.close(); resolve() }
    }
  }), value)
  await page.reload()
  await act(page, 'start').waitFor()
}

export async function openBriefing(page: Page, id = 'M01'): Promise<void> {
  if (page.url() === 'about:blank') await page.goto('/')
  await act(page, 'select').click()
  await act(page, 'briefing', id).click()
  await expect(sheet(page, 'briefing')).toBeVisible()
}

export async function deploy(page: Page, id = 'M01', uav?: UavType): Promise<void> {
  await openBriefing(page, id)
  if (uav) await act(page, 'choose-uav', uav).click()
  await act(page, 'deploy').click()
  await expect(page.locator('#sheet')).toBeHidden()
}

/** Memutar rekaman perintah lewat antrean yang sama dengan pemain. Perintah masuk sebelum tick pertama. */
export async function replay(page: Page, commands: Command[]): Promise<void> {
  await page.evaluate((list) => {
    document.querySelector<HTMLElement>('[data-action="deploy"]')!.click()
    for (const c of list) window.__sancharTest.enqueue(c.action, c.tick)
  }, commands)
}

/** Lompatan simulasi menahan bingkai, sehingga permainan menjeda diri. Itu perilaku yang benar, jadi uji menekan Resume. */
export async function skip(page: Page, ticks: number): Promise<void> {
  await page.evaluate((n) => window.__sancharTest.advance(n), ticks)
  await page.waitForTimeout(250)
  if (await sheet(page, 'pause').isVisible()) await act(page, 'resume').click()
}

export interface Pilot {
  /** Menggerakkan kendaraan aktif ke arah dunia tertentu. null berarti lepas semua kendali. */
  steer(from: { x: number, z: number, heading: number }, to: Point | null): Promise<void>
}

/** Pilot keyboard: menekan tombol nyata, membaca pose hanya untuk navigasi uji. */
export function keyboardPilot(page: Page, vehicle: 'ugv' | 'multirotor'): Pilot {
  const down = new Set<string>()
  const key = async (code: string, on: boolean) => {
    if (on === down.has(code)) return
    if (on) { down.add(code); await page.keyboard.down(code) } else { down.delete(code); await page.keyboard.up(code) }
  }
  return {
    async steer(from, to) {
      if (!to) { for (const code of [...down]) await key(code, false); return }
      const wanted = Math.atan2(to.x - from.x, -(to.z - from.z))
      if (vehicle === 'multirotor') {
        const { right, up } = onScreen(from, to)
        await key('KeyW', up > 0.38)
        await key('KeyS', up < -0.38)
        await key('KeyD', right > 0.38)
        await key('KeyA', right < -0.38)
        return
      }
      const error = Math.atan2(Math.sin(wanted - from.heading), Math.cos(wanted - from.heading))
      await key('KeyW', Math.abs(error) < 0.7)
      await key('KeyA', error < -0.12)
      await key('KeyD', error > 0.12)
    },
  }
}

function onScreen(from: Point, to: Point): { right: number, up: number } {
  const d = Math.hypot(to.x - from.x, to.z - from.z) || 1
  const [x, y] = [(to.x - from.x) / d, -(to.z - from.z) / d]
  const [c, s] = [Math.cos(VIEW_YAW), Math.sin(VIEW_YAW)]
  return { right: x * c - y * s, up: x * s + y * c }
}

export interface Finger { x: number, y: number, id: number }

export class TouchPilot implements Pilot {
  private held = false
  private constructor(private page: Page, private cdp: CDPSession) {}
  static async open(context: BrowserContext, page: Page): Promise<TouchPilot> { return new TouchPilot(page, await context.newCDPSession(page)) }

  send(type: 'touchStart' | 'touchMove' | 'touchEnd', points: Finger[]): Promise<unknown> { return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points }) }

  async centre(selector: string): Promise<Finger & { r: number }> {
    const b = (await this.page.locator(selector).boundingBox())!
    expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44)
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, r: b.width / 2, id: 1 }
  }

  async stick(right: number, up: number): Promise<Finger> {
    const c = await this.centre('#joystick')
    return { x: c.x + right * c.r * 0.9, y: c.y - up * c.r * 0.9, id: 1 }
  }

  async steer(from: Point, to: Point | null): Promise<void> {
    if (!to) {
      if (this.held) await this.send('touchEnd', [])
      this.held = false
      return
    }
    const { right, up } = onScreen(from, to)
    await this.send(this.held ? 'touchMove' : 'touchStart', [await this.stick(right, up)])
    this.held = true
  }
}

/** Menjalankan kendaraan aktif melewati titik-titik. Berhenti lebih awal bila stop() benar. */
export async function follow(page: Page, pilot: Pilot, points: Point[], near = 2.6, stop: (s: Snapshot) => boolean = () => false): Promise<void> {
  for (const p of points) {
    const deadline = Date.now() + 60_000
    for (;;) {
      const s = await snapshot(page)
      const me = s.active === 'ugv' ? s.ugv : s.uav
      if (stop(s) || s.outcome.status !== 'RUNNING') return pilot.steer(me, null)
      if (Math.hypot(p.x - me.x, p.z - me.z) < near) break
      if (Date.now() > deadline) throw new Error(`Tidak mencapai (${p.x}, ${p.z}), berada di (${me.x.toFixed(1)}, ${me.z.toFixed(1)}), mode ${await mode(page)}`)
      await pilot.steer(me, p)
    }
  }
  const s = await snapshot(page)
  await pilot.steer(s.active === 'ugv' ? s.ugv : s.uav, null)
}

export async function driveTo(page: Page, pilot: Pilot, to: Point, stop?: (s: Snapshot) => boolean): Promise<void> {
  const { ugv } = await snapshot(page)
  await follow(page, pilot, route(m01.level, ugv, to), 2.6, stop)
}
