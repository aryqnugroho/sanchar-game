const WINDOW = 32

export type SequenceResult = 'FIRST' | 'IN_ORDER' | 'OUT_OF_ORDER_NEW' | 'DUPLICATE' | 'OUT_OF_WINDOW'

/** Setara semantik SequenceTracker firmware UGV (bitmap 32 posisi, satu tracker per boot). */
export class SequenceTracker {
  private first = 0
  private bitmap = 0
  highest: number | null = null
  unique = 0
  duplicates = 0
  outOfWindow = 0

  observe(seq: number): SequenceResult {
    if (this.highest === null) {
      this.first = this.highest = seq
      this.bitmap = 1
      this.unique = 1
      return 'FIRST'
    }
    if (seq > this.highest) {
      const delta = seq - this.highest
      this.bitmap = delta >= WINDOW ? 1 : ((this.bitmap << delta) | 1) >>> 0
      this.highest = seq
      this.unique++
      return 'IN_ORDER'
    }
    const age = this.highest - seq
    if (age >= WINDOW) {
      this.outOfWindow++
      return 'OUT_OF_WINDOW'
    }
    const mask = (1 << age) >>> 0
    if ((this.bitmap & mask) !== 0) {
      this.duplicates++
      return 'DUPLICATE'
    }
    this.bitmap = (this.bitmap | mask) >>> 0
    this.first = Math.min(this.first, seq)
    this.unique++
    return 'OUT_OF_ORDER_NEW'
  }

  /** Jumlah sequence yang diharapkan dalam jendela pengamatan. */
  get expected(): number { return this.highest === null ? 0 : this.highest - this.first + 1 }

  /** PDR observasi, null bila belum ada paket. Tidak pernah diganti nol. */
  get pdrPct(): number | null { return this.highest === null ? null : (100 * this.unique) / this.expected }
}
