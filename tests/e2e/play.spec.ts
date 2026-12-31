import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { missions, profiles } from '../../content/missions'
import type { Snapshot } from '../../src/core/run'
import { desc, hint } from '../../src/ui/strings'
import { initPhysics } from '../../src/world/physics'
import { solve } from '../unit/solve'
import { SHOTS, TouchPilot, act, deploy, driveTo, follow, keyboardPilot, mode, openBriefing, replay, seedSave, sheet, skip, snapshot } from './helpers'

const track = (n: number) => `#track-${n} .state`
const received = (id: number) => (s: Snapshot) => s.nodes[id - 1]!.report !== null

test('T08/T11/T12 keyboard: M01 selesai, hasil tersimpan, ekspor cocok, lalu reset', async ({ page }) => {
  test.setTimeout(300_000)
  await page.setViewportSize({ width: 1280, height: 720 })
  await deploy(page)
  await expect(page.locator('.source')).toHaveText('SIMULATED · SYNTHETIC')
  await expect(page.locator('#link-wifi em')).toHaveText('N/A')
  await expect(page.locator('#hint')).toHaveText(hint.startKeyboard)

  // UAV menjadi relay di antara UGV dan posko, dengan tombol yang sama seperti pemain.
  await page.keyboard.press('KeyV')
  await expect(page.locator('#context')).toHaveText(/Take Off/)
  await page.keyboard.press('KeyF')
  await expect.poll(async () => (await snapshot(page)).uav.phase, { timeout: 45_000 }).toBe('FLY')
  const air = keyboardPilot(page, 'multirotor')
  await follow(page, air, [{ x: 105, z: 160 }], 4)
  await page.keyboard.down('KeyE')
  await expect.poll(async () => (await snapshot(page)).uav.y, { timeout: 15_000 }).toBeGreaterThan(44)
  await page.keyboard.up('KeyE')
  await page.screenshot({ path: `${SHOTS}/desktop-flight.png` })
  await page.keyboard.press('KeyV')

  const pilot = keyboardPilot(page, 'ugv')
  await driveTo(page, pilot, { x: 58, z: 142 }, received(1))
  await expect(page.locator(track(1))).toHaveText('DELIVERED', { timeout: 20_000 })
  await page.screenshot({ path: `${SHOTS}/desktop-delivered.png` })
  await driveTo(page, pilot, { x: 180, z: 101 }, received(2))
  await driveTo(page, pilot, { x: 194, z: 122 }, received(3))
  await expect(sheet(page, 'report')).toBeVisible({ timeout: 60_000 })
  await expect(sheet(page, 'report').locator('h1')).toHaveText('Mission Complete')
  await expect(sheet(page, 'report')).toContainText('Delivered 3/3')
  await page.screenshot({ path: `${SHOTS}/desktop-report.png` })

  // T12: berkas yang diunduh sama dengan data run dan hitungannya cocok dengan layar.
  const ledger = await page.evaluate(() => window.__sancharTest.ledger().length)
  const events = await page.evaluate(() => window.__sancharTest.events().length)
  const files: Record<string, string> = {}
  for (const type of ['json', 'csv']) {
    const wait = page.waitForEvent('download')
    await act(page, 'export', type).click()
    const file = await wait
    expect(file.suggestedFilename()).toMatch(new RegExp(`^sanchar-sim-.+\\.${type}$`))
    files[type] = readFileSync(await file.path(), 'utf8')
  }
  const json = JSON.parse(files.json!)
  expect(json.manifest.source).toBe('SIMULATED')
  expect(json.reports).toHaveLength(ledger)
  expect(json.events).toHaveLength(events)
  expect(files.csv!.trimEnd().split('\n')).toHaveLength(events + 1)

  // T11: muat ulang, skor bertahan dan sektor berikutnya terbuka.
  const total = Number(await sheet(page, 'report').locator('.total b').textContent())
  await page.reload()
  await act(page, 'select').click()
  await expect(act(page, 'briefing', 'M01')).toContainText(`Best ${total}`)
  await expect(act(page, 'briefing', 'M02')).toBeEnabled()
  await expect(act(page, 'briefing', 'M03')).toBeDisabled()
  await page.screenshot({ path: `${SHOTS}/desktop-select.png` })
  await sheet(page, 'select').locator('.back').click()

  // Reset: batal tidak mengubah apa pun, konfirmasi menghapus progres dan mempertahankan pengaturan.
  await act(page, 'settings').click()
  await page.locator('[data-setting="music"]').fill('20')
  await act(page, 'ask-reset').click()
  await expect(sheet(page, 'confirm')).toContainText(desc.resetConfirm)
  await act(page, 'back').click()
  expect((await page.evaluate(() => window.__sancharTest.save())).completed).toEqual(['M01'])
  await act(page, 'ask-reset').click()
  await act(page, 'reset').click()
  await expect(page.locator('#settings-note')).toHaveText(desc.resetDone)
  await page.reload()
  await act(page, 'start').waitFor()
  const save = await page.evaluate(() => window.__sancharTest.save())
  expect(save).toMatchObject({ completed: [], best: {}, settings: { music: 0.2 } })
})

test('T08 sentuhan potret: M01 selesai dengan joystick, dua jari, dan rotasi tanpa jeda', async ({ browser }) => {
  test.setTimeout(300_000)
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await page.goto('/')
  await act(page, 'start').tap()
  await act(page, 'deploy').tap()
  const pilot = await TouchPilot.open(context, page)
  await expect(page.locator('#hint')).toHaveText(hint.startTouch)

  // Dua sentuhan serentak: joystick ditahan, rem ditekan lalu dilepas.
  const forward = await pilot.stick(0, 0.9)
  const brake = { ...(await pilot.centre('#brake')), id: 2 }
  await pilot.send('touchStart', [forward])
  await expect.poll(async () => (await snapshot(page)).ugv.groundSpeed).toBeGreaterThan(2)
  await pilot.send('touchStart', [forward, brake])
  await expect.poll(async () => (await snapshot(page)).ugv.groundSpeed).toBe(0)
  await pilot.send('touchEnd', [brake]) // pada CDP, touchEnd memuat titik yang diangkat
  await expect.poll(async () => (await snapshot(page)).ugv.groundSpeed).toBeGreaterThan(1)
  await pilot.send('touchEnd', [])
  await expect.poll(async () => (await snapshot(page)).ugv.groundSpeed).toBe(0)

  // Rotasi menata ulang layar tanpa menjeda dan tanpa overlay penghalang.
  const { tick } = await snapshot(page)
  await page.setViewportSize({ width: 844, height: 390 })
  await expect.poll(async () => (await snapshot(page)).tick).toBeGreaterThan(tick + 20)
  expect(await mode(page)).toBe('playing')
  await page.screenshot({ path: `${SHOTS}/mobile-landscape.png` })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await mode(page)).toBe('playing')

  await driveTo(page, pilot, { x: 58, z: 142 }, received(1))
  await page.screenshot({ path: `${SHOTS}/mobile-driving.png` })
  await driveTo(page, pilot, { x: 180, z: 101 }, received(2))
  // UAV terbang sebelum laporan N3 diambil, sehingga misi tidak mungkin tuntas saat UAV masih naik.
  await page.locator('#pick-uav').tap()
  await expect(page.locator('#context')).toHaveText(/Take Off/)
  await pilot.centre('#context')
  await page.screenshot({ path: `${SHOTS}/mobile-takeoff.png` })
  await page.locator('#context').tap()
  await expect.poll(async () => (await snapshot(page)).uav.phase, { timeout: 45_000 }).toBe('FLY')
  await follow(page, pilot, [{ x: 105, z: 160 }], 4)
  await pilot.send('touchStart', [{ ...(await pilot.centre('#climb')), id: 2 }])
  await expect.poll(async () => (await snapshot(page)).uav.y, { timeout: 15_000 }).toBeGreaterThan(44)
  await pilot.send('touchEnd', [])
  await page.screenshot({ path: `${SHOTS}/mobile-flight.png` })
  expect((await snapshot(page)).outcome.status).toBe('RUNNING')
  await page.locator('#pick-ugv').tap()
  await driveTo(page, pilot, { x: 194, z: 122 }, received(3))
  await expect(sheet(page, 'report').locator('h1')).toHaveText('Mission Complete', { timeout: 40_000 })
  await page.screenshot({ path: `${SHOTS}/mobile-report.png` })
  await act(page, 'next').tap()
  await expect(sheet(page, 'briefing').locator('h1')).toHaveText('Signal in the Rubble')
  await context.close()
})

test('keyboard: terima, putus di balik sekolah, cache bertahan, lalu pulih', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await deploy(page)
  const pilot = keyboardPilot(page, 'ugv')
  await driveTo(page, pilot, { x: 62, z: 155 }, (s) => s.nodes[0]!.report !== null)
  await expect(page.locator('#link-wifi b')).toHaveText(/^N1 (Usable|Weak)$/)
  await expect(page.locator('#link-wifi em')).toHaveText(/^[-\u2212]\d+ dBm$/)
  await expect(page.locator(track(1))).toHaveText('ON UGV')

  // Petunjuk ini tampil lima detik sejak data menjadi STALE, jadi dipantau selama mengemudi.
  const explained = expect(page.locator('#hint')).toHaveText(hint.blocked, { timeout: 70_000 })
  await driveTo(page, pilot, { x: 110, z: 122 })
  await expect(page.locator(track(1))).toHaveText(/^CACHED \d+ s$/, { timeout: 15_000 })
  await explained
  await expect(page.locator('#link-wifi em')).toHaveText('N/A')
  const cached = (await snapshot(page)).nodes[0]!
  expect(cached).toMatchObject({ link: 'DISCONNECTED', data: 'STALE' })
  await page.screenshot({ path: `${SHOTS}/desktop-cached.png` })

  await driveTo(page, pilot, { x: 58, z: 142 }, (s) => s.nodes[0]!.data === 'AVAILABLE')
  await expect(page.locator(track(1))).toHaveText('ON UGV', { timeout: 10_000 })
  expect((await snapshot(page)).nodes[0]!.report!.seq).toBeGreaterThan(cached.report!.seq)
})

test('T02 keyboard: puing menahan UGV, lalu jalan memutar terbuka', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await deploy(page)
  const pilot = keyboardPilot(page, 'ugv')
  await driveTo(page, pilot, { x: 121, z: 180 })
  const push = Date.now()
  while (Date.now() - push < 3500) await pilot.steer((await snapshot(page)).ugv, { x: 121, z: 160 })
  await expect(page.locator('#hint')).toHaveText(hint.rubble)
  expect((await snapshot(page)).ugv.z).toBeGreaterThanOrEqual(173 + 1.2)
  await page.screenshot({ path: `${SHOTS}/desktop-rubble.png` })
  await pilot.steer((await snapshot(page)).ugv, null)
  await page.keyboard.down('KeyS')
  await page.waitForTimeout(1500)
  await page.keyboard.up('KeyS')
  await driveTo(page, pilot, { x: 121, z: 145 })
})

for (const [from, to] of [[0, 5], [5, 10]] as const) test(`T15 sektor: ${missions[from]!.id} sampai ${missions[to - 1]!.id} selesai berurutan di browser dengan hasil yang sama seperti di Node`, async ({ page }) => {
  test.setTimeout(240_000)
  await initPhysics()
  await page.setViewportSize({ width: 1280, height: 720 })
  if (from) await seedSave(page, { schema: 1, completed: missions.slice(0, from).map((m) => m.id) })
  await openBriefing(page, missions[from]!.id)
  for (const mission of missions.slice(from, to)) {
    const uav = mission.uavOptions.at(-1)!
    const bot = solve(mission, uav)
    if (mission.uavOptions.length > 1) await act(page, 'choose-uav', uav).click()
    await replay(page, bot.recording)
    await skip(page, Math.floor(bot.tick / 2))
    await page.screenshot({ path: `${SHOTS}/${mission.id}.png` })
    await skip(page, bot.tick)
    await expect(sheet(page, 'report').locator('h1')).toHaveText('Mission Complete')
    const result = await page.evaluate(() => ({ events: window.__sancharTest.events().length, tick: window.__sancharTest.snapshot().tick }))
    expect(result).toEqual({ events: bot.events.length, tick: bot.tick })
    await expect(sheet(page, 'report').locator('.total b')).toHaveText(String(bot.score().total))
    if (mission !== missions[to - 1]) await act(page, 'next').click()
    bot.dispose()
  }
  await expect(act(page, 'next')).toHaveCount(to === missions.length ? 0 : 1)
  expect(profiles.wifi.kind).toBe('SYNTHETIC')
})

test('kegagalan tenggat menampilkan sebab, tanpa peringkat dan tanpa membuka sektor', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await deploy(page)
  await skip(page, 60 * 60 * 11)
  await expect(sheet(page, 'report').locator('h1')).toHaveText('Mission Failed')
  await expect(sheet(page, 'report').locator('.rank')).toHaveCount(0)
  await expect(sheet(page, 'report')).toContainText('Delivered 0/3')
  await expect(act(page, 'next')).toHaveCount(0)
  await page.screenshot({ path: `${SHOTS}/desktop-failed.png` })
  await act(page, 'retry').click()
  expect((await snapshot(page)).tick).toBeLessThan(60)
  expect((await page.evaluate(() => window.__sancharTest.save())).completed).toEqual([])
})

test('T13 tombol fixed-wing: Loiter dan Approach tersedia pada M05', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await seedSave(page, { schema: 1, completed: ['M01', 'M02', 'M03', 'M04'] })
  await deploy(page, 'M05', 'fixedwing')
  await page.keyboard.press('KeyV')
  await page.keyboard.press('KeyF')
  await expect.poll(async () => (await snapshot(page)).uav.phase, { timeout: 45_000 }).toBe('FLY')
  expect((await snapshot(page)).uav.groundSpeed).toBeGreaterThan(10)
  await page.keyboard.press('KeyL')
  await expect(page.locator('#loiter')).toHaveAttribute('aria-pressed', 'true')
  await page.screenshot({ path: `${SHOTS}/desktop-loiter.png` })
})
