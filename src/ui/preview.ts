import { validateLevel, type Mission, type Point } from '../world/level'
import { planRoute } from '../world/route'

const FADE_MS = 1500
/** Jarak minimum yang masih bisa ditempuh UGV sejak awal adegan, m */
const RUNWAY_M = 230

export interface Scene { mission: Mission, path: Point[] }

/** Peta 2 km terlalu lama dimuat untuk sekadar latar. */
const MAX_SIZE_M = 1000

function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

/**
 * Undian tanpa pengulangan: setiap suasana muncul sekali sebelum kantong diisi lagi.
 * Hanya latar menu yang acak. Misi yang dimainkan tetap berseed.
 */
export function sceneBag(missions: readonly Mission[]): () => Scene {
  const moods = new Map<Mission['conditions'], Mission[]>()
  for (const m of missions) if (m.level.size <= MAX_SIZE_M) moods.set(m.conditions, [...moods.get(m.conditions) ?? [], m])
  let bag: Mission[][] = []
  let last: Mission[] | undefined
  return () => {
    if (!bag.length) {
      bag = shuffle([...moods.values()])
      if (bag.at(-1) === last) bag.reverse()
    }
    last = bag.pop()!
    return place(shuffle(last)[0]!)
  }
}

/** Menaruh UGV di titik acak pada rute misi, supaya adegan yang sama pun terlihat berbeda. */
function place(m: Mission): Scene {
  const path = planRoute(m).legs.flatMap((l) => l.points)
  let left = 0
  let latest = path.length - 1
  while (latest > 0 && left < RUNWAY_M) { left += Math.hypot(path[latest]!.x - path[latest - 1]!.x, path[latest]!.z - path[latest - 1]!.z); latest-- }
  // Titik awal wajib memenuhi aturan level, misalnya tidak di lereng. Awal misi selalu sah.
  for (let tries = 0; tries < 12; tries++) {
    const i = Math.floor(Math.random() * (latest + 1))
    const [a, b] = [path[i]!, path[i + 1] ?? path[i]!]
    const level = { ...m.level, spawn: { x: a.x, z: a.z, heading: Math.atan2(b.x - a.x, -(b.z - a.z)) } }
    try { validateLevel(level) } catch { continue }
    return { mission: { ...m, level }, path: path.slice(i + 1) }
  }
  return { mission: m, path: path.slice(1) }
}

/** Gambar diam dari bingkai terakhir. Geser dan pudarnya berjalan di kompositor, jadi tetap mulus saat dunia dimuat. */
export class Dissolve {
  readonly el = document.createElement('canvas')
  private held = false

  constructor(private source: HTMLCanvasElement, private calm: () => boolean) {
    this.el.id = 'still'
    this.el.hidden = true
  }

  /** Panggil tepat setelah dunia digambar, selagi isi kanvas masih ada. */
  take(): void {
    this.stop()
    Object.assign(this.el, { width: this.source.width, height: this.source.height, hidden: false })
    this.el.getContext('2d')!.drawImage(this.source, 0, 0)
    this.held = true
    if (!this.calm()) this.el.animate({ transform: ['scale(1)', 'scale(1.06)'] }, { duration: 4500, easing: 'cubic-bezier(.3, 0, .6, 1)', fill: 'forwards' })
  }

  release(): void {
    if (!this.held) return
    this.held = false
    const fade = this.el.animate({ opacity: [1, 0] }, { duration: this.calm() ? 1 : FADE_MS, easing: 'ease-in-out', fill: 'forwards' })
    fade.onfinish = () => { this.el.hidden = true; this.stop() }
  }

  private stop(): void { for (const a of this.el.getAnimations()) a.cancel() }
}
