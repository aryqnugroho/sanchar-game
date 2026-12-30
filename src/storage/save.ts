import type { Rank } from '../missions/rules'
import type { Mission } from '../world/level'

export const SAVE_SCHEMA = 1
export type Graphics = 'Low' | 'Medium' | 'High'
export const GRAPHICS: readonly Graphics[] = ['Low', 'Medium', 'High']

export interface Settings {
  master: number
  music: number
  sfx: number
  ambience: number
  mute: boolean
  reducedMotion: boolean
  graphics: Graphics
  tutorial: boolean
}

export interface Best { total: number, rank: Rank, elapsedMs: number, badge: boolean }

export interface SaveData {
  schema: typeof SAVE_SCHEMA
  settings: Settings
  completed: string[]
  /** Kunci mencakup misi, profil RF, dan versi rumus skor, sehingga hasil yang tidak sebanding tidak bercampur. */
  best: Record<string, Best>
}

export const defaults = (reducedMotion = false, graphics: Graphics = 'High'): SaveData => ({
  schema: SAVE_SCHEMA,
  settings: { master: 0.8, music: 0.45, sfx: 0.75, ambience: 0.55, mute: false, reducedMotion, graphics, tutorial: true },
  completed: [],
  best: {},
})

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Memvalidasi isi simpanan. null berarti skema tidak dikenali dan tidak boleh ditimpa. */
export function parseSave(raw: unknown, base: SaveData): SaveData | null {
  if (raw === undefined || raw === null) return base
  if (!record(raw) || raw.schema !== SAVE_SCHEMA) return null
  const s = record(raw.settings) ? raw.settings : {}
  const level = (v: unknown, fallback: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : fallback)
  const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
  const d = base.settings
  return {
    schema: SAVE_SCHEMA,
    settings: {
      master: level(s.master, d.master), music: level(s.music, d.music), sfx: level(s.sfx, d.sfx), ambience: level(s.ambience, d.ambience),
      mute: flag(s.mute, d.mute), reducedMotion: flag(s.reducedMotion, d.reducedMotion), tutorial: flag(s.tutorial, d.tutorial),
      graphics: GRAPHICS.find((g) => g === s.graphics) ?? d.graphics,
    },
    completed: Array.isArray(raw.completed) ? raw.completed.filter((id): id is string => typeof id === 'string') : [],
    best: record(raw.best)
      ? Object.fromEntries(Object.entries(raw.best).filter((e): e is [string, Best] => record(e[1]) && typeof e[1].total === 'number' && typeof e[1].rank === 'string' && typeof e[1].elapsedMs === 'number'))
      : {},
  }
}

/** Mengembalikan true bila hasil ini menjadi skor terbaik baru. */
export function applyResult(data: SaveData, missionId: string, key: string, result: Best): boolean {
  if (!data.completed.includes(missionId)) data.completed.push(missionId)
  const old = data.best[key]
  const better = !old || result.total > old.total || (result.total === old.total && result.elapsedMs < old.elapsedMs)
  data.best[key] = { ...(better ? result : old), badge: result.badge || (old?.badge ?? false) }
  return better
}

/** Misi pertama selalu terbuka. Berikutnya terbuka setelah misi sebelumnya berhasil. */
export const isUnlocked = (missions: readonly Mission[], data: SaveData, id: string): boolean => {
  const i = missions.findIndex((m) => m.id === id)
  return i === 0 || (i > 0 && data.completed.includes(missions[i - 1]!.id))
}

export type SaveState = 'PERSISTENT' | 'BLOCKED' | 'UNKNOWN_SCHEMA'

const wrap = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

/** Simpanan lokal di IndexedDB. Bila ditolak browser, permainan berlanjut di memori. */
export class SaveStore {
  private constructor(readonly data: SaveData, public state: SaveState, private db: IDBDatabase | null) {}

  static async open(base: SaveData): Promise<SaveStore> {
    try {
      const request = indexedDB.open('sanchar', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('save')
      const db = await wrap(request)
      const raw: unknown = await wrap(db.transaction('save').objectStore('save').get('main'))
      const data = parseSave(raw, base)
      return data ? new SaveStore(data, 'PERSISTENT', db) : new SaveStore(base, 'UNKNOWN_SCHEMA', null)
    } catch {
      return new SaveStore(base, 'BLOCKED', null)
    }
  }

  async write(): Promise<void> {
    if (!this.db) return
    try {
      await wrap(this.db.transaction('save', 'readwrite').objectStore('save').put(structuredClone(this.data), 'main'))
    } catch {
      this.state = 'BLOCKED'
      this.db = null
    }
  }

  /** Menghapus progres dan skor. Pengaturan suara dan tampilan dipertahankan. */
  resetProgress(): Promise<void> {
    this.data.completed = []
    this.data.best = {}
    return this.write()
  }
}
