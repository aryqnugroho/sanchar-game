export const TICK_HZ = 60
export const TICK_MS = 1000 / TICK_HZ
export const TICK_S = 1 / TICK_HZ

/** Dihitung dari tick integer agar galat pembulatan tidak terakumulasi. */
export const tickToMs = (tick: number): number => (tick * 1000) / TICK_HZ

/** Jeda antar-frame yang lebih panjang dari ini menjeda permainan, bukan dikejar diam-diam. */
export const STALL_MS = 1000

/** Mengubah waktu frame riil menjadi jumlah tick tetap. FPS tidak memengaruhi urutan tick. */
export class FixedStepper {
  private pendingMs = 0

  advance(frameMs: number): number | 'stall' {
    if (frameMs > STALL_MS) {
      this.reset()
      return 'stall'
    }
    this.pendingMs += Math.max(0, frameMs)
    const ticks = Math.floor(this.pendingMs / TICK_MS + 1e-9)
    this.pendingMs = Math.max(0, this.pendingMs - ticks * TICK_MS)
    return ticks
  }

  /** Fraksi tick yang belum dijalankan, hanya untuk interpolasi visual. */
  get alpha(): number { return Math.min(1, this.pendingMs / TICK_MS) }

  reset(): void { this.pendingMs = 0 }
}
