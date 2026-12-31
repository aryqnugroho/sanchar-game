import type { Snapshot } from '../core/run'
import type { NodeId } from '../core/types'
import { VIEW_YAW } from '../rendering/axes'
import { COVERAGE_COLOR } from '../rendering/effects'
import { BASE } from '../simulation/protocol/base'
import { CELL_M, type RunLog } from '../telemetry/log'
import type { Level, Point } from '../world/level'
import { tokens as t } from './theme'

const cache = new Map<string, HTMLCanvasElement>()

/** Peta dasar satu level, utara di atas. Dipakai minimap, briefing, peta taktis, dan laporan. */
function paintLevel(level: Level): HTMLCanvasElement {
  const known = cache.get(level.id)
  if (known) return known
  const px = 1024
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  const c = canvas.getContext('2d')!
  const n = level.size
  c.scale(px / n, px / n)
  c.fillStyle = '#A9B77F'
  c.fillRect(0, 0, n, n)
  const box = (color: string, b: { x0: number, x1: number, z0: number, z1: number }) => {
    c.fillStyle = color
    c.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0)
  }
  // Bukit yang dapat didaki: warna makin terang ke puncak dengan garis kontur tiap 20% ketinggian.
  for (const m of level.relief ?? []) for (let k = 0; k < 5; k++) {
    const want = k / 5 + 0.02
    let [lo, hi] = [0, 1]
    for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (mid * mid * (3 - 2 * mid) < want) lo = mid; else hi = mid }
    const r = 1 - lo * (1 - m.top)
    c.beginPath()
    c.ellipse(m.x, m.z, m.rx * r, m.rz * r, 0, 0, Math.PI * 2)
    c.fillStyle = ['#A3AD74', '#B0B67F', '#BEC08B', '#CCCA98', '#DAD5A8'][k]!
    c.fill()
    c.strokeStyle = 'rgb(94 84 52 / .5)'
    c.lineWidth = n / 420
    c.stroke()
  }
  for (const p of level.paddies) {
    box('#97AB69', p)
    c.strokeStyle = '#B7C585'
    c.lineWidth = n / 500
    for (let z = p.z0 + 6; z < p.z1; z += 7) { c.beginPath(); c.moveTo(p.x0, z); c.lineTo(p.x1, z); c.stroke() }
  }
  for (const s of level.structures) {
    if (s.kind === 'grove') box('#8A9F6B', s)
    if (s.kind === 'river') box(t.water, s)
    if (s.kind === 'hill') for (let k = 0; k < 4; k++) {
      const inset = k * 0.115
      const [w, d] = [s.x1 - s.x0, s.z1 - s.z0]
      c.fillStyle = ['#8C9A66', '#9DA974', '#AFB884', '#C3C99A'][k]!
      c.beginPath()
      c.roundRect(s.x0 + w * inset, s.z0 + d * inset, w * (1 - 2 * inset), d * (1 - 2 * inset), Math.min(w, d) * 0.3)
      c.fill()
    }
  }
  c.lineJoin = c.lineCap = 'round'
  for (const [color, extra] of [['#B39F74', 1.6], ['#E3D2AC', 0]] as const) {
    c.strokeStyle = color
    for (const r of level.roads) {
      c.lineWidth = Math.max(r.width, n / 150) + extra * (n / 250)
      c.beginPath()
      for (const p of r.points) c.lineTo(p.x, p.z)
      c.stroke()
    }
  }
  for (const w of level.water) box(t.water, w)
  if (level.field) {
    c.fillStyle = '#C8CD9C'
    c.beginPath()
    c.arc(level.field.x, level.field.z, level.field.radius, 0, Math.PI * 2)
    c.fill()
  }
  const colors: Partial<Record<Level['structures'][number]['kind'], string>> = { house: '#A8674B', block: '#6E746A', wall: '#7F857A', school: '#4F564F', clinic: '#4F564F', rubble: '#7F7A6B', trunk: '#6F8451' }
  for (const s of level.structures) {
    const color = colors[s.kind]
    if (!color) continue
    if (s.kind === 'trunk') {
      c.fillStyle = color
      c.beginPath()
      c.arc((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 1.7, 0, Math.PI * 2)
      c.fill()
    } else box(color, s)
  }
  cache.set(level.id, canvas)
  return canvas
}

/** Menyamakan ukuran piksel canvas dengan ukuran tampil, lalu mengembalikan konteks dalam satuan px CSS. */
function prepare(canvas: HTMLCanvasElement): { c: CanvasRenderingContext2D, w: number, h: number } {
  const ratio = Math.min(devicePixelRatio, 2)
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  const c = canvas.getContext('2d')!
  c.setTransform(ratio, 0, 0, ratio, 0, 0)
  c.clearRect(0, 0, w, h)
  return { c, w, h }
}

type ToScreen = (p: Point) => Point

export function badge(c: CanvasRenderingContext2D, at: Point, text: string, fill: string, ink: string, size = 9): void {
  c.fillStyle = t.carbon
  c.beginPath()
  c.arc(at.x, at.z, size + 1.5, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = fill
  c.beginPath()
  c.arc(at.x, at.z, size, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = ink
  c.font = `700 ${size * 1.25}px "Inter Variable", sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(text, at.x, at.z + 0.5)
}

export function arrow(c: CanvasRenderingContext2D, at: Point, heading: number, color: string, size: number): void {
  c.save()
  c.translate(at.x, at.z)
  c.rotate(heading)
  c.beginPath()
  c.moveTo(0, -size)
  c.lineTo(size * 0.72, size * 0.8)
  c.lineTo(0, size * 0.36)
  c.lineTo(-size * 0.72, size * 0.8)
  c.closePath()
  c.lineWidth = 3
  c.strokeStyle = t.carbon
  c.stroke()
  c.fillStyle = color
  c.fill()
  c.restore()
}

const TARGET_FILL = t.ink

export interface MapNode { id: NodeId, discovered: boolean, done: boolean }

function overlayNodes(c: CanvasRenderingContext2D, level: Level, nodes: MapNode[] | null, to: ToScreen, size: number): void {
  for (const n of level.nodes) {
    const state = nodes?.find((x) => x.id === n.id)
    // Lokasi tepat baru ditampilkan setelah sensor ditemukan. Sebelumnya hanya area perkiraan.
    if (!state?.discovered) {
      const p = to(n.area)
      c.setLineDash([4, 3])
      c.lineWidth = 2
      c.strokeStyle = t.carbon
      c.fillStyle = 'rgb(246 245 240 / .55)'
      c.beginPath()
      c.arc(p.x, p.z, size * 1.8, 0, Math.PI * 2)
      c.fill()
      c.stroke()
      c.setLineDash([])
    }
    badge(c, to(state?.discovered ? n : n.area), String(n.id), state?.done ? t.signal : TARGET_FILL, t.carbon, size)
  }
  const p = to(level.basecamp)
  c.fillStyle = t.carbon
  c.beginPath()
  c.roundRect(p.x - size - 1.5, p.z - size - 1.5, size * 2 + 3, size * 2 + 3, 4)
  c.fill()
  c.fillStyle = t.ink
  c.beginPath()
  c.roundRect(p.x - size, p.z - size, size * 2, size * 2, 3)
  c.fill()
  c.fillStyle = t.carbon
  c.fillRect(p.x - size * 0.5, p.z - size * 0.55, size * 0.28, size * 1.1)
  c.fillRect(p.x + size * 0.22, p.z - size * 0.55, size * 0.28, size * 1.1)
  c.fillRect(p.x - size * 0.4, p.z - size * 0.14, size * 0.8, size * 0.28)
}

export interface MapOptions {
  level: Level
  snapshot?: Snapshot
  log?: RunLog
  nodes?: MapNode[]
  coverage?: 'ugv' | 'uav' | null
  /** Gambar kecil di daftar misi: hanya titik lokasi */
  thumb?: boolean
  /** Kepekatan medan, di bawah 1 agar permainan di belakang panel tetap terlihat */
  terrain?: number
  /** Membingkai sensor, posko, dan kendaraan saja, bukan seluruh wilayah */
  crop?: boolean
}

/** Peta penuh, utara di atas. */
export function drawMap(canvas: HTMLCanvasElement, { level, snapshot: s, log, nodes, coverage, thumb, terrain = 1, crop }: MapOptions): void {
  const { c, w, h } = prepare(canvas)
  if (w === 0) return
  let scale = Math.min(w, h) / level.size
  let ox = (w - level.size * scale) / 2
  let oz = (h - level.size * scale) / 2
  if (crop && s) {
    const points = [...level.nodes.map((n) => n.area), level.basecamp, s.ugv, ...(s.uav.airborne ? [s.uav] : [])]
    const [xs, zs] = [points.map((p) => p.x), points.map((p) => p.z)]
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
    scale = Math.max(scale, Math.min(w / (x1 - x0 + 40), h / (z1 - z0 + 40), 6) * 0.84)
    // Peta tetap mengisi panel bila wilayahnya lebih besar daripada bidang gambar.
    const place = (size: number, mid: number) => { const at = size / 2 - mid * scale; const room = size - level.size * scale; return room >= 0 ? room / 2 : Math.max(room, Math.min(0, at)) }
    ox = place(w, (x0 + x1) / 2)
    oz = place(h, (z0 + z1) / 2)
  }
  const to: ToScreen = (p) => ({ x: ox + p.x * scale, z: oz + p.z * scale })
  c.imageSmoothingQuality = 'high'
  c.globalAlpha = terrain
  c.drawImage(paintLevel(level), ox, oz, level.size * scale, level.size * scale)
  c.globalAlpha = 1

  if (thumb) {
    const dot = (p: Point, r: number, fill: string) => {
      const q = to(p)
      c.fillStyle = t.carbon
      c.beginPath(); c.arc(q.x, q.z, r + 1.5, 0, Math.PI * 2); c.fill()
      c.fillStyle = fill
      c.beginPath(); c.arc(q.x, q.z, r, 0, Math.PI * 2); c.fill()
    }
    for (const n of level.nodes) dot(n.area, 3.5, t.ink)
    dot(level.basecamp, 3.5, t.signal)
    return
  }
  if (log && coverage) {
    const size = Math.max(1.5, CELL_M * scale)
    for (const cell of log.coverage[coverage].values()) {
      const p = to(cell)
      c.fillStyle = cell.usable === 0 ? COVERAGE_COLOR.none : coverage === 'uav' ? COVERAGE_COLOR.sik : cell.usable === 1 ? COVERAGE_COLOR.one : COVERAGE_COLOR.many
      c.globalAlpha = 0.8
      c.fillRect(p.x - size / 2, p.z - size / 2, size, size)
    }
    c.globalAlpha = 1
  }
  if (log) for (const [vehicle, color, dash] of [['uav', t.air, [6, 5]], ['ugv', t.signal, []]] as const) {
    c.setLineDash([...dash])
    for (const [width, stroke] of [[5, 'rgb(13 14 13 / .75)'], [2.4, color]] as const) {
      c.strokeStyle = stroke
      c.lineWidth = width
      c.lineJoin = 'round'
      c.beginPath()
      for (const point of log.track) {
        const p = to(vehicle === 'ugv' ? { x: point.ugv[0], z: point.ugv[1] } : { x: point.uav[0], z: point.uav[2] })
        c.lineTo(p.x, p.z)
      }
      c.stroke()
    }
    c.setLineDash([])
  }
  const mark = Math.max(8, Math.min(11, Math.min(w, h) / 32))
  overlayNodes(c, level, nodes ?? s?.nodes ?? null, to, mark)
  if (s) {
    if (s.uav.airborne) arrow(c, to(s.uav), s.uav.heading, t.air, mark)
    arrow(c, to(s.ugv), s.ugv.heading, t.signal, mark)
  } else arrow(c, to(level.spawn), level.spawn.heading, t.signal, mark)

  // Skala dan arah utara
  const metres = [50, 100, 200, 250, 500].find((m) => m * scale > 44) ?? 500
  c.fillStyle = 'rgb(246 245 240 / .88)'
  const [right, bottom, top] = [Math.min(w, ox + level.size * scale), Math.min(h, oz + level.size * scale), Math.max(0, oz)]
  c.fillRect(right - metres * scale - 24, bottom - 28, metres * scale + 16, 20)
  c.fillStyle = t.carbon
  c.fillRect(right - metres * scale - 16, bottom - 13, metres * scale, 2)
  c.font = '600 11px "Inter Variable", sans-serif'
  c.textAlign = 'left'
  c.textBaseline = 'alphabetic'
  c.fillText(`${metres} m`, right - metres * scale - 16, bottom - 16)
  arrow(c, { x: right - 18, z: top + 20 }, 0, t.ink, 8)
  c.fillStyle = t.carbon
  c.textAlign = 'center'
  c.fillText('N', right - 18, top + 42)
}

/** Minimap bundar yang berpusat pada kendaraan aktif dan searah dengan kamera. */
export function drawMinimap(canvas: HTMLCanvasElement, level: Level, s: Snapshot): void {
  const { c, w } = prepare(canvas)
  if (w === 0) return // disembunyikan selama panel peta atau telemetri terbuka
  const r = w / 2
  const me = s.active === 'ugv' ? s.ugv : s.uav
  const range = s.active === 'ugv' ? 85 : s.uav.type === 'multirotor' ? 170 : 420
  const scale = r / range
  const cos = Math.cos(-VIEW_YAW)
  const sin = Math.sin(-VIEW_YAW)
  const to: ToScreen = (p) => {
    const dx = (p.x - me.x) * scale
    const dz = (p.z - me.z) * scale
    return { x: r + dx * cos - dz * sin, z: r + dx * sin + dz * cos }
  }
  c.save()
  c.beginPath()
  c.arc(r, r, r, 0, Math.PI * 2)
  c.clip()
  c.fillStyle = '#7F9267'
  c.fillRect(0, 0, w, w)
  c.translate(r, r)
  c.rotate(-VIEW_YAW)
  c.drawImage(paintLevel(level), -me.x * scale, -me.z * scale, level.size * scale, level.size * scale)
  c.restore()

  if (s.active === 'uav' && s.base.reason !== 'OUTAGE') {
    const p = to(level.basecamp)
    c.save()
    c.beginPath()
    c.arc(r, r, r - 1, 0, Math.PI * 2)
    c.clip()
    c.strokeStyle = t.signal
    c.lineWidth = 2
    c.beginPath()
    c.arc(p.x, p.z, BASE.enterM * scale, 0, Math.PI * 2)
    c.stroke()
    c.restore()
  }
  const size = Math.max(6, w / 20)
  const rimRadius = r - size - 3
  const northAngle = -VIEW_YAW
  const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
  const rimPoint = (angle: number): Point => ({ x: r + Math.sin(angle) * rimRadius, z: r - Math.cos(angle) * rimRadius })
  const place = (q: Point): { at: Point, angle: number, clamped: boolean } => {
    const p = to(q)
    const d = Math.hypot(p.x - r, p.z - r)
    if (d < rimRadius) return { at: p, angle: 0, clamped: false }
    const angle = Math.atan2(p.x - r, r - p.z)
    return { at: rimPoint(angle), angle, clamped: true }
  }

  // Pisahkan sudut penanda di tepi lingkaran agar N, sensor, posko, dan kendaraan lain tidak saling menumpuk.
  const slots = new Map<string, ReturnType<typeof place>>()
  for (const n of level.nodes) {
    const found = s.nodes.find((x) => x.id === n.id)?.discovered
    slots.set(`n${n.id}`, place(found ? n : n.area))
  }
  slots.set('base', place(level.basecamp))
  const showOther = s.active === 'ugv' ? s.uav.airborne : true
  if (showOther) slots.set('other', place(s.active === 'ugv' ? s.uav : s.ugv))

  const rimItems = [...slots.values()].filter((v) => v.clamped)
  const minGap = Math.min(0.85, (size * 2.55 + 4) / Math.max(12, rimRadius))
  for (let pass = 0; pass < 24; pass++) {
    for (let i = 0; i < rimItems.length; i++) {
      for (let j = i + 1; j < rimItems.length; j++) {
        const a = rimItems[i]!
        const b = rimItems[j]!
        const diff = wrapAngle(b.angle - a.angle)
        if (Math.abs(diff) < minGap) {
          const push = (minGap - Math.abs(diff)) / 2
          const dir = diff >= 0 ? 1 : -1
          a.angle = wrapAngle(a.angle - dir * push)
          b.angle = wrapAngle(b.angle + dir * push)
        }
      }
    }
    for (const item of rimItems) {
      const diff = wrapAngle(item.angle - northAngle)
      if (Math.abs(diff) < minGap) {
        item.angle = wrapAngle(northAngle + (diff >= 0 ? 1 : -1) * minGap)
      }
    }
  }
  for (const item of rimItems) item.at = rimPoint(item.angle)

  overlayNodes(c, { ...level, nodes: level.nodes.map((n) => ({ ...n, area: { ...n.area } })) }, s.nodes.map((n) => ({ id: n.id, discovered: true, done: n.done })), (p) => {
    if (p.x === level.basecamp.x && p.z === level.basecamp.z) return slots.get('base')!.at
    const node = level.nodes.find((n) => n.x === p.x && n.z === p.z)
    if (node) return slots.get(`n${node.id}`)!.at
    return place(p).at
  }, size)
  if (showOther) {
    const other = s.active === 'ugv' ? s.uav : s.ugv
    arrow(c, slots.get('other')!.at, other.heading - VIEW_YAW, s.active === 'ugv' ? t.air : t.ink, size)
  }
  arrow(c, { x: r, z: r }, me.heading - VIEW_YAW, t.signal, size * 1.15)

  c.strokeStyle = t.panel
  c.lineWidth = 4
  c.beginPath()
  c.arc(r, r, r - 2, 0, Math.PI * 2)
  c.stroke()
  badge(c, rimPoint(northAngle), 'N', t.panel, t.ink, 6.5)
}
