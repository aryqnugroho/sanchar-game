import type { Level, Mission } from '../src/world/level'
import { basecamp, grove, hill, scatter, sensors } from './build'

const nodes: Level['nodes'] = [
  { id: 1, x: 1296, z: 566, antennaM: 1, area: { x: 1318, z: 574, label: 'School' } },
  { id: 2, x: 1452, z: 500, antennaM: 1, area: { x: 1468, z: 478, label: 'Ridge Foot' } },
  { id: 3, x: 1512, z: 706, antennaM: 1, area: { x: 1532, z: 712, label: 'Clinic' } },
]

const base: Level = {
  id: 'M04',
  size: 2000,
  spawn: { x: 1385, z: 650, heading: -0.983 },
  basecamp: { x: 330, z: 1660, radius: 12, antennaM: 6, heading: Math.PI / 4 },
  field: { x: 1410, z: 590, radius: 12 },
  nodes,
  water: [],
  structures: [
    hill('ridge-1', 760, 1230, 320, 150, 38),
    hill('ridge-2', 1000, 1020, 260, 180, 40),
    hill('ridge-3', 560, 1010, 200, 130, 30),
    hill('ridge-4', 1210, 860, 180, 110, 26),
    hill('ridge-foot', 1476, 462, 90, 40, 22),
    { id: 'school', kind: 'school', x0: 1310, x1: 1333, z0: 552, z1: 597, height: 12, collider: true, rf: 'concrete' },
    { id: 'clinic', kind: 'clinic', x0: 1524, x1: 1549, z0: 692, z1: 732, height: 18, collider: true, rf: 'concrete' },
    ...basecamp(330, 1660),
    ...sensors(nodes),
    ...grove('grove-1', 1440, 1470, 610, 640, [[1445, 615], [1456, 622], [1466, 613], [1450, 634], [1463, 635]]),
  ],
  roads: [
    { id: 'loop', width: 8, points: [{ x: 1385, z: 650 }, { x: 1340, z: 620 }, { x: 1292, z: 602 }, { x: 1286, z: 548 }, { x: 1340, z: 520 }, { x: 1440, z: 510 }, { x: 1500, z: 560 }, { x: 1503, z: 690 }, { x: 1450, z: 690 }, { x: 1385, z: 650 }] },
    { id: 'valley', width: 10, points: [{ x: 1385, z: 650 }, { x: 1330, z: 760 }, { x: 1330, z: 960 }, { x: 1180, z: 1180 }, { x: 900, z: 1420 }, { x: 560, z: 1560 }, { x: 352, z: 1668 }] },
    { id: 'coast', width: 10, points: [{ x: 1500, z: 560 }, { x: 1640, z: 540 }, { x: 1760, z: 640 }, { x: 1900, z: 700 }] },
  ],
  paddies: [
    { x0: 1360, x1: 1440, z0: 720, z1: 800 }, { x0: 1560, x1: 1680, z0: 590, z1: 680 }, { x0: 1180, x1: 1262, z0: 470, z1: 560 },
    { x0: 400, x1: 540, z0: 1640, z1: 1760 }, { x0: 900, x1: 1080, z0: 1460, z1: 1600 }, { x0: 700, x1: 860, z0: 700, z1: 860 },
  ],
}

const village = scatter(base, { area: { x0: 1220, x1: 1640, z0: 420, z1: 840 }, houses: 44, trees: 110, seed: 4 })

export const m04: Mission = {
  id: 'M04',
  title: 'Beyond the Horizon',
  level: scatter(village, { area: { x0: 0, x1: 2000, z0: 0, z1: 2000 }, houses: 50, trees: 520, seed: 41 }),
  seed: 404,
  uavOptions: ['fixedwing'],
  deadlineMs: 420_000,
  nodeDeadlineMs: {},
  minSampledMs: {},
  outages: [],
  needsLocal: false,
  needsLoiter: true,
  badge: { kind: 'ALL_WIRELESS' },
}
