import type { Level, Mission } from '../src/world/level'
import { windingRoad, type Mound } from '../src/world/relief'
import { basecamp, grove, roadside, scatter, sensors } from './build'
import { PRESETS } from './weather-synthetic-v1'

const ridge: Mound = { id: 'thunder-ridge', x: 740, z: 330, rx: 130, rz: 110, top: 0.2, height: 33 }

const nodes: Level['nodes'] = [
  { id: 1, x: 484, z: 282, antennaM: 1, area: { x: 472, z: 276, label: 'Valley School' } },
  { id: 2, x: 742, z: 328, antennaM: 1, area: { x: 740, z: 330, label: 'Thunder Summit' } },
  { id: 3, x: 872, z: 520, antennaM: 1, area: { x: 882, z: 526, label: 'Leeward Clinic' } },
]

const base: Level = {
  id: 'M09',
  size: 1000,
  spawn: { x: 570, z: 500, heading: 0.6 },
  basecamp: { x: 170, z: 820, radius: 12, antennaM: 6, heading: Math.PI / 4 },
  field: null,
  nodes,
  relief: [
    ridge,
    { id: 'west-wall', x: 360, z: 610, rx: 90, rz: 170, top: 0.15, height: 34 },
    { id: 'north-hill', x: 230, z: 300, rx: 110, rz: 95, top: 0.15, height: 24 },
    { id: 'south-hill', x: 850, z: 790, rx: 90, rz: 95, top: 0.2, height: 18 },
  ],
  water: [{ x0: 650, x1: 684, z0: 480, z1: 510, speedFactor: 0.6 }],
  structures: [
    { id: 'school', kind: 'school', x0: 446, x1: 469, z0: 262, z1: 307, height: 12, collider: true, rf: 'concrete' },
    { id: 'clinic', kind: 'clinic', x0: 886, x1: 911, z0: 506, z1: 546, height: 18, collider: true, rf: 'concrete' },
    ...basecamp(170, 820),
    ...sensors(nodes),
    ...grove('storm-grove', 512, 546, 396, 430, [[518, 402], [530, 408], [541, 401], [520, 422], [536, 424]]),
  ],
  roads: [
    { id: 'loop', width: 8, points: [{ x: 570, z: 500 }, { x: 562, z: 380 }, { x: 590, z: 250 }, { x: 680, z: 190 }, { x: 820, z: 190 }, { x: 892, z: 280 }, { x: 892, z: 440 }, { x: 860, z: 504 }, { x: 720, z: 494 }, { x: 570, z: 500 }] },
    { id: 'school-road', width: 8, points: [{ x: 562, z: 380 }, { x: 520, z: 310 }, { x: 494, z: 286 }] },
    { id: 'summit-road', width: 8, points: [{ x: 570, z: 500 }, { x: 612, z: 446 }, ...windingRoad(ridge, 0.75 * Math.PI, 1.1 * Math.PI)] },
    { id: 'south-road', width: 8, points: [{ x: 570, z: 500 }, { x: 560, z: 680 }, { x: 440, z: 830 }, { x: 300, z: 860 }, { x: 196, z: 830 }] },
  ],
  paddies: [{ x0: 610, x1: 730, z0: 560, z1: 660 }, { x0: 60, x1: 150, z0: 560, z1: 700 }, { x0: 340, x1: 430, z0: 90, z1: 170 }],
}

const village = scatter(roadside(roadside(base, 'pole', ['loop'], 48), 'lamp', ['summit-road', 'school-road'], 34), { area: { x0: 420, x1: 960, z0: 160, z1: 660 }, houses: 40, trees: 120, seed: 9 })

export const m09: Mission = {
  id: 'M09',
  title: 'Thunder Ridge',
  level: scatter(village, { area: { x0: 0, x1: 1000, z0: 0, z1: 1000 }, houses: 30, trees: 260, seed: 91 }),
  seed: 909,
  uavOptions: ['multirotor', 'fixedwing'],
  deadlineMs: 360_000,
  nodeDeadlineMs: {},
  minSampledMs: {},
  outages: [{ fromMs: 60_000, toMs: 85_000 }, { fromMs: 150_000, toMs: 175_000 }, { fromMs: 240_000, toMs: 265_000 }],
  needsLocal: false,
  needsLoiter: false,
  badge: { kind: 'ALL_WIRELESS' },
  conditions: PRESETS.Storm,
}
