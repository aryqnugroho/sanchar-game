import type { Level, Mission } from '../src/world/level'
import { basecamp, block, grove, rubble, roadside, scatter, sensors } from './build'
import { PRESETS } from './weather-synthetic-v1'

const nodes: Level['nodes'] = [
  { id: 1, x: 266, z: 188, antennaM: 1, area: { x: 276, z: 194, label: 'Dark School' } },
  { id: 2, x: 362, z: 116, antennaM: 1, area: { x: 350, z: 108, label: 'Lantern Lane' } },
  { id: 3, x: 442, z: 408, antennaM: 1, area: { x: 450, z: 398, label: 'Night Clinic' } },
]

const base: Level = {
  id: 'M07',
  size: 500,
  spawn: { x: 80, z: 402, heading: 0 },
  basecamp: { x: 46, z: 440, radius: 12, antennaM: 6, heading: 0 },
  field: null,
  nodes,
  relief: [{ id: 'blackout-knoll', x: 440, z: 60, rx: 50, rz: 44, top: 0.1, height: 14 }],
  water: [],
  structures: [
    { id: 'school', kind: 'school', x0: 278, x1: 301, z0: 170, z1: 215, height: 12, collider: true, rf: 'concrete' },
    { id: 'clinic', kind: 'clinic', x0: 454, x1: 479, z0: 388, z1: 428, height: 18, collider: true, rf: 'concrete' },
    block('hall', 214, 236, 24, 20, 9),
    block('depot', 350, 210, 26, 18, 9),
    rubble('fallen-house', 134, 214, 14, 12),
    ...basecamp(46, 440),
    ...sensors(nodes),
    ...grove('dark-grove', 196, 226, 130, 160, [[205, 146], [213, 141], [222, 134], [204, 156], [217, 155]]),
  ],
  roads: [
    { id: 'main', width: 8, points: [{ x: 80, z: 402 }, { x: 82, z: 300 }, { x: 180, z: 280 }, { x: 300, z: 300 }, { x: 420, z: 280 }] },
    { id: 'north', width: 8, points: [{ x: 180, z: 280 }, { x: 170, z: 150 }, { x: 250, z: 104 }, { x: 370, z: 130 }, { x: 420, z: 280 }] },
    { id: 'south', width: 8, points: [{ x: 300, z: 300 }, { x: 310, z: 400 }, { x: 430, z: 420 }, { x: 420, z: 280 }] },
    { id: 'school-lane', width: 8, points: [{ x: 250, z: 104 }, { x: 254, z: 200 }, { x: 240, z: 290 }] },
  ],
  paddies: [{ x0: 14, x1: 62, z0: 120, z1: 280 }, { x0: 130, x1: 280, z0: 330, z1: 440 }],
}

export const m07: Mission = {
  id: 'M07',
  title: 'Blackout',
  level: scatter(roadside(roadside(base, 'pole', ['main', 'south'], 48), 'lamp', ['main', 'north', 'south', 'school-lane'], 34), { area: { x0: 0, x1: 500, z0: 0, z1: 500 }, houses: 70, trees: 120, seed: 7 }),
  seed: 707,
  uavOptions: ['multirotor'],
  deadlineMs: 300_000,
  nodeDeadlineMs: {},
  minSampledMs: {},
  outages: [{ fromMs: 100_000, toMs: 140_000 }],
  needsLocal: false,
  needsLoiter: false,
  badge: { kind: 'FRESH', nodeId: 1, withinMs: 60_000 },
  conditions: PRESETS.Night,
}
