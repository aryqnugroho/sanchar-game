import type { Level, Mission } from '../src/world/level'
import { windingRoad, type Mound } from '../src/world/relief'
import { basecamp, block, grove, roadside, scatter, sensors } from './build'
import { PRESETS } from './weather-synthetic-v1'

/** Puncak berada di antara N1 dan N3, sehingga tanahnya memutus radio di kedua sisi. */
const summit: Mound = { id: 'golden-ridge', x: 265, z: 235, rx: 120, rz: 110, top: 0.22, height: 30 }

const nodes: Level['nodes'] = [
  { id: 1, x: 124, z: 126, antennaM: 1, area: { x: 134, z: 104, label: 'Orchard Hamlet' } },
  { id: 2, x: 268, z: 232, antennaM: 1, area: { x: 265, z: 235, label: 'Ridge Summit' } },
  { id: 3, x: 442, z: 296, antennaM: 1, area: { x: 452, z: 302, label: 'East Clinic' } },
]

const base: Level = {
  id: 'M06',
  size: 500,
  spawn: { x: 86, z: 404, heading: 0.6 },
  basecamp: { x: 50, z: 440, radius: 12, antennaM: 6, heading: 0 },
  field: null,
  nodes,
  relief: [
    summit,
    { id: 'north-knoll', x: 270, z: 40, rx: 52, rz: 32, top: 0.1, height: 9 },
    { id: 'east-knoll', x: 452, z: 420, rx: 40, rz: 62, top: 0.1, height: 13 },
  ],
  water: [],
  structures: [
    { id: 'clinic', kind: 'clinic', x0: 454, x1: 479, z0: 280, z1: 320, height: 18, collider: true, rf: 'concrete' },
    block('hamlet-store', 92, 88, 18, 16, 8),
    ...basecamp(50, 440),
    ...sensors(nodes),
    ...grove('orchard', 60, 92, 150, 182, [[65, 155], [76, 160], [87, 154], [66, 172], [80, 177]]),
  ],
  roads: [
    { id: 'valley', width: 8, points: [{ x: 86, z: 404 }, { x: 130, z: 372 }, { x: 180, z: 334 }] },
    { id: 'summit-road', width: 8, points: [{ x: 180, z: 334 }, ...windingRoad(summit, 0.75 * Math.PI, 1.2 * Math.PI)] },
    { id: 'west', width: 8, points: [{ x: 130, z: 372 }, { x: 106, z: 290 }, { x: 98, z: 200 }, { x: 110, z: 120 }, { x: 180, z: 88 }, { x: 270, z: 90 }, { x: 370, z: 98 }] },
    { id: 'east', width: 8, points: [{ x: 370, z: 98 }, { x: 424, z: 190 }, { x: 432, z: 296 }, { x: 392, z: 352 }, { x: 270, z: 370 }, { x: 180, z: 334 }] },
  ],
  paddies: [{ x0: 16, x1: 78, z0: 210, z1: 340 }, { x0: 190, x1: 330, z0: 396, z1: 476 }],
}

export const m06: Mission = {
  id: 'M06',
  title: 'Golden Ridge',
  level: scatter(roadside(roadside(base, 'pole', ['west'], 48), 'lamp', ['valley', 'summit-road', 'east'], 34), { area: { x0: 0, x1: 500, z0: 0, z1: 500 }, houses: 34, trees: 170, seed: 6 }),
  seed: 606,
  uavOptions: ['multirotor'],
  deadlineMs: 300_000,
  nodeDeadlineMs: {},
  minSampledMs: {},
  outages: [],
  needsLocal: false,
  needsLoiter: false,
  badge: { kind: 'EARLY', nodeId: 2, byMs: 90_000 },
  conditions: PRESETS.Sunset,
}
