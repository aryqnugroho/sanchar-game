import type { ScreenPoint } from '../rendering/view'
import type { Mission, Point } from '../world/level'
import type { Plan } from '../world/route'
import { arrow } from './map'
import { tokens as t } from './theme'

type Project = (p: Point) => ScreenPoint

/** Titik yang harus terlihat: perjalanan UGV saja, atau seluruh rute sampai posko. */
export const planPoints = (m: Mission, plan: Plan, whole: boolean): Point[] => [...plan.legs.flatMap((l) => l.points), ...m.level.nodes.map((n) => n.area), ...(whole ? [m.level.basecamp] : [])]

/** Titik yang diwakili satu langkah rute: start, n1 sampai n3, atau base. */
export const planStop = (m: Mission, key: string): Point =>
  key === 'start' ? m.level.spawn : key === 'base' ? m.level.basecamp : m.level.nodes.find((n) => `n${n.id}` === key)!.area

/** Porsi waktu pratinjau untuk perjalanan UGV, sisanya untuk UAV */
export const UGV_SHARE = 0.76

function along(line: readonly ScreenPoint[], distance: number): { at: ScreenPoint, heading: number } {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!]
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    if (distance <= d || i === line.length - 1) {
      const k = d === 0 ? 0 : Math.min(1, distance / d)
      return { at: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, heading: Math.atan2(b.x - a.x, a.y - b.y) }
    }
    distance -= d
  }
  return { at: line[0]!, heading: 0 }
}

const lengthOf = (line: readonly ScreenPoint[]) => line.reduce((sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p.x - line[i - 1]!.x, p.y - line[i - 1]!.y)), 0)

/**
 * Menggambar rute di atas dunia 3D. Garis utuh adalah perjalanan UGV, garis putus-putus adalah penerbangan UAV ke posko.
 * progress 0 sampai 1 menempatkan penanda pratinjau. Mengembalikan kunci langkah yang sedang dituju.
 */
export function drawPlan(canvas: HTMLCanvasElement, project: Project, m: Mission, plan: Plan, progress: number | null): string | null {
  const ratio = Math.min(devicePixelRatio, 2)
  const [w, h] = [canvas.clientWidth, canvas.clientHeight]
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) Object.assign(canvas, { width: Math.round(w * ratio), height: Math.round(h * ratio) })
  const c = canvas.getContext('2d')!
  c.setTransform(ratio, 0, 0, ratio, 0, 0)
  c.clearRect(0, 0, w, h)
  c.lineJoin = c.lineCap = 'round'

  const stroke = (line: readonly ScreenPoint[], color: string, width: number, dash: number[] = []) => {
    c.setLineDash(dash)
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    for (const p of line) c.lineTo(p.x, p.y)
    c.stroke()
  }
  // Area perkiraan sensor sebagai lingkaran di tanah.
  for (const n of m.level.nodes) {
    const ring = Array.from({ length: 33 }, (_, i) => project({ x: n.area.x + Math.sin((i * Math.PI) / 16) * 18, z: n.area.z + Math.cos((i * Math.PI) / 16) * 18 }))
    c.beginPath()
    for (const p of ring) c.lineTo(p.x, p.y)
    c.fillStyle = 'rgb(246 245 240 / .2)'
    c.fill()
    stroke(ring, t.ink, 2)
  }
  const legs = plan.legs.map((l) => l.points.map(project))
  const drive = legs.flat()
  const flight = [drive.at(-1)!, project(m.level.basecamp)]
  stroke(flight, t.carbon, 6)
  stroke(flight, t.air, 3, [9, 8])
  stroke(drive, t.carbon, 8)
  stroke(drive, t.signal, 4.5)
  c.setLineDash([])

  // Panah arah berjarak tetap di layar, sehingga alurnya terbaca pada setiap pembesaran.
  const chevrons = (line: readonly ScreenPoint[], color: string) => {
    const total = lengthOf(line)
    for (let d = 46; d < total - 24; d += 92) {
      const { at, heading } = along(line, d)
      if (at.x < -20 || at.y < -20 || at.x > w + 20 || at.y > h + 20) continue
      arrow(c, { x: at.x, z: at.y }, heading, color, 7)
    }
  }
  chevrons(drive, t.signal)
  chevrons(flight, t.air)

  if (progress === null) return null
  if (progress >= UGV_SHARE) {
    const { at, heading } = along(flight, lengthOf(flight) * Math.min(1, (progress - UGV_SHARE) / (1 - UGV_SHARE)))
    arrow(c, { x: at.x, z: at.y }, heading, t.air, 16)
    return 'base'
  }
  const lengths = legs.map(lengthOf)
  let d = (progress / UGV_SHARE) * lengths.reduce((a, b) => a + b, 0)
  const { at, heading } = along(drive, d)
  arrow(c, { x: at.x, z: at.y }, heading, t.ink, 16)
  const i = lengths.findIndex((l) => { d -= l; return d <= 0 })
  return `n${plan.legs[i < 0 ? legs.length - 1 : i]!.to}`
}

/** Menempatkan label di dekat titiknya: di atas bila lapang, selain itu di samping, di bawah, atau bersusun ke atas. Titik di balik panel teks tidak berlabel. */
export function placeLabels(labels: Iterable<HTMLElement>, project: Project, m: Mission, top: number, bottom: number, avoid?: DOMRect): void {
  const items = [...labels].map((el) => ({ el, p: project(planStop(m, el.dataset.label!)), w: el.offsetWidth })).sort((a, b) => b.p.y - a.p.y)
  const placed: { x: number, y: number, w: number }[] = []
  const hitsAvoid = (x: number, y: number, w: number) =>
    !!avoid && avoid.width > 0 && x - w / 2 < avoid.right + 6 && x + w / 2 > avoid.left - 6 && y - 14 < avoid.bottom + 6 && y + 14 > avoid.top - 6
  const free = (x: number, y: number, w: number, self: ScreenPoint) =>
    y > top && y < bottom - 16 && x - w / 2 >= 4 && x + w / 2 <= innerWidth - 4 && !hitsAvoid(x, y, w)
    && !placed.some((q) => Math.abs(q.y - y) < 31 && Math.abs(q.x - x) < (q.w + w) / 2 + 4)
    && !items.some(({ p }) => p !== self && Math.abs(p.y - y) < 18 && Math.abs(p.x - x) < w / 2 + 4)
  for (const { el, p, w } of items) {
    const seen = p.y > top && p.y < bottom
    el.style.visibility = seen ? 'visible' : 'hidden'
    if (!seen) continue
    const side = w / 2 + 22
    const spots = [[0, -34], [side, 0], [-side, 0], [0, 34], [side, -32], [-side, -32], [side, 32], [-side, 32], [0, -68], [0, 68]] as const
    const [dx, dy] = spots.find(([x, y]) => free(p.x + x, p.y + y, w, p)) ?? spots[0]
    placed.push({ x: p.x + dx, y: p.y + dy, w })
    el.style.transform = `translate(${(p.x + dx - w / 2).toFixed(1)}px, ${(p.y + dy - 14).toFixed(1)}px)`
  }
}
