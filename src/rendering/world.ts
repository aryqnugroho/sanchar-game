import { Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3, type BufferGeometry } from 'three'
import { createRng } from '../core/rng'
import { distanceToPolyline, type Level, type Point } from '../world/level'
import { createGround, noise } from './ground'
import { Mesher } from './mesher'
import { canHide, createStructure, paintStructure, smallGeometries, treeGeometries, type BuiltStructure } from './models'

const UP = new Vector3(0, 1, 0)
const CHUNK_M = 130

interface Item extends Point { scale: number, turn: number }

export interface WorldModel { group: Group, buildings: BuiltStructure[], dispose(): void }

/** Instans dibagi per petak agar yang di luar layar tidak digambar. */
function chunked(group: Group, shape: BufferGeometry, items: Item[], shadow: boolean): void {
  const chunks = new Map<string, Item[]>()
  for (const p of items) {
    const key = `${Math.floor(p.x / CHUNK_M)},${Math.floor(p.z / CHUNK_M)}`
    const list = chunks.get(key)
    if (list) list.push(p)
    else chunks.set(key, [p])
  }
  const material = new MeshLambertMaterial({ vertexColors: true })
  const m = new Matrix4()
  for (const list of chunks.values()) {
    const mesh = new InstancedMesh(shape, material, list.length)
    list.forEach((p, i) => mesh.setMatrixAt(i, m.compose(new Vector3(p.x, 0, p.z), new Quaternion().setFromAxisAngle(UP, p.turn), new Vector3().setScalar(p.scale))))
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    group.add(mesh)
  }
}

export function createWorld(level: Level, detail: number, strip: boolean): WorldModel {
  const group = new Group()
  const rng = createRng(7, `cosmetic/world/${level.id}`)
  const range = (min: number, max: number) => min + (max - min) * rng.uniform()
  const item = (x: number, z: number, min: number, max: number): Item => ({ x, z, scale: range(min, max), turn: range(0, Math.PI * 2) })

  const flat = new MeshLambertMaterial({ vertexColors: true })
  for (const geometry of createGround(level, strip)) {
    const mesh = new Mesh(geometry, flat)
    mesh.receiveShadow = true
    group.add(mesh)
  }

  const buildings = level.structures.filter(canHide).map((s) => createStructure(s, level))
  for (const b of buildings) group.add(b.mesh)
  const rest = new Mesher()
  for (const s of level.structures) if (!canHide(s)) paintStructure(rest, s, level)
  if (!rest.empty) {
    const mesh = new Mesh(rest.build(), new MeshLambertMaterial({ vertexColors: true }))
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }

  // Pohon di dalam arena selalu berasal dari metadata batang. Dekorasi bebas hanya di luar batas.
  const trees: Item[] = level.structures.filter((s) => s.kind === 'trunk').map((s) => item((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 0.95, 1.3))
  const n = level.size
  const outside = Math.round((n <= 500 ? 420 : 700) * detail)
  for (let i = 0; i < outside * 3 && trees.length < outside + 900; i++) {
    const along = range(-90, n + 90)
    const out = 3 + range(0, 1) ** 1.6 * 100
    const side = i % 4
    const p = { x: side === 0 ? -out : side === 1 ? n + out : along, z: side === 2 ? -out : side === 3 ? n + out : along }
    if (noise(p.x / 24, p.z / 24, 21) > 0.42) trees.push(item(p.x, p.z, 0.9, 1.6))
  }
  const shapes = treeGeometries()
  const kinds: Item[][] = [[], [], []]
  trees.forEach((p, i) => kinds[i % 7 === 6 ? 2 : noise(p.x / 30, p.z / 30, 22) > 0.5 ? 0 : 1]!.push(p))
  shapes.forEach((shape, i) => chunked(group, shape, kinds[i]!, true))

  // Rumput dan semak rendah hanya tekstur visual, tidak menghalangi gerak maupun radio.
  const small: Item[][] = [[], [], [], []]
  const wanted = Math.round(Math.min(8000, (n * n) / 22) * detail)
  // Pada peta luas, jumlah tanaman tidak cukup untuk merata, sehingga dipusatkan di sekitar jalan dan sensor.
  const paths = [...level.roads.map((r) => r.points), ...level.nodes.map((p) => [p, level.spawn])]
  const nearRoute = (): Point => {
    const path = paths[Math.floor(range(0, paths.length))]!
    const k = Math.floor(range(0, path.length - 1))
    const [a, b, t] = [path[k]!, path[k + 1]!, rng.uniform()]
    return { x: a.x + (b.x - a.x) * t + range(-65, 65), z: a.z + (b.z - a.z) * t + range(-65, 65) }
  }
  for (let i = 0; i < wanted; i++) {
    const p = n > 500 && i % 5 ? nearRoute() : { x: range(2, n - 2), z: range(2, n - 2) }
    if (p.x < 2 || p.z < 2 || p.x > n - 2 || p.z > n - 2) continue
    if (noise(p.x / 11, p.z / 11, 23) < 0.36 || !isOpen(level, p)) continue
    const kind = i % 23 === 0 ? 2 : i % 5 === 0 ? 3 : i % 17 === 0 ? 1 : 0
    small[kind]!.push(item(p.x, p.z, 0.7, 1.7))
  }
  // Semak memenuhi kelompok pohon yang memang bervolume vegetasi di radio.
  for (const s of level.structures) if (s.kind === 'grove') for (let i = 0; i < (s.x1 - s.x0) * (s.z1 - s.z0) / 14; i++) small[1]!.push(item(range(s.x0, s.x1), range(s.z0, s.z1), 0.8, 1.5))
  smallGeometries().forEach((shape, i) => chunked(group, shape, small[i]!, i === 1 || i === 2))

  return {
    group,
    buildings,
    dispose() {
      group.traverse((o) => {
        if (!(o instanceof Mesh)) return
        o.geometry.dispose()
        o.material.dispose()
        if (o instanceof InstancedMesh) o.dispose()
      })
    },
  }
}

function isOpen(level: Level, p: Point): boolean {
  const near = (b: { x0: number, x1: number, z0: number, z1: number }, m: number) => p.x > b.x0 - m && p.x < b.x1 + m && p.z > b.z0 - m && p.z < b.z1 + m
  return !level.structures.some((s) => s.kind !== 'grove' && near(s, 0.8)) && !level.paddies.some((b) => near(b, 0.6)) && !level.water.some((b) => near(b, 1))
    && !level.roads.some((r) => distanceToPolyline(p, r.points) < r.width / 2 + 1.2)
    && Math.hypot(p.x - level.basecamp.x, p.z - level.basecamp.z) > 9
    && !(level.field && Math.hypot(p.x - level.field.x, p.z - level.field.z) < level.field.radius + 1)
}
