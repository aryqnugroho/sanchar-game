import { expect, test } from 'vitest'
import { missions, profiles } from '../../content/missions'
import { Run } from '../../src/core/run'
import { sceneBag } from '../../src/ui/preview'
import { initPhysics } from '../../src/world/physics'

test('Latar menu menampilkan setiap suasana sekali per putaran, tanpa suasana yang sama berurutan', () => {
  const next = sceneBag(missions)
  const seen = Array.from({ length: 60 }, () => next().mission.conditions)
  for (let i = 0; i < 60; i += 6) expect(new Set(seen.slice(i, i + 6)).size).toBe(6)
  for (let i = 1; i < 60; i++) expect(seen[i]).not.toBe(seen[i - 1])
})

test('Setiap adegan acak dapat dijalankan dan UGV punya jalan di depannya', async () => {
  await initPhysics()
  const next = sceneBag(missions)
  for (let i = 0; i < 60; i++) {
    const { mission, path } = next()
    expect(path.length).toBeGreaterThan(10)
    const run = new Run({ mission, uav: 'multirotor', profiles, runId: `scene-${i}` })
    run.step()
    expect(run.outcome.status).toBe('RUNNING')
    run.dispose()
  }
})
