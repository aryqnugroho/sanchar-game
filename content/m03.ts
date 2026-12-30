import type { Level, Mission } from '../src/world/level'
import { basecamp, grove, hill, scatter, sensors } from './build'

const nodes: Level['nodes'] = [
  { id: 1, x: 150, z: 348, antennaM: 1, area: { x: 172, z: 352, label: 'School' } },
  { id: 2, x: 150, z: 112, antennaM: 1, area: { x: 138, z: 96, label: 'River Bend Slope' } },
  { id: 3, x: 262, z: 205, antennaM: 1, area: { x: 266, z: 205, label: 'East Bank' } },
]

const base: Level = {
  id: 'M03',
  size: 500,
  spawn: { x: 75, z: 425, heading: 0.138 },
  basecamp: { x: 52, z: 446, radius: 12, antennaM: 6, heading: 0 },
  field: { x: 96, z: 250, radius: 11 },
  nodes,
  water: [],
  structures: [
    // Sungai menahan kendaraan darat tetapi tidak meredam radio. Jembatan di z = 300 terputus.
    { id: 'river', kind: 'river', x0: 236, x1: 256, z0: 0, z1: 500, height: 0.5, collider: true, rf: null },
    { id: 'school', kind: 'school', x0: 162, x1: 185, z0: 330, z1: 375, height: 12, collider: true, rf: 'concrete' },
    { id: 'clinic', kind: 'clinic', x0: 300, x1: 325, z0: 180, z1: 220, height: 18, collider: true, rf: 'concrete' },
    hill('slope', 128, 86, 60, 30, 18),
    hill('ridge-east', 400, 330, 120, 70, 24),
    ...basecamp(52, 446),
    ...sensors(nodes),
    ...grove('grove-1', 176, 200, 210, 236, [[180, 214], [189, 220], [197, 213], [184, 231], [195, 232]]),
    ...grove('grove-2', 60, 84, 150, 176, [[64, 154], [73, 160], [81, 153], [68, 171], [79, 172]]),
    ...grove('grove-3', 276, 296, 240, 262, [[279, 244], [288, 250], [293, 243], [282, 258]]),
  ],
  roads: [
    { id: 'main', width: 8, points: [{ x: 75, z: 425 }, { x: 84, z: 360 }, { x: 110, z: 312 }, { x: 160, z: 300 }, { x: 234, z: 300 }] },
    { id: 'school-lane', width: 8, points: [{ x: 84, z: 360 }, { x: 118, z: 340 }, { x: 141, z: 346 }, { x: 142, z: 303 }] },
    { id: 'inland', width: 8, points: [{ x: 110, z: 312 }, { x: 118, z: 230 }, { x: 122, z: 150 }, { x: 160, z: 121 }] },
    { id: 'bank', width: 8, points: [{ x: 224, z: 300 }, { x: 226, z: 205 }, { x: 214, z: 130 }, { x: 160, z: 121 }] },
    { id: 'east', width: 8, points: [{ x: 258, z: 300 }, { x: 330, z: 292 }, { x: 345, z: 160 }, { x: 440, z: 120 }] },
  ],
  paddies: [{ x0: 10, x1: 56, z0: 200, z1: 360 }, { x0: 150, x1: 214, z0: 240, z1: 288 }, { x0: 360, x1: 480, z0: 180, z1: 270 }, { x0: 280, x1: 400, z0: 400, z1: 480 }, { x0: 20, x1: 90, z0: 20, z1: 70 }],
}

export const m03: Mission = {
  id: 'M03',
  title: 'Across the Divide',
  level: scatter(base, { area: { x0: 0, x1: 500, z0: 0, z1: 500 }, houses: 46, trees: 150, seed: 3 }),
  seed: 303,
  uavOptions: ['multirotor'],
  deadlineMs: 300_000,
  nodeDeadlineMs: {},
  minSampledMs: {},
  outages: [{ fromMs: 0, toMs: 300_000 }],
  needsLocal: true,
  needsLoiter: false,
  badge: null,
}
