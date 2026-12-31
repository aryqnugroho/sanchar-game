import type { Snapshot } from '../core/run'
import type { Mission } from '../world/level'
import type { PanelKind } from './panel'
import { FIXEDWING, MULTIROTOR } from '../vehicles/uav'

const tasks = {
  map: 'Buka Map dan lihat jejak cakupan.',
  telemetry: 'Buka Link Telemetry dan periksa metrik.',
  sample: 'Ambil satu laporan sensor dengan UGV.',
  fly: 'Terbangkan UAV sejauh 60 m dari pad.',
  altitude: 'Ubah ketinggian jelajah minimal 10 m.',
  relay: 'Terima laporan UGV di UAV lewat SiK.',
  deliver: 'Kirim laporan ke posko.',
}

/** Klasifikasi penghalang radio dalam bahasa Inggris untuk status teknis singkat. */
export function obstructionLabel(mission: Mission, ids: string[]): 'Trees' | 'Hill' | 'Building' | null {
  if (!ids.length) return null
  if (mission.level.relief?.some(m => ids.includes(m.id))) return 'Hill'
  const obstacles = mission.level.structures.filter(o => ids.includes(o.id))
  if (obstacles.some(o => o.rf === 'vegetation')) return 'Trees'
  if (obstacles.some(o => o.kind === 'hill')) return 'Hill'
  return 'Building'
}

/** Hanya sebut bahan yang benar-benar dilintasi jalur radio pada sampel ini. */
export function obstruction(mission: Mission, ids: string[]): string | null {
  const kind = obstructionLabel(mission, ids)
  if (!kind) return null
  return kind === 'Trees' ? 'Rumpun pohon' : kind === 'Hill' ? 'Bukit' : 'Bangunan'
}

/** Kemajuan hanya untuk sesi ini. Setiap langkah boleh dikerjakan lebih dulu. */
export class TrainingLog {
  readonly done = new Set<keyof typeof tasks>()
  get progress(): string { return `${this.done.size}/${Object.keys(tasks).length}` }
  private seen = new Set<string>()
  private note?: { vehicle: Snapshot['active'], text: string, until: number }
  private deliveredAt: number | null = null
  private completedAt: number | null = null

  checklist(): string {
    return Object.entries(tasks).map(([id, title]) =>
      `<li>${this.done.has(id as keyof typeof tasks) ? '✓' : '○'} ${title}</li>`).join('')
  }

  update(s: Snapshot, mission: Mission): void {
    const { uav, nodes, timeMs } = s
    const pad = mission.level.basecamp
    if (nodes.some(n => n.report)) this.done.add('sample')
    if (nodes.some(n => n.uavSeq !== null)) this.done.add('relay')
    if (nodes.some(n => n.done)) {
      this.done.add('deliver')
      this.deliveredAt ??= timeMs
    }
    if (s.active === 'uav' && (uav.phase === 'FLY' || uav.phase === 'LOITER')) {
      if (Math.hypot(uav.x - pad.x, uav.z - pad.z) >= 60) this.done.add('fly')
      const start = uav.type === 'fixedwing' ? FIXEDWING.minAlt : MULTIROTOR.takeoffAlt
      if (Math.abs(uav.y - start) >= 10) this.done.add('altitude')
    }
    if (this.done.size === Object.keys(tasks).length) this.completedAt ??= timeMs
    if (this.note?.vehicle !== s.active) this.note = undefined
    if ((this.note && timeMs < this.note.until) || !this.done.has('telemetry') || !this.done.has('map')) return

    const tell = (key: string, text: string) => {
      if (this.seen.has(key)) return
      this.seen.add(key)
      this.note = { vehicle: s.active, text, until: timeMs + 6500 }
    }
    const air = s.active === 'uav'
    if (air && uav.phase !== 'FLY' && uav.phase !== 'LOITER') return
    const nearest = nodes.reduce((a, b) => a.distanceM < b.distanceM ? a : b)
    const link = air ? s.sik : nearest
    const band = air ? 'SiK' : 'Wi-Fi'
    const ids = link.obstacleIds
    if (!air && !this.done.has('sample') && Math.hypot(s.ugv.x - mission.level.spawn.x, s.ugv.z - mission.level.spawn.z) < 6) return
    const item = obstruction(mission, ids)
    if (!air && nearest.report && nearest.link === 'DISCONNECTED' && !item) {
      tell('range', 'Wi-Fi terputus. Makin jauh dari sensor, sinyal melemah. Cache tetap ada.')
    } else if (item && !this.seen.has(band + item)) {
      tell(band + item, `${item} meredam ${band}. ${air ? 'Coba naik lalu bandingkan RSSI.' : 'Cari sisi terbuka dan bandingkan RSSI.'}`)
    } else if (air && s.sik.state === 'DISCONNECTED') {
      tell('distance', 'SiK putus. Dekati UGV, bukan sensor. Jarak 3D ikut menentukan daya terima.')
    } else if (air && this.done.has('altitude')) {
      tell('height', 'Naik bisa membuka LOS di atas atap, tetapi juga menambah jarak 3D.')
    } else if (!air && nearest.rssiDbm !== null) {
      tell('signal', 'Wi-Fi terukur. RSSI −60 dBm lebih kuat dari −80 dBm. Lihat grafik saat bergerak.')
    }
  }

  hint(s: Snapshot, touch: boolean, panel: PanelKind | null): string | null {
    const { done } = this
    const { uav, timeMs } = s
    if (panel === 'map') return 'Hijau menandai cakupan beberapa sensor. Putih menunjukkan SiK. Tutup peta untuk lanjut.'
    if (panel === 'telemetry') return 'Pilih Link untuk melihat penghalang. Ketuk RSSI atau SNR untuk membaca artinya.'
    if (!done.has('map')) return touch ? 'Ketuk minimap untuk membuka Map.' : 'Tekan M untuk membuka Map dan mencari sensor.'
    if (!done.has('telemetry')) return touch ? 'Ketuk grafik untuk membuka Link Telemetry.' : 'Tekan T untuk membuka Link Telemetry.'
    if (this.deliveredAt !== null && timeMs - this.deliveredAt < 7000) return 'DELIVERED · Posko menerima laporan. Eksplorasi tetap berjalan.'
    if (this.completedAt !== null && timeMs - this.completedAt < 14000) return 'Semua langkah selesai. Jelajahi pesisir atau coba sensor lain.'
    if (this.note && timeMs < this.note.until && (s.active === 'ugv' || uav.airborne)) return this.note.text
    if (this.completedAt !== null) return null
    if (s.active === 'ugv') {
      if (!done.has('sample')) return touch ? 'Geser joystick UGV ke N3 dekat klinik.' : 'W maju, A/D belok. Bawa UGV ke N3 dekat klinik.'
      return touch ? 'Data tersimpan. Ketuk UAV untuk terbang.' : 'Data tersimpan di UGV. Tekan V untuk memilih UAV.'
    }
    if (s.context === 'TAKE_OFF') return touch ? 'Ketuk Take Off untuk terbang.' : 'Tekan F untuk lepas landas.'
    if (uav.phase === 'TAKEOFF') return 'UAV naik otomatis. Tunggu hingga Flying.'
    if (!done.has('fly')) return touch ? 'Geser joystick dan terbang 60 m dari pad.' : 'Gunakan WASD untuk terbang 60 m dari pad.'
    if (!done.has('altitude')) return touch ? 'Tahan panah naik. Tambah ketinggian 10 m.' : 'Tahan E untuk naik 10 m. Q untuk turun.'
    if (!done.has('sample')) return touch ? 'Pilih UGV dan dekati N3 untuk mengambil data.' : 'Tekan V dan dekati N3 dengan UGV.'
    if (!done.has('relay')) return uav.type === 'fixedwing' ? 'Dekati UGV. Aktifkan Loiter agar SiK sempat menerima laporan.' : 'Ikuti penanda UGV. Tunggu ON UAV saat SiK terhubung.'
    if (!done.has('deliver')) return 'Bawa UAV ke Basecamp. Server menerima data saat jalur terbuka.'
    return null
  }
}
