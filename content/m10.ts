import type { Level, Mission } from '../src/world/level'
import { windingRoad, type Mound } from '../src/world/relief'
import { basecamp, grove, roadside, scatter, sensors } from './build'
import { PRESETS } from './weather-synthetic-v1'

const terrace: Mound = { id: 'terrace-hill', x: 300, z: 420, rx: 120, rz: 110, top: 0.2, height: 28 }
const lookout: Mound = { id: 'lookout-hill', x: 600, z: 330, rx: 110, rz: 100, top: 0.2, height: 24 }

const nodes: Level['nodes'] = [
  { id: 1, x: 602, z: 328, antennaM: 1, area: { x: 600, z: 330, label: 'Lookout School' } },
  { id: 2, x: 302, z: 418, antennaM: 1, area: { x: 300, z: 420, label: 'Terrace Summit' } },
  { id: 3, x: 456, z: 284, antennaM: 1, area: { x: 456, z: 274, label: 'Misty Clinic' } },
]

const base: Level = {
  id: 'M10',
  size: 1000,
  spawn: { x: 440, z: 560, heading: 0.1 },
  basecamp: { x: 820, z: 800, radius: 12, antennaM: 6, heading: -Math.PI / 4 },
  field: null,
  nodes,
  relief: [
    terrace, lookout,
    { id: 'far-range', x: 420, z: 90, rx: 210, rz: 70, top: 0.2, height: 26 },
    { id: 'south-range', x: 300, z: 840, rx: 160, rz: 90, top: 0.2, height: 22 },
  ],
  water: [],
  structures: [
    { id: 'clinic', kind: 'clinic', x0: 443, x1: 468, z0: 226, z1: 266, height: 18, collider: true, rf: 'concrete' },
    { id: 'sea', kind: 'river', x0: 920, x1: 1000, z0: 0, z1: 1000, height: 0.5, collider: true, rf: null },
    ...basecamp(820, 800),
    ...sensors(nodes),
    ...grove('dawn-grove', 500, 532, 470, 502, [[506, 476], [517, 482], [527, 475], [508, 495], [522, 497]]),
  ],
  roads: [
    { id: 'valley', width: 8, points: [{ x: 440, z: 560 }, { x: 455, z: 460 }, { x: 456, z: 312 }] },
    { id: 'terrace-road', width: 8, points: [{ x: 455, z: 460 }, { x: 410, z: 506 }, ...windingRoad(terrace, 0.25 * Math.PI, 1.2 * Math.PI)] },
    { id: 'lookout-road', width: 8, points: [{ x: 455, z: 430 }, { x: 494, z: 424 }, ...windingRoad(lookout, 0.75 * Math.PI, 0.9 * Math.PI)] },
    { id: 'harbour', width: 8, points: [{ x: 440, z: 560 }, { x: 600, z: 600 }, { x: 720, z: 720 }, { x: 796, z: 780 }] },
    { id: 'coast', width: 8, points: [{ x: 600, z: 600 }, { x: 760, z: 480 }, { x: 806, z: 300 }, { x: 660, z: 190 }, { x: 484, z: 196 }, { x: 482, z: 286 }, { x: 456, z: 312 }] },
  ],
  paddies: [{ x0: 560, x1: 660, z0: 450, z1: 540 }, { x0: 300, x1: 410, z0: 580, z1: 690 }, { x0: 560, x1: 680, z0: 680, z1: 800 }],
}

const village = scatter(roadside(roadside(base, 'pole', ['harbour', 'coast'], 48), 'lamp', ['valley', 'terrace-road', 'lookout-road'], 40), { area: { x0: 380, x1: 860, z0: 170, z1: 640 }, houses: 44, trees: 110, seed: 10 })

export const m10: Mission = {
  id: 'M10',
  title: 'First Light',
  level: scatter(village, { area: { x0: 0, x1: 920, z0: 0, z1: 1000 }, houses: 34, trees: 280, seed: 101 }),
  seed: 1010,
  uavOptions: ['multirotor', 'fixedwing'],
  deadlineMs: 360_000,
  nodeDeadlineMs: { 3: 110_000 },
  minSampledMs: {},
  outages: [],
  needsLocal: false,
  needsLoiter: false,
  badge: { kind: 'ALL_WIRELESS' },
  conditions: PRESETS.Sunrise,
}
