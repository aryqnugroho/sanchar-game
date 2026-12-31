import type { Level, Mission } from '../src/world/level'
import { windingRoad, type Mound } from '../src/world/relief'
import { basecamp, block, grove, roadside, scatter, sensors } from './build'
import { PRESETS } from './weather-synthetic-v1'

const hilltop: Mound = { id: 'monsoon-hill', x: 132, z: 170, rx: 100, rz: 95, top: 0.2, height: 24 }

const nodes: Level['nodes'] = [
  { id: 1, x: 402, z: 262, antennaM: 1, area: { x: 412, z: 256, label: 'Flooded School' } },
  { id: 2, x: 134, z: 172, antennaM: 1, area: { x: 132, z: 170, label: 'Landslide Watch' } },
  { id: 3, x: 392, z: 104, antennaM: 1, area: { x: 402, z: 98, label: 'North Shelter' } },
]

const river = (id: string, z0: number, z1: number) => ({ id, kind: 'river' as const, x0: 240, x1: 260, z0, z1, height: 0.5, collider: true, rf: null })

const base: Level = {
  id: 'M08',
  size: 500,
  spawn: { x: 92, z: 400, heading: 0.4 },
  basecamp: { x: 54, z: 440, radius: 12, antennaM: 6, heading: 0 },
  field: null,
  nodes,
  relief: [hilltop, { id: 'east-rise', x: 446, z: 420, rx: 46, rz: 60, top: 0.1, height: 12 }],
  // Jalan selatan pendek tetapi tergenang. Jalan bukit lebih jauh dan hanya melewati arungan dangkal.
  water: [
    { x0: 206, x1: 300, z0: 300, z1: 330, speedFactor: 0.36 },
    { x0: 236, x1: 264, z0: 84, z1: 112, speedFactor: 0.7 },
  ],
  structures: [
    river('river-north', 0, 82), river('river-middle', 114, 298), river('river-south', 332, 500),
    { id: 'school', kind: 'school', x0: 414, x1: 437, z0: 240, z1: 285, height: 12, collider: true, rf: 'concrete' },
    block('shelter', 418, 100, 24, 22, 9),
    ...basecamp(54, 440),
    ...sensors(nodes),
    ...grove('wet-grove', 316, 346, 180, 214, [[321, 185], [332, 191], [341, 184], [324, 206], [337, 208]]),
  ],
  roads: [
    { id: 'flood-road', width: 8, points: [{ x: 92, z: 400 }, { x: 122, z: 334 }, { x: 170, z: 315 }, { x: 340, z: 315 }, { x: 390, z: 290 }] },
    { id: 'hill-road', width: 8, points: [{ x: 122, z: 334 }, { x: 128, z: 290 }, ...windingRoad(hilltop, 0.5 * Math.PI, 0.7 * Math.PI)] },
    { id: 'ford-road', width: 8, points: [...windingRoad(hilltop, -0.25 * Math.PI, -0.5 * Math.PI).reverse(), { x: 226, z: 98 }, { x: 300, z: 98 }, { x: 380, z: 120 }] },
    { id: 'east-road', width: 8, points: [{ x: 380, z: 120 }, { x: 392, z: 200 }, { x: 390, z: 290 }, { x: 370, z: 400 }] },
  ],
  paddies: [{ x0: 280, x1: 360, z0: 360, z1: 460 }, { x0: 290, x1: 360, z0: 14, z1: 76 }],
}

export const m08: Mission = {
  id: 'M08',
  title: 'Monsoon Road',
  level: scatter(roadside(roadside(base, 'pole', ['hill-road'], 48), 'lamp', ['flood-road', 'east-road'], 34), { area: { x0: 0, x1: 500, z0: 0, z1: 500 }, houses: 36, trees: 170, seed: 8 }),
  seed: 808,
  uavOptions: ['multirotor'],
  deadlineMs: 330_000,
  nodeDeadlineMs: {},
  minSampledMs: {},
  outages: [],
  needsLocal: false,
  needsLoiter: false,
  badge: { kind: 'EARLY', nodeId: 2, byMs: 90_000 },
  conditions: PRESETS.Rain,
}
