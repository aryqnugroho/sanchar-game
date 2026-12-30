import { beforeAll, describe, expect, it } from 'vitest'
import { m01 } from '../../content/m01'
import { missions, profiles } from '../../content/missions'
import { Run } from '../../src/core/run'
import { applyResult, defaults, isUnlocked, parseSave } from '../../src/storage/save'
import { fileName, scoreKey, summarize, toCsv, toJson } from '../../src/telemetry/export'
import { initPhysics } from '../../src/world/physics'
import { stepSeconds } from './driver'
import { solve } from './solve'

beforeAll(initPhysics)

describe('T11: simpanan', () => {
  it('skema yang tidak dikenali ditolak tanpa ditimpa, isi rusak kembali ke bawaan', () => {
    const base = defaults()
    expect(parseSave({ schema: 2, completed: ['M01'] }, base)).toBeNull()
    expect(parseSave('rusak', base)).toBeNull()
    expect(parseSave(undefined, base)).toBe(base)
    const parsed = parseSave({ schema: 1, settings: { master: 7, music: 0.1, mute: 'ya', graphics: 'Ultra' }, completed: ['M01', 3], best: { x: { total: 'a' } } }, base)!
    expect(parsed.settings).toMatchObject({ master: 0.8, music: 0.1, mute: false, graphics: 'High' })
    expect(parsed.completed).toEqual(['M01'])
    expect(parsed.best).toEqual({})
  })

  it('skor terbaik hanya naik, lencana tidak hilang, dan sektor berikutnya terbuka', () => {
    const d = defaults()
    expect(isUnlocked(missions, d, 'M01')).toBe(true)
    expect(isUnlocked(missions, d, 'M02')).toBe(false)
    expect(applyResult(d, 'M01', 'k', { total: 80, rank: 'B', elapsedMs: 100, badge: true })).toBe(true)
    expect(applyResult(d, 'M01', 'k', { total: 70, rank: 'C', elapsedMs: 50, badge: false })).toBe(false)
    expect(d.best.k).toMatchObject({ total: 80, badge: true })
    expect(applyResult(d, 'M01', 'k', { total: 90, rank: 'A', elapsedMs: 100, badge: false })).toBe(true)
    expect(d.best.k).toMatchObject({ total: 90, badge: true })
    expect(d.completed).toEqual(['M01'])
    expect(isUnlocked(missions, d, 'M02')).toBe(true)
    expect(isUnlocked(missions, d, 'M03')).toBe(false)
  })
})

describe('T12: ekspor', () => {
  it('jumlah laporan dan paket per hop sama dengan event dan ringkasan layar', () => {
    const run = solve(m01, 'multirotor', 'abc-1')
    const json = JSON.parse(toJson(run))
    const s = run.snapshot()
    expect(json.manifest).toMatchObject({ schemaVersion: 1, source: 'SIMULATED', runId: 'abc-1', missionId: 'M01', seed: 101, uav: 'multirotor', result: { status: 'COMPLETE' } })
    expect(json.manifest.configHash).toMatch(/^crc32:[0-9a-f]{8}$/)
    expect(json.reports).toHaveLength(run.ledger.length)
    expect(json.reports).toHaveLength(json.events.filter((e: { kind: string }) => e.kind === 'SERVER_INGEST').length)
    for (const n of s.nodes) {
      const rx = json.events.filter((e: { kind: string, hop: string, txId: string }) => e.kind === 'RX' && e.hop === 'wifi' && e.txId === `N${n.id}`)
      const row = json.summary.wifi.find((w: { nodeId: number }) => w.nodeId === n.id)
      expect(row).toMatchObject({ uniqueRx: rx.length, expected: n.expected, pdrPct: n.pdrPct })
      expect(row.pdrPct + row.plrPct).toBeCloseTo(100, 9)
    }
    expect(json.summary.base).toMatchObject({ rssiDbm: null, snrDb: null })
    // Lintasan 2 Hz dan jejak input yang cukup untuk memutar ulang
    expect(json.track).toHaveLength(Math.ceil(run.tick / 30))
    expect(json.inputs).toHaveLength(run.recording.length)
  })

  it('CSV: satu baris per event, nilai hilang kosong dan bukan nol, desimal bertitik', () => {
    const run = new Run({ mission: m01, uav: 'multirotor', profiles, runId: 'csv-1' })
    stepSeconds(run, 5)
    const lines = toCsv(run).trimEnd().split('\n')
    expect(lines).toHaveLength(run.events.length + 1)
    expect(lines[0]).toBe('schemaVersion,source,runId,tick,timeMs,kind,hop,txId,rxId,reportKey,frameSeq,rssiDbm,snrDb,reason,missionId,seed,profileId')
    expect(lines[1]).toBe('1,SIMULATED,csv-1,0,0,RUN_START,,,,,,,,,M01,101,')
    expect(summarize(run).wifi[0]).toMatchObject({ pdrPct: null, plrPct: null, uniqueRx: 0 })
    expect(fileName(run, 'csv')).toBe('sanchar-sim-csv-1.csv')
    expect(scoreKey(run)).toBe('M01/wifi-synthetic-v1/sik-synthetic-v1/score-v2')
  })
})
