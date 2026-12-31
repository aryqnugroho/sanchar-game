/** Bagian dari resolusi grafis yang dipilih pemain. Di bawah 0,72 tepi objek mulai tampak kabur. */
const SCALES = [1, 0.85, 0.72] as const
const WINDOW = 60
/** Bingkai 60 Hz berjarak 16,7 ms, dan yang terlewat satu berjarak 33 ms. */
const SLOW_MS = 21
const SLOW_SHARE = 0.1
/** Jeda sepanjang ini berasal dari pemuatan atau tab lain, bukan beban piksel. */
const STALL_MS = 100
const PATIENCE = 10
const MAX_PATIENCE = 160

/**
 * Menurunkan resolusi dunia 3D saat bingkai sering terlewat, lalu memulihkannya saat perangkat sanggup lagi.
 * HUD adalah HTML, sehingga teks tetap tajam. Hanya tampilan: simulasi tidak membacanya.
 */
export class AutoResolution {
  private level = 0
  private frames = 0
  private slow = 0
  private calmWindows = 0
  private patience = PATIENCE
  private sinceRaise = Infinity
  private shareAtFull = 0
  /** Resolusi terendah pun tidak menolong, misalnya layar 30 Hz. Gambar tajam lebih berguna. */
  private hopeless = false

  get scale(): number { return SCALES[this.level]! }

  reset(): void {
    this.level = this.frames = this.slow = this.calmWindows = this.shareAtFull = 0
    this.patience = PATIENCE
    this.sinceRaise = Infinity
    this.hopeless = false
  }

  /** Mencatat jarak satu bingkai. true berarti scale berubah. */
  push(dtMs: number): boolean {
    if (this.hopeless || dtMs <= 0 || dtMs >= STALL_MS) return false
    this.frames++
    if (dtMs > SLOW_MS) this.slow++
    if (this.frames < WINDOW) return false
    const share = this.slow / this.frames
    this.frames = this.slow = 0
    this.sinceRaise++
    if (share >= SLOW_SHARE) return this.lower(share)
    this.calmWindows = share * WINDOW <= 1 ? this.calmWindows + 1 : 0
    if (this.level === 0 || this.calmWindows < this.patience) return false
    this.level--
    this.calmWindows = this.sinceRaise = 0
    return true
  }

  private lower(share: number): boolean {
    this.calmWindows = 0
    if (this.level === 0) this.shareAtFull = share
    if (this.level === SCALES.length - 1) {
      if (share < this.shareAtFull * 0.8) return false
      this.hopeless = true
      this.level = 0
      return true
    }
    // Pemulihan yang langsung gagal menunggu dua kali lebih lama, agar ketajaman tidak naik turun.
    if (this.sinceRaise <= PATIENCE) this.patience = Math.min(MAX_PATIENCE, this.patience * 2)
    this.level++
    return true
  }
}
