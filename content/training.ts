import type { Level, Mission } from '../src/world/level'
import { block, grove, hill, house, scatter } from './build'
import { m05 } from './m05'

// Pertahankan geografi pesisir M05, tetapi tanam ulang dekorasi setelah jalan latihan dibuat.
// Dengan demikian pepohonan dan rumah acak tidak memotong jalur maupun koridor landasan.
const coast = m05.level
const district: Level = {
  ...coast,
  id: 'Training',
  roads: [
    ...coast.roads,
    { id: 'clinic-loop', width: 8, points: [{ x: 640, z: 270 }, { x: 676, z: 254 }, { x: 718, z: 266 }, { x: 718, z: 335 }, { x: 692, z: 350 }, { x: 644, z: 345 }, { x: 645, z: 330 }] },
    { id: 'school-loop', width: 8, points: [{ x: 718, z: 335 }, { x: 796, z: 350 }, { x: 799, z: 440 }, { x: 742, z: 452 }] },
    { id: 'foothills', width: 8, points: [{ x: 572, z: 271 }, { x: 440, z: 280 }, { x: 342, z: 423 }, { x: 362, z: 574 }, { x: 440, z: 690 }] },
    { id: 'south-bay', width: 8, points: [{ x: 836, z: 760 }, { x: 718, z: 830 }, { x: 520, z: 890 }, { x: 330, z: 890 }, { x: 294, z: 736 }] },
  ],
  structures: [
    ...coast.structures.filter(s => !s.id.startsWith('tree-') && !s.id.startsWith('house-')),
    // Vegetasi di antara titik awal dan N3. Jalan di sebelah barat membuka jalur pandang.
    ...grove('clinic-grove', 655, 672, 320, 336, [[657, 323], [662, 329], [668, 322], [658, 334], [670, 334]]),
    hill('west-ridge', 237, 346, 125, 96, 34),
    ...grove('west-grove', 296, 324, 410, 446, [[301, 420], [308, 413], [315, 431], [319, 421], [307, 440], [320, 441]]),
    block('bay-tower', 716, 791, 22, 20, 28),
    block('bay-depot', 677, 811, 32, 14, 13),
    house('bay-east', 770, 827), house('bay-west', 752, 841), house('bay-south', 735, 853),
  ],
}

const village = scatter(district, { area: { x0: 520, x1: 860, z0: 200, z1: 500 }, houses: 40, trees: 90, seed: 5 })

export const training: Mission = {
  id: 'Training',
  title: 'First Signal',
  freeRoam: true,
  level: scatter(village, { area: { x0: 0, x1: 880, z0: 0, z1: 1000 }, houses: 34, trees: 260, seed: 51 }),
  seed: 505,
  uavOptions: ['multirotor', 'fixedwing'],
  deadlineMs: Infinity,
  nodeDeadlineMs: {},
  minSampledMs: {},
  outages: [],
  needsLocal: false,
  needsLoiter: false,
  badge: null,
}
