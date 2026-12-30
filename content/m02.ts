import { createRng } from '../src/core/rng'
import type { Level, Mission, Road, Structure } from '../src/world/level'
import { basecamp, block, rubble, scatter, sensors, wall } from './build'

const STREETS_X = [70, 160, 250, 340, 430]
const STREETS_Z = [90, 170, 250, 330, 430]

const nodes: Level['nodes'] = [
  { id: 1, x: 205, z: 210, antennaM: 1, area: { x: 205, z: 210, label: 'Market Ruins' } },
  { id: 2, x: 385, z: 130, antennaM: 1, area: { x: 385, z: 130, label: 'Hillside Flats' } },
  { id: 3, x: 385, z: 380, antennaM: 1, area: { x: 385, z: 380, label: 'Shelter' } },
]

const span = (values: number[], fixed: (v: number) => Road['points'][number]) => values.map(fixed)

const roads: Road[] = [
  ...STREETS_X.map((x, i): Road => ({ id: `street-x${i}`, width: 8, points: span(STREETS_Z, (z) => ({ x, z })) })),
  ...STREETS_Z.map((z, i): Road => ({ id: `street-z${i}`, width: 8, points: span(STREETS_X, (x) => ({ x, z })) })),
]

/** Setiap petak berisi empat blok beton dengan gang selebar 9 m yang bertemu di tengah petak. */
function lots(): Structure[] {
  const rng = createRng(202, 'layout/M02')
  const out: Structure[] = []
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const x0 = STREETS_X[i]! + 7
    const x1 = STREETS_X[i + 1]! - 7
    const z0 = STREETS_Z[j]! + 7
    const z1 = STREETS_Z[j + 1]! - 7
    const w = (x1 - x0 - 9) / 2
    const d = (z1 - z0 - 9) / 2
    for (const [k, cx, cz] of [[0, x0 + w / 2, z0 + d / 2], [1, x1 - w / 2, z0 + d / 2], [2, x0 + w / 2, z1 - d / 2], [3, x1 - w / 2, z1 - d / 2]] as const) {
      const id = `lot-${i}${j}-${k}`
      const hasNode = (i === 1 && j === 1) || (i === 3 && (j === 0 || j === 3))
      const pick = rng.uniform()
      if (!hasNode && pick < 0.18) out.push(rubble(id, cx, cz, w * 0.8, d * 0.8))
      else if (!hasNode && pick < 0.32) out.push(wall(`${id}-a`, cx, cz - d / 2 + 1, w * 0.9, 1), wall(`${id}-b`, cx - w / 2 + 1, cz + 2, 1, d * 0.7))
      else out.push(block(id, cx, cz, w - rng.uniform() * 4, d - rng.uniform() * 4, 7 + Math.round(rng.uniform() * 3) * 3))
    }
  }
  return out
}

const base: Level = {
  id: 'M02',
  size: 500,
  spawn: { x: 70, z: 418, heading: 0 },
  basecamp: { x: 38, z: 446, radius: 12, antennaM: 6, heading: 0 },
  field: null,
  nodes,
  water: [{ x0: 236, x1: 264, z0: 272, z1: 296, speedFactor: 0.55 }],
  structures: [
    ...lots(),
    rubble('street-rubble-1', 115, 250, 20, 12),
    rubble('street-rubble-2', 340, 290, 12, 22),
    rubble('street-rubble-3', 295, 170, 22, 12),
    ...basecamp(38, 446),
    ...sensors(nodes),
  ],
  roads,
  paddies: [{ x0: 10, x1: 50, z0: 120, z1: 330 }, { x0: 90, x1: 400, z0: 12, z1: 66 }, { x0: 450, x1: 490, z0: 110, z1: 400 }],
}

export const m02: Mission = {
  id: 'M02',
  title: 'Signal in the Rubble',
  level: scatter(base, { area: { x0: 0, x1: 500, z0: 0, z1: 500 }, houses: 14, trees: 90, seed: 2 }),
  seed: 202,
  uavOptions: ['multirotor'],
  deadlineMs: 360_000,
  nodeDeadlineMs: {},
  minSampledMs: { 1: 60_000 },
  outages: [],
  needsLocal: false,
  needsLoiter: false,
  badge: { kind: 'FRESH', nodeId: 1, withinMs: 45_000 },
}
