// Mengukur biaya bingkai pada build uji, dengan pembanding opsional.
//
//   npx vite build --mode test --outDir dist-test
//   node .claude/skills/sanchar-game-dev/scripts/measure-frame.mjs dist-test [folder-build-pembanding]
//
// vsync : jarak antarbingkai selama mengemudi, yang dirasakan pemain.
// cost  : CPU+GPU per bingkai pada resolusi penuh dengan sinkronisasi paksa (readPixels). Pakai ini untuk membandingkan build,
//         karena vsync menyembunyikan perbedaan selama bingkai masih di bawah 16,7 ms.
// Skenario berjalan berurutan. Menjalankannya paralel membuat halaman berebut GPU dan angkanya tidak berarti.
import { createReadStream, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { chromium } from '@playwright/test'

const DESKTOP = { viewport: { width: 1280, height: 720 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const SCENARIOS = [
  { mission: 'M01', graphics: 'High', device: DESKTOP, name: 'desktop' },
  { mission: 'M10', graphics: 'High', device: DESKTOP, name: 'desktop' },
  { mission: 'M10', graphics: 'Medium', device: PHONE, name: 'phone' },
  { mission: 'M01', graphics: 'Low', device: PHONE, name: 'phone' },
]
const VSYNC_MS = 2500
const COST_MS = 1800
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }

const dirs = process.argv.slice(2)
if (!dirs.length) dirs.push('dist-test')
for (const dir of dirs) if (!existsSync(join(dir, 'index.html'))) throw new Error(`${dir}/index.html tidak ada. Bangun dulu dengan --mode test.`)

function serve(dir) {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^[\\/]+/, '') || 'index.html'
    const file = join(dir, path)
    if (path.startsWith('..') || !existsSync(file)) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
    createReadStream(file).pipe(res)
  })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}/` })))
}

/** Berjalan di halaman sebelum kode permainan. */
function probe() {
  const p = window.__probe = { sync: false, frames: [], gl: null }
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const c = getContext.call(this, kind, ...rest)
    if (kind === 'webgl2' && this.isConnected) p.gl = c
    return c
  }
  const raf = window.requestAnimationFrame.bind(window)
  const pixel = new Uint8Array(4)
  window.requestAnimationFrame = (cb) => raf((t) => {
    const from = performance.now()
    cb(t)
    const cpu = performance.now() - from
    if (p.sync && p.gl) p.gl.readPixels(0, 0, 1, 1, p.gl.RGBA, p.gl.UNSIGNED_BYTE, pixel)
    p.frames.push({ t, cpu, cost: performance.now() - from, heap: performance.memory?.usedJSHeapSize ?? 0 })
  })
}

/** Mengisi simpanan lebih dulu. Permintaan IndexedDB dilayani berurutan, jadi aplikasi membaca nilai ini saat pertama dibuka. */
function seed(value) {
  const open = indexedDB.open('sanchar', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('save')
  open.onsuccess = () => {
    const tx = open.result.transaction('save', 'readwrite')
    tx.objectStore('save').put(value, 'main')
    tx.oncomplete = () => open.result.close()
  }
}

const quantile = (list, q) => { const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? NaN }
const ms = (n) => n.toFixed(1)

async function measure(browser, url, { mission, graphics, device }) {
  const context = await browser.newContext(device)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(probe)
  await page.addInitScript(seed, { schema: 1, settings: { graphics, mute: true }, completed: Array.from({ length: 9 }, (_, i) => `M0${i + 1}`) })
  const from = Date.now()
  await page.goto(url)
  await page.locator('#sheet [data-action="start"]').waitFor()
  const loadMs = Date.now() - from
  await page.locator('#sheet [data-action="select"]').click()
  await page.locator(`#sheet [data-action="briefing"][data-arg="${mission}"]`).click()
  await page.locator('#sheet [data-action="deploy"]').click()
  await page.waitForFunction(() => window.__sancharTest.mode() === 'playing')
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(700)
  const sample = async (sync, forMs) => {
    await page.evaluate((on) => { window.__probe.sync = on; window.__probe.frames = [] }, sync)
    await page.waitForTimeout(forMs)
    return page.evaluate(() => window.__probe.frames)
  }
  const free = await sample(false, VSYNC_MS)
  const { calls, triangles, renderScale = 1 } = await page.evaluate(() => window.__sancharTest.stats())
  await page.evaluate(() => window.__sancharTest.fullResolution?.())
  const forced = await sample(true, COST_MS)
  const mode = await page.evaluate(() => window.__sancharTest.mode())
  const gpu = await page.evaluate(() => {
    const { gl } = window.__probe
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : 'tanpa konteks'
  })
  await context.close()
  const gaps = free.slice(1).map((f, i) => f.t - free[i].t)
  const churn = free.slice(1).reduce((sum, f, i) => sum + Math.max(0, f.heap - free[i].heap), 0) / (VSYNC_MS / 1000) / 1048576
  return {
    gpu, errors, mode,
    row: {
      'vsync p50': ms(quantile(gaps, 0.5)), 'vsync p95': ms(quantile(gaps, 0.95)), 'vsync max': ms(Math.max(...gaps)),
      'cost p50': ms(quantile(forced.map((f) => f.cost), 0.5)), 'cost p95': ms(quantile(forced.map((f) => f.cost), 0.95)),
      'js p50': ms(quantile(free.map((f) => f.cpu), 0.5)), 'js p95': ms(quantile(free.map((f) => f.cpu), 0.95)),
      'MB/s': churn.toFixed(1), calls, 'tri k': Math.round(triangles / 1000), scale: renderScale, 'load ms': loadMs,
    },
  }
}

const sites = await Promise.all(dirs.map(serve))
const browser = await chromium.launch({ channel: 'chromium', args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-precise-memory-info'] })
const table = {}
let failed = false
try {
  for (const scenario of SCENARIOS) {
    for (const [i, { url }] of sites.entries()) {
      const { gpu, errors, mode, row } = await measure(browser, url, scenario)
      const label = `${scenario.mission} ${scenario.graphics} ${scenario.name}${dirs.length > 1 ? ` [${i ? 'pembanding' : 'build'}]` : ''}`
      if (!Object.keys(table).length) console.log('GPU:', gpu)
      if (/swiftshader|llvmpipe|basic render/i.test(gpu)) console.warn('PERINGATAN: GPU perangkat lunak. Angka tidak mewakili pemain.')
      if (errors.length || mode !== 'playing') { failed = true; console.error(`${label}: mode akhir ${mode}`, errors) }
      table[label] = row
    }
  }
} finally {
  await browser.close()
  for (const { server } of sites) server.close()
}
console.table(table)
process.exitCode = failed ? 1 : 0
