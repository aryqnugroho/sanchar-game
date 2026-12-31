import {
  CanvasTexture,
  ClampToEdgeWrapping,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  type Texture,
} from 'three'

/** Uniform bersama untuk animasi dunia (air mengalir, riak genangan, dan angin dedaunan). */
export interface WorldUniforms {
  uTime: { value: number }
  uWind: { value: number }
  /** Bayangan awan, tanah basah, rintik di air, lampu, dan porsi jendela yang menyala. Semuanya 0…1. */
  uCloud: { value: number }
  uWet: { value: number }
  uRain: { value: number }
  uLamps: { value: number }
  uLit: { value: number }
}

export const createWorldUniforms = (): WorldUniforms => ({
  uTime: { value: 0 },
  uWind: { value: 1 },
  uCloud: { value: 0.2 },
  uWet: { value: 0 },
  uRain: { value: 0 },
  uLamps: { value: 0 },
  uLit: { value: 0.45 },
})

const bindSky = (shader: { uniforms: Record<string, unknown> }, u: WorldUniforms): void => { Object.assign(shader.uniforms, { uTime: u.uTime, uCloud: u.uCloud, uWet: u.uWet, uRain: u.uRain, uLamps: u.uLamps, uLit: u.uLit }) }
/** Bayangan awan lebar yang bergeser perlahan. Membaca mip kasar agar tepinya lembut. */
const SKY_GLSL = `uniform float uTime; uniform float uCloud; uniform float uWet;
float sancharCloud(vec2 p) {
  float c = textureLod(uGrain, p * 0.0017 + uTime * vec2(0.0013, 0.0006), 3.5).r * 0.65 + textureLod(uGrain, p * 0.0043 - uTime * vec2(0.0009, 0.0004), 3.0).r * 0.35;
  return 1.0 - uCloud * smoothstep(0.47, 0.6, c);
}
`

const hasDom = () => typeof document !== 'undefined'

function seededRand(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** Membuat tekstur derau berulang yang halus untuk variasi permukaan tanah dan bangunan. */
function makeGrainTexture(seed: number, contrast: number, streakX = 0): Texture {
  const size = 256
  if (!hasDom()) {
    const fallback = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, RGBAFormat)
    fallback.needsUpdate = true
    return fallback
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const rand = seededRand(seed)

  // Grid derau halus 16x16 + butiran mikro 64x64 agar tiling tidak terlihat kaku.
  const coarse = new Float32Array(16 * 16)
  for (let i = 0; i < coarse.length; i++) coarse[i] = rand()
  const mid = new Float32Array(64 * 64)
  for (let i = 0; i < mid.length; i++) mid[i] = rand()

  const sample = (grid: Float32Array, n: number, u: number, v: number): number => {
    const x = ((u % n) + n) % n
    const y = ((v % n) + n) % n
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const x1 = (x0 + 1) % n
    const y1 = (y0 + 1) % n
    const fx = x - x0
    const fy = y - y0
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const a = grid[y0 * n + x0]! * (1 - sx) + grid[y0 * n + x1]! * sx
    const b = grid[y1 * n + x0]! * (1 - sx) + grid[y1 * n + x1]! * sx
    return a * (1 - sy) + b * sy
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size
      const v = y / size
      const n1 = sample(coarse, 16, u * 16, v * 16)
      const n2 = sample(mid, 64, u * 64, v * 64)
      const fine = rand()
      const streak = streakX > 0 ? sample(mid, 64, u * 16, v * 64) * streakX : 0
      const val = (n1 * 0.45 + n2 * 0.35 + fine * 0.2 + streak) / (1 + streakX)
      const byte = Math.max(0, Math.min(255, Math.round(128 + (val - 0.5) * 255 * contrast)))
      const idx = (y * size + x) * 4
      img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = byte
      img.data[idx + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.minFilter = LinearMipmapLinearFilter
  tex.magFilter = LinearFilter
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/** Bayangan kontak radial lembut di bawah kendaraan (UGV & UAV). */
function makeContactShadowTexture(): Texture {
  const size = 128
  if (!hasDom()) {
    const fallback = new DataTexture(new Uint8Array([0, 0, 0, 128]), 1, 1, RGBAFormat)
    fallback.needsUpdate = true
    return fallback
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const cx = size / 2
  const g = ctx.createRadialGradient(cx, cx, size * 0.08, cx, cx, size * 0.49)
  g.addColorStop(0, 'rgba(14, 19, 15, 0.72)')
  g.addColorStop(0.42, 'rgba(14, 19, 15, 0.48)')
  g.addColorStop(0.75, 'rgba(14, 19, 15, 0.16)')
  g.addColorStop(1, 'rgba(14, 19, 15, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

const DETAIL_SIZE = 512
/** Satu ulangan tekstur detail mencakup 32 satuan derau. */
const DETAIL_CELLS = 32

/**
 * Derau permukaan yang dipanggang sekali saat muat, supaya shader cukup membaca tekstur alih-alih menghitungnya per piksel.
 * R derau bertingkat, G derau halus satu tingkat, B jarak ke butir terdekat, A nomor acak butir itu.
 */
function makeDetailTexture(): Texture {
  const size = DETAIL_SIZE
  const rand = seededRand(6037)
  const lattice = Array.from({ length: 256 * 256 }, rand)
  const value = (x: number, y: number, period: number, shift: number): number => {
    const ix = Math.floor(x)
    const iy = Math.floor(y)
    const fx = x - ix
    const fy = y - iy
    const u = fx * fx * (3 - 2 * fx)
    const v = fy * fy * (3 - 2 * fy)
    const x1 = (ix + 1) % period
    const row = ((iy + shift) % 256) * 256
    const next = (((iy + 1) % period + shift) % 256) * 256
    const a = lattice[row + ix]! * (1 - u) + lattice[row + x1]! * u
    const b = lattice[next + ix]! * (1 - u) + lattice[next + x1]! * u
    return a * (1 - v) + b * v
  }
  const n = DETAIL_CELLS
  const grains = Array.from({ length: n * n }, () => ({ x: rand(), y: rand(), id: rand() }))
  const data = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i / size) * n
    const y = (j / size) * n
    const smooth = value(x, y, n, 0)
    const layered = smooth * 0.5 + value(x * 2, y * 2, n * 2, 40) * 0.27 + value(x * 4, y * 4, n * 4, 110) * 0.15 + value(x * 8, y * 8, n * 8, 0) * 0.08
    let near = 9
    let id = 0
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const cx = Math.floor(x) + ox
      const cy = Math.floor(y) + oy
      const g = grains[((cy + n) % n) * n + ((cx + n) % n)]!
      const d = Math.hypot(cx + g.x - x, cy + g.y - y)
      if (d < near) { near = d; id = g.id }
    }
    data.set([layered * 255, smooth * 255, Math.min(1, near) * 255, id * 255], (j * size + i) * 4)
  }
  const tex = new DataTexture(data, size, size, RGBAFormat)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.minFilter = LinearMipmapLinearFilter
  tex.magFilter = LinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/** Dipakai bersama material permukaan. relief() memiringkan normal menurut tinggi semu sHeight tanpa geometri tambahan. */
const DETAIL_GLSL = `uniform sampler2D uDetail;
vec4 detail(vec2 p) { return texture2D(uDetail, p * ${(1 / DETAIL_CELLS).toFixed(5)}); }
float fbm(vec2 p) { return texture2D(uDetail, p * ${(1 / DETAIL_CELLS).toFixed(5)}).r; }
vec3 relief(vec3 p, vec3 n, float h) {
  vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1), lx = length(sx) * 0.7, ly = length(sy) * 0.7;
  return normalize(abs(det) * n - sign(det) * (clamp(dFdx(h), -lx, lx) * r1 + clamp(dFdy(h), -ly, ly) * r2));
}
`
const RELIEF_NORMAL = '#include <normal_fragment_maps>\n       normal = relief(-vViewPosition, normal, sHeight);'

/** Bulatan putih yang memudar lembut, untuk kabut lembah. */
function makeSoftGlowTexture(): Texture {
  if (!hasDom()) {
    const fallback = new DataTexture(new Uint8Array([255, 255, 255, 120]), 1, 1, RGBAFormat)
    fallback.needsUpdate = true
    return fallback
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [k, a] of [[0, 0.9], [0.35, 0.55], [0.7, 0.16], [1, 0]] as const) g.addColorStop(k, `rgba(255, 255, 255, ${a})`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new CanvasTexture(canvas)
}

/** Tekstur sapuan angin lembut memudar halus di keempat tepi (bebas sudut kotak). */
function makeSoftStreakTexture(): Texture {
  const w = 64
  const h = 128
  if (!hasDom()) {
    const fallback = new DataTexture(new Uint8Array([255, 255, 255, 160]), 1, 1, RGBAFormat)
    fallback.needsUpdate = true
    return fallback
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(w, h)
  for (let y = 0; y < h; y++) {
    const v = (y / (h - 1)) * 2 - 1 // -1..1 sepanjang sapuan
    for (let x = 0; x < w; x++) {
      const u = (x / (w - 1)) * 2 - 1 // -1..1 melintang sapuan
      // Profil tetes memanjang halus dengan pudar total ke 0 sebelum menyentuh tepi.
      const taper = 1 - 0.35 * Math.max(0, v)
      const dx = u / Math.max(0.25, taper)
      const r2 = dx * dx + v * v
      const a = r2 >= 1 ? 0 : (1 - r2) * (1 - r2)
      const idx = (y * w + x) * 4
      img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = 255
      img.data[idx + 3] = Math.round(a * 255)
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

let cachedGroundGrain: Texture | null = null
let cachedMasonryGrain: Texture | null = null
let cachedContactShadow: Texture | null = null
let cachedSoftStreak: Texture | null = null
let cachedSoftGlow: Texture | null = null
let cachedDetail: Texture | null = null

export const getGroundGrain = (): Texture => (cachedGroundGrain ??= makeGrainTexture(4101, 0.9, 0.15))
export const getMasonryGrain = (): Texture => (cachedMasonryGrain ??= makeGrainTexture(8209, 0.85, 0.32))
export const getContactShadowTexture = (): Texture => (cachedContactShadow ??= makeContactShadowTexture())
export const getSoftGlowTexture = (): Texture => (cachedSoftGlow ??= makeSoftGlowTexture())
const getDetail = (): Texture => (cachedDetail ??= makeDetailTexture())
export const getSoftStreakTexture = (): Texture => (cachedSoftStreak ??= makeSoftStreakTexture())

/**
 * Material tanah, jalan, sawah, dan detail permukaan.
 * Mempertahankan warna vertex low-poly sambil menambahkan butiran tekstur organik ruang-dunia
 * tanpa jahitan UV dan dengan pudar halus pada jarak pandang tinggi agar bebas kilau.
 */
export function createGroundMaterial(uniforms: WorldUniforms, layer = false): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0.0,
    envMapIntensity: 0.32,
    // Jalan dan detail tipis menang atas padang di bawahnya, juga di lereng.
    polygonOffset: layer,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  })
  const grain = getGroundGrain()
  const detail = getDetail()
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrain = { value: grain }
    bindSky(shader, uniforms)
    shader.vertexShader = 'varying vec3 vSancharWorldPos;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 sancharWp = vec4(transformed, 1.0);
       #ifdef USE_INSTANCING
         sancharWp = instanceMatrix * sancharWp;
       #endif
       sancharWp = modelMatrix * sancharWp;
       vSancharWorldPos = sancharWp.xyz;
       #include <project_vertex>`,
    )
    shader.uniforms.uDetail = { value: detail }
    shader.fragmentShader = 'uniform sampler2D uGrain;\n' + DETAIL_GLSL + SKY_GLSL + 'varying vec3 vSancharWorldPos;\n' + shader.fragmentShader.replace('#include <normal_fragment_maps>', RELIEF_NORMAL).replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       vec2 gp = vSancharWorldPos.xz;
       float gpx = max(fwidth(gp.x), fwidth(gp.y));
       float closeK = 1.0 - smoothstep(0.12, 0.4, gpx);
       float green = smoothstep(-0.015, 0.045, diffuseColor.g - diffuseColor.r) * smoothstep(0.07, 0.15, diffuseColor.g);
       float soil = (1.0 - green) * smoothstep(0.035, 0.1, diffuseColor.r - diffuseColor.b);
       float big = fbm(gp * 0.09);
       float med = fbm(mat2(0.8, 0.6, -0.6, 0.8) * gp * 0.62);
       vec4 grit = detail(mat2(0.6, -0.8, 0.8, 0.6) * gp * 2.3);
       float blades = fbm(vec2(gp.x * 3.4 + gp.y * 1.6, gp.y * 1.1 - gp.x * 0.5));
       // Tanah basah lebih gelap, dengan cekungan yang mengilap.
       float pool = uWet * smoothstep(0.53, 0.68, big * 0.7 + med * 0.35);
       // Rumput: helai rebah, bercak kering, dan tanah yang mengintip.
       vec3 turf = diffuseColor.rgb * mix(vec3(0.80, 0.90, 0.74), vec3(1.10, 1.02, 0.86), smoothstep(0.36, 0.64, big)) * (0.66 + 0.62 * med) * (0.68 + 0.64 * blades);
       turf = mix(turf, vec3(0.42, 0.35, 0.19) * (0.7 + 0.6 * grit.r), 0.4 * smoothstep(0.52, 0.7, big + (med - 0.5) * 0.4));
       turf = mix(turf, vec3(0.27, 0.2, 0.12), 0.5 * smoothstep(0.58, 0.72, med + (blades - 0.5) * 0.3) * closeK);
       // Jalan tanah: butir halus dan kerikil.
       float stone = smoothstep(0.12 + 0.24 * fract(grit.a * 9.0), 0.08, grit.b) * step(0.8, grit.a + (med - 0.5) * 0.5) * closeK;
       vec3 dirt = diffuseColor.rgb * vec3(0.92, 0.85, 0.76) * (0.68 + 0.64 * grit.r) * (0.76 + 0.48 * big);
       dirt = mix(dirt, vec3(0.5, 0.42, 0.32) * (0.6 + 0.6 * fract(grit.a * 5.0)), stone * 0.6);
       vec3 rest = diffuseColor.rgb * (0.82 + 0.2 * grit.r + 0.16 * med);
       diffuseColor.rgb = mix(mix(rest, dirt, soil), turf, green);
       float sHeight = closeK * mix(grit.r * 0.05 + stone * 0.05 * soil, blades * 0.16 + med * 0.12, green);
       diffuseColor.rgb *= sancharCloud(gp) * (1.0 - 0.34 * uWet - 0.2 * pool);`,
    ).replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       roughnessFactor = clamp(roughnessFactor + (med - 0.5) * 0.14, 0.72, 0.99);
       roughnessFactor = mix(roughnessFactor, 0.62, uWet);
       roughnessFactor = mix(roughnessFactor, 0.12, pool);`,
    )
  }
  mat.customProgramCacheKey = () => 'sanchar-ground-pbr-v4'
  return mat
}

/**
 * Material bangunan, tembok, puing, bukit, dan struktur statis.
 * Menambahkan tekstur plester/genteng triplanar ringan, penggelapan bayangan kontak di dekat tanah,
 * dan pantulan lembut khusus kaca jendela serta panel surya.
 */
export function createStructureMaterial(uniforms: WorldUniforms): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.48,
  })
  const grain = getMasonryGrain()
  const detail = getDetail()
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrain = { value: grain }
    shader.uniforms.uDetail = { value: detail }
    bindSky(shader, uniforms)
    shader.vertexShader = 'varying vec3 vSancharWorldPos;\nvarying vec3 vSancharWorldNorm;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 sancharWp = vec4(transformed, 1.0);
       vec3 sancharWn = objectNormal;
       #ifdef USE_INSTANCING
         sancharWp = instanceMatrix * sancharWp;
         sancharWn = mat3(instanceMatrix) * sancharWn;
       #endif
       sancharWp = modelMatrix * sancharWp;
       vSancharWorldPos = sancharWp.xyz;
       vSancharWorldNorm = normalize(mat3(modelMatrix) * sancharWn + vec3(1e-5));
       #include <project_vertex>`,
    )
    shader.fragmentShader = 'uniform sampler2D uGrain;\nuniform float uLamps;\nuniform float uLit;\n' + DETAIL_GLSL + SKY_GLSL + 'varying vec3 vSancharWorldPos;\nvarying vec3 vSancharWorldNorm;\n' + shader.fragmentShader.replace('#include <normal_fragment_maps>', RELIEF_NORMAL).replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       vec3 wn = abs(vSancharWorldNorm);
       vec2 triUv = wn.y > 0.65 ? vSancharWorldPos.xz : (wn.x > wn.z ? vSancharWorldPos.zy : vSancharWorldPos.xy);
       // Penggelapan halus di pangkal bangunan (contact AO) untuk bobot diorama yang lebih nyata.
       float groundAo = mix(0.84, 1.0, smoothstep(0.0, 1.35, vSancharWorldPos.y));
       float verticalWall = 1.0 - wn.y;
       float aoMix = mix(1.0, groundAo, verticalWall * 0.85);
       float isWindow = 1.0 - smoothstep(0.004, 0.012, distance(diffuseColor.rgb, vec3(0.0612, 0.0844, 0.0782)));
       vec3 wp = vSancharWorldPos, bc = diffuseColor.rgb;
       float wpx = length(fwidth(triUv));
       float nearK = 1.0 - smoothstep(0.14, 0.42, wpx);
       vec4 grit = detail(triUv * 2.6);
       float fine = grit.r, med = fbm(triUv * 0.7 + 3.0), big = fbm(triUv * 0.21 + 9.0);
       float redness = bc.r - bc.g, sHeight = 0.0;
       bool glass = isWindow > 0.5;
       if (glass) {
         diffuseColor.rgb = mix(vec3(0.03, 0.042, 0.045), vec3(0.11, 0.145, 0.15), fract(triUv.y * 0.31));
       } else if (bc.r > 0.95) {
         diffuseColor.rgb = bc;
       } else if (redness > 0.10 && wn.y > 0.2) {
         // Genteng: baris bertumpuk, lengkung tiap keping, dan lumut.
         float across = wn.x > wn.z ? wp.z : wp.x;
         vec2 tq = vec2(across / 0.46, wp.y / max(0.25, sqrt(max(0.0, 1.0 - wn.y * wn.y))) / 0.56);
         float row = floor(tq.y);
         tq.x += mod(row, 2.0) * 0.5;
         vec2 tf = fract(tq);
         float id = texture2D(uDetail, (vec2(floor(tq.x), row) + 0.5) * 0.137).a;
         float curve = sin(tf.x * 3.14159), lip = smoothstep(0.0, 0.2, tf.y);
         diffuseColor.rgb = bc * mix(1.0, (0.74 + 0.5 * id) * (0.62 + 0.38 * lip) * (0.78 + 0.3 * curve), nearK) * (0.76 + 0.46 * med);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.12, 0.075), 0.5 * smoothstep(0.52, 0.7, big + (med - 0.5) * 0.4));
         sHeight = curve * 0.07 + (1.0 - tf.y) * 0.06;
       } else if (redness > 0.045 && redness < 0.17 && bc.g < 0.24) {
         // Kayu: serat memanjang.
         float gr = fbm(vec2((wn.x > wn.z ? wp.z : wp.x) * 9.0 + wp.y * 0.6, wp.y * 1.7));
         diffuseColor.rgb = bc * (0.56 + 0.86 * gr);
         sHeight = gr * 0.03;
       } else if (bc.g > 0.38 && bc.g < 0.80 && wn.y < 0.5) {
         // Tembok plester: noda air, cipratan tanah, retak, dan bata yang terbuka.
         float streak = fbm(vec2(triUv.x * 2.2, triUv.y * 0.22 + 9.0));
         vec3 wall = bc * (0.8 + 0.3 * med) * (0.93 + 0.14 * fine);
         wall *= mix(vec3(1.0), vec3(0.62, 0.58, 0.5), 0.75 * smoothstep(0.48, 0.72, streak));
         wall = mix(wall, vec3(0.28, 0.215, 0.145), 0.6 * smoothstep(1.7, 0.0, wp.y + (med - 0.5) * 1.6));
         float crack = smoothstep(0.012, 0.003, abs(fbm(triUv * 0.5 + 21.0) - 0.5)) * smoothstep(0.42, 0.6, big) * nearK;
         vec2 bq = triUv / vec2(0.62, 0.26);
         bq.x += mod(floor(bq.y), 2.0) * 0.5;
         vec2 bf = fract(bq);
         float mortar = max(step(bf.x, 0.08), step(bf.y, 0.16)) * nearK;
         float peel = fbm(triUv * 0.36 + 5.0) + (fine - 0.5) * 0.1;
         float hole = smoothstep(0.615, 0.635, peel), rim = smoothstep(0.585, 0.615, peel) * (1.0 - hole);
         vec3 brick = mix(vec3(0.42, 0.185, 0.12) * (0.65 + 0.7 * texture2D(uDetail, (floor(bq) + 0.5) * 0.173).a), vec3(0.46, 0.42, 0.36), mortar);
         diffuseColor.rgb = mix(wall * (1.0 - 0.25 * rim), brick * (0.75 + 0.4 * med), hole) * (1.0 - 0.6 * crack);
         sHeight = fine * 0.02 - hole * (0.1 + 0.04 * mortar) - crack * 0.04;
       } else {
         diffuseColor.rgb = bc * (0.7 + 0.34 * med + 0.26 * fine);
         diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.6, 0.5), 0.5 * smoothstep(0.5, 0.7, big));
         sHeight = fine * 0.05 + med * 0.05;
       }
       sHeight *= nearK;
       diffuseColor.rgb *= aoMix * sancharCloud(vSancharWorldPos.xz) * (1.0 - 0.24 * uWet);`,
    ).replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       // Panel surya biru & kaca jendela gelap mendapat pantulan specular lembut.
       float isBluePanel = smoothstep(0.05, 0.16, bc.b - bc.r);
       float gloss = max(isBluePanel * 0.8, glass ? 0.85 : 0.0);
       roughnessFactor = clamp(mix(roughnessFactor, 0.24, gloss), 0.2, 0.96) * (1.0 - 0.35 * uWet);`,
    ).replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       // Sebagian jendela menyala hangat saat gelap, dipilih per petak ruang-dunia.
       vec3 room = floor(vSancharWorldPos / vec3(4.2, 3.6, 4.2));
       float lit = step(fract(sin(dot(room, vec3(12.99, 78.23, 37.72))) * 43758.55), uLit);
       totalEmissiveRadiance += vec3(1.0, 0.66, 0.3) * isWindow * lit * uLamps * 1.15;`,
    )
  }
  mat.customProgramCacheKey = () => 'sanchar-structure-pbr-v3'
  return mat
}

/**
 * Material pohon, semak, dan rumput instanced.
 * Menyertakan ayunan angin tropis ringan (mengikuti Reduced Motion lewat uWind) + tekstur daun.
 */
export function createFoliageMaterial(uniforms: WorldUniforms, swayStrength = 0.042): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.36,
    side: DoubleSide,
  })
  const grain = getGroundGrain()
  mat.onBeforeCompile = (shader) => {
    bindSky(shader, uniforms)
    shader.uniforms.uWind = uniforms.uWind
    shader.uniforms.uSway = { value: swayStrength }
    shader.uniforms.uGrain = { value: grain }
    shader.vertexShader = 'uniform float uTime;\nuniform float uWind;\nuniform float uSway;\nvarying vec3 vSancharWorldPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
         float windPhase = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
       #else
         float windPhase = position.x * 0.21 + position.z * 0.17;
       #endif
       float swayH = max(position.y, 0.0);
       float gust = sin(uTime * 1.45 + windPhase) + 0.45 * sin(uTime * 2.7 + windPhase * 1.9);
       transformed.x += gust * uSway * swayH * uWind;
       transformed.z += cos(uTime * 1.15 + windPhase * 1.3) * uSway * 0.65 * swayH * uWind;`,
    ).replace(
      '#include <project_vertex>',
      `vec4 sancharWp = vec4(transformed, 1.0);
       #ifdef USE_INSTANCING
         sancharWp = instanceMatrix * sancharWp;
       #endif
       sancharWp = modelMatrix * sancharWp;
       vSancharWorldPos = sancharWp.xyz;
       #include <project_vertex>`,
    )
    // Daun dilihat dari dua sisi dengan normal tajuk yang sama, sehingga tidak ada daun yang tiba-tiba gelap.
    shader.fragmentShader = 'uniform sampler2D uGrain;\n' + SKY_GLSL + 'varying vec3 vSancharWorldPos;\n' + shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n       normal = normalize(vNormal);').replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       float leafTex = texture2D(uGrain, vSancharWorldPos.xz * 0.26 + vSancharWorldPos.y * 0.12).r - 0.5;
       float stand = texture2D(uGrain, vSancharWorldPos.xz * 0.013).r;
       diffuseColor.rgb *= mix(vec3(0.86, 0.94, 0.8), vec3(1.12, 1.04, 0.88), smoothstep(0.35, 0.65, stand)) * (1.0 + leafTex * 0.4) * sancharCloud(vSancharWorldPos.xz) * (1.0 - 0.2 * uWet);`,
    )
  }
  mat.customProgramCacheKey = () => `sanchar-foliage-pbr3-${swayStrength.toFixed(3)}`
  return mat
}

/** Material kendaraan taktis (UGV, Multirotor, Fixed-wing) dengan pantulan satin dan panel surya mengilap. */
export function createVehicleMaterial(dirt = 0): MeshStandardMaterial {
  const detail = getDetail()
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.1,
    envMapIntensity: 0.95,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetail = { value: detail }
    shader.uniforms.uDirt = { value: dirt }
    shader.vertexShader = 'varying vec3 vBody;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n       vBody = position;')
    shader.fragmentShader = 'uniform float uDirt;\nvarying vec3 vBody;\n' + DETAIL_GLSL + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       vec3 paint = diffuseColor.rgb;
       vec2 bp = vBody.xz + vBody.y * vec2(0.7, 0.4);
       float splash = fbm(bp * 3.2), speck = fbm(bp * 11.0);
       float low = smoothstep(1.05, 0.35, vBody.y + (splash - 0.5) * 0.9);
       float mud = clamp(uDirt * (low + smoothstep(0.56, 0.75, splash) * 0.35) * (0.55 + 0.7 * speck), 0.0, 0.8);
       diffuseColor.rgb = mix(paint * (0.94 + 0.12 * speck), vec3(0.31, 0.235, 0.15) * (0.65 + 0.7 * speck), mud);`,
    ).replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       float isSolar = smoothstep(0.04, 0.1, paint.b - paint.r);
       float lum = dot(paint, vec3(0.299, 0.587, 0.114));
       float isRubber = smoothstep(0.055, 0.025, lum);
       roughnessFactor = mix(roughnessFactor, 0.18, isSolar);
       roughnessFactor = mix(roughnessFactor, 0.88, isRubber);
       roughnessFactor = mix(roughnessFactor, 0.95, mud);`,
    )
  }
  mat.customProgramCacheKey = () => 'sanchar-vehicle-pbr-v2'
  return mat
}

/**
 * Permukaan sungai mengalir animasi (M03) dengan profil kecepatan tengah lebih cepat,
 * garis arus lembut, buih tepi, dan kilau riak air.
 */
export function createRiverWaterMaterial(uniforms: WorldUniforms): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    color: '#5A8791',
    roughness: 0.16,
    metalness: 0.08,
    envMapIntensity: 1.25,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime
    shader.vertexShader = 'varying vec2 vWaterUv;\nvarying vec3 vWaterWorld;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `vWaterUv = uv;
       vec4 waterWp = modelMatrix * vec4(transformed, 1.0);
       vWaterWorld = waterWp.xyz;
       #include <project_vertex>`,
    )
    shader.fragmentShader = `uniform float uTime;
      varying vec2 vWaterUv;
      varying vec3 vWaterWorld;
      float wHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wNoise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
                   mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x), u.y);
      }\n` + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       float across = abs(vWaterUv.x * 2.0 - 1.0);
       // Profil aliran alami: arus tengah sungai lebih deras dibanding tepi dangkal.
       float flowSpeed = mix(1.35, 0.72, across * across);
       vec2 p1 = vec2(vWaterWorld.x * 0.42, vWaterWorld.z * 0.13 - uTime * 1.15 * flowSpeed);
       vec2 p2 = vec2(vWaterWorld.x * 0.78 + 3.1, vWaterWorld.z * 0.24 - uTime * 1.75 * flowSpeed);
       float n1 = wNoise(p1 + vec2(sin(vWaterWorld.z * 0.09 - uTime * 0.8) * 0.45, 0.0));
       float n2 = wNoise(p2 - vec2(n1 * 0.7, 0.0));
       float breakup = wNoise(vec2(vWaterWorld.x * 0.34 + 1.7, vWaterWorld.z * 0.36 - uTime * 1.55 * flowSpeed));
       float currentStreak = smoothstep(0.54, 0.84, (n1 * 0.52 + n2 * 0.48) * (0.68 + breakup * 0.52));
       float sparkle = smoothstep(0.75, 0.94, n2 * n1 * breakup * 1.9);
       // Tepi dangkal dan buih tipis di pinggir sungai.
       float bankEdge = smoothstep(0.72, 0.97, across);
       float foam = smoothstep(0.52, 0.82, n2 + bankEdge * 0.48) * bankEdge;
       vec3 deepCol = vec3(0.28, 0.47, 0.53);
       vec3 shallowCol = vec3(0.45, 0.65, 0.64);
       vec3 streakCol = vec3(0.68, 0.82, 0.84);
       vec3 foamCol = vec3(0.89, 0.93, 0.90);
       vec3 waterCol = mix(deepCol, shallowCol, bankEdge * 0.75 + n1 * 0.2);
       waterCol = mix(waterCol, streakCol, currentStreak * 0.52);
       waterCol = mix(waterCol, foamCol, clamp(foam * 0.78 + sparkle * 0.42, 0.0, 0.9));
       diffuseColor.rgb = waterCol;
       diffuseColor.a = mix(0.86, 0.45, smoothstep(0.92, 1.0, across));`,
    ).replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       float rWave = wNoise(vec2(vWaterWorld.x * 0.55, vWaterWorld.z * 0.22 - uTime * 1.35));
       roughnessFactor = clamp(0.11 + rWave * 0.14, 0.08, 0.32);`,
    )
  }
  mat.customProgramCacheKey = () => 'sanchar-river-water-v1'
  return mat
}

/** Permukaan laut pesisir (M05 / Training) dengan ombak lembut menuju garis pantai barat. */
export function createSeaWaterMaterial(uniforms: WorldUniforms): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    color: '#527B87',
    roughness: 0.16,
    metalness: 0.08,
    envMapIntensity: 1.25,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime
    shader.vertexShader = 'varying vec2 vWaterUv;\nvarying vec3 vWaterWorld;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `vWaterUv = uv;
       vec4 waterWp = modelMatrix * vec4(transformed, 1.0);
       vWaterWorld = waterWp.xyz;
       #include <project_vertex>`,
    )
    shader.fragmentShader = `uniform float uTime;
      varying vec2 vWaterUv;
      varying vec3 vWaterWorld;
      float sHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float sNoise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x),
                   mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x), u.y);
      }\n` + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       float shore = 1.0 - smoothstep(0.0, 0.24, vWaterUv.x);
       float swell = sin(vWaterWorld.x * 0.42 + uTime * 1.65 + sNoise(vWaterWorld.xz * 0.055) * 3.4);
       float wave2 = sNoise(vec2(vWaterWorld.x * 0.16 + uTime * 0.45, vWaterWorld.z * 0.14 - uTime * 0.22));
       float surfFoam = smoothstep(0.58, 0.9, swell) * shore;
       float edgeLap = smoothstep(0.075, 0.005, vWaterUv.x + sin(vWaterWorld.z * 0.08 + uTime * 1.1) * 0.012);
       vec3 deepSea = vec3(0.27, 0.46, 0.54);
       vec3 shallows = vec3(0.42, 0.63, 0.66);
       vec3 foamCol = vec3(0.89, 0.93, 0.91);
       vec3 col = mix(deepSea, shallows, shore * 0.8 + wave2 * 0.18);
       col = mix(col, vec3(0.65, 0.81, 0.84), smoothstep(0.65, 0.92, wave2) * 0.35);
       col = mix(col, foamCol, clamp(surfFoam * 0.72 + edgeLap * 0.75, 0.0, 0.92));
       diffuseColor.rgb = col;
       diffuseColor.a = mix(0.9, 0.55, edgeLap);`,
    ).replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       float rSwell = sNoise(vec2(vWaterWorld.x * 0.2 + uTime * 0.4, vWaterWorld.z * 0.18));
       roughnessFactor = clamp(0.12 + rSwell * 0.14, 0.08, 0.32);`,
    )
  }
  mat.customProgramCacheKey = () => 'sanchar-sea-water-v1'
  return mat
}

/** Permukaan genangan air realistis dengan tepi lumpur basah memudar halus dan riak angin memanjang. */
export function createPuddleWaterMaterial(uniforms: WorldUniforms): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    color: '#4F747D',
    roughness: 0.22,
    metalness: 0.05,
    envMapIntensity: 0.72,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  })
  mat.onBeforeCompile = (shader) => {
    bindSky(shader, uniforms)
    shader.vertexShader = 'varying vec2 vPuddleUv;\nvarying vec3 vPuddleWorld;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `vPuddleUv = uv;
       vec4 puddleWp = modelMatrix * vec4(transformed, 1.0);
       vPuddleWorld = puddleWp.xyz;
       #include <project_vertex>`,
    )
    shader.fragmentShader = `uniform float uTime;
      uniform float uRain;
      varying vec2 vPuddleUv;
      varying vec3 vPuddleWorld;
      float pHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float pNoise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x),
                   mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      // Cincin rintik hujan: satu tetes per petak dengan waktu jatuh acak.
      float dropRing(vec2 p, float rate){
        vec2 cell = floor(p); vec2 f = fract(p) - 0.5;
        float age = fract(uTime * rate + pHash(cell) * 7.0);
        float r = length(f - (vec2(pHash(cell + 3.1), pHash(cell + 8.7)) - 0.5) * 0.4);
        return smoothstep(0.06, 0.0, abs(r - age * 0.42)) * (1.0 - age);
      }\n` + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       vec2 centered = vPuddleUv * 2.0 - 1.0;
       float rad = length(centered);
       vec2 wp = vPuddleWorld.xz;
       float edgeNoise = (pNoise(wp * 0.45) - 0.5) * 0.10 + (pNoise(wp * 1.15) - 0.5) * 0.04;
       float depthMask = clamp(rad + edgeNoise, 0.0, 1.12);

       // Riak angin memanjang lembut searah hembusan (bukan bintik-bintik putus).
       vec2 breezeUv = vec2(wp.x * 0.42 + wp.y * 0.24, -wp.x * 0.24 + wp.y * 0.42);
       float warp = pNoise(vec2(breezeUv.x * 0.75 + uTime * 0.18, breezeUv.y * 1.35 - uTime * 0.14));
       float band1 = sin(breezeUv.y * 4.6 - uTime * 1.25 + warp * 4.2) * 0.5 + 0.5;
       float band2 = sin(breezeUv.y * 7.8 - uTime * 1.75 + pNoise(breezeUv * 1.4 + vec2(3.1, 1.7)) * 3.4) * 0.5 + 0.5;
       float patchMask = smoothstep(0.32, 0.78, pNoise(vec2(breezeUv.x * 0.55 - uTime * 0.1, breezeUv.y * 0.85 + uTime * 0.12)));
       float windRipple = smoothstep(0.58, 0.92, band1 * 0.62 + band2 * 0.38) * (0.45 + 0.55 * patchMask);

       // Zona transisi organik: tengah air -> dangkal kehijauan -> tepi lumpur basah yang pudar mulus ke rumput.
       float waterBody = 1.0 - smoothstep(0.75, 0.86, depthMask);
       float wetMudZone = smoothstep(0.75, 0.85, depthMask) * (1.0 - smoothstep(0.89, 1.0, depthMask));
       float shoreShimmer = smoothstep(0.72, 0.81, depthMask) * (1.0 - smoothstep(0.82, 0.88, depthMask)) * (0.4 + 0.6 * warp);

       float canopyShade = pNoise(wp * 0.17 + vec2(2.4, 1.1));
       float sunGrad = clamp(0.52 - centered.x * 0.24 - centered.y * 0.22, 0.0, 1.0);
       vec3 deepCol = vec3(0.24, 0.42, 0.47);
       vec3 midCol = vec3(0.34, 0.53, 0.56);
       vec3 shallowCol = vec3(0.43, 0.50, 0.42);
       vec3 mudCol = vec3(0.53, 0.47, 0.35);

       vec3 waterCol = mix(deepCol, midCol, smoothstep(0.15, 0.62, depthMask) * 0.72 + canopyShade * 0.28);
       waterCol = mix(waterCol, shallowCol, smoothstep(0.56, 0.83, depthMask));
       waterCol = mix(waterCol, vec3(0.52, 0.68, 0.70), sunGrad * 0.24);
       waterCol = mix(waterCol, vec3(0.70, 0.82, 0.83), windRipple * 0.36);
       waterCol = mix(waterCol, vec3(0.84, 0.90, 0.88), shoreShimmer * 0.30);
       if (uRain > 0.01) {
         waterCol = mix(waterCol, vec3(0.80, 0.90, 0.94), uRain * 0.55 * (dropRing(wp * 0.62, 1.15) + dropRing(wp * 0.41 + 5.3, 0.9)));
       }

       // Warna tepi lumpur basah yang sedikit bertekstur tanah.
       float mudGrain = pNoise(wp * 2.2) - 0.5;
       vec3 bankCol = mudCol * (1.0 + mudGrain * 0.14);
       diffuseColor.rgb = mix(bankCol, waterCol, waterBody);

       // Alpha memudar lembut hingga 0 di pinggir lumpur sehingga tidak ada garis poligon kaku di rumput.
       float waterAlpha = mix(0.84, 0.58, smoothstep(0.45, 0.79, depthMask));
       float mudAlpha = 0.76 * (1.0 - smoothstep(0.84, 0.99, depthMask));
       diffuseColor.a = clamp(mix(mudAlpha, waterAlpha, waterBody) + wetMudZone * 0.08, 0.0, 0.88);`,
    ).replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       float edgeRough = smoothstep(0.76, 0.90, length(vPuddleUv * 2.0 - 1.0));
       float rWave = pNoise(vec2(vPuddleWorld.x * 1.1 + uTime * 0.25, vPuddleWorld.z * 1.7 - uTime * 0.18));
       roughnessFactor = clamp(mix(0.16 + rWave * 0.14, 0.86, edgeRough), 0.14, 0.92);`,
    )
  }
  mat.customProgramCacheKey = () => 'sanchar-puddle-water-v4'
  return mat
}
