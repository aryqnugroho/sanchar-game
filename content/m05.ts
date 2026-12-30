import type { Level, Mission } from '../src/world/level'
import { basecamp, grove, hill, scatter, sensors } from './build'

const nodes: Level['nodes'] = [
  { id: 1, x: 752, z: 402, antennaM: 1, area: { x: 774, z: 404, label: 'School' } },
  { id: 2, x: 566, z: 262, antennaM: 1, area: { x: 560, z: 240, label: 'Coastal Slope' } },
  { id: 3, x: 668, z: 306, antennaM: 1, area: { x: 690, z: 304, label: 'Clinic' } },
]

const base: Level = {
  id: 'M05',
  size: 1000,
  spawn: { x: 640, z: 372, heading: 0.119 },
  basecamp: { x: 270, z: 740, radius: 12, antennaM: 6, heading: Math.PI / 4 },
  field: { x: 700, z: 350, radius: 11 },
  nodes,
  water: [{ x0: 610, x1: 632, z0: 300, z1: 322, speedFactor: 0.55 }],
  structures: [
    hill('headland', 470, 520, 170, 90, 28),
    hill('slope', 556, 236, 70, 30, 18),
    { id: 'school', kind: 'school', x0: 764, x1: 787, z0: 382, z1: 427, height: 12, collider: true, rf: 'concrete' },
    { id: 'clinic', kind: 'clinic', x0: 680, x1: 705, z0: 284, z1: 324, height: 18, collider: true, rf: 'concrete' },
    { id: 'sea', kind: 'river', x0: 880, x1: 1000, z0: 0, z1: 1000, height: 0.5, collider: true, rf: null },
    ...basecamp(270, 740),
    ...sensors(nodes),
    ...grove('grove-1', 712, 738, 366, 384, [[716, 370], [726, 376], [735, 369], [720, 381]]),
  ],
  roads: [
    { id: 'spine', width: 8, points: [{ x: 640, z: 372 }, { x: 645, z: 330 }, { x: 658, z: 300 }, { x: 640, z: 270 }, { x: 572, z: 271 }] },
    { id: 'coast', width: 8, points: [{ x: 640, z: 372 }, { x: 690, z: 392 }, { x: 743, z: 396 }, { x: 742, z: 452 }, { x: 830, z: 520 }, { x: 836, z: 760 }] },
    { id: 'inland', width: 8, points: [{ x: 640, z: 372 }, { x: 590, z: 470 }, { x: 590, z: 610 }, { x: 440, z: 690 }, { x: 294, z: 736 }] },
  ],
  paddies: [{ x0: 470, x1: 560, z0: 320, z1: 420 }, { x0: 660, x1: 760, z0: 520, z1: 640 }, { x0: 120, x1: 230, z0: 520, z1: 640 }, { x0: 360, x1: 470, z0: 760, z1: 850 }],
}

const village = scatter(base, { area: { x0: 520, x1: 860, z0: 200, z1: 500 }, houses: 40, trees: 90, seed: 5 })

export const m05: Mission = {
  id: 'M05',
  title: 'Critical Window',
  level: scatter(village, { area: { x0: 0, x1: 880, z0: 0, z1: 1000 }, houses: 34, trees: 260, seed: 51 }),
  seed: 505,
  uavOptions: ['multirotor', 'fixedwing'],
  deadlineMs: 360_000,
  nodeDeadlineMs: { 3: 90_000 },
  minSampledMs: {},
  outages: [],
  needsLocal: false,
  needsLoiter: false,
  badge: { kind: 'EARLY', nodeId: 3, byMs: 45_000 },
}
