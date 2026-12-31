/** Pekerjaan panjang yang bisa dihentikan sejenak di setiap yield. */
export type Steps<T> = Generator<undefined, T>

/** Menjalankan semua langkah sekaligus. */
export function drain<T>(steps: Steps<T>): T {
  for (;;) {
    const { done, value } = steps.next()
    if (done) return value
  }
}

/** Menjalankan langkah selama budgetMs. Benar bila sudah selesai. */
export function advance(steps: Steps<unknown>, budgetMs: number): boolean {
  const until = performance.now() + budgetMs
  do if (steps.next().done) return true
  while (performance.now() < until)
  return false
}
