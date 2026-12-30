export interface Rng {
  /** Seragam dalam [0,1) */
  uniform(): number
  /** Normal baku */
  normal(): number
}

function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/** Satu aliran mulberry32 per nama, sehingga menambah link tidak menggeser undian link lain. */
export function createRng(seed: number, stream: string): Rng {
  let a = hash(`${seed}/${stream}`)
  const uniform = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    uniform,
    normal: () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform()),
  }
}
