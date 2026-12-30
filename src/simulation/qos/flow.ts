/** Statistik kedatangan paket unik. Nilai tanpa cukup sampel adalah null, bukan nol. */
export class FlowStats {
  private firstMs: number | null = null
  private lastMs: number | null = null
  private bytes = 0
  iatMs: number | null = null
  /** Selisih absolut dua IAT berturut-turut */
  iatVariationMs: number | null = null

  add(bytes: number, nowMs: number): void {
    if (this.lastMs !== null) {
      const iat = nowMs - this.lastMs
      this.iatVariationMs = this.iatMs === null ? null : Math.abs(iat - this.iatMs)
      this.iatMs = iat
    }
    this.firstMs ??= nowMs
    this.lastMs = nowMs
    this.bytes += bytes
  }

  /** 8 × byte payload unik ÷ durasi pengamatan antara kedatangan pertama dan terakhir. */
  get throughputBps(): number | null {
    if (this.firstMs === null || this.lastMs === null || this.lastMs <= this.firstMs) return null
    return (8 * this.bytes * 1000) / (this.lastMs - this.firstMs)
  }
}
