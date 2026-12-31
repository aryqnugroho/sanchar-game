import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Points, Quaternion, RingGeometry, ShaderMaterial, Vector3, type Scene } from 'three'
import { createRng } from '../core/rng'
import type { WeatherSnapshot, Strike } from '../world/weather'
import type { Level, Point } from '../world/level'
import { heightAt } from '../world/relief'
import { getSoftGlowTexture } from './materials'

const BOLT_MS = 260
const FLASH_MS = 420
/** Sisi sel hujan terkecil dalam meter. Lapisan berikutnya selalu dua kali lebih besar. */
const RAIN_CELL_M = 48
const RAIN_DROPS = 5200
/** Laju tiap tetes kelipatan 0,05, sehingga jarak jatuh dapat dibungkus tiap 20 sel tanpa lompatan. */
const RAIN_WRAP = 20
/** Arah hujan mengikuti angin perlahan. Embusan sesaat tidak mengayunkan seluruh tirai hujan. */
const BREEZE_MS = 5000
const X_AXIS = new Vector3(1, 0, 0)
const STILL = new Quaternion()
const TMP_MAT = new Matrix4()
const TMP_POS = new Vector3()
const TMP_SCALE = new Vector3()
const TMP_VEC_A = new Vector3()
const TMP_VEC_B = new Vector3()
const TMP_QUAT = new Quaternion()

export interface FxFrame {
  focus: Vector3
  groundY: number
  /** Sisi panjang layar dalam meter */
  spanM: number
  pxPerM: number
  /** Ukuran bidang gambar dalam piksel perangkat dan rasio piksel layar */
  width: number
  height: number
  ratio: number
  timeS: number
  dtMs: number
  calm: boolean
  weather: WeatherSnapshot | null
  timeMs: number
  lamps: number
  mist: number
}

/** Hujan, percikan, kabut lembah, kunang-kunang, asap dapur, dan petir. Murni tampilan. */
export class WeatherFx {
  private group = new Group()
  private rain: Mesh<InstancedBufferGeometry, ShaderMaterial>[]
  private fallM = new Vector3()
  private breeze: Point | null = null
  private drops: InstancedMesh
  private dropData: { x: number, z: number, y: number, ageMs: number }[]
  private mist: InstancedMesh<PlaneGeometry, MeshBasicMaterial>
  private mistAt: (Point & { size: number, phase: number })[] = []
  private flies: Points<BufferGeometry, ShaderMaterial>
  private smoke: Points<BufferGeometry, ShaderMaterial> | null = null
  private bolt: InstancedMesh
  private seen: Strike | null = null
  private level: Level | null = null
  private rand = createRng(11, 'cosmetic/weather')
  private detail = 1

  constructor(scene: Scene) {
    const drops = new InstancedBufferGeometry()
    drops.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3))
    drops.setIndex([0, 1, 2, 0, 2, 3])
    drops.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(Array.from({ length: RAIN_DROPS * 4 }, () => this.rand.uniform())), 4))
    // Dua lapisan bersel tetap di dunia. Saat kamera melebar, lapisan besar menggantikan yang kecil
    // lewat memudar, sehingga tetes tidak pernah ikut bergeser atau berayun bersama zoom.
    this.rain = [0, 1].map(() => {
      const mesh = new Mesh(drops, new ShaderMaterial({
        transparent: true, depthWrite: false, side: DoubleSide,
        uniforms: { uCenter: { value: new Vector3() }, uCell: { value: new Vector3() }, uFall: { value: new Vector3() }, uStreak: { value: new Vector3() }, uPx: { value: new Vector3() }, uAlpha: { value: 0 } },
        vertexShader: `
          attribute vec4 seed; uniform vec3 uCenter; uniform vec3 uCell; uniform vec3 uFall; uniform vec3 uStreak; uniform vec3 uPx;
          varying float vSide; varying float vAlong; varying float vNear;
          void main() {
            vNear = seed.w * seed.w * seed.w;
            float speed = (17.0 + floor(seed.w * 7.99)) * 0.05;
            vec3 low = uCenter - uCell * vec3(0.5, 0.0, 0.5);
            vec3 head = mod(seed.xyz * uCell + uFall * speed - low, uCell) + low;
            vec4 a = projectionMatrix * viewMatrix * vec4(head, 1.0);
            vec4 b = projectionMatrix * viewMatrix * vec4(head - uStreak * mix(0.55, 1.25, seed.w), 1.0);
            vec2 along = normalize((b.xy - a.xy) * uPx.xy + vec2(0.0, 1e-5));
            vSide = position.x;
            vAlong = position.y;
            gl_Position = mix(a, b, position.y);
            gl_Position.xy += vec2(-along.y, along.x) * position.x * mix(0.75, 1.5, vNear) * uPx.z / uPx.xy;
          }`,
        fragmentShader: `
          uniform float uAlpha; varying float vSide; varying float vAlong; varying float vNear;
          void main() {
            float body = (1.0 - vSide * vSide) * smoothstep(0.0, 0.06, vAlong) * pow(1.0 - vAlong, 1.4);
            gl_FragColor = vec4(0.82, 0.89, 0.95, body * uAlpha * mix(0.5, 1.0, vNear));
          }`,
      }))
      mesh.frustumCulled = false
      mesh.renderOrder = 6
      return mesh
    })

    this.dropData = Array.from({ length: 110 }, () => ({ x: 0, z: 0, y: 0, ageMs: this.rand.uniform() * 380 }))
    this.drops = new InstancedMesh(new RingGeometry(0.7, 1, 12).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#DDEAF2', transparent: true, opacity: 0.42, depthWrite: false }), this.dropData.length)
    this.drops.frustumCulled = false
    this.drops.renderOrder = 3

    this.mist = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#E8ECF0', map: getSoftGlowTexture(), transparent: true, opacity: 0, depthWrite: false }), 60)
    this.mist.frustumCulled = false
    this.mist.renderOrder = 5

    const flies = new BufferGeometry()
    flies.setAttribute('position', new BufferAttribute(new Float32Array(Array.from({ length: 80 * 3 }, () => this.rand.uniform())), 3))
    this.flies = new Points(flies, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uCenter: { value: new Vector3() }, uSpan: { value: 60 }, uTime: { value: 0 }, uPxPerM: { value: 10 }, uAlpha: { value: 0 } },
      vertexShader: `
        uniform vec3 uCenter; uniform float uSpan; uniform float uTime; uniform float uPxPerM; varying float vGlow;
        void main() {
          float id = position.x * 61.0 + position.z * 37.0;
          vec3 p = vec3(position.x * uSpan + sin(uTime * 0.5 + id) * 2.0, 0.8 + position.y * 3.4 + sin(uTime * 0.9 + id * 1.7) * 0.5, position.z * uSpan + cos(uTime * 0.43 + id) * 2.0);
          p.xz = mod(p.xz - uCenter.xz, uSpan) - uSpan * 0.5 + uCenter.xz;
          p.y += uCenter.y;
          vGlow = pow(0.5 + 0.5 * sin(uTime * 1.6 + id * 3.1), 3.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(0.75 * uPxPerM, 4.0, 40.0);
        }`,
      fragmentShader: `uniform float uAlpha; varying float vGlow; void main() { float r = length(gl_PointCoord * 2.0 - 1.0); float a = pow(max(0.0, 1.0 - r), 2.0) * vGlow * uAlpha; gl_FragColor = vec4(vec3(0.86, 1.0, 0.42) * a, a); }`,
    }))
    this.flies.frustumCulled = false
    this.flies.renderOrder = 4

    this.bolt = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: '#F2F6FF', transparent: true, toneMapped: false, depthWrite: false }), 22)
    this.bolt.frustumCulled = false
    this.bolt.visible = false
    this.bolt.renderOrder = 7
    this.group.add(...this.rain, this.drops, this.mist, this.flies, this.bolt)
    scene.add(this.group)
  }

  load(level: Level, detail: number): void {
    this.level = level
    this.detail = detail
    this.seen = null
    this.breeze = null
    this.bolt.visible = false
    const rng = createRng(17, `cosmetic/mist/${level.id}`)
    this.mistAt = []
    for (let i = 0; i < 900 && this.mistAt.length < 60; i++) {
      const p = { x: rng.uniform() * level.size, z: rng.uniform() * level.size }
      if (level.relief && heightAt(level, p.x, p.z) > 1.5) continue
      this.mistAt.push({ ...p, size: (0.07 + 0.07 * rng.uniform()) * Math.min(level.size, 900), phase: rng.uniform() * 6.28 })
    }
    this.buildSmoke(level, rng.uniform())
  }

  /** Asap tipis dari sebagian rumah, tanda warga masih memasak setelah gempa. */
  private buildSmoke(level: Level, salt: number): void {
    if (this.smoke) { this.group.remove(this.smoke); this.smoke.geometry.dispose(); this.smoke.material.dispose(); this.smoke = null }
    const homes = level.structures.filter((s) => s.kind === 'house').filter((_, i) => i % 5 === Math.floor(salt * 5)).slice(0, 14)
    if (!homes.length) return
    const PUFFS = 9
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(homes.flatMap((h) => Array.from({ length: PUFFS }, () => [(h.x0 * 0.7 + h.x1 * 0.3), (h.base ?? 0) + h.height * 0.85, (h.z0 + h.z1) / 2]).flat())), 3))
    g.setAttribute('phase', new BufferAttribute(new Float32Array(homes.flatMap((_, k) => Array.from({ length: PUFFS }, (_, i) => i / PUFFS + k * 0.137))), 1))
    this.smoke = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uPxPerM: { value: 10 }, uWind: { value: new Vector3(1.1, 0, 0.5) }, uAlpha: { value: 0.3 } },
      vertexShader: `
        attribute float phase; uniform float uTime; uniform float uPxPerM; uniform vec3 uWind; varying float vAge;
        void main() {
          vAge = fract(phase + uTime * 0.085);
          vec3 p = position + vec3(0.0, vAge * 9.0, 0.0) + uWind * vAge * vAge * 5.0;
          p.x += sin(vAge * 9.0 + phase * 20.0) * 0.5 * vAge;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((0.9 + vAge * 3.4) * uPxPerM, 2.0, 160.0);
        }`,
      fragmentShader: `uniform float uAlpha; varying float vAge; void main() { float r = length(gl_PointCoord * 2.0 - 1.0); float a = smoothstep(1.0, 0.1, r) * uAlpha * smoothstep(0.0, 0.12, vAge) * (1.0 - vAge); gl_FragColor = vec4(vec3(0.86, 0.85, 0.82), a); }`,
    }))
    this.smoke.frustumCulled = false
    this.smoke.renderOrder = 4
    this.group.add(this.smoke)
  }

  /** Mengembalikan kekuatan kilat 0…1 untuk cahaya dunia. Selalu satu pudaran, tidak pernah berkedip berulang. */
  update(f: FxFrame): number {
    const { weather, calm, focus, spanM, timeS, dtMs } = f
    const rain = weather?.rain ?? 0
    const wind = this.follow(weather?.wind ?? { x: 1.1, z: 0.5 }, dtMs)
    const span = Math.min(420, spanM * 1.25)
    const raining = rain > 0 && !calm
    this.drops.visible = raining
    if (raining) {
      this.pour(f, rain, wind)
      this.splash(focus, spanM, dtMs, rain)
    } else for (const layer of this.rain) layer.visible = false
    this.fog(f, wind)
    const fly = this.flies.material.uniforms
    const glow = calm || rain > 0.2 ? 0 : Math.max(0, f.lamps - 0.4) / 0.6
    this.flies.visible = glow > 0
    if (glow > 0) {
      fly.uSpan!.value = Math.min(160, span)
      fly.uTime!.value = timeS
      fly.uPxPerM!.value = f.pxPerM
      fly.uAlpha!.value = glow
      ;(fly.uCenter!.value as Vector3).set(focus.x, f.groundY, focus.z)
    }
    if (this.smoke) {
      this.smoke.visible = !calm && rain < 0.9
      const u = this.smoke.material.uniforms
      u.uTime!.value = timeS
      u.uPxPerM!.value = f.pxPerM
      u.uAlpha!.value = (0.3 - 0.16 * f.lamps) * (1 - 0.6 * rain)
      ;(u.uWind!.value as Vector3).set(wind.x, 0, wind.z).clampLength(0, 3)
    }
    return this.lightning(f)
  }

  private follow(wind: Point, dtMs: number): Point {
    const b = this.breeze ??= { ...wind }
    const k = 1 - Math.exp(-dtMs / BREEZE_MS)
    b.x += (wind.x - b.x) * k
    b.z += (wind.z - b.z) * k
    return b
  }

  private pour(f: FxFrame, rain: number, wind: Point): void {
    // Miring sebanding angin, dengan jarak jatuh sebagai satuan, sehingga garis selalu searah geraknya.
    const lean = { x: wind.x * 0.035, z: wind.z * 0.035 }
    const fell = (Math.min(f.dtMs, 50) / 1000) * 44
    this.fallM.x += lean.x * fell
    this.fallM.y -= fell
    this.fallM.z += lean.z * fell
    const level = Math.log2((f.spanM * 1.5) / RAIN_CELL_M)
    const step = Math.floor(level)
    const rainFade = Math.min(1, rain / 0.18)
    const dropCount = Math.round(RAIN_DROPS * rain * (this.detail ** 1.35))
    this.rain.forEach((layer, i) => {
      const cellM = RAIN_CELL_M * 2 ** (step + 1 + i)
      const weight = i === 0 ? 1 - (level - step) : level - step
      const pace = Math.sqrt(cellM / 96)
      const u = layer.material.uniforms
      const cell = (u.uCell!.value as Vector3).set(cellM, cellM * 0.5, cellM)
      const wrap = (v: number, size: number) => (v * pace) % (size * RAIN_WRAP)
      ;(u.uFall!.value as Vector3).set(wrap(this.fallM.x, cell.x), wrap(this.fallM.y, cell.y), wrap(this.fallM.z, cell.z))
      ;(u.uStreak!.value as Vector3).set(lean.x, -1, lean.z).multiplyScalar(cellM * 0.021)
      ;(u.uCenter!.value as Vector3).set(f.focus.x, f.groundY, f.focus.z)
      ;(u.uPx!.value as Vector3).set(f.width / 2, f.height / 2, f.ratio)
      u.uAlpha!.value = (0.3 + 0.42 * rain) * rainFade * weight
      layer.visible = weight > 0.01 && rainFade > 0.01
      // Kedua lapisan berbagi geometri, jadi jumlah tetesnya sama.
      layer.geometry.instanceCount = dropCount
    })
  }

  private splash(focus: Vector3, spanM: number, dtMs: number, rain: number): void {
    const reach = Math.min(130, spanM)
    const size = Math.max(0.22, spanM * 0.004)
    ;(this.drops.material as MeshBasicMaterial).opacity = 0.42 * Math.min(1, rain / 0.22)
    this.drops.count = Math.round(this.dropData.length * rain * this.detail)
    for (let i = 0; i < this.drops.count; i++) {
      const d = this.dropData[i]!
      d.ageMs += dtMs
      if (d.ageMs > 380) {
        d.ageMs = this.rand.uniform() * 60
        d.x = focus.x + (this.rand.uniform() - 0.5) * reach
        d.z = focus.z + (this.rand.uniform() - 0.5) * reach
        d.y = this.level ? heightAt(this.level, d.x, d.z) + 0.2 : 0.2
      }
      const k = d.ageMs / 380
      const s = size * (0.25 + k) * (k > 0.8 ? (1 - k) * 5 : 1)
      this.drops.setMatrixAt(i, TMP_MAT.compose(TMP_POS.set(d.x, d.y, d.z), STILL, TMP_SCALE.set(s, 1, s)))
    }
    this.drops.instanceMatrix.needsUpdate = true
  }

  private fog(f: FxFrame, wind: Point): void {
    this.mist.visible = f.mist > 0.02
    if (!this.mist.visible) return
    this.mist.material.opacity = 0.34 * f.mist
    const cap = Math.round(this.mistAt.length * this.detail)
    const t = f.calm ? 0 : f.timeS
    const windSign = Math.sign(wind.x || 1)
    const maxReach = Math.min(600, f.spanM * 0.9)
    let out = 0
    for (let i = 0; i < cap; i++) {
      const p = this.mistAt[i]!
      const sway = Math.sin(t * 0.05 + p.phase) * 14
      const mx = p.x + sway * windSign
      const mz = p.z + sway * 0.4
      const pad = p.size * 0.8
      if (Math.abs(mx - f.focus.x) > maxReach + pad || Math.abs(mz - f.focus.z) > maxReach + pad) continue
      this.mist.setMatrixAt(out++, TMP_MAT.compose(TMP_POS.set(mx, 3.2 + (i % 5) * 0.5, mz), STILL, TMP_SCALE.set(p.size * 1.5, 1, p.size)))
    }
    this.mist.count = out
    this.mist.visible = out > 0
    if (out > 0) this.mist.instanceMatrix.needsUpdate = true
  }

  private lightning({ weather, calm, timeMs }: FxFrame): number {
    const strike = weather?.strike ?? null
    const age = strike ? timeMs - strike.atMs : Infinity
    if (strike && strike.index !== this.seen?.index && age < BOLT_MS) this.shape(strike)
    this.seen = strike
    this.bolt.visible = !calm && age < BOLT_MS
    ;(this.bolt.material as MeshBasicMaterial).opacity = Math.max(0, 1 - age / BOLT_MS)
    return calm ? 0 : Math.max(0, 1 - age / FLASH_MS) ** 2
  }

  private shape(s: Strike): void {
    const ground = this.level ? heightAt(this.level, s.x, s.z) : 0
    let i = 0
    const fork = TMP_VEC_B
    const draw = (fx: number, fy: number, fz: number, bottom: number, steps: number, thick: number, drift: number) => {
      let ax = fx
      let ay = fy
      let az = fz
      const stepY = (fy - bottom) / steps
      for (let k = 0; k < steps && i < this.bolt.count; k++) {
        const bx = ax + (this.rand.uniform() - 0.5) * 13 + drift
        const by = ay - stepY
        const bz = az + (this.rand.uniform() - 0.5) * 13
        TMP_VEC_A.set(bx - ax, by - ay, bz - az)
        const len = TMP_VEC_A.length()
        if (len > 0.001) {
          TMP_VEC_A.divideScalar(len)
          TMP_QUAT.setFromUnitVectors(X_AXIS, TMP_VEC_A)
          this.bolt.setMatrixAt(i++, TMP_MAT.compose(TMP_POS.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5), TMP_QUAT, TMP_SCALE.set(len * 1.04, thick, thick)))
        }
        if (k === 5) fork.set(bx, by, bz)
        ax = bx; ay = by; az = bz
      }
    }
    draw(s.x, ground + 150, s.z, ground, 14, 0.9, 0)
    draw(fork.x, fork.y, fork.z, ground + 34, 8, 0.45, 5)
    this.bolt.instanceMatrix.needsUpdate = true
  }
}
