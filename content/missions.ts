import type { Mission } from '../src/world/level'
import { m01 } from './m01'
import { m02 } from './m02'
import { m03 } from './m03'
import { m04 } from './m04'
import { m05 } from './m05'
import { m06 } from './m06'
import { m07 } from './m07'
import { m08 } from './m08'
import { m09 } from './m09'
import { m10 } from './m10'
import { sikSyntheticV1 } from './sik-synthetic-v1'
import { wifiSyntheticV1 } from './wifi-synthetic-v1'

/** Urutan juga menentukan pembukaan: misi berikutnya terbuka setelah misi sebelumnya berhasil. */
export const missions: readonly Mission[] = [m01, m02, m03, m04, m05, m06, m07, m08, m09, m10]

export const profiles = { wifi: wifiSyntheticV1, sik: sikSyntheticV1 }
