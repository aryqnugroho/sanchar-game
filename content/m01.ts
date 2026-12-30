import type { Level, Mission } from '../src/world/level'
import { basecamp, grove, hill, scatter, sensors } from './build'

const nodes: Level['nodes'] = [
  { id: 1, x: 62, z: 130, antennaM: 1, area: { x: 78, z: 122, label: 'School' } },
  { id: 2, x: 177, z: 90, antennaM: 1, area: { x: 172, z: 74, label: 'Slope' } },
  { id: 3, x: 203, z: 145, antennaM: 1, area: { x: 184, z: 137, label: 'Clinic' } },
]

/**
 * M01 First Contact, peta blok GDD §3. Satuan meter, (0,0) di barat laut, X timur, Z selatan.
 * GDD menempatkan N2 di (140,75), tetapi jangkauan usable profil sintetis sekitar 40 m sehingga tidak ada overlap.
 * Sesuai uji desain GDD §3, lereng dan N2 digeser ke (177,90) agar N2 dan N3 usable bersama di utara klinik.
 */
const base: Level = {
  id: 'M01',
  size: 250,
  spawn: { x: 45, z: 202, heading: 0.347 },
  basecamp: { x: 35, z: 215, radius: 12, antennaM: 6, heading: 0 },
  field: { x: 123, z: 112, radius: 12 },
  nodes,
  water: [{ x0: 134, x1: 158, z0: 172, z1: 192, speedFactor: 0.55 }],
  structures: [
    { id: 'school', kind: 'school', x0: 78, x1: 101, z0: 99, z1: 144, height: 12, collider: true, rf: 'concrete' },
    { id: 'clinic', kind: 'clinic', x0: 159, x1: 184, z0: 117, z1: 157, height: 18, collider: true, rf: 'concrete' },
    { id: 'rubble', kind: 'rubble', x0: 110, x1: 132, z0: 155, z1: 173, height: 2, collider: true, rf: null },
    hill('slope', 172, 67, 50, 26, 15),
    ...basecamp(35, 215),
    ...sensors(nodes),
    ...grove('grove-1', 8, 26, 92, 112, [[11, 95], [18, 98], [23, 94], [13, 104], [21, 108]]),
    ...grove('grove-2', 110, 134, 36, 58, [[113, 39], [120, 44], [128, 40], [116, 53], [130, 54]]),
    ...grove('grove-3', 216, 240, 92, 116, [[219, 95], [226, 100], [236, 96], [222, 111], [234, 112]]),
    ...grove('grove-4', 196, 226, 222, 242, [[200, 226], [209, 232], [220, 226], [204, 239], [217, 238]]),
    ...grove('grove-5', 78, 95, 159, 173, [[81, 162], [88, 165], [92, 161], [84, 170]]),
    ...grove('grove-6', 146, 152, 122, 140, [[149, 125], [149, 137]]),
  ],
  roads: [
    { id: 'west', width: 8, points: [{ x: 45, z: 202 }, { x: 62, z: 155 }, { x: 54, z: 130 }, { x: 62, z: 85 }, { x: 108, z: 88 }, { x: 150, z: 101 }, { x: 194, z: 101 }] },
    { id: 'east', width: 8, points: [{ x: 45, z: 202 }, { x: 140, z: 200 }, { x: 200, z: 182 }, { x: 194, z: 150 }, { x: 194, z: 101 }] },
    { id: 'middle', width: 8, points: [{ x: 121, z: 200 }, { x: 121, z: 150 }, { x: 123, z: 112 }] },
    { id: 'bypass-west', width: 8, points: [{ x: 121, z: 188 }, { x: 101, z: 172 }, { x: 105, z: 151 }, { x: 121, z: 146 }] },
    { id: 'bypass-east', width: 8, points: [{ x: 121, z: 188 }, { x: 142, z: 180 }, { x: 142, z: 152 }, { x: 121, z: 144 }] },
    { id: 'field-north', width: 8, points: [{ x: 123, z: 112 }, { x: 112, z: 98 }, { x: 108, z: 88 }] },
    { id: 'field-east', width: 8, points: [{ x: 123, z: 112 }, { x: 150, z: 101 }] },
  ],
  paddies: [
    { x0: 6, x1: 44, z0: 14, z1: 78 },
    { x0: 196, x1: 244, z0: 10, z1: 74 },
    { x0: 62, x1: 104, z0: 12, z1: 46 },
    { x0: 214, x1: 244, z0: 172, z1: 214 },
    { x0: 6, x1: 24, z0: 136, z1: 190 },
  ],
}

export const m01: Mission = {
  id: 'M01',
  title: 'First Contact',
  level: scatter(base, { area: { x0: 0, x1: 250, z0: 0, z1: 250 }, houses: 26, trees: 70, seed: 1 }),
  seed: 101,
  uavOptions: ['multirotor'],
  deadlineMs: 300_000,
  nodeDeadlineMs: {},
  minSampledMs: {},
  outages: [],
  needsLocal: false,
  needsLoiter: false,
  badge: { kind: 'OVERLAP' },
}
