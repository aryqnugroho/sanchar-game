import { expect, test, type Page } from '@playwright/test'
import { missions } from '../../content/missions'
import { desc } from '../../src/ui/strings'
import { SHOTS, TouchPilot, act, audio, deploy, keyboardPilot, mode, openBriefing, panel, seedSave, sheet, skip, snapshot } from './helpers'

const ALL_OPEN = { schema: 1, completed: missions.map((m) => m.id) }

test('jeda membekukan simulasi, dan setiap pemicu memerlukan Resume', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await deploy(page)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(800)
  await page.keyboard.press('Escape')
  await expect(sheet(page, 'pause')).toBeVisible()
  await expect(act(page, 'resume')).toBeFocused()
  const frozen = await snapshot(page)
  await page.waitForTimeout(2500)
  expect((await snapshot(page)).tick).toBe(frozen.tick)

  // Tombol W masih ditahan secara fisik, tetapi input sudah dikosongkan.
  await act(page, 'resume').click()
  await page.keyboard.up('KeyW')
  await expect.poll(async () => (await snapshot(page)).tick).toBeGreaterThan(frozen.tick + 30)
  expect((await snapshot(page)).tick).toBeLessThan(frozen.tick + 150)
  await expect.poll(async () => (await snapshot(page)).ugv.speed).toBe(0)

  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(sheet(page, 'pause')).toContainText(desc.pauseHidden)
  await page.keyboard.press('Escape')
  await expect(page.locator('#sheet')).toBeHidden()

})

test('peta dan telemetri terbuka sambil mengemudi: waktu berjalan, kendali utuh, kendaraan tidak tertutup', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await deploy(page)
  await page.keyboard.down('KeyW')
  for (const [key, name] of [['KeyM', 'map'], ['KeyT', 'telemetry']] as const) {
    await page.keyboard.press(key)
    await expect(panel(page, name)).toBeVisible()
    await expect(page.locator('#sheet')).toBeHidden()
    const from = await snapshot(page)
    await expect.poll(async () => (await snapshot(page)).tick).toBeGreaterThan(from.tick + 40)
    const now = await snapshot(page)
    expect(now.ugv.speed).toBeGreaterThan(3)
    expect(Math.hypot(now.ugv.x - from.ugv.x, now.ugv.z - from.ugv.z)).toBeGreaterThan(1)
    expect(await mode(page)).toBe('playing')
    await page.screenshot({ path: `${SHOTS}/live-${name}.png` })
  }
  // T mengganti peta dengan telemetri. Klik tab tidak merebut kendali kendaraan.
  await panel(page, 'telemetry').locator('[data-tab="sik"]').click()
  await expect(panel(page, 'telemetry').locator('#hop-name')).toContainText('SiK')
  expect(await page.evaluate(() => document.activeElement?.closest('#panel') ?? null)).toBeNull()
  // Esc pertama menutup panel, Esc kedua baru menjeda.
  await page.keyboard.press('Escape')
  await expect(page.locator('#panel')).toBeHidden()
  expect(await mode(page)).toBe('playing')
  await page.keyboard.press('Escape')
  await expect(sheet(page, 'pause')).toBeVisible()
  await page.keyboard.up('KeyW')
})

test('rencana misi: rute dan titik terlihat, peta dapat digeser, diperbesar, dan dipratinjau', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openBriefing(page)
  const label = (key: string) => page.locator(`[data-label="${key}"]`)
  const at = async (key: string) => (await label(key).boundingBox())!
  await expect(page.locator('[data-now="true"]')).toHaveCount(1) // pratinjau berjalan sekali saat dibuka
  await expect(page.locator('[data-now="true"]')).toHaveCount(0, { timeout: 20_000 })
  for (const key of ['start', 'n1', 'n2', 'n3', 'base']) await expect(label(key)).toBeVisible()
  expect(await page.locator('#plan').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v) => v > 0))).toBe(true)

  // Geser dengan tetikus: dunia mengikuti jari.
  const before = await at('n1')
  await page.mouse.move(640, 330)
  await page.mouse.down()
  await page.mouse.move(700, 350, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => (await at('n1')).x - before.x).toBeGreaterThan(35)

  const gap = async () => { const [a, b] = [await at('n1'), await at('n2')]; return Math.hypot(a.x - b.x, a.y - b.y) }
  await act(page, 'zoom', 'fit').click()
  await expect.poll(async () => Math.abs((await at('n1')).x - before.x)).toBeLessThan(6)
  const wide = await gap()
  await page.mouse.move(640, 330)
  await page.mouse.wheel(0, -100)
  await expect.poll(gap).toBeGreaterThan(wide * 1.1)
  await act(page, 'zoom', 'fit').click()
  await expect.poll(async () => Math.abs((await gap()) - wide)).toBeLessThan(6)
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await at('n1')).x - before.x).toBeLessThan(-20)

  await act(page, 'preview').click()
  await expect(page.locator('[data-now="true"]')).toHaveCount(1)
  await act(page, 'deploy').click()
  await expect(page.locator('#plan')).toBeHidden()
})

test('panel di ponsel mendatar sempit: penanda tepi bersusun tanpa membekukan bingkai', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  const page = await context.newPage()
  await seedSave(page, ALL_OPEN)
  await deploy(page, 'M05', 'fixedwing')
  await page.locator('#pick-uav').tap()
  await page.locator('#context').tap()
  await expect.poll(async () => (await snapshot(page)).tick, { timeout: 20_000 }).toBeGreaterThan(480)
  for (const id of ['#telemetry', '#minimap-button']) {
    if (id === '#minimap-button') await page.locator('#panel [data-close]').tap()
    await page.locator(id).tap()
    const { tick } = await snapshot(page)
    await expect.poll(async () => (await snapshot(page)).tick).toBeGreaterThan(tick + 60)
    await expect.poll(() => page.evaluate(() => {
      const deck = document.querySelector('.deck')!.getBoundingClientRect()
      return [...document.querySelectorAll('.marker:not([hidden]) :is(i, span)')].some(el => {
        const r = el.getBoundingClientRect()
        return r.width && r.bottom > deck.top && r.top < deck.bottom && r.right > deck.left && r.left < deck.right
      })
    })).toBe(false)
  }
  expect(await mode(page)).toBe('playing')
  await context.close()
})

test('kembali dari Briefing M04 ke Select tidak merusak latar menu', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await seedSave(page, ALL_OPEN)
  await openBriefing(page, 'M04')
  await page.keyboard.press('Escape')
  await expect(sheet(page, 'select')).toBeVisible()
  await act(page, 'briefing', 'M04').click()
  await expect(sheet(page, 'briefing').locator('[data-stop="base"]')).toContainText('Fixed-wing')
  expect(errors).toEqual([])
})

test('Boost keyboard: Shift menambah laju, menghabiskan muatan, lalu pulih', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await deploy(page)
  const pilot = keyboardPilot(page, 'ugv')
  // Jalan lurus dari titik awal cukup panjang untuk mencapai laju penuh.
  await page.keyboard.down('KeyW')
  await expect.poll(async () => (await snapshot(page)).ugv.speed).toBeGreaterThan(11)
  await page.keyboard.down('ShiftLeft')
  await expect.poll(async () => (await snapshot(page)).ugv.speed, { intervals: [50] }).toBeGreaterThan(13.5)
  const low = (await snapshot(page)).ugv.boost
  expect(low).toBeLessThan(0.95)
  await page.keyboard.up('ShiftLeft')
  await page.keyboard.up('KeyW')
  await pilot.steer((await snapshot(page)).ugv, null)
  await expect.poll(async () => (await snapshot(page)).ugv.boost, { timeout: 15_000 }).toBeGreaterThan(Math.min(1, low + 0.1) - 0.01)
  expect((await snapshot(page)).ugv.boosting).toBe(false)
})

test('Boost sentuh: joystick dan tombol Boost ditahan bersamaan, juga saat peta terbuka', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  const page = await context.newPage()
  await deploy(page)
  const pilot = await TouchPilot.open(context, page)
  await page.locator('#minimap-button').tap()
  await expect(panel(page, 'map')).toBeVisible()
  const s = (await snapshot(page)).ugv
  await pilot.steer(s, { x: s.x + Math.sin(s.heading) * 40, z: s.z - Math.cos(s.heading) * 40 })
  const boost = { ...(await pilot.centre('#boost')), id: 2 }
  await pilot.send('touchStart', [await pilot.stick(0, 1), boost])
  await expect.poll(async () => (await snapshot(page)).ugv.boosting, { intervals: [50] }).toBe(true)
  await page.screenshot({ path: `${SHOTS}/mobile-boost-map.png` })
  // Penanda tepi tidak menutupi kendaraan, yang berada di tengah bidang bebas antara panel dan dek.
  const near = await page.evaluate(() => {
    const [top, bottom] = [document.getElementById('panel')!.getBoundingClientRect().bottom, document.querySelector('.deck')!.getBoundingClientRect().top]
    return [...document.querySelectorAll<HTMLElement>('#markers .marker:not([hidden]):not([data-edge=""]) i')].map((e) => e.getBoundingClientRect()).filter((r) => r.top < top || r.bottom > bottom).length
  })
  expect(near).toBe(0)
  await pilot.send('touchEnd', [])
  await expect.poll(async () => (await snapshot(page)).ugv.boosting).toBe(false)
  await expect(panel(page, 'map')).toBeVisible()
  await context.close()
})

test('Retry mengulang seed yang sama dengan state kosong', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await deploy(page)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1500)
  await page.keyboard.up('KeyW')
  const before = await snapshot(page)
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Escape')
    await act(page, 'retry').click()
    await expect(page.locator('#sheet')).toBeHidden()
  }
  const after = await snapshot(page)
  expect(after.seed).toBe(before.seed)
  expect(after.runId).not.toBe(before.runId)
  expect(after.tick).toBeLessThan(before.tick)
  expect(after.ugv).toMatchObject({ x: 45, z: 202, speed: 0 })
})

/** Tombol yang terlihat harus cukup besar untuk jari dan tidak keluar layar. */
const inspectSheet = (page: Page, touch: boolean) => page.evaluate((min) => {
  const root = document.getElementById('sheet')!
  const out: string[] = []
  if (root.scrollWidth > root.clientWidth + 1) out.push(`meluap mendatar ${root.scrollWidth} > ${root.clientWidth}`)
  for (const b of root.querySelectorAll<HTMLElement>('button')) {
    const r = b.getBoundingClientRect()
    if (!r.width) continue
    if (r.left < -0.5 || r.right > innerWidth + 0.5) out.push(`${b.textContent!.trim()} keluar layar`)
    if (min && Math.min(r.width, r.height) < 43.5) out.push(`${b.textContent!.trim() || b.className} ${r.width.toFixed(0)}×${r.height.toFixed(0)}`)
    if (b.scrollWidth > b.clientWidth + 1) out.push(`${b.textContent!.trim()} teks meluap`)
  }
  for (const e of root.querySelectorAll<HTMLElement>('.facts-grid dd')) if (e.getBoundingClientRect().right > innerWidth + 0.5) out.push(`${e.textContent} keluar layar`)
  // Rencana misi tidak bergulir, jadi seluruh isinya harus muat dan peta tetap mendapat ruang.
  if (root.dataset.kind === 'plan') {
    const [top, bottom] = ['.plan-top', '.plan-bottom'].map((q) => root.querySelector(q)!.getBoundingClientRect()) as [DOMRect, DOMRect]
    if (top.top < -0.5 || bottom.bottom > innerHeight + 0.5) out.push('isi rencana terpotong')
    if (bottom.top - top.bottom < innerHeight * 0.15) out.push(`ruang peta ${(bottom.top - top.bottom).toFixed(0)}`)
    const tools = root.querySelector('.plan-tools')!.getBoundingClientRect()
    for (const e of root.querySelectorAll<HTMLElement>('.plan-top :is(h1, button, .story, dl), .plan-bottom :is(button, summary, h2, p, li)')) {
      const r = e.getBoundingClientRect()
      if (r.width && r.left < tools.right && tools.left < r.right && r.top < tools.bottom && tools.top < r.bottom) out.push(`${e.textContent!.trim().slice(0, 30)} × alat peta`)
    }
  }
  // Dunia tetap terlihat: tidak ada permukaan terang dan pekat yang menutup layar.
  for (const e of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
    const r = e.getBoundingClientRect()
    if (r.width * r.height < innerWidth * innerHeight * 0.2) continue
    const [red, green, blue, alpha = 1] = getComputedStyle(e).backgroundColor.match(/[\d.]+/g)!.map(Number) as [number, number, number, number?]
    if (alpha > 0.3 && red + green + blue > 384) out.push(`permukaan terang ${e.className || e.id}`)
  }
  return out
}, touch)

/** Panel hidup tidak boleh menutup kendali, status misi, atau kendaraan. */
const inspectPanel = (page: Page, touch: boolean) => page.evaluate((min) => {
  const p = document.getElementById('panel')!
  const r = p.getBoundingClientRect()
  const out: string[] = []
  if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push('panel keluar layar')
  if (p.scrollWidth > p.clientWidth + 1) out.push('panel meluap mendatar')
  if (innerHeight > innerWidth && innerWidth <= 1023 && Math.abs(r.width - document.querySelector('.mission')!.getBoundingClientRect().width) > 1) out.push(`panel potret tidak selebar panel misi: ${r.width.toFixed(0)}`)
  if (r.left < innerWidth / 2 && r.top < innerHeight * 0.4 && r.right > innerWidth / 2 && r.bottom > innerHeight * 0.72) out.push('panel menutup tengah layar')
  for (const q of ['.mission', '#hint', '.deck', '#overlay', '#telemetry', '#pause', '#joystick', '#brake', '#boost', '#context', '#loiter', '#climb', '#descend']) {
    const b = document.querySelector(q)!.getBoundingClientRect()
    if (b.width && r.left < b.right - 0.5 && b.left < r.right - 0.5 && r.top < b.bottom - 0.5 && b.top < r.bottom - 0.5) out.push(`panel × ${q}`)
  }
  for (const b of p.querySelectorAll('button')) {
    const s = b.getBoundingClientRect()
    if (!s.width) continue
    if (min && Math.min(s.width, s.height) < 43.5) out.push(`${b.textContent!.trim() || b.className} ${s.width.toFixed(0)}×${s.height.toFixed(0)}`)
    if (b.scrollWidth > b.clientWidth + 1) out.push(`${b.textContent!.trim()} teks meluap`)
  }
  const deck = document.querySelector('.deck')!.getBoundingClientRect()
  if (deck.width) {
    for (const m of document.querySelectorAll('.marker:not([hidden]) :is(i, span)')) {
      const mr = m.getBoundingClientRect()
      if (mr.width && mr.left < deck.right - 0.5 && deck.left < mr.right - 0.5 && mr.top < deck.bottom - 0.5 && deck.top < mr.bottom - 0.5) out.push('marker × .deck')
    }
  }
  return out
}, touch)

const inspectHud = (page: Page, touch: boolean) => page.evaluate((min) => {
  // Teks terpanjang yang mungkin tampil bersamaan.
  const hint = document.getElementById('hint')!
  hint.hidden = false
  hint.textContent = 'Penghalang menutup jalur ke UGV. Naikkan UAV atau geser ke sisi terbuka.'
  document.querySelectorAll('#tracks .state').forEach((e) => { e.textContent = 'CACHED 128 s' })
  // Keadaan paling tinggi: semua tujuan tercapai dan paket baru masih menunggu ACK.
  document.querySelectorAll<HTMLElement>('#tracks .won').forEach((e) => { e.hidden = false })
  document.querySelectorAll<HTMLElement>('#tracks .packet').forEach((e) => { e.hidden = false; e.textContent = 'PENDING ACK' })
  document.documentElement.style.setProperty('--below', `${document.querySelector('.mission')!.getBoundingClientRect().bottom}px`)
  const base = document.querySelector('#link-base b')!, off = document.querySelector('#link-base em')!
  base.textContent = 'Out of Range'; off.textContent = '1315 m'
  document.getElementById('links')!.dataset.focus = 'base'
  const compact = innerWidth <= 1023 || innerHeight <= 539
  const names = ['.mission', '#hint', '#minimap-button', '#overlay', '#telemetry', '#pause', '.links', '.deck', '#context', '#loiter', '#climb', '#descend', '#boost', '#brake', '#joystick', '.source']
  const boxes = names.map((s) => ({ s, el: document.querySelector<HTMLElement>(s)! })).map((b) => ({ ...b, r: b.el.getBoundingClientRect() })).filter((b) => b.r.width > 0)
  const out: string[] = []
  const hits = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
  boxes.forEach((a, i) => {
    if (a.r.left < 0 || a.r.top < 0 || a.r.right > innerWidth || a.r.bottom > innerHeight) out.push(`${a.s} keluar layar`)
    if (a.el.textContent!.trim() && a.el.scrollWidth > a.el.clientWidth + 1) out.push(`${a.s} teks meluap`)
    if (min && a.el.matches('button, #joystick') && Math.min(a.r.width, a.r.height) < 43.5) out.push(`${a.s} ${a.r.width.toFixed(0)}×${a.r.height.toFixed(0)}`)
    for (const b of boxes.slice(i + 1)) {
      // Pada potret, tiga tombol alat memang berada di dalam panel misi.
      if (a.s === '.mission' && innerHeight > innerWidth && ['#overlay', '#telemetry', '#pause'].includes(b.s)) continue
      if (hits(a.r, b.r)) out.push(`${a.s} × ${b.s}`)
    }
  })
  // Pemilih kendaraan berada di sisi kanan pada layar sentuh, sehingga jalur di depan kendaraan terbuka.
  if (min && document.querySelector('.deck')!.getBoundingClientRect().left < innerWidth / 2) out.push('.deck menutup tengah layar')
  const hops = [...document.querySelectorAll<HTMLElement>('#links .hop')].filter((e) => e.getBoundingClientRect().width > 0)
  if (hops.length !== (compact ? 1 : 3)) out.push(`ringkasan hop ${hops.length}`)
  for (const e of document.querySelectorAll<HTMLElement>('#links b, #links em, #tracks .packet')) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`${e.textContent} teks meluap`)
  // Satu hop tetap satu baris, juga dengan status dan jarak terpanjang.
  for (const e of hops) if (e.getBoundingClientRect().height > 26) out.push(`${e.textContent} terlipat`)
  const tools = document.getElementById('overlay')!.getBoundingClientRect()
  for (const id of ['time', 'mission-title', 'tracks']) if (hits(document.getElementById(id)!.getBoundingClientRect(), tools)) out.push(`#${id} × #overlay`)
  for (const s of document.querySelectorAll<HTMLElement>('#tracks .state')) if (s.scrollWidth > s.clientWidth + 1) out.push(`status meluap: ${s.textContent}`)
  return out
}, touch)

for (const [width, height] of [[1280, 720], [1024, 768], [1023, 768], [1100, 540], [1100, 539], [1000, 600], [2560, 1080], [844, 390], [667, 375], [375, 667], [390, 844], [360, 640], [768, 1024]] as const) {
  test(`T08 tata letak ${width}×${height}: layar menu dan HUD tidak bertumpuk`, async ({ browser }) => {
    const touch = width < 1000
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })
    const page = await context.newPage()
    const tag = `${width}x${height}`
    const problems: Record<string, string[]> = {}
    const check = async (name: string) => {
      await expect(sheet(page, name)).toBeVisible()
      problems[name] = await inspectSheet(page, touch)
      await page.screenshot({ path: `${SHOTS}/${tag}-${name}.png` })
    }
    await seedSave(page, ALL_OPEN)
    await check('title')
    expect(await act(page, 'start').evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight)).toBe(true)
    for (const name of ['settings', 'about', 'select']) {
      await act(page, name).click()
      await check(name)
      if (name !== 'select') await sheet(page, name).locator('.back').click()
    }
    await act(page, 'briefing', 'M05').click()
    await act(page, 'choose-uav', 'fixedwing').click()
    await check('briefing')
    if (touch) await act(page, 'deploy').tap(); else await act(page, 'deploy').click()
    await page.waitForTimeout(300)
    problems.ugv = await inspectHud(page, touch)
    if (touch) await page.locator('#pick-uav').tap(); else await page.locator('#pick-uav').click()
    await expect(page.locator('#context')).toBeVisible()
    problems.pad = await inspectHud(page, touch)
    if (touch) await page.locator('#context').tap(); else await page.locator('#context').click()
    await skip(page, 1200)
    await expect(page.locator('#loiter')).toBeVisible()
    await expect.poll(() => page.evaluate(() => {
      const button = document.querySelector('#loiter')!.getBoundingClientRect()
      return [...document.querySelectorAll('.marker:not([hidden]) :is(i, span)')].some(el => {
        const r = el.getBoundingClientRect()
        return r.width && r.left < button.right && r.right > button.left && r.top < button.bottom && r.bottom > button.top
      })
    })).toBe(false)
    problems.uav = await inspectHud(page, touch)
    await page.screenshot({ path: `${SHOTS}/${tag}-hud.png` })
    for (const [id, name] of [['#telemetry', 'telemetry'], ['#minimap-button', 'map']] as const) {
      await page.locator(id).click()
      await expect(panel(page, name)).toBeVisible()
      await page.waitForTimeout(300)
      problems[name] = await inspectPanel(page, touch)
      await page.screenshot({ path: `${SHOTS}/${tag}-${name}.png` })
      await page.locator('#panel [data-close]').click()
      await expect(page.locator('#panel')).toBeHidden()
    }
    await page.locator('#pause').click()
    await check('pause')
    await act(page, 'resume').click()
    await skip(page, 60 * 60 * 11)
    await check('report')
    expect(Object.fromEntries(Object.entries(problems).filter(([, p]) => p.length > 0))).toEqual({})
    await context.close()
  })
}

for (const [width, height] of [[1280, 720], [844, 390], [667, 375], [390, 844], [360, 640]] as const) {
  test(`T08 cuaca ${width}×${height}: briefing, HUD, dan pemilih suasana tidak bertumpuk`, async ({ browser }) => {
    const touch = width < 1000
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })
    const page = await context.newPage()
    const problems: Record<string, string[]> = {}
    await seedSave(page, ALL_OPEN)
    await act(page, 'training').click()
    problems.training = await inspectSheet(page, touch)
    await sheet(page, 'training').locator('.back').click()
    for (const id of ['M08', 'M09', 'M10']) {
      await openBriefing(page, id)
      await expect(sheet(page, 'briefing').locator('.facts-grid')).toContainText('SYNTHETIC')
      problems[`briefing ${id}`] = await inspectSheet(page, touch)
      await page.screenshot({ path: `${SHOTS}/${width}x${height}-${id}-briefing.png` })
      await act(page, 'deploy').click()
      await page.waitForTimeout(300)
      problems[`hud ${id}`] = await inspectHud(page, touch)
      await page.locator('#telemetry').click()
      await page.waitForTimeout(300)
      problems[`telemetry ${id}`] = await inspectPanel(page, touch)
      await page.screenshot({ path: `${SHOTS}/${width}x${height}-${id}-telemetry.png` })
      await page.locator('#pause').click()
      await act(page, 'ask-exit').click()
      await act(page, 'exit').click()
      await sheet(page, 'select').locator('.back').click()
    }
    expect(Object.fromEntries(Object.entries(problems).filter(([, p]) => p.length > 0))).toEqual({})
    await context.close()
  })
}

/** Isi Title harus muat, seluruh aksi dan logo terlihat, dan tidak ada teks di bawah ukuran minimum. */
const inspectTitle = (page: Page) => page.evaluate(() => {
  const root = document.getElementById('sheet')!
  const out: string[] = []
  if (root.scrollHeight > root.clientHeight + 1) out.push(`gulir ${root.scrollHeight} > ${root.clientHeight}`)
  if (root.scrollWidth > root.clientWidth + 1) out.push(`meluap mendatar ${root.scrollWidth}`)
  const inside = (name: string, r: { left: number, top: number, right: number, bottom: number }) => {
    if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`${name} terpotong`)
  }
  // Batas tinta lockup di dalam master 1448×1086, termasuk descriptor.
  const img = root.querySelector('.brand img')!.getBoundingClientRect(), k = img.width / 1448
  const ink = { left: img.left + 128 * k, top: img.top + 348 * k, right: img.left + 1335 * k, bottom: img.top + 713 * k }
  inside('logo', ink)
  for (const e of root.querySelectorAll<HTMLElement>('button, .tagline, .lead, .notice, .fine')) {
    const r = e.getBoundingClientRect()
    inside(e.textContent!.trim(), r)
    if (r.top < ink.bottom && r.bottom > ink.top) out.push(`${e.textContent!.trim()} menimpa logo`)
    if (parseFloat(getComputedStyle(e).fontSize) < 12) out.push(`${e.textContent!.trim()} terlalu kecil`)
    if (e.matches('button') && r.height < 43.5) out.push(`${e.textContent!.trim()} ${r.height}`)
  }
  return out
})

test('T08 Title muat tanpa gulir pada setiap ukuran, dan tetap bisa digulir saat teks 200%', async ({ page }) => {
  await page.goto('/')
  await act(page, 'start').waitFor()
  const problems: Record<string, string[]> = {}
  for (const [width, height] of [[1920, 1080], [1366, 768], [1365, 600], [1280, 720], [1000, 600], [844, 390], [667, 375], [390, 844], [360, 640], [375, 667], [768, 1024]] as const) {
    await page.setViewportSize({ width, height })
    const found = await inspectTitle(page)
    if (found.length) problems[`${width}×${height}`] = found
  }
  expect(problems).toEqual({})
  for (const [width, height] of [[1366, 768], [390, 844], [844, 390]] as const) {
    await page.setViewportSize({ width, height })
    // Setara memperbesar teks saja: setiap ukuran huruf dilipatgandakan, tata letak tidak.
    await page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>('#sheet .cover, #sheet .cover *')]
      all.forEach((e) => { e.style.fontSize = '' })
      const sizes = all.map((e) => parseFloat(getComputedStyle(e).fontSize))
      all.forEach((e, i) => { e.style.fontSize = `${sizes[i]! * 2}px` })
    })
    for (const target of [page.locator('.brand'), act(page, 'start'), page.locator('.cover .fine')]) {
      await target.scrollIntoViewIfNeeded()
      await expect(target).toBeInViewport({ ratio: 0.5 })
    }
    expect(await page.evaluate(() => { const s = document.getElementById('sheet')!; return s.scrollWidth - s.clientWidth })).toBeLessThanOrEqual(1)
  }
})

test('A07 aksi utama Title menyebut misi yang dibuka: baru, sebagian, dan semua selesai', async ({ page }) => {
  await page.goto('/')
  await expect(act(page, 'start')).toHaveText('StartFirst Contact')
  await seedSave(page, { schema: 1, completed: ['M01', 'M02'] })
  await expect(act(page, 'start')).toHaveText('ContinueAcross the Divide')
  await act(page, 'start').click()
  await expect(sheet(page, 'briefing').locator('h1')).toHaveText('Across the Divide')
  await seedSave(page, ALL_OPEN)
  await expect(act(page, 'start')).toHaveText('ReplayFirst Contact')
  await expect(sheet(page, 'title')).toContainText(desc.allDone)
  await act(page, 'start').click()
  await expect(sheet(page, 'briefing').locator('h1')).toHaveText('First Contact')
  expect(await page.evaluate(() => window.__sancharTest.save().completed)).toEqual(ALL_OPEN.completed)
})

test('A05 bantuan Loiter hanya tampil untuk UAV sayap tetap dan mengikuti pilihan M05', async ({ page }) => {
  await seedSave(page, ALL_OPEN)
  await act(page, 'select').click()
  await act(page, 'briefing', 'M05').click()
  const controls = sheet(page, 'briefing').locator('.how')
  await controls.locator('summary').press('Enter')
  await expect(controls).toContainText('Bergerak')
  await act(page, 'choose-uav', 'fixedwing').click()
  await expect(controls).toContainText('Loiter')
  await act(page, 'choose-uav', 'multirotor').click()
  await expect(controls).not.toContainText('Loiter')
  await expect(controls).toHaveAttribute('open', '')
  await expect(act(page, 'deploy')).toBeInViewport({ ratio: 1 })
  const extra = sheet(page, 'briefing').locator('.brief-extra')
  await extra.locator('summary').click()
  await expect(extra).toHaveAttribute('open', '')
  await expect(extra.locator('.notes')).toBeVisible()
  await expect(act(page, 'deploy')).toBeInViewport({ ratio: 1 })
  await extra.locator('summary').click()
})

test('A03 ringkasan hop membuka Telemetry pada tab yang sama, dan fokus keyboard kembali', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await deploy(page)
  const links = page.locator('#links')
  await expect(links).toHaveAttribute('data-focus', 'wifi')
  await links.focus()
  await page.keyboard.press('Enter')
  await expect(panel(page, 'telemetry').locator('#hop-name')).toContainText('Wi-Fi')
  await page.keyboard.press('KeyT')
  await expect(page.locator('#panel')).toBeHidden()
  await expect(links).toBeFocused()
  await page.keyboard.press('KeyV')
  await expect(links).toHaveAttribute('data-focus', 'sik')
  await links.click()
  await expect(panel(page, 'telemetry').locator('#hop-name')).toContainText('SiK')
  await page.locator('#panel [data-close]').click()
  await expect(page.locator('#panel')).toBeHidden()
  expect(await mode(page)).toBe('playing')
})

test('T11 penyimpanan ditolak: permainan tetap berjalan dan pemain diberi tahu', async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('ditolak', 'SecurityError') } })
  await page.goto('/')
  await act(page, 'start').waitFor()
  await expect(sheet(page, 'title')).toContainText(desc.saveBlocked)
  expect(await page.evaluate(() => window.__sancharTest.saveState())).toBe('BLOCKED')
  await deploy(page)
  await expect.poll(async () => (await snapshot(page)).tick).toBeGreaterThan(20)
})

test('T11 skema tidak dikenal dibaca sebagai asing dan tidak ditimpa', async ({ page }) => {
  await seedSave(page, { schema: 99, completed: ['M05'], rahasia: 'utuh' })
  await expect(sheet(page, 'title')).toContainText(desc.saveUnknown)
  await act(page, 'settings').click()
  await page.locator('[data-setting="mute"]').check()
  await page.waitForTimeout(200)
  const raw = await page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open('sanchar', 1)
    open.onsuccess = () => { const get = open.result.transaction('save').objectStore('save').get('main'); get.onsuccess = () => resolve(get.result) }
  }))
  expect(raw).toEqual({ schema: 99, completed: ['M05'], rahasia: 'utuh' })
})

test('T17/T18 audio: mulai setelah interaksi, isyarat mengikuti event, jeda, senyap, dan puncak', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('/')
  await act(page, 'start').waitFor()
  expect(await audio(page)).toBeNull()
  await deploy(page)
  await expect.poll(async () => (await audio(page))!.context).toBe('running')
  await expect.poll(async () => (await audio(page))!.gains.world).toBeGreaterThan(0.95)
  const cues = async () => (await audio(page))!.cues.map((c) => c.cue)
  expect(await cues()).toContain('start')

  await page.keyboard.press('Escape')
  await expect.poll(async () => (await audio(page))!.gains.world).toBeLessThan(0.01)
  const { step } = (await audio(page))!
  await page.waitForTimeout(1500)
  expect((await audio(page))!.step).toBe(step) // musik tidak berjalan selama jeda
  await act(page, 'resume').click()
  await expect.poll(async () => (await audio(page))!.gains.world).toBeGreaterThan(0.95)

  // Lepas landas menghasilkan tepat satu isyarat, bukan satu per tick.
  await page.keyboard.press('KeyV')
  await page.keyboard.press('KeyF')
  await expect.poll(cues).toContain('takeOff')
  expect((await cues()).filter((c) => c === 'takeOff')).toHaveLength(1)
  await expect.poll(async () => (await audio(page))!.gains.motor).toBeGreaterThan(0.04)

  await page.keyboard.press('Escape')
  await act(page, 'settings').click()
  await page.locator('[data-setting="mute"]').check()
  await expect.poll(async () => (await audio(page))!.gains.master).toBeLessThan(0.001)
  await page.locator('[data-setting="mute"]').uncheck()
  await expect.poll(async () => (await audio(page))!.gains.master).toBeGreaterThan(0.75)

  const mix = await page.evaluate(() => window.__sancharTest.measurePeak())
  console.log(`Campuran terpadat: ${JSON.stringify(mix)}`)
  expect(mix.peakDb).toBeLessThanOrEqual(-1)
  expect(mix.rmsDb).toBeGreaterThan(-45) // benar-benar berbunyi
  expect(await mode(page)).toBe('paused')
})

test('paket produksi: tanpa kait uji, tanpa permintaan eksternal, tetap berjalan saat offline', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:4320', viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  const external: string[] = []
  const errors: string[] = []
  page.on('request', (r) => { if (!/^(http:\/\/127\.0\.0\.1:4320|data:|blob:)/.test(r.url())) external.push(r.url()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('requestfailed', (r) => errors.push(r.url()))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('/')
  await act(page, 'start').waitFor()
  expect(await page.locator('#sheet .brand img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1448)
  await page.waitForLoadState('networkidle') // aset awal selesai, sesuai PRD §6. Permintaan yang baru muncul setelah ini tetap dianggap gagal.
  await context.setOffline(true)
  await deploy(page)
  await page.keyboard.down('KeyW')
  await expect(page.locator('#speed')).toHaveText('12.0 m/s')
  await page.keyboard.up('KeyW')
  expect(await page.evaluate(() => '__sancharTest' in window)).toBe(false)
  expect(external).toEqual([])
  expect(errors).toEqual([])
  await context.close()
})

test('Layar muat menampilkan rantai sinyal dan kiat selama kode diunduh, lalu pergi', async ({ page }) => {
  let release = () => {}
  const gate = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/assets/main-*.js', async (route) => { await gate; await route.continue() })
  await page.goto('/', { waitUntil: 'commit' })
  const words = page.locator('#boot .words')
  await expect(words.locator('strong')).not.toBeEmpty()
  for (const [width, height] of [[1280, 720], [844, 390], [390, 844], [360, 640]] as const) {
    await page.setViewportSize({ width, height })
    for (const part of ['.logo', '.hops', '.stage', '.words']) await expect(page.locator(`#boot ${part}`)).toBeInViewport({ ratio: 0.99 })
  }
  const first = await words.textContent()
  await expect(words).not.toHaveText(first!, { timeout: 8000 })
  release()
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 20_000 })
  await expect(act(page, 'start')).toBeVisible()
})

test('Title ke Training dan kembali: latar lama terus bergerak sampai adegan baru siap', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 20_000 })
  /** Waktu terlama gambar diam menutup penuh dunia, ms. */
  const heldAfter = (action: string, arrived: string) => page.evaluate(async ([action, arrived]) => {
    const still = document.getElementById('still')!
    const from = window.__sancharTest.mission().id
    let since: number | null = null
    let longest = 0
    document.querySelector<HTMLElement>(`#sheet [data-action="${action}"]`)!.click()
    const until = performance.now() + 15_000
    for (let settled = 0; performance.now() < until && settled < 60;) {
      await new Promise(requestAnimationFrame)
      const covers = !still.hidden && Number(getComputedStyle(still).opacity) > 0.9
      if (covers) longest = Math.max(longest, performance.now() - (since ??= performance.now()))
      else since = null
      const id = window.__sancharTest.mission().id
      if (still.hidden && (arrived ? id === arrived : id !== from)) settled++
    }
    return { longest, id: window.__sancharTest.mission().id }
  }, [action, arrived] as const)
  const there = await heldAfter('training', 'Training')
  expect(there.id).toBe('Training')
  expect(there.longest).toBeLessThan(500)
  const back = await heldAfter('back', '')
  expect(back.id).not.toBe('Training')
  expect(back.longest).toBeLessThan(500)
  // Berubah pikiran di tengah perpindahan tetap berakhir di latar Title.
  await act(page, 'training').click()
  await sheet(page, 'training').locator('.back').click()
  await expect.poll(() => page.evaluate(() => window.__sancharTest.mission().id), { timeout: 15_000 }).not.toBe('Training')
  await expect(page.locator('#still')).toBeHidden()
})

test('Layar muat menawarkan muat ulang bila kode gagal diunduh', async ({ page }) => {
  await page.route('**/assets/main-*.js', (route) => route.abort())
  await page.goto('/')
  await expect(page.locator('#boot button')).toBeVisible()
  await page.unroute('**/assets/main-*.js')
  await page.locator('#boot button').click()
  await expect(act(page, 'start')).toBeVisible({ timeout: 20_000 })
})

test('Latar Title berganti suasana secara langsung tanpa freeze, UAV ikut terbang, dan Start tetap responsif', async ({ page }) => {
  const moodKey = () => page.evaluate(() => {
    const c = window.__sancharTest.mission().conditions
    return c ? `${c.time}/${c.rain}/${c.lightning}` : 'Day'
  })
  await page.goto('/')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 20_000 })
  const firstMap = await page.evaluate(() => window.__sancharTest.mission().id)
  const firstMood = await moodKey()
  // Latar Title memakai peta kampanye acak (bukan Training) dan UAV sudah mengudara.
  expect(firstMap).not.toBe('Training')
  await expect.poll(async () => (await snapshot(page)).uav.airborne, { timeout: 8000 }).toBe(true)
  // Suasana/musim berganti secara mulus di peta yang sama tanpa membekukan layar (#still tetap tersembunyi).
  await expect.poll(moodKey, { timeout: 22_000 }).not.toBe(firstMood)
  expect(await page.evaluate(() => window.__sancharTest.mission().id)).toBe(firstMap)
  await expect(page.locator('#still')).toBeHidden()
  // Masuk ke Briefing dan kembali ke Title memilih peta latar baru tanpa macet.
  await act(page, 'start').click()
  await expect(sheet(page, 'briefing')).toBeVisible()
  await expect(page.locator('#still')).toBeHidden({ timeout: 8000 })
  expect(await page.evaluate(() => window.__sancharTest.mission().id)).toBe('M01')
  await sheet(page, 'briefing').locator('.back').click()
  await sheet(page, 'select').locator('.back').click()
  await expect(page.locator('#still')).toBeHidden({ timeout: 15_000 })
  expect(await page.evaluate(() => window.__sancharTest.mission().id)).not.toBe(firstMap)
})
