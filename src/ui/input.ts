import type { ControlInput, UavType } from '../core/types'
import { screenToWorld } from '../rendering/axes'

const DEAD_ZONE = 0.12
type Held = 'up' | 'down' | 'left' | 'right' | 'brake' | 'climb' | 'descend' | 'boost'
const HOLD: Record<string, Held> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'brake', ShiftLeft: 'boost', ShiftRight: 'boost', KeyE: 'climb', KeyQ: 'descend',
}
export type Press = 'fold' | 'switch' | 'context' | 'loiter' | 'map' | 'overlay' | 'telemetry' | 'pause' | 'close'
const PRESS: Record<string, Press> = { KeyH: 'fold', KeyV: 'switch', Tab: 'switch', KeyF: 'context', KeyL: 'loiter', KeyM: 'map', KeyR: 'overlay', KeyT: 'telemetry', Escape: 'close' }

export interface InputOptions {
  joystick: HTMLElement
  holds: Record<'brake' | 'climb' | 'descend' | 'boost', HTMLElement>
  vehicle(): 'ugv' | UavType
  onControl(input: ControlInput): void
  onPress(press: Press): void
}

/** Menggabungkan keyboard dan sentuhan menjadi satu perintah. Setiap kontrol memegang pointer sendiri. */
export class PlayerInput {
  enabled = false
  private keys = new Set<string>()
  private stick = { x: 0, y: 0 }
  private stickPointer: number | null = null
  private pointers = new Map<Held, number>()
  private last = ''
  private knob: HTMLElement

  constructor(private options: InputOptions) {
    const { joystick, holds } = options
    this.knob = joystick.querySelector<HTMLElement>('.knob')!
    const root = document.documentElement
    root.dataset.input = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard'

    addEventListener('keydown', (e) => {
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return
      const press = PRESS[e.code]
      // Tab tetap memindahkan fokus bila pemain sedang menelusuri tombol HUD.
      if (press && !(e.code === 'Tab' && document.activeElement instanceof HTMLButtonElement)) {
        e.preventDefault()
        root.dataset.input = 'keyboard'
        if (!e.repeat) options.onPress(press)
        return
      }
      if (!HOLD[e.code] || (e.code === 'Space' && e.target instanceof HTMLButtonElement)) return
      e.preventDefault()
      root.dataset.input = 'keyboard'
      this.keys.add(e.code)
      this.send()
    })
    addEventListener('keyup', (e) => { if (this.keys.delete(e.code)) this.send() })
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') root.dataset.input = 'touch' }, { capture: true })

    joystick.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.stickPointer !== null) return
      this.stickPointer = e.pointerId
      joystick.setPointerCapture(e.pointerId)
      this.moveStick(e)
    })
    joystick.addEventListener('pointermove', (e) => { if (e.pointerId === this.stickPointer) this.moveStick(e) })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) joystick.addEventListener(type, (e) => { if (e.pointerId === this.stickPointer) this.releaseStick() })

    for (const [name, element] of Object.entries(holds) as [Held, HTMLElement][]) {
      element.addEventListener('pointerdown', (e) => {
        if (!this.enabled || this.pointers.has(name)) return
        this.pointers.set(name, e.pointerId)
        element.dataset.held = 'true' // :active tidak andal saat jari lain menahan joystick
        element.setPointerCapture(e.pointerId)
        this.send()
      })
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) element.addEventListener(type, (e) => {
        if (this.pointers.get(name) !== e.pointerId) return
        this.pointers.delete(name)
        element.dataset.held = 'false'
        this.send()
      })
    }
  }

  get touch(): boolean { return document.documentElement.dataset.input === 'touch' }

  /** Mengosongkan seluruh input, dipakai saat jeda, pergantian kendaraan, dan mulai ulang. */
  clear(): void {
    this.keys.clear()
    this.pointers.clear()
    for (const element of Object.values(this.options.holds)) element.dataset.held = 'false'
    this.releaseStick()
    this.last = ''
  }

  private moveStick(e: PointerEvent): void {
    const r = this.options.joystick.getBoundingClientRect()
    const radius = r.width / 2
    let x = (e.clientX - r.left - radius) / radius
    let y = (e.clientY - r.top - radius) / radius
    const length = Math.hypot(x, y)
    if (length > 1) { x /= length; y /= length }
    this.knob.style.transform = `translate(${x * radius * 0.6}px, ${y * radius * 0.6}px)`
    this.stick = length < DEAD_ZONE ? { x: 0, y: 0 } : { x, y: -y }
    this.options.joystick.style.setProperty('--turn', `${Math.atan2(x, -y).toFixed(2)}rad`)
    this.options.joystick.dataset.on = String(length >= DEAD_ZONE)
    this.send()
  }

  private releaseStick(): void {
    this.stickPointer = null
    this.stick = { x: 0, y: 0 }
    this.knob.style.transform = ''
    this.options.joystick.dataset.on = 'false'
    this.send()
  }

  private send(): void {
    if (!this.enabled) return
    const held = (name: Held) => (this.pointers.has(name) || [...this.keys].some((k) => HOLD[k] === name) ? 1 : 0)
    const axis = (v: number) => Math.round(v * 100) / 100
    const vehicle = this.options.vehicle()
    const keys = { x: held('right') - held('left'), y: held('up') - held('down') }
    const useStick = this.stickPointer !== null
    // Joystick dan multirotor menunjuk arah layar. UGV dan fixed-wing dengan keyboard memakai gas dan kemudi.
    const world = useStick || vehicle === 'multirotor'
    const length = Math.max(1, Math.hypot(keys.x, keys.y))
    const v = useStick ? screenToWorld(this.stick.x, this.stick.y) : world ? screenToWorld(keys.x / length, keys.y / length) : keys
    const input: ControlInput = { frame: world ? 'world' : 'body', x: axis(v.x), y: axis(v.y), climb: held('climb') - held('descend'), brake: held('brake') === 1, boost: held('boost') === 1 }
    const key = JSON.stringify(input)
    if (key === this.last) return
    this.last = key
    this.options.onControl(input)
  }
}
