import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import lock from '../../package-lock.json'
import { version } from '../../package.json'

const read = (name: string): string => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8')

describe('Nomor versi (AGENTS, Versi dan catatan perubahan)', () => {
  it('package-lock.json dan rilis teratas CHANGELOG.md sama dengan package.json', () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/)
    expect([lock.version, lock.packages[''].version]).toEqual([version, version])
    expect(read('CHANGELOG.md').match(/^## (\d+\.\d+\.\d+) · /m)?.[1]).toBe(version)
  })

  it('judul dokumen menyebut versi yang sama', () => {
    for (const name of ['AGENTS.md', 'DESIGN.md', 'ARCHITECTURE.md']) expect(read(name).split('\n').slice(0, 4).join('\n'), name).toContain(version)
  })
})
