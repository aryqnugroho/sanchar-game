import { version } from '../../package.json'
import type { Run } from '../core/run'
import type { Hop, SimEvent } from '../core/types'
import { SCORE_VERSION } from '../missions/rules'
import { crc32 } from '../simulation/protocol/sik'

export const EXPORT_SCHEMA = 1
/** Hop 3 adalah aturan skenario, bukan model radio. */
export const BASE_PROFILE_ID = 'base-scenario-v1'

export const scoreKey = (run: Pick<Run, 'config'>): string =>
  [run.config.mission.id, run.config.profiles.wifi.id, run.config.profiles.sik.id, `score-v${SCORE_VERSION}`].join('/')

const profileId = (run: Run, hop: Hop | null): string | null =>
  hop === 'wifi' ? run.config.profiles.wifi.id : hop === 'sik' ? run.config.profiles.sik.id : hop === 'base' ? BASE_PROFILE_ID : null

/** Ringkasan yang sama dipakai layar hasil dan berkas ekspor. */
export function summarize(run: Run) {
  const s = run.snapshot()
  const plr = (pdr: number | null) => (pdr === null ? null : 100 - pdr)
  return {
    outcome: run.outcome,
    elapsedMs: s.timeMs,
    score: run.score(),
    scoreVersion: SCORE_VERSION,
    badge: run.badge(),
    collisions: run.collisions,
    recoveries: run.recoveries,
    energyPct: { ugv: s.ugv.energy, uav: s.uav.energy },
    wifi: s.nodes.map((n) => ({ nodeId: n.id, uniqueRx: n.uniqueRx, expected: n.expected, duplicates: n.duplicates, pdrPct: n.pdrPct, plrPct: plr(n.pdrPct) })),
    sik: { uniqueRx: s.sik.uniqueRx, expected: s.sik.expected, reportsRx: s.sik.reportsRx, heartbeatsRx: s.sik.heartbeatsRx, crcErrors: s.sik.crcErrors, pdrPct: s.sik.pdrPct, plrPct: plr(s.sik.pdrPct) },
    base: { ingested: run.ledger.length, wireless: run.ledger.filter((e) => e.path === 'WIRELESS').length, local: run.ledger.filter((e) => e.path === 'LOCAL').length, rssiDbm: null, snrDb: null },
  }
}

export function toJson(run: Run): string {
  const { config } = run
  const setup = { mission: config.mission, uav: config.uav, profiles: config.profiles, seed: run.seed }
  return JSON.stringify({
    manifest: {
      schemaVersion: EXPORT_SCHEMA,
      build: version,
      source: 'SIMULATED',
      runId: config.runId,
      missionId: config.mission.id,
      seed: run.seed,
      uav: config.uav,
      profiles: { wifi: `${config.profiles.wifi.id} (${config.profiles.wifi.kind})`, sik: `${config.profiles.sik.id} (${config.profiles.sik.kind})`, base: `${BASE_PROFILE_ID} (SCENARIO)` },
      configHash: `crc32:${crc32(JSON.stringify(setup)).toString(16).padStart(8, '0')}`,
      ...(config.mission.conditions && { conditions: { time: config.mission.conditions.time, rain: config.mission.conditions.rain, lightning: config.mission.conditions.lightning, wind: config.mission.conditions.wind, profile: `${config.mission.conditions.profile.id} (${config.mission.conditions.profile.kind})` } }),
      units: { position: 'm', motion: 's', event: 'ms', power: 'dBm', ratio: 'dB', energy: '%' },
      result: run.outcome,
    },
    summary: summarize(run),
    reports: run.ledger,
    track: run.log.track,
    inputs: run.recording,
    events: run.events,
  }, null, 1)
}

const COLUMNS = ['schemaVersion', 'source', 'runId', 'tick', 'timeMs', 'kind', 'hop', 'txId', 'rxId', 'reportKey', 'frameSeq', 'rssiDbm', 'snrDb', 'reason'] as const satisfies readonly (keyof SimEvent)[]

const cell = (v: string | number | null): string => {
  if (v === null) return ''
  const text = String(v)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** Satu baris per event. Nilai yang hilang dibiarkan kosong, tidak menjadi nol. */
export function toCsv(run: Run): string {
  const rows = run.events.map((e) => [...COLUMNS.map((c) => e[c]), run.config.mission.id, run.seed, profileId(run, e.hop)].map(cell).join(','))
  return [[...COLUMNS, 'missionId', 'seed', 'profileId'].join(','), ...rows].join('\n') + '\n'
}

export const fileName = (run: Run, type: 'json' | 'csv'): string => `sanchar-sim-${run.config.runId}.${type}`

export function download(run: Run, type: 'json' | 'csv'): void {
  const url = URL.createObjectURL(new Blob([type === 'json' ? toJson(run) : toCsv(run)], { type: type === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName(run, type)
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
