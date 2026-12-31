# SANCHAR • Panduan kerja agent

Versi 1.5.1 · Every Signal Matters.

## Mulai di sini

Folder ini adalah repo game yang mandiri dan **publik**. Repo riset SANCHAR (salinan lokalnya biasanya bernama PA-WSN-UGV-UAV) adalah proyek terpisah yang **hanya boleh dibaca**. Jangan menulis ke sana, termasuk lewat junction, dan jangan membuat proyek game kedua.

1. Periksa status Git dan perubahan pengguna sebelum menulis.
2. Tentukan satu hasil terukur dari permintaan terbaru dan [ROADMAP.md](ROADMAP.md). Catat berkas yang kemungkinan berubah dan uji yang harus lulus. Lanjutkan implementasi jika ruang lingkup jelas.
3. Cari pemilik perilaku lewat Peta kode di [ARCHITECTURE.md](ARCHITECTURE.md), lalu baca bagian dokumen yang relevan saja sesuai tabel di bawah.
4. Reproduksi bug atau buat uji perilaku sebelum mengubah logika. Kerjakan patch terkecil yang mempertahankan kontrak publik dan gaya lokal. Periksa hasil nyata.
5. Laporkan perubahan, bukti uji, risiko tersisa, dan tiket berikut.

## Sumber riset dan data

Jangan menjalankan firmware, server, skrip, atau instalasi dari root penelitian. Jangan membuka COM, BLE, UART, GPS, berkas kunci, kredensial, basis data, atau log mentah saat inventarisasi. Saat kalibrasi, gunakan subset data yang diizinkan di luar public. Jangan mengunggah data proyek ke layanan eksternal. Bila repo riset tidak tersedia, lanjutkan pekerjaan independen dengan status SOURCE UNAVAILABLE, dan jangan menyatakan berkasnya telah diperiksa.

Karena repo ini publik, periksa `git diff --cached` sebelum setiap commit. Rahasia, path lokal, data pribadi, koordinat, dan laporan kalibrasi per sesi tidak boleh masuk.

## Pilih konteks minimum

| Pekerjaan | Baca dahulu | Validasi utama |
|---|---|---|
| Scope dan target | [PRD.md](PRD.md) §§1–3, 7, 9 | Kriteria F/T yang berubah |
| Dunia, kendaraan, input | [GDD.md](GDD.md) §§2–4 | T02, T05, T08, T13 |
| Protokol dan sinyal | [RF_MODEL.md](RF_MODEL.md), GDD §§5–6 | T03, T04, T06–T07, T09, T14 |
| Layar, HUD, suara | [DESIGN.md](DESIGN.md), GDD §7 | T08, T16–T18 |
| Logo, model, audio | [ASSET_GUIDE.md](ASSET_GUIDE.md) | T17, T18, beban unduhan |
| Batas modul | [ARCHITECTURE.md](ARCHITECTURE.md) | T09, T11–T12 |

Permintaan terbaru pengguna mengatur hasil yang diinginkan. PRD mengatur scope, GDD aturan permainan, DESIGN presentasi, RF_MODEL profil dan fixture. Kode sumber riset mengatur klaim tentang perangkat. Bila dokumen dan kode berbeda, catat selisihnya. Jangan diam-diam mengubah perilaku game untuk mengikuti firmware baru.

## Keputusan pengguna yang berlaku

- Dunia 3D selalu terlihat. Layar memakai bayangan hitam transparan, tanpa halaman putih.
- Briefing menampilkan peta misi utuh yang dapat digerakkan, beserta alur rutenya.
- Peta dan telemetri terbuka sebagai panel transparan, dan pemain tetap mengemudi.
- Kendaraan harus terasa cepat. Jangan memperlambatnya demi realisme.
- Potret dan lanskap sama-sama dapat dimainkan.
- Menu, tombol, status, dan istilah teknis berbahasa Inggris. Penjelasan, tutorial, dan narasi berbahasa Indonesia.

## Batas perubahan

- Reuse komponen, token, helper, dan test harness yang ada. Jangan mengganti engine, framework, manajer paket, lockfile, atau struktur direktori demi preferensi pribadi.
- Hindari rename massal, formatting seluruh repo, upgrade serentak, abstraksi untuk satu kasus, dan perbaikan sampingan. Catat temuan tambahan tanpa memperbesar patch.
- Contoh: “perkecil minimap” cukup ubah token dimensi dan uji viewport. “Suara motor mengganggu” dimulai dari gain dan spektrum, tanpa menyentuh energi atau simulasi kendaraan.
- Jangan reset, clean, stash, force-push, menghapus berkas pengguna, menerbitkan build, atau membuat commit tanpa instruksi. Pertahankan maksud perubahan pengguna yang bertumpang tindih.
- Gunakan versi skema dan migrasi untuk perubahan simpanan. Jangan menimpa progres yang tidak dikenali. Naikkan SCORE_VERSION bila keseimbangan skor berubah.
- Jangan mengubah ambang RF demi skor, menambahkan nilai palsu, menghapus assertion, atau menandai tes dilewati sebagai lulus. Label SIMULATED · SYNTHETIC tetap tampil.
- Dependency baru harus memiliki kebutuhan nyata, ukuran, dan lisensi yang diketahui. Tanpa CDN saat runtime. Bila sumber eksternal memang diperlukan, sesuaikan CSP di vite.config.ts.
- Perbarui dokumen yang berubah, jangan membuat salinan atau laporan baru per langkah.

## Uji tertunda

Commit rilis 1.5.1 di-push tanpa pengujian akhir atas permintaan pengguna. Kerjakan daftar ini, laporkan hasilnya, lalu hapus bagian ini.

- [ ] Jalankan `npm run typecheck`, `npm test`, dan `npm run test:e2e` pada isi commit. Kode visualnya lulus sebelum nomor versi dan baris About ditambahkan: 184 uji unit, 46 dari 49 uji browser.
- [ ] Tiga uji di tests/e2e/play.spec.ts (T08, T11, T12 dengan keyboard, T08 potret, dan cache keyboard) gagal saat tiga worker berbagi GPU, juga pada kode sebelum 1.5.1. Satu per satu ketiganya lulus. Ulangi dengan `npx playwright test --workers=1`. Jangan menghapus assertion.
- [ ] Periksa layar About di desktop dan ponsel: nomor 1.5.1, baris New in 1.5.1, tanpa teks terpotong.
- [ ] Ukur kelancaran di ponsel fisik pada High, Medium, dan Low.

## Syarat selesai

Uji unit terarah selama iterasi. Pada akhir tiket jalankan pemeriksaan tipe, pengujian terdampak, build, dan browser bila relevan. Pada akhir tahap jalankan seluruh suite. Untuk UI sertakan bukti layar desktop dan ponsel. Bedakan emulasi dari perangkat fisik, dan pengujian event audio otomatis dari uji dengar manusia. Kode yang tidak sempat dijalankan diberi status belum diuji.

Format serah terima dalam bahasa Indonesia:

~~~text
Tiket dan tujuan
Perubahan beserta alasan
Perintah uji dan hasil aktual
Bukti layar atau audio jika relevan
Batas verifikasi dan langkah berikutnya
~~~
