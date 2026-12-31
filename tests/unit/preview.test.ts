import { expect, test } from 'vitest'
import { missions, profiles } from '../../content/missions'
import { training } from '../../content/training'
import { PRESETS } from '../../content/weather-synthetic-v1'
import { Run } from '../../src/core/run'
import { atmosphereAt, lerpAtmosphere } from '../../src/rendering/atmosphere'
import { TRAINING_PREVIEW_PATH, TitleDirector, moodBag, sceneBag } from '../../src/ui/preview'
import { initPhysics } from '../../src/world/physics'

test('Latar menu mengacak suasana dan peta tanpa pengulangan berurutan', () => {
  const nextMood = moodBag()
  const moods = Array.from({ length: 60 }, () => nextMood())
  for (let i = 0; i < 60; i += 6) expect(new Set(moods.slice(i, i + 6)).size).toBe(6)
  for (let i = 1; i < 60; i++) expect(moods[i]).not.toBe(moods[i - 1])

  const next = sceneBag(missions)
  const eligibleCount = missions.filter((m) => m.level.size <= 1000).length
  const scenes = Array.from({ length: eligibleCount * 3 }, () => next())
  for (let i = 0; i < scenes.length; i += eligibleCount) {
    expect(new Set(scenes.slice(i, i + eligibleCount).map((s) => s.mission.id)).size).toBe(eligibleCount)
  }
  for (let i = 1; i < scenes.length; i++) expect(scenes[i]!.mission.id).not.toBe(scenes[i - 1]!.mission.id)
})

test('Setiap adegan acak dapat dijalankan dengan UGV organik dan UAV terbang simultan', async () => {
  await initPhysics()
  const next = sceneBag(missions)
  const seenUav = new Set<string>()
  for (let i = 0; i < 24; i++) {
    const scene = next()
    seenUav.add(scene.uav)
    expect(scene.path.length).toBeGreaterThan(10)
    expect(scene.mission.freeRoam).toBe(true)
    const run = new Run({ mission: scene.mission, uav: scene.uav, profiles, runId: `scene-${i}` })
    const director = new TitleDirector(scene.mission, scene.path, scene.uav, { loop: false, flyUav: true, mood: scene.mood, startIndex: scene.startIndex })
    run.launchUavDemo()
    const ticks = i < 4 ? (scene.uav === 'fixedwing' ? 360 : 220) : 20
    for (let t = 0; t < ticks; t++) {
      const { ugv, uav } = director.controls(run.snapshot())
      run.setAutopilot(ugv, uav)
      run.step()
    }
    const snap = run.snapshot()
    expect(snap.outcome.status).toBe('RUNNING')
    if (i < 4) {
      expect(snap.uav.airborne).toBe(true)
      expect(snap.uav.y).toBeGreaterThan(8)
      const cam = director.cameraFocus(snap, 30_000, 12)
      expect(cam.shot).toBe('title')
      expect(cam.extent).toBeGreaterThan(30)
    }
    run.dispose()
  }
  expect(seenUav.has('multirotor')).toBe(true)
})

test('TitleDirector mengganti suasana dan sudut kamera secara acak tanpa mengulang berurutan', async () => {
  await initPhysics()
  const base = missions.find((m) => m.id === 'M05')!
  const demoMission = { ...base, freeRoam: true, deadlineMs: Infinity }
  const run = new Run({ mission: demoMission, uav: 'fixedwing', profiles, runId: 'fw-demo' })
  const director = new TitleDirector(demoMission, TRAINING_PREVIEW_PATH, 'fixedwing', { loop: true, flyUav: true, mood: 'Day' })
  run.launchUavDemo()
  for (let t = 0; t < 460; t++) {
    const { ugv, uav } = director.controls(run.snapshot())
    run.setAutopilot(ugv, uav)
    run.step()
  }
  const snap = run.snapshot()
  expect(snap.uav.type).toBe('fixedwing')
  expect(snap.uav.airborne).toBe(true)
  expect(snap.uav.y).toBeGreaterThan(40)

  let lastMood = director.mood
  let now = 20_000
  const moodChanges: string[] = []
  for (let i = 0; i < 8; i++) {
    now += 20_000
    const next = director.pollMood(now)
    expect(next).not.toBeNull()
    expect(next).not.toBe(lastMood)
    lastMood = next!
    moodChanges.push(next!)
  }
  expect(new Set(moodChanges).size).toBeGreaterThanOrEqual(4)

  const shots = new Set<string>()
  for (let i = 0; i < 12; i++) {
    now += 15_000
    shots.add(director.pollShot(now, snap))
  }
  expect(shots.size).toBeGreaterThanOrEqual(3)
  run.dispose()
})

test('Pratinjau Training melingkar mulus dan guard non-freeRoam tetap mengunci misi kampanye', async () => {
  await initPhysics()
  expect(TRAINING_PREVIEW_PATH.length).toBeGreaterThanOrEqual(6)
  const run = new Run({ mission: training, uav: 'multirotor', profiles, runId: 'train-preview' })
  expect(run.snapshot().weather).toBeNull()
  run.setConditions(PRESETS.Sunset)
  expect(run.snapshot().weather?.time).toBe('Sunset')
  run.setConditions(PRESETS.Storm)
  expect(run.snapshot().weather?.lightning).toBe(true)
  expect(run.snapshot().weather?.rain).toBe(1)
  run.setConditions(PRESETS.Day)
  expect(run.snapshot().weather).toBeNull()

  const director = new TitleDirector(training, TRAINING_PREVIEW_PATH, 'multirotor', { loop: true, flyUav: false, mood: 'Day' })
  for (let i = 0; i < 240; i++) {
    const { ugv } = director.controls(run.snapshot())
    run.setAutopilot(ugv, null)
    run.step()
  }
  expect(run.outcome.status).toBe('RUNNING')
  run.dispose()

  // Misi kampanye non-freeRoam tidak boleh berubah oleh helper pratinjau/demo.
  const campaign = new Run({ mission: missions[0]!, uav: 'multirotor', profiles, runId: 'campaign-guard' })
  campaign.setConditions(PRESETS.Storm)
  campaign.launchUavDemo()
  campaign.setAutopilot({ frame: 'world', x: 1, y: 0, climb: 0, brake: false }, null)
  campaign.step()
  expect(campaign.snapshot().weather).toBeNull()
  expect(campaign.snapshot().uav.airborne).toBe(false)
  campaign.dispose()
})

test('lerpAtmosphere memadukan cahaya, matahari, lampu, dan kabut secara kontinu', () => {
  const day = atmosphereAt(PRESETS.Day, 0)
  const night = atmosphereAt(PRESETS.Night, 0)
  const mid = lerpAtmosphere(day, night, 0.5)
  expect(mid.lamps).toBeCloseTo(0.5, 5)
  expect(mid.sunPower).toBeCloseTo((day.sunPower + night.sunPower) / 2, 5)
  expect(mid.from.x).toBeCloseTo((day.from.x + night.from.x) / 2, 5)
  expect(lerpAtmosphere(day, night, 0).sun.getHex()).toBe(day.sun.getHex())
  expect(lerpAtmosphere(day, night, 1).sun.getHex()).toBe(night.sun.getHex())
})
