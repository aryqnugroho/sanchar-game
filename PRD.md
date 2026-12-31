# SANCHAR — Product Requirements Document

**Every Signal Matters.**  
Versi 1.3 · 31 Desember 2026 · Spesifikasi pengembangan · Pendamping [GDD.md](GDD.md)

## 1. Tujuan produk

Pemain memulihkan aliran informasi dari tiga sensor di desa pascagempa. Ia mengemudikan UGV, memilih posisi penerimaan UAV, lalu memastikan posko benar-benar menerima informasi. Keputusan utama ialah kapan mendekat, kapan berpindah kendaraan, dan kapan mengirim data yang belum lengkap.

Produk ditujukan bagi pengunjung demonstrasi proyek akhir yang baru mengenal telekomunikasi serta mahasiswa yang ingin menyelidiki perilaku jaringan. Pemain awam dapat menang tanpa membaca dBm. Pengguna teknis dapat menelusuri perjalanan satu laporan hingga server.

**Keputusan tetap.** Nama dan tagline di atas, web PC dan mobile, permainan tunggal, lingkungan 3D bergaya low-poly dengan tampilan 2.5D, beberapa misi semi-open world, UGV, multirotor, fixed-wing, pengiriman hibrida, serta kalibrasi berbasis data SANCHAR untuk rilis penuh.

**Keputusan kerja v1.1.** Gunakan bahasa Inggris untuk menu, tombol, navigasi, status, judul misi dan istilah teknis. Gunakan bahasa Indonesia untuk penjelasan, cerita, petunjuk dan alasan kegagalan. Dukung orientasi potret dan lanskap (keputusan pengguna 30 Desember 2026, menggantikan lanskap saja), proyek mandiri bernama sanchar-game, serta satu UAV per misi. Angka keseimbangan, geometri level, target kinerja, dan profil sintetis adalah nilai awal yang dapat diubah lewat konfigurasi. PRD mengatur cakupan dan penerimaan. GDD mengatur perilaku, angka, dan pengalaman bermain. Jika terjadi konflik, pertahankan keputusan tetap dan dokumentasikan selisih sebelum mengubah perilaku.

## 2. Batas rilis

| Tahap | Hasil yang dapat dimainkan | Gerbang kelulusan |
|---|---|---|
| P0 — prototipe | Peta blok, UGV, satu node, paket, cache, putus dan pulih | Uji T02–T04 untuk satu node dan uji waktu T09 |
| P1 — MVP | M01 lengkap, tiga node, multirotor, kedua jalur pengiriman, HUD, audio, penilaian, ekspor, simpan lokal | T01–T12, T16–T18 dan pengujian perangkat |
| P2 — rilis penuh | M02–M05, fixed-wing, pemilihan UAV pada misi yang mendukung, kalibrasi dua hop | T13–T15 serta regresi P1 |
| 1.3 — medan dan cuaca | M06–M10, bukit yang dapat didaki, waktu, hujan, petir, dan pemilih suasana di Training | T15, T19, serta M01–M05 identik |
| P3 — kandidat lanjutan | Dua UAV bersamaan, gempa susulan dinamis, pemutaran ulang visual, integrasi dashboard | Evaluasi terpisah setelah P2 |

Di luar cakupan awal terdapat multiplayer, pertempuran, monetisasi, dunia prosedural, dinamika terbang enam derajat kebebasan, kendali perangkat fisik, dan prediksi operasional kebencanaan. Ekspor simulasi tidak otomatis masuk ke basis data penelitian.

## 3. Kebutuhan fungsional

| ID | Kebutuhan dan hasil yang terlihat | Uji |
|---|---|---|
| F01 | Dari menu, pemain memilih misi terbuka, melihat tujuan wajib, bonus, batas waktu dan UAV yang diizinkan. Mulai ulang memakai seed yang sama. | T01, T11 |
| F02 | Pemain memilih rute tanpa urutan node wajib. Bangunan memiliki volume tabrakan dan penghalang radio yang dapat dikonfigurasi terpisah. | T02, T03 |
| F03 | UGV menerima SHM, STABILITY, VICTIM secara independen. UI membedakan asosiasi, kualitas, umur dan versi data. | T04 |
| F04 | Beralih kendaraan tanpa memuat ulang. Radio, energi dan gerak otonom kendaraan pasif tetap berjalan. | T05, T13 |
| F05 | Teruskan laporan parsial melalui SiK. Bedakan penerimaan UAV, status balasan UAV, dan konfirmasi server. | T06 |
| F06 | Kirim otomatis saat jalur posko tersedia. Simpan yang belum dikonfirmasi dan lakukan penyerahan lokal di posko bila jalur terganggu. | T07 |
| F07 | HUD minimal, peta taktis, lapisan cakupan hasil eksplorasi, topologi, dan panel teknis dapat diakses dengan sentuhan dan keyboard. | T08 |
| F08 | Hasil misi menunjukkan laporan per node, penyebab kegagalan, skor, rute, dan statistik per hop. Ekspor JSON dan CSV tersedia. | T10, T12 |
| F09 | Simpan pengaturan, misi terbuka dan skor terbaik per profil di perangkat. Sediakan mulai ulang dan hapus progres dengan konfirmasi. | T11 |
| F10 | Profil RF dapat diganti tanpa mengubah UI maupun kontrol. Cantumkan sumber dan versi pada briefing, telemetri, laporan dan ekspor. | T09, T14 |
| F11 | Fixed-wing memiliki kecepatan minimum saat terbang, radius belok, loiter dan pemulihan otomatis. | T13 |
| F12 | Seluruh misi dapat diselesaikan tanpa membuka statistik lanjutan. Setiap sektor menguji keputusan berbeda. | T15 |

## 4. Batas ilmiah dan referensi

Gunakan [SANCHAR](https://github.com/aryqnugroho/SANCHAR) sebagai referensi baca saja. Dasar dokumen ini adalah peninjauan sebelumnya pada revisi 022a0f32fb51c661f4b4d9293456b32d717c4621. Saat implementasi, catat revisi yang digunakan dan periksa perubahan sebelum menyatakan kesetaraan.

- [Firmware UGV](https://github.com/aryqnugroho/SANCHAR/blob/022a0f32fb51c661f4b4d9293456b32d717c4621/firmware/ugv/esp32s3_ugv/src/main.cpp) menjadi acuan parameter Wi-Fi, cache dan pacing. Gunakan 700 ms dari kode untuk jeda minimum SiK.
- [Zona dan data](https://github.com/aryqnugroho/SANCHAR/blob/main/docs/README_Update_Stage1.md) serta [format SiK](https://github.com/aryqnugroho/SANCHAR/blob/main/docs/README_Update_Stage2_SiK_UAV.md) membantu interpretasi historis.
- [Daemon Raspberry Pi](https://github.com/aryqnugroho/SANCHAR/blob/main/firmware/uav/raspi5_uav/sanchar_uav_daemon.py) menjadi acuan balasan status. Default kode yang ditinjau adalah 3 detik. Profil ESP32 RX-only tidak mengirim ACK.
- [QoS](https://github.com/aryqnugroho/SANCHAR/blob/main/dashboard/backend/app/qos.py) dan [identitas produk](https://github.com/aryqnugroho/SANCHAR/blob/main/PRODUCT.md) menjadi acuan jendela pengamatan, satuan dan penyajian nilai yang tidak tersedia.

Hubungan UAV–server atau Hop 3, pengiriman ulang dalam game, dan penyerahan di posko merupakan aturan skenario. Implementasi radio Hop 3 belum terverifikasi. Jangan menetapkan LoRa, Wi-Fi, frekuensi, atau kinerja empiris untuk hop ini tanpa bukti. Tampilkan SIMULATED pada seluruh sesi termasuk sesi terkalibrasi.

### Gerbang kalibrasi P2

1. Impor salinan log berizin secara luring. Petakan sesi, boot, waktu, pengirim, penerima, sequence, jarak, ketinggian, RSSI, noise, status dan kondisi LOS bila tersedia. Catat nilai hilang, duplikat, reset, serta satuan. Verifikasi konversi ATI7 sebelum memakai dBm. Pisahkan periode tanpa pengiriman dari kehilangan paket.
2. Pisahkan data latih dan uji berdasarkan sesi atau rute sebelum fitting. Pisahkan Wi-Fi per node dari SiK. Hindari kebocoran sampel berdekatan. Jika hanya tersedia RSSI paket berhasil, catat bias seleksi. Jangan menyimpulkan peluang putus tanpa denominator yang sah.
3. Estimasikan rugi lintasan dan residu per lingkungan yang didukung. Fit peluang penerimaan terhadap SNR atau RSSI dengan hitungan pengiriman yang sesuai. Estimasikan durasi putus hanya jika tersedia urutan waktu yang cukup.
4. Bandingkan dengan baseline sintetis pada sesi uji yang sama. Laporkan MAE RSSI dalam dB, galat PDR dalam poin persentase per rentang jarak, jumlah sampel, dan durasi putus bila tersedia. Gunakan bobot jumlah paket di setiap rentang untuk agregat PDR.
5. Promosikan profil hanya jika MAE RSSI dan galat agregat PDR tidak memburuk terhadap baseline dan setidaknya satu membaik pada data uji independen. Ini gerbang awal produk, bukan validasi ilmiah universal. Catat pengecualian menurut lingkungan. Tanpa bukti memadai, pertahankan label SYNTHETIC dan tandai T14 belum lulus.
6. Simpan koefisien, versi, hash sumber, rentang valid, metode, pembagian sesi dan laporan evaluasi. Di luar domain, tampilkan OUT OF CALIBRATION RANGE. Jangan sertakan log privat atau koordinat asli dalam paket web.

## 5. Arsitektur implementasi

Gunakan TypeScript strict, Vite, Three.js, Rapier untuk tabrakan, HTML/CSS untuk HUD, Web Audio untuk efek, IndexedDB untuk progres, Vitest dan Playwright untuk pengujian. Blender mengekspor GLB. Python, NumPy dan SciPy hanya untuk kalibrasi luring. Kunci dependensi dalam lockfile. Sertakan aset lokal dan catatan lisensi.

| Modul | Tanggung jawab |
|---|---|
| src/core | Jam simulasi, seed, antrean event dan perintah input |
| src/world dan src/vehicles | Terrain, collider, penghalang RF, gerak, energi, autopilot |
| src/simulation/rf | Jarak, LOS, redaman, peluang penerimaan, profil versi |
| src/simulation/protocol dan qos | Paket, cache, ACK, zona, counter dan jendela |
| src/missions | Definisi tujuan, urutan pembukaan, kegagalan, penilaian |
| src/rendering, src/ui, src/audio | Membaca snapshot dan menerjemahkan input ke perintah |
| src/telemetry dan src/storage | Log, ekspor, migrasi simpanan dan pengaturan |
| content, public/assets, tests, tools/calibration | Konfigurasi, aset, fixture, pengujian dan fitting |

Simulasi berjalan tanpa DOM, GPU, atau Three.js. Masukkan posisi dan hasil pemeriksaan penghalang melalui antarmuka dunia. UI tidak menulis langsung ke cache, skor atau state radio. Gunakan satuan meter, detik untuk gerak, milidetik untuk event, dBm untuk daya dan dB untuk rasio.

### Kontrak data minimum

```ts
type NodeId = 1 | 2 | 3
type Hop = 'wifi' | 'sik' | 'base'
type Vec3 = { x: number, y: number, z: number }
interface Report {
  nodeId: NodeId
  bootId: string
  seq: number
  sampledMs: number
  ugvRxMs: number
  decision: string
  features: Record<string, number>
}
interface SimEvent {
  schemaVersion: 1
  source: 'SIMULATED'
  runId: string
  tick: number
  timeMs: number
  kind: string
  hop: Hop | null
  txId: string | null
  rxId: string | null
  reportKey: string | null
  frameSeq: number | null
  rssiDbm: number | null
  snrDb: number | null
  reason: string | null
}
```

Identitas laporan dalam satu run adalah nodeId/bootId/seq. Identitas frame radio memakai pengirim/boot/sequence radio. Sertakan manifest berisi versi build, skema, misi, seed, profil tiap hop, satuan, hasil dan hash konfigurasi. JSON memuat manifest, daftar laporan, lintasan 2 Hz, input bertanda tick, event dan ringkasan. CSV memuat satu baris per event dengan kolom SimEvent ditambah missionId, seed dan profileId. UTF-8, angka desimal bertitik, nilai hilang kosong di CSV dan null di JSON. Gunakan nama sanchar-sim-<runId>.json dan .csv. Jangan menulis ke direktori hasil riset.

## 6. Kinerja, akses, dan ketahanan

- Target awal median 60 FPS desktop dan 30 FPS mobile pada sesi M01 selama lima menit setelah pemanasan 30 detik. Catat pula p95 waktu frame, perangkat, GPU, browser, resolusi dan kualitas. Uji Chrome/Edge desktop, Chrome Android, Safari iOS. Emulasi viewport tidak menggantikan pengukuran fisik.
- Unduhan awal terkompresi maksimal 30 MB hingga M01 dapat dimainkan. Muat sektor lain sesuai permintaan. Turunkan resolusi, bayangan dan vegetasi lebih dahulu. Pertahankan geometri RF dan frekuensi simulasi.
- Uji 1280×720, 844×390, 667×375, 390×844 dan 375×667. Gunakan safe area, target sentuh minimal 44 piksel CSS, fokus terlihat, teks dan ikon selain warna, mode gerak terbatas, dan kontrol volume. Potret dan lanskap sama-sama dapat dimainkan. Rotasi menata ulang layar tanpa menjeda.
- Setelah aset M01 dimuat, putuskan internet tanpa mengganggu sesi aktif. Jalankan paket produksi melalui server lokal tanpa CDN. Pembukaan ulang situs publik saat offline belum termasuk MVP.
- Jika WebGL 2 tidak tersedia, tampilkan panduan kompatibilitas. Jika penyimpanan ditolak, lanjutkan di memori dengan pemberitahuan. Jika tab tersembunyi atau konteks grafis hilang, jeda dan kosongkan input. Lanjutkan dengan tindakan eksplisit.
- Tanpa akun, akses GPS perangkat atau UART. Satu-satunya data yang keluar adalah statistik kunjungan anonim Vercel Web Analytics di situs yang diterbitkan, tanpa isi permainan. Simpan versi skema lokal. Validasi berkas konfigurasi dan jangan merender string impor sebagai HTML.

## 7. Matriks penerimaan

| Uji | Prosedur dan hasil wajib |
|---|---|
| T01 | Mulai dari instalasi bersih, buka M01, baca tujuan dan masuk permainan. M02 terkunci sampai M01 berhasil pada build P2. |
| T02 | Tabrak puing, lalu gunakan jalan alternatif. UGV tidak menembus geometri dan dapat mencapai posisi penerimaan. |
| T03 | Bandingkan jarak sama dengan dan tanpa dinding pada seed dan noise identik. Redaman naik hanya saat segmen memotong volume RF. Naikkan UAV hingga LOS pulih. |
| T04 | Injeksi seq 10,12,12,11. PDR akhir 100% untuk 3 paket unik dari 3, cache tetap 12. Setelah 3.000 ms tanpa pembaruan cache tetap ada dan STALE. Seq 13 memulihkan AVAILABLE. |
| T05 | Parkir UGV di zona dua node dan beralih ke UAV. UGV tetap memperbarui cache. Kembali ke UGV dan pastikan UAV menahan posisi sambil memakai energi. |
| T06 | Hanya N3 tersedia. UAV dapat menerima N3. ACK UAV tidak menambah hitungan posko. Heartbeat saja tidak memenuhi tujuan. |
| T07 | Jalankan M01 lewat relay langsung dan ulangi dengan Hop 3 dipaksa mati. Keduanya bisa menang. Hilangkan ACK server pertama, verifikasi pengiriman ulang tanpa skor ganda. |
| T08 | Selesaikan M01 dengan keyboard dan secara terpisah dengan sentuhan. Periksa dua sentuhan serentak, pergantian input, panel dan ukuran layar terkecil. |
| T09 | Putar jejak input per tick dengan seed sama pada render 30 dan 60 FPS dalam build yang sama. Bandingkan urutan event radio, hasil dan energi. Jeda 30 detik tidak memajukan simulasi. |
| T10 | Uji skor contoh GDD, tenggat tepat, tenggat terlewat, data wajib hilang, dan energi habis. Kegagalan mengalahkan peringkat numerik. |
| T11 | Muat ulang setelah menang, cek skor terbaik, coba ulang, reset dengan batal dan konfirmasi. Uji penyimpanan ditolak. |
| T12 | Cocokkan jumlah laporan posko, paket unik dan kehilangan per hop pada ekspor dengan hasil layar. Nilai kosong tidak berubah menjadi nol. |
| T13 | Uji fixed-wing dalam belokan, pergantian kontrol, loiter, batas peta dan pendekatan posko. Tidak pernah berhenti di udara. |
| T14 | Jalankan pipeline kalibrasi kedua hop dan buktikan gerbang pada bagian 4. Verifikasi label di luar domain dan fallback profil. |
| T15 | Selesaikan seluruh misi menggunakan konfigurasi normal tanpa alat debug. Buktikan dua strategi M01 dan pilihan UAV M05, M09, dan M10. |
| T19 | Tanjakan memperlambat UGV dan Boost membantunya. Hujan memperpanjang jarak rem dan melemahkan sinyal, angin menghanyutkan UAV, petir menaikkan noise. Seed yang sama menghasilkan cuaca yang sama. Reduced Motion meniadakan kilat layar. |

## 8. Urutan kerja AI agent

1. Baca kedua dokumen dan instruksi proyek lokal. Buat proyek terpisah jika ruang kerja kosong. Jangan mengubah repositori riset. Siapkan skrip npm untuk dev, typecheck, test, build, preview dan test:e2e. Setelah lockfile tersedia gunakan npm ci.
2. Kerjakan P0 dari simulasi tanpa grafis. Tulis fixture T04 dan T09 lebih dahulu. Tambahkan peta blok dan kendali untuk T02–T03.
3. Implementasikan P1 bertahap. Dahulukan tiga node dan buffer, dilanjutkan SiK, UAV, Hop 3, tujuan, hasil, input sentuh, penyimpanan, serta ekspor. Buktikan dua jalur kemenangan sebelum produksi aset.
4. Ganti blok dengan aset orisinal, ukur kembali visibilitas dan kinerja. Simpan tangkapan layar desktop dan mobile untuk briefing, berkendara, penerbangan serta hasil.
5. Pada setiap tahap, jalankan typecheck, unit test, build dan pengujian browser yang relevan. Laporkan perubahan, cara reproduksi, bukti, uji yang belum dijalankan dan risiko. Jangan menandai tahap selesai hanya karena build berhasil.
6. Lanjutkan P2 setelah fondasi stabil. Kekurangan dataset hanya menahan klaim kalibrasi. Kerjakan fixed-wing dan level lain dengan profil sintetis berlabel.

**Validasi pengguna awal.** Targetkan sedikitnya empat dari lima pemain baru menyelesaikan tutorial tanpa bantuan dalam 15 menit dan mampu menjelaskan perbedaan data tersimpan dengan data terkirim. Catat bagian yang membingungkan dan revisi petunjuk sebelum menambah kesulitan.

## 9. Persyaratan identitas dan produksi v1.1

| ID | Persyaratan P1 | Bukti penerimaan |
|---|---|---|
| F13 / T16 | Seluruh kontrol dan istilah teknis dalam bahasa Inggris. Deskripsi dalam bahasa Indonesia. | Audit katalog dan screenshot semua layar, termasuk error, pada 667×375 dan 1280×720. Tidak ada string internal, teks terpotong atau deskripsi Inggris yang lolos. |
| F14 / T17 | Logo resmi SANCHAR dari proyek lokal. Komposisi mengikuti [DESIGN.md](DESIGN.md). | Sumber, hash, rasio dan izin tercatat. Bandingkan hasil layar dengan master. Placeholder menghalangi penerimaan identitas P1. |
| F15 / T18 | Identitas audio orisinal yang megah dan dinamis, efek informatif, kontrol volume serta padanan visual. | Uji speaker ponsel mono dan headphone, kehilangan serta pemulihan link, mute, pause, retry, dan transisi hasil. Lampirkan temuan dengar dan asal aset. |

Ketiga uji tambahan wajib untuk P1 dan regresi P2. Akses lokal riset mengikuti [AGENTS.md](AGENTS.md). Folder sumber bersifat baca saja. Gunakan [ROADMAP.md](ROADMAP.md) untuk memilih pekerjaan berikutnya.
