import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Points, Quaternion, SphereGeometry, Vector3, type Material } from 'three'
import { createRng } from '../core/rng'
import { drain, type Steps } from '../core/steps'
import { distanceToPolyline, type Area, type Level, type Point } from '../world/level'
import { heightAt } from '../world/relief'
import type { Atmosphere } from './atmosphere'
import { glowMaterial, glowPoints, lightPools } from './lights'
import { groundSteps, noise, puddleContour } from './ground'
import {
  createFoliageMaterial,
  createGroundMaterial,
  createPuddleWaterMaterial,
  createRiverWaterMaterial,
  createSeaWaterMaterial,
  createStructureMaterial,
  createVehicleMaterial,
  createWorldUniforms,
} from './materials'
import { Mesher } from './mesher'
import { smallGeometries, treeGeometries } from './foliage'
import { contactShadows } from './contact'
import { canHide, createStructure, paintStructure, type BuiltStructure } from './models'
import { createRadioMast } from './yagi'

const UP = new Vector3(0, 1, 0)
const CHUNK_M = 130
/** Arah antena posko saat UAV belum terbang. */
const MAST_REST_YAW = -0.6

interface Item extends Point { scale: number, turn: number }

export interface WorldModel {
  group: Group
  buildings: BuiltStructure[]
  sharedMaterial: MeshStandardMaterial
  acquireFadeMaterial(): MeshStandardMaterial
  releaseFadeMaterial(mat: MeshStandardMaterial): void
  /** Menyelaraskan permukaan dan lampu desa dengan cuaca. Aman dipanggil tiap bingkai. */
  setAir(air: Atmosphere, rain: number, pxPerM: number): void
  update(timeS: number, calm: boolean): void
  /** Memutar antena posko ke UAV. null mengembalikannya ke arah semula. Hanya tampilan. */
  aimMast(at: { x: number, z: number } | null, dtMs: number, calm: boolean): void
  dispose(): void
}

/** Bentuk permukaan genangan yang persis mengikuti kontur tepi lumpur di ground.ts, lengkap dengan UV radial. */
function puddleSurfaceGeometry(w: Area, y: number, inset: number): BufferGeometry {
  const cx = (w.x0 + w.x1) / 2
  const cz = (w.z0 + w.z1) / 2
  const sides = 56
  const pos: number[] = []
  const uvs: number[] = []
  const edge = (i: number) => {
    const a = ((i % sides) / sides) * Math.PI * 2
    const p = puddleContour(w, a, inset)
    return { x: p.x, z: p.z, u: 0.5 + Math.cos(a) * 0.5, v: 0.5 + Math.sin(a) * 0.5 }
  }
  for (let i = 0; i < sides; i++) {
    const a = edge(i + 1)
    const b = edge(i)
    pos.push(cx, y, cz, a.x, y, a.z, b.x, y, b.z)
    uvs.push(0.5, 0.5, a.u, a.v, b.u, b.v)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  g.computeVertexNormals()
  return g
}

/** Rumpun alang-alang tepi air, batu basah, dan daun teratai kecil agar genangan terasa hidup dan alami. */
function buildPuddleEdgeProps(level: Level): { reeds: BufferGeometry | null, shoreProps: BufferGeometry | null } {
  if (!level.water.length) return { reeds: null, shoreProps: null }
  const rng = createRng(19, `cosmetic/puddle-props/${level.id}`)
  const reeds = new Mesher()
  const props = new Mesher()
  const reedCols = ['#6E8750', '#7E9659', '#929F5E', '#5F7747']
  const stoneCols = ['#7D7667', '#8F8776', '#6D685C']
  const padCols = ['#62834A', '#749253', '#587844']

  const clearOfRoad = (p: Point, margin: number) => level.roads.every((r) => distanceToPolyline(p, r.points) > r.width / 2 + margin)
  const clearOfStruct = (p: Point) => level.structures.every((s) => s.kind === 'grove' || p.x < s.x0 - 1.2 || p.x > s.x1 + 1.2 || p.z < s.z0 - 1.2 || p.z > s.z1 + 1.2)

  for (const w of level.water) {
    const perimSlots = 20
    for (let i = 0; i < perimSlots; i++) {
      const a = ((i + (rng.uniform() - 0.5) * 0.55) / perimSlots) * Math.PI * 2
      const bank = puddleContour(w, a, 0.35 + rng.uniform() * 0.75)
      if (!clearOfRoad(bank, 1.3) || !clearOfStruct(bank)) continue

      // Kelompok rumput/alang-alang tepi genangan (ikut bergoyang lembut oleh angin).
      if (rng.uniform() < 0.58) {
        const blades = 3 + Math.floor(rng.uniform() * 3)
        for (let b = 0; b < blades; b++) {
          const ox = (rng.uniform() - 0.5) * 0.65
          const oz = (rng.uniform() - 0.5) * 0.65
          const h = 0.42 + rng.uniform() * 0.46
          const col = reedCols[Math.floor(rng.uniform() * reedCols.length)]!
          reeds.box(col, bank.x + ox, 0.06, bank.z + oz, 0.08, h, 0.08, {
            x: (rng.uniform() - 0.5) * 0.42,
            y: rng.uniform() * Math.PI,
            z: (rng.uniform() - 0.5) * 0.42,
          })
        }
      }

      // Batu tepi air setengah terendam.
      if (rng.uniform() < 0.46) {
        const stonePos = puddleContour(w, a + (rng.uniform() - 0.5) * 0.14, 0.55 + rng.uniform() * 0.85)
        if (clearOfRoad(stonePos, 1.1)) {
          const col = stoneCols[Math.floor(rng.uniform() * stoneCols.length)]!
          const sx = 0.32 + rng.uniform() * 0.38
          const sz = 0.28 + rng.uniform() * 0.34
          const sy = 0.14 + rng.uniform() * 0.14
          props.box(col, stonePos.x, 0.04, stonePos.z, sx, sy, sz, {
            x: (rng.uniform() - 0.5) * 0.18,
            y: rng.uniform() * Math.PI,
            z: (rng.uniform() - 0.5) * 0.18,
          })
        }
      }

      // Beberapa daun teratai / daun gugur mengapung di teluk dangkal dekat pinggir (tengah tetap lega untuk UGV).
      if (rng.uniform() < 0.34) {
        const padPos = puddleContour(w, a, 1.7 + rng.uniform() * 1.4)
        const count = 2 + Math.floor(rng.uniform() * 3)
        for (let k = 0; k < count; k++) {
          const px = padPos.x + (rng.uniform() - 0.5) * 1.1
          const pz = padPos.z + (rng.uniform() - 0.5) * 1.1
          const r = 0.22 + rng.uniform() * 0.18
          props.disc(padCols[(i + k) % padCols.length]!, px, 0.102, pz, r, 7)
        }
      }
    }
  }
  return {
    reeds: reeds.empty ? null : reeds.build(),
    shoreProps: props.empty ? null : props.build(),
  }
}

/** Instans dibagi per petak agar yang di luar layar tidak digambar. */
function chunked(level: Level, group: Group, shape: BufferGeometry, items: Item[], shadow: boolean, material: Material): void {
  const chunks = new Map<string, Item[]>()
  for (const p of items) {
    const key = `${Math.floor(p.x / CHUNK_M)},${Math.floor(p.z / CHUNK_M)}`
    const list = chunks.get(key)
    if (list) list.push(p)
    else chunks.set(key, [p])
  }
  const m = new Matrix4()
  for (const list of chunks.values()) {
    const mesh = new InstancedMesh(shape, material, list.length)
    list.forEach((p, i) => mesh.setMatrixAt(i, m.compose(new Vector3(p.x, heightAt(level, p.x, p.z) - (level.relief ? 0.06 : 0), p.z), new Quaternion().setFromAxisAngle(UP, p.turn), new Vector3().setScalar(p.scale))))
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    group.add(mesh)
  }
}

export const createWorld = (level: Level, detail: number, strip: boolean): WorldModel => drain(worldSteps(level, detail, strip))

/** Membangun dunia sedikit demi sedikit, supaya adegan yang sedang tampil tetap bergerak. */
export function* worldSteps(level: Level, detail: number, strip: boolean): Steps<WorldModel> {
  const group = new Group()
  const uniforms = createWorldUniforms()
  const rng = createRng(7, `cosmetic/world/${level.id}`)
  const range = (min: number, max: number) => min + (max - min) * rng.uniform()
  const item = (x: number, z: number, min: number, max: number): Item => ({ x, z, scale: range(min, max), turn: range(0, Math.PI * 2) })
  const ownedMaterials = new Set<Material>()
  const own = <T extends Material>(m: T): T => { ownedMaterials.add(m); return m }

  const groundMat = own(createGroundMaterial(uniforms))
  const layerMat = own(createGroundMaterial(uniforms, true))
  for (const [i, geometry] of (yield* groundSteps(level, strip)).entries()) {
    const mesh = new Mesh(geometry, i && level.relief ? layerMat : groundMat)
    mesh.renderOrder = 3 - i // setelah bangunan, lapisan teratas dahulu, supaya piksel yang tertutup tidak dihitung
    mesh.receiveShadow = true
    group.add(mesh)
  }

  const sharedMaterial = own(createStructureMaterial(uniforms))
  const fadePool: MeshStandardMaterial[] = []
  const acquireFadeMaterial = (): MeshStandardMaterial => {
    const reused = fadePool.pop()
    if (reused) { reused.transparent = true; return reused }
    const mat = own(createStructureMaterial(uniforms))
    mat.transparent = true
    return mat
  }
  const releaseFadeMaterial = (mat: MeshStandardMaterial): void => {
    mat.opacity = 1
    fadePool.push(mat)
  }

  const buildings: BuiltStructure[] = []
  for (const s of level.structures) if (canHide(s)) {
    yield
    const b = createStructure(s, level, sharedMaterial)
    buildings.push(b)
    group.add(b.mesh)
  }
  const rest = new Mesher()
  for (const s of level.structures) if (!canHide(s)) { yield; rest.lift = s.base ?? 0; paintStructure(rest, s, level) }
  yield
  if (!rest.empty) {
    const mesh = new Mesh(rest.build(), sharedMaterial)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }

  // Lapisan air animasi: sungai mengalir deras di tengah, laut berombak ke pantai, dan genangan mengilap.
  const riverMat = own(createRiverWaterMaterial(uniforms))
  const seaMat = own(createSeaWaterMaterial(uniforms))
  const puddleMat = own(createPuddleWaterMaterial(uniforms))
  for (const s of level.structures) {
    if (s.kind !== 'river') continue
    const w = s.x1 - s.x0
    const d = s.z1 - s.z0
    const cx = (s.x0 + s.x1) / 2
    const cz = (s.z0 + s.z1) / 2
    const mesh = new Mesh(new PlaneGeometry(w, d, w > 60 ? 10 : 6, Math.max(8, Math.round(d / 20))).rotateX(-Math.PI / 2), w > 60 ? seaMat : riverMat)
    mesh.position.set(cx, 0.098, cz)
    mesh.receiveShadow = true
    mesh.renderOrder = 1
    group.add(mesh)
  }
  for (const w of level.water) {
    const mesh = new Mesh(puddleSurfaceGeometry(w, 0.094, -0.35), puddleMat)
    mesh.receiveShadow = true
    mesh.renderOrder = 1
    group.add(mesh)
  }

  yield
  // Lampu penanda menara radio posko dan LED status tiap sensor lapangan agar dunia terasa hidup.
  const beacons: MeshBasicMaterial[] = []
  const masts: Group[] = []
  const sensorLeds: { mat: MeshBasicMaterial, phase: number }[] = []
  for (const s of level.structures) {
    if (s.kind === 'mast') {
      const mast = createRadioMast(s, own(createVehicleMaterial(0.25)))
      group.add(mast.group)
      masts.push(mast.head)
      const mat = own(new MeshBasicMaterial({ color: '#E85D4F' }))
      const lamp = new Mesh(new SphereGeometry(0.13, 8, 6), mat)
      lamp.position.set((s.x0 + s.x1) / 2, (s.base ?? 0) + s.height + 0.08, (s.z0 + s.z1) / 2)
      group.add(lamp)
      beacons.push(mat)
    } else if (s.kind === 'sensor') {
      const mat = own(new MeshBasicMaterial({ color: '#C4F542' }))
      const led = new Mesh(new SphereGeometry(0.14, 7, 5), mat)
      led.position.set((s.x0 + s.x1) / 2, (s.base ?? 0) + 1.38, (s.z0 + s.z1) / 2)
      group.add(led)
      sensorLeds.push({ mat, phase: sensorLeds.length * 1.9 })
    }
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
  const treeMat = own(createFoliageMaterial(uniforms, 0.032))
  const shapes = treeGeometries()
  const kinds: Item[][] = [[], [], []]
  trees.forEach((p, i) => kinds[i % 7 === 6 ? 2 : noise(p.x / 30, p.z / 30, 22) > 0.5 ? 0 : 1]!.push(p))
  for (const [i, shape] of shapes.entries()) { yield; chunked(level, group, shape, kinds[i]!, true, treeMat) }
  yield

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
    if (i % 128 === 0) yield
    const p = n > 500 && i % 5 ? nearRoute() : { x: range(2, n - 2), z: range(2, n - 2) }
    if (p.x < 2 || p.z < 2 || p.x > n - 2 || p.z > n - 2) continue
    if (noise(p.x / 11, p.z / 11, 23) < 0.36 || !isOpen(level, p)) continue
    const kind = i % 23 === 0 ? 2 : i % 5 === 0 ? 3 : i % 17 === 0 ? 1 : 0
    small[kind]!.push(item(p.x, p.z, 0.7, 1.7))
  }
  // Semak memenuhi kelompok pohon yang memang bervolume vegetasi di radio.
  for (const s of level.structures) if (s.kind === 'grove') for (let i = 0; i < (s.x1 - s.x0) * (s.z1 - s.z0) / 14; i++) small[1]!.push(item(range(s.x0, s.x1), range(s.z0, s.z1), 0.8, 1.5))
  const grassMat = own(createFoliageMaterial(uniforms, 0.058))
  const rockMat = own(createStructureMaterial(uniforms))
  for (const [i, shape] of smallGeometries().entries()) { yield; chunked(level, group, shape, small[i]!, i === 1 || i === 2, i === 2 ? rockMat : grassMat) }
  yield
  const puddleProps = buildPuddleEdgeProps(level)
  if (puddleProps.reeds) {
    const mesh = new Mesh(puddleProps.reeds, grassMat)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  if (puddleProps.shoreProps) {
    const mesh = new Mesh(puddleProps.shoreProps, rockMat)
    mesh.receiveShadow = true
    mesh.renderOrder = 2
    group.add(mesh)
  }

  yield
  const footprints = level.structures.filter((s) => !['trunk', 'grove', 'river', 'hill', 'rubble'].includes(s.kind))
    .map((s) => ({ x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, w: s.x1 - s.x0, d: s.z1 - s.z0, reach: Math.min(1.9, 0.5 + s.height * 0.16), power: 0.5 }))
  const canopies = trees.map((p, i) => ({ x: p.x, z: p.z, w: 0.6 * p.scale, d: 0.6 * p.scale, reach: (i % 7 === 6 ? 1.2 : 1.8) * p.scale, power: 0.42 }))
  const bushes = [...small[1]!, ...small[2]!].map((p) => ({ x: p.x, z: p.z, w: 0.5 * p.scale, d: 0.5 * p.scale, reach: 0.65 * p.scale, power: 0.4 }))
  const { mesh: contact, material: contactMat } = contactShadows(level, [...footprints, ...canopies, ...bushes])
  own(contactMat)
  group.add(contact)

  yield
  const { glow, pools } = villageLights(level, group)
  if (glow) own(glow)
  if (pools) own(pools)
  powerLines(level, group, own)
  gardens(level, group, treeMat, shapes[2]!)
  basecampFlag(level, group, uniforms, own)

  return {
    group,
    buildings,
    sharedMaterial,
    acquireFadeMaterial,
    releaseFadeMaterial,
    setAir(air, rain, pxPerM) {
      uniforms.uCloud.value = air.cloud
      uniforms.uWet.value = uniforms.uRain.value = rain
      uniforms.uLamps.value = air.lamps
      if (glow) { glow.uniforms.uPower!.value = air.lamps; glow.uniforms.uPxPerM!.value = pxPerM }
      if (pools) pools.opacity = 0.42 * air.lamps
    },
    update(timeS: number, calm: boolean) {
      uniforms.uWind.value = calm ? 0 : 1
      if (!calm) uniforms.uTime.value = timeS
      const blink = calm ? 0.75 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(timeS * 3.6))
      for (const b of beacons) b.color.setRGB(0.92 * blink + 0.14, 0.25 * blink + 0.06, 0.2 * blink + 0.05)
      for (const led of sensorLeds) {
        const pulse = calm ? 0.85 : 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(timeS * 2.8 + led.phase))
        led.mat.color.setRGB(0.55 + 0.28 * pulse, 0.72 + 0.24 * pulse, 0.18 + 0.12 * pulse)
      }
    },
    aimMast(at, dtMs, calm) {
      for (const head of masts) {
        const base = head.parent!.position
        const want = at ? Math.atan2(base.x - at.x, base.z - at.z) : MAST_REST_YAW
        const gap = Math.atan2(Math.sin(want - head.rotation.y), Math.cos(want - head.rotation.y))
        const step = calm ? Math.PI : (dtMs / 1000) * 1.6
        head.rotation.y += Math.max(-step, Math.min(step, gap))
      }
    },
    dispose() {
      const disposedGeo = new Set<BufferGeometry>()
      group.traverse((o) => {
        if (!(o instanceof Mesh || o instanceof Points || o instanceof LineSegments)) return
        if (!disposedGeo.has(o.geometry)) {
          disposedGeo.add(o.geometry)
          o.geometry.dispose()
        }
        if (o instanceof InstancedMesh) o.dispose()
      })
      for (const mat of ownedMaterials) mat.dispose()
    },
  }
}

/** Cahaya lentera: titik terang di puncak tiang dan genangan cahaya di tanah. */
function villageLights(level: Level, group: Group) {
  const lamps = level.structures.filter((s) => s.kind === 'lamp').map((s) => ({ x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, y: (s.base ?? 0) + s.height - 0.2 }))
  if (!lamps.length) return { glow: null, pools: null }
  const glow = glowMaterial()
  group.add(glowPoints(lamps.map((p) => ({ ...p, color: '#FFB659', size: 4.2 })), glow))
  const pools = lightPools(level, lamps.map((p) => ({ x: p.x, z: p.z, radius: 10, color: '#FFAE58' })))
  group.add(pools)
  return { glow, pools: pools.material }
}

/** Kabel kendur di antara tiang listrik yang berurutan. */
function powerLines(level: Level, group: Group, own: <T extends Material>(m: T) => T): void {
  const poles = level.structures.filter((s) => s.kind === 'pole')
  const pos: number[] = []
  for (let i = 1; i < poles.length; i++) {
    const top = (s: (typeof poles)[number]) => new Vector3((s.x0 + s.x1) / 2, (s.base ?? 0) + s.height - 0.4, (s.z0 + s.z1) / 2)
    const [a, b] = [top(poles[i - 1]!), top(poles[i]!)]
    if (a.distanceTo(b) > 70) continue
    const side = new Vector3(a.z - b.z, 0, b.x - a.x).normalize().multiplyScalar(0.75)
    for (const k of [-1, 1]) for (let j = 0; j < 8; j++) for (const t of [j / 8, (j + 1) / 8]) {
      const p = a.clone().lerp(b, t).addScaledVector(side, k)
      pos.push(p.x, p.y - 4 * t * (1 - t) * 1.3, p.z)
    }
  }
  if (!pos.length) return
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  group.add(new LineSegments(g, own(new LineBasicMaterial({ color: '#2B302C', transparent: true, opacity: 0.7 }))))
}

/** Pisang di belakang sebagian rumah. Rapat ke dinding, jadi tidak pernah berada di jalur kemudi. */
function gardens(level: Level, group: Group, material: Material, shape: BufferGeometry): void {
  const rng = createRng(23, `cosmetic/garden/${level.id}`)
  const plants: Item[] = level.structures.filter((s) => s.kind === 'house' && rng.uniform() < 0.4)
    .map((s) => ({ x: s.x1 - 0.6 - rng.uniform() * 1.5, z: s.z0 - 0.5, scale: 0.75 + rng.uniform() * 0.3, turn: rng.uniform() * 6.28 }))
  if (plants.length) chunked(level, group, shape, plants, true, material)
}

/** Bendera pada tiang posko, berkibar mengikuti angin. */
function basecampFlag(level: Level, group: Group, uniforms: ReturnType<typeof createWorldUniforms>, own: <T extends Material>(m: T) => T): void {
  const mast = level.structures.find((s) => s.kind === 'mast')
  if (!mast) return
  const shape = new PlaneGeometry(2.4, 1.4, 10, 4).translate(1.25, 0, 0)
  const [red, white] = [new Color('#D6453A'), new Color('#F6F3EA')]
  const y = shape.getAttribute('position')
  shape.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: y.count }, (_, i) => (y.getY(i) >= 0 ? red : white).toArray()).flat()), 3))
  const material = own(new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.8 }))
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime
    shader.uniforms.uWind = uniforms.uWind
    shader.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.z += sin(position.x * 2.6 - uTime * 6.5) * 0.17 * position.x * uWind;
      transformed.y -= position.x * position.x * 0.05;`)
  }
  material.customProgramCacheKey = () => 'sanchar-flag-v1'
  const flag = new Mesh(shape, material)
  flag.position.set((mast.x0 + mast.x1) / 2, mast.height - 2.3, (mast.z0 + mast.z1) / 2)
  flag.rotation.y = -0.45
  flag.castShadow = true
  group.add(flag)
}

const roadBoundCache = new WeakMap<Level, { road: Level['roads'][number], x0: number, x1: number, z0: number, z1: number }[]>()
function getRoadBounds(level: Level) {
  let cached = roadBoundCache.get(level)
  if (cached) return cached
  cached = level.roads.map((road) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const p of road.points) {
      if (p.x < x0) x0 = p.x
      if (p.x > x1) x1 = p.x
      if (p.z < z0) z0 = p.z
      if (p.z > z1) z1 = p.z
    }
    const pad = road.width / 2 + 1.2
    return { road, x0: x0 - pad, x1: x1 + pad, z0: z0 - pad, z1: z1 + pad }
  })
  roadBoundCache.set(level, cached)
  return cached
}

function isOpen(level: Level, p: Point): boolean {
  const near = (b: { x0: number, x1: number, z0: number, z1: number }, m: number) => p.x > b.x0 - m && p.x < b.x1 + m && p.z > b.z0 - m && p.z < b.z1 + m
  if (Math.hypot(p.x - level.basecamp.x, p.z - level.basecamp.z) <= 9) return false
  if (level.field && Math.hypot(p.x - level.field.x, p.z - level.field.z) < level.field.radius + 1) return false
  if (level.water.some((b) => near(b, 1)) || level.paddies.some((b) => near(b, 0.6))) return false
  if (level.structures.some((s) => s.kind !== 'grove' && near(s, 0.8))) return false
  for (const rb of getRoadBounds(level)) {
    if (p.x < rb.x0 || p.x > rb.x1 || p.z < rb.z0 || p.z > rb.z1) continue
    if (distanceToPolyline(p, rb.road.points) < rb.road.width / 2 + 1.2) return false
  }
  return true
}
