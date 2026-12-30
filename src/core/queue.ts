interface Scheduled<T> { dueMs: number, serial: number, item: T }

/** Antrean event terurut menurut dueMs, lalu nomor serial. */
export class EventQueue<T> {
  private items: Scheduled<T>[] = []
  private serial = 0

  push(dueMs: number, item: T): void {
    const entry = { dueMs, serial: this.serial++, item }
    let i = this.items.length
    while (i > 0 && this.items[i - 1]!.dueMs > dueMs) i--
    this.items.splice(i, 0, entry)
  }

  /** Mengeksekusi semua event dengan dueMs ≤ nowMs, termasuk yang ditambahkan selama proses. */
  drain(nowMs: number, handle: (item: T, dueMs: number) => void): void {
    while (this.items.length > 0 && this.items[0]!.dueMs <= nowMs) {
      const { item, dueMs } = this.items.shift()!
      handle(item, dueMs)
    }
  }
}
