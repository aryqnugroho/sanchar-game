import type { NodeId } from '../core/types'

export interface TrackPoint { tick: number, ugv: [number, number], uav: [number, number, number], active: 'ugv' | 'uav' }

/** null berarti tidak ada pengukuran. Grafik harus berhenti pada celah ini. */
export interface SeriesPoint { timeMs: number, wifi: Partial<Record<NodeId, number | null>>, sik: number | null }

export interface CoverageCell { x: number, z: number, usable: number, rssiDbm: number | null, timeMs: number, altitudeM: number }

export const CELL_M = 5

/** Catatan ringkas selama run. Hanya membaca hasil simulasi. */
export class RunLog {
  readonly track: TrackPoint[] = []
  readonly series: SeriesPoint[] = []
  readonly coverage = { ugv: new Map<string, CoverageCell>(), uav: new Map<string, CoverageCell>() }

  cover(vehicle: 'ugv' | 'uav', x: number, z: number, cell: Omit<CoverageCell, 'x' | 'z'>): void {
    const cx = Math.floor(x / CELL_M)
    const cz = Math.floor(z / CELL_M)
    this.coverage[vehicle].set(`${cx},${cz}`, { x: (cx + 0.5) * CELL_M, z: (cz + 0.5) * CELL_M, ...cell })
  }
}
