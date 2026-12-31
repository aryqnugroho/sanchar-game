import { describe, expect, it } from 'vitest'
import { AutoResolution } from '../../src/rendering/resolution'

/** Satu detik bingkai: slow bingkai pertama terlewat, sisanya tepat 60 Hz. */
const second = (r: AutoResolution, slow: number): void => { for (let i = 0; i < 60; i++) r.push(i < slow ? 33.3 : 16.7) }
const seconds = (r: AutoResolution, n: number, slow: number): void => { for (let i = 0; i < n; i++) second(r, slow) }

describe('Resolusi otomatis', () => {
  it('tetap penuh saat lancar, saat satu dua bingkai tersendat, dan saat pemuatan menahan halaman', () => {
    const r = new AutoResolution()
    seconds(r, 30, 2)
    for (let i = 0; i < 200; i++) r.push(i % 2 ? 100 : 0)
    expect(r.scale).toBe(1)
  })

  it('turun bertahap saat bingkai sering terlewat, lalu pulih setelah lancar', () => {
    const r = new AutoResolution()
    second(r, 20)
    expect(r.scale).toBe(0.85)
    second(r, 12)
    expect(r.scale).toBe(0.72)
    seconds(r, 9, 0)
    expect(r.scale).toBe(0.72)
    second(r, 0)
    expect(r.scale).toBe(0.85)
    seconds(r, 10, 0)
    expect(r.scale).toBe(1)
  })

  it('menunggu lebih lama bila pemulihan langsung gagal', () => {
    const r = new AutoResolution()
    second(r, 20)
    seconds(r, 10, 0)
    expect(r.scale).toBe(1)
    second(r, 20)
    expect(r.scale).toBe(0.85)
    seconds(r, 19, 0)
    expect(r.scale).toBe(0.85)
    second(r, 0)
    expect(r.scale).toBe(1)
  })

  it('kembali tajam bila resolusi terbukti bukan penyebabnya, misalnya layar 30 Hz', () => {
    const r = new AutoResolution()
    seconds(r, 3, 60)
    expect(r.scale).toBe(1)
    seconds(r, 20, 60)
    expect(r.scale).toBe(1)
    r.reset()
    second(r, 60)
    expect(r.scale).toBe(0.85)
  })
})
