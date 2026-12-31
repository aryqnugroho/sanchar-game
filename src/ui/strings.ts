import type { NodeId, UavType } from '../core/types'
import type { FailReason } from '../missions/rules'
import type { BadgeRule } from '../world/level'

/** label: kontrol, status, dan istilah teknis dalam bahasa Inggris. */
export const label = {
  tagline: 'Every Signal Matters.',
  source: 'SIMULATED · SYNTHETIC',
  unavailable: 'N/A',
  start: 'Start',
  continue: 'Continue',
  replay: 'Replay',
  missionSelect: 'Mission Select',
  settings: 'Settings',
  about: 'About',
  back: 'Back',
  deploy: 'Deploy UGV',
  briefing: 'Briefing',
  required: 'Required Objectives',
  bonus: 'Bonus',
  timeLimit: 'Time Limit',
  conditions: 'Conditions',
  area: 'Area',
  uav: 'UAV',
  ugv: 'UGV',
  rfProfile: 'RF Profile',
  controls: 'Controls',
  available: 'Available',
  locked: 'Locked',
  complete: 'Complete',
  best: 'Best',
  pause: 'Pause',
  paused: 'PAUSED',
  resume: 'Resume',
  retry: 'Retry',
  exit: 'Exit Mission',
  cancel: 'Cancel',
  map: 'Tactical Map',
  telemetry: 'Telemetry',
  overlay: 'Overlay',
  brake: 'Brake',
  boost: 'Boost',
  climb: 'Climb',
  descend: 'Descend',
  loiter: 'Loiter',
  joystick: 'Joystick',
  switchVehicle: 'Switch Vehicle',
  energy: 'Energy',
  speed: 'Speed',
  altitude: 'Altitude',
  simTime: 'Simulation Time',
  objectives: 'Objectives',
  links: 'Links',
  basecamp: 'Basecamp',
  localHandover: 'Local Handover',
  loiterReceipt: 'Receive While Loitering',
  due: 'Deadline',
  goalDone: 'Objective complete',
  skipTutorial: 'Skip Tutorial',
  replayTutorial: 'Replay Tutorial',
  missionComplete: 'Mission Complete',
  missionFailed: 'Mission Failed',
  delivered: 'Delivered',
  score: 'Score',
  route: 'Route',
  plan: 'Suggested Route',
  previewRoute: 'Preview Route',
  zoomIn: 'Zoom In',
  zoomOut: 'Zoom Out',
  recenter: 'Show Whole Route',
  close: 'Close',
  exportJson: 'Export JSON',
  exportCsv: 'Export CSV',
  next: 'Next Mission',
  newBest: 'New Best',
  bonusEarned: 'Bonus Earned',
  master: 'Master Volume',
  music: 'Music',
  sfx: 'SFX',
  ambience: 'Ambience',
  mute: 'Mute',
  reducedMotion: 'Reduced Motion',
  graphics: 'Graphics',
  tutorial: 'Tutorial',
  reset: 'Reset Progress',
  unsupported: 'WebGL 2 Required',
} as const

export const NODE_NAME: Record<NodeId, string> = { 1: 'SHM', 2: 'STABILITY', 3: 'VICTIM' }
export const UAV_NAME: Record<UavType, string> = { multirotor: 'Multirotor', fixedwing: 'Fixed-wing' }
export const HOP_NAME = { wifi: 'Wi-Fi', sik: 'SiK', base: 'Basecamp' } as const
export const HOP_BAND = { wifi: '2.4 GHz', sik: '433 MHz', base: 'Link' } as const
export const SCORE_NAME = { C: 'Completeness', F: 'Freshness', Q: 'Link Quality', E: 'Efficiency', S: 'Safety' } as const

/** desc: penjelasan, tujuan, dan pesan dalam bahasa Indonesia. */
export const desc = {
  lead: 'Jangkau tiga sensor di desa pascagempa dan kirim laporannya ke posko.',
  allDone: 'Semua misi selesai. Mainkan ulang untuk memperbaiki skor atau menuntaskan bonus.',
  source: 'Nilai berasal dari model simulasi dan belum dikalibrasi dengan pengukuran lapangan.',
  select: 'Setiap sektor terbuka setelah sektor sebelumnya berhasil.',
  goalNodes: 'Kirimkan laporan dari ketiga sensor ke posko.',
  goalLocal: 'Serahkan sedikitnya satu laporan dengan mendarat di posko.',
  goalLoiter: 'Terima sedikitnya satu laporan di UAV selama loiter.',
  controlsLoiter: 'Tombol Loiter membuat UAV sayap tetap mengitari satu area.',
  controlsTouch: 'Geser joystick ke arah tujuan. Tombol di kanan untuk Boost, rem, ketinggian, dan aksi UAV. Peta dan telemetri bisa dibuka sambil mengemudi.',
  planTouch: 'Geser peta untuk melihat sekitar. Cubit untuk memperbesar. Ketuk titik rute untuk mendekat.',
  planMouse: 'Seret peta untuk melihat sekitar. Gulir untuk memperbesar. Klik titik rute untuk mendekat.',
  saveBlocked: 'Browser menolak penyimpanan. Progres hanya bertahan sampai halaman ditutup.',
  saveUnknown: 'Simpanan di perangkat ini berasal dari versi lain dan tidak diubah. Progres sesi ini hanya bertahan sampai halaman ditutup.',
  pauseManual: 'Waktu dan sinyal berhenti selama jeda.',
  pauseHidden: 'Permainan dijeda karena jendela tidak aktif.',
  pauseStall: 'Perangkat sempat berhenti merespons, jadi permainan dijeda agar tidak ada waktu yang terlewat.',
  pauseContext: 'Tampilan grafis terputus. Tunggu sebentar, lalu lanjutkan.',
  exitConfirm: 'Keluar sekarang akan menghapus perjalanan misi ini. Skor yang sudah tersimpan tidak berubah.',
  resetConfirm: 'Semua skor dan sektor yang terbuka di perangkat ini akan dihapus.',
  resetDone: 'Progres sudah dihapus.',
  mapNote: 'Area yang belum dilalui dibiarkan tanpa data cakupan.',
  noData: 'Belum ada pengukuran pada hubungan ini.',
  chartGap: 'Garis terputus saat tidak ada pengukuran.',
  baseMetric: 'Jalur ini mengikuti aturan skenario. RSSI dan SNR tidak tersedia.',
  ackNote: 'Posko sudah mencatat laporan terakhir meskipun konfirmasinya belum tiba di UAV.',
  failedNote: 'Skor berikut hanya untuk evaluasi dan tidak diberi peringkat.',
  about: 'SANCHAR adalah permainan simulasi tentang jaringan komunikasi darurat dengan sensor, UGV, dan UAV. Wilayah, data sensor, dan nilai radio di sini fiktif. Permainan ini tidak terhubung dengan perangkat sungguhan. Progres dan data misi tetap di browser Anda. Situs hanya mencatat statistik kunjungan anonim.',
  aboutNew: 'Kendali sentuh lebih besar dan lembut, HUD ponsel lebih ringkas dengan pemilih kendaraan di sisi kanan, dan perpindahan ke Training kini mulus.',
  aboutAudio: 'Musik dan efek suara dibuat langsung oleh program permainan.',
  aboutLibraries: 'Dibangun dengan Three.js dan Rapier. Huruf Inter dan JetBrains Mono memakai lisensi SIL OFL 1.1.',
  unsupported: 'Browser ini tidak mendukung WebGL 2. Gunakan Chrome, Edge, atau Safari versi terbaru dan aktifkan akselerasi perangkat keras.',
} as const

export const missionText: Record<string, { intro: string, notes: string[] }> = {
  M01: { intro: 'Jaringan desa terputus setelah gempa. Kumpulkan laporan dari tiga sensor dan kirimkan ke posko.', notes: ['Jalan tengah tertutup puing. Gunakan sisi barat atau timur.'] },
  M02: { intro: 'Permukiman padat menyisakan gang sempit di antara dinding beton. Cari celah tempat sinyal masih lewat.', notes: ['Inspeksi kedua di reruntuhan pasar dimulai pada detik 60. Laporan SHM sebelum waktu itu tidak dihitung.'] },
  M03: { intro: 'Jembatan putus dan jalur radio posko padam. Laporan dari seberang sungai masih bisa diterima dari tepi barat.', notes: ['Jalur wireless posko mati sepanjang misi. UAV harus mendarat untuk menyerahkan data.'] },
  M04: { intro: 'Posko berada jauh di balik perbukitan. UGV mengumpulkan data, sedangkan UAV sayap tetap menjembatani jarak.', notes: ['UAV sayap tetap tidak bisa berhenti di udara. Gunakan Loiter untuk mengitari satu area.'] },
  M05: { intro: 'Klinik pesisir menangkap pola suara berulang. Laporan itu harus tiba di posko dalam 90 detik.', notes: ['Laporan VICTIM harus tiba paling lambat detik 90.', 'Multirotor bisa melayang di tempat. Fixed-wing lebih cepat, tetapi terus bergerak.'] },
  M06: { intro: 'Sensor lereng berada di puncak bukit, sedangkan matahari segera terbenam. Ikuti jalan berkelok ke atas sebelum gelap.', notes: ['Tanjakan memperlambat UGV dan menguras energi. Boost membantu mendaki.', 'Badan bukit memutus radio di antara kedua sisinya.'] },
  M07: { intro: 'Listrik desa padam sejak gempa. Ikuti lentera dan lampu suar untuk menemukan ketiga sensor.', notes: ['Genset posko diisi ulang pada detik 100 sampai 140. Selama itu jalur wireless posko mati.'] },
  M08: { intro: 'Hujan muson menggenangi jalan utama. Sensor lereng dan dua pengungsian harus dilaporkan sebelum arungan naik.', notes: ['Jalan selatan pendek tetapi tergenang dalam. Jalan bukit lebih jauh dan hanya melewati arungan dangkal.', 'Jalan licin. Hujan juga memperpendek jangkauan radio.'] },
  M09: { intro: 'Badai petir tertahan di antara dua punggung bukit. Kumpulkan laporan dan bawa pulang di tengah angin kencang.', notes: ['Petir menaikkan derau radio sesaat. Angin mendorong UAV menjauh dari jalurnya.', 'Jalur wireless posko padam 25 detik pada detik 60, 150, dan 240.'] },
  M10: { intro: 'Kabut masih menutup lembah saat suara tertangkap di klinik. Kirim laporannya, lalu daki dua bukit sambil menunggu matahari terbit.', notes: ['Laporan VICTIM harus tiba paling lambat detik 110.', 'Kedua sensor lain berada di puncak bukit yang berbeda.'] },
}

export function badgeText(rule: BadgeRule): string {
  switch (rule.kind) {
    case 'OVERLAP': return 'Temukan titik tempat dua sensor terhubung kuat bersamaan.'
    case 'FRESH': return `Laporan SHM terbaru tiba dalam ${rule.withinMs / 1000} detik sejak dibuat.`
    case 'ALL_WIRELESS': return 'Kirim semua laporan lewat radio tanpa penyerahan di posko.'
    case 'EARLY': return `Laporan ${NODE_NAME[rule.nodeId]} tiba dalam ${rule.byMs / 1000} detik.`
  }
}

export function failText(reason: FailReason, nodeId: NodeId | null): string {
  const node = nodeId ? `N${nodeId} ${NODE_NAME[nodeId]}` : ''
  switch (reason) {
    case 'DEADLINE': return node ? `Waktu habis sebelum posko menerima laporan ${node}.` : 'Waktu habis sebelum semua tujuan terpenuhi.'
    case 'NODE_DEADLINE': return `Laporan ${node} tidak tiba sebelum tenggatnya.`
    case 'UAV_ENERGY': return 'Energi UAV habis di udara, sehingga laporan tidak sampai ke posko.'
    case 'UGV_ENERGY': return node ? `Energi UGV habis sebelum laporan ${node} dipindahkan ke UAV.` : 'Energi UGV habis sebelum semua tujuan terpenuhi.'
    case 'UGV_SUBMERGED': return 'UGV tenggelam di perairan dalam. Ulangi misi dari titik awal dan jaga jarak dari tepi sungai atau laut.'
  }
}

export const reportText: Record<NodeId, string> = {
  1: 'Perubahan getaran bangunan terdeteksi.',
  2: 'Kelembapan lereng meningkat.',
  3: 'Pola suara berulang di sektor klinik.',
}

export const hint = {
  startKeyboard: 'Tekan W untuk melaju, A dan D untuk belok, Shift untuk Boost. Ikuti penanda menuju sensor terdekat.',
  startTouch: 'Ikuti panah dengan joystick. Tahan Boost untuk melesat.',
  wait: 'Sensor terhubung. Tunggu paket valid. Anda tetap bisa bergerak.',
  stale: 'Koneksi berubah. Laporan terakhir masih tersimpan di UGV.',
  blocked: 'Bangunan menghalangi jalur sinyal. Laporan terakhir masih tersimpan di UGV.',
  launchKeyboard: 'Laporan ada di UGV. Tekan V untuk beralih ke UAV, lalu F untuk lepas landas.',
  launchTouch: 'Laporan ada di UGV. Pilih UAV, lalu Take Off untuk menerimanya dari udara.',
  takeOffKeyboard: 'Tekan F untuk lepas landas dan menerima laporan lewat SiK.',
  takeOffTouch: 'Ketuk Take Off untuk menerima laporan lewat SiK.',
  sikBlocked: 'Penghalang menutup jalur ke UGV. Naikkan UAV atau geser ke sisi terbuka.',
  sikLost: 'Belum ada paket baru dari UGV. Dekati UGV dengan UAV.',
  carry: 'Laporan sudah ada di UAV. Dekati posko atau mendarat untuk menyerahkannya.',
  carryLocal: 'Link ke posko terputus. Bawa laporan dengan UAV dan mendarat di posko.',
  handover: 'Penyerahan data berlangsung. Tetap di pad selama dua detik.',
  first: 'Posko menerima laporan. Periksa sensor yang tersisa.',
  loiter: 'Aktifkan Loiter di dekat UGV untuk menerima laporan sambil mengitari area.',
  second: 'Inspeksi kedua belum dimulai. Tunggu laporan SHM setelah detik 60.',
  rubble: 'Jalan tertutup puing. Cari jalan memutar.',
  river: 'Sungai tidak bisa dilewati UGV. Terima sinyal dari tepi ini.',
  sinking: 'UGV tenggelam di perairan dalam! Kendaraan tidak dapat melintasi sungai atau laut.',
  sunkReset: 'UGV tenggelam dan dikembalikan ke titik awal. Jaga jarak dari perairan dalam.',
  boundary: 'Ini batas area misi. Putar arah untuk melanjutkan.',
  collision: 'Jalur terhalang. Mundur, lalu ambil arah lain.',
  recover: 'UGV tersangkut. Pilih Recover untuk mundur ke jalur aman.',
  uavBlocked: 'Ada penghalang di depan UAV. Tambah ketinggian.',
  uavReturn: 'Energi UAV mendekati batas untuk kembali. Arahkan ke posko.',
  uavLow: 'Energi UAV rendah. Segera kembali ke posko.',
  ugvLow: 'Energi UGV rendah. Pindahkan laporan ke UAV secepatnya.',
  steep: 'Lereng terlalu curam. Ikuti jalan berkelok untuk naik.',
  climbKeyboard: 'Tanjakan memperlambat UGV. Tahan Shift untuk mendaki lebih cepat.',
  climbTouch: 'Tanjakan memperlambat UGV. Tahan Boost untuk mendaki lebih cepat.',
  slippery: 'Jalan licin karena hujan. Rem lebih awal sebelum tikungan.',
  wind: 'Angin mendorong UAV. Panah pada panel misi menunjukkan arah tiupnya.',
  lightning: 'Petir menaikkan derau radio sesaat. Paket yang hilang akan dikirim ulang.',
  nodeDeadline: 'Tenggat laporan VICTIM hampir habis.',
  deadline: 'Waktu misi hampir habis.',
} as const
