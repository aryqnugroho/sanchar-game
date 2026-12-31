# SANCHAR • Panduan kerja agent

Versi 1.5.3 · Every Signal Matters.

## Mulai di sini

Folder ini adalah repo game yang mandiri dan **publik**. Repo riset SANCHAR (salinan lokalnya biasanya bernama PA-WSN-UGV-UAV) adalah proyek terpisah yang **hanya boleh dibaca**. Jangan menulis ke sana, termasuk lewat junction, dan jangan membuat proyek game kedua.

1. Periksa status Git dan perubahan pengguna sebelum menulis.
2. Tentukan satu hasil terukur dari permintaan terbaru dan [ROADMAP.md](ROADMAP.md). Catat berkas yang kemungkinan berubah dan uji yang harus lulus. Lanjutkan implementasi jika ruang lingkup jelas.
3. Cari pemilik perilaku lewat Peta kode di [ARCHITECTURE.md](ARCHITECTURE.md), lalu baca bagian dokumen yang relevan saja sesuai tabel di bawah.
4. Reproduksi bug atau buat uji perilaku sebelum mengubah logika. Kerjakan patch terkecil yang mempertahankan kontrak publik dan gaya lokal. Periksa hasil nyata.
5. Catat perubahan di [CHANGELOG.md](CHANGELOG.md) sesuai [aturan versi](#versi-dan-catatan-perubahan).
6. Laporkan perubahan, bukti uji, risiko tersisa, dan tiket berikut.

Agent yang baru masuk atau akan menyerahkan pekerjaan membaca [skill sanchar-game-dev](.claude/skills/sanchar-game-dev/SKILL.md). Isinya cara melanjutkan pekerjaan, resep gaya visual, dan cara mengukur kinerja. Berkasnya Markdown biasa, jadi berlaku untuk agent apa pun.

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
| Kinerja | [performance.md](.claude/skills/sanchar-game-dev/references/performance.md) | measure-frame.mjs sebelum dan sesudah |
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

## Versi dan catatan perubahan

Setiap perubahan pada repo dicatat di [CHANGELOG.md](CHANGELOG.md) dalam pekerjaan yang sama, sebelum serah terima. Nomor versi berbentuk `BESAR.FITUR.PERBAIKAN`. Pilih angka tertinggi yang cocok, lalu nolkan angka di kanannya.

| Angka | Naik bila | Contoh |
|---|---|---|
| Pertama, 1.5.1 → 2.0.0 | Update besar: perombakan permainan, kampanye atau mode utama baru, arah visual baru, atau simpanan lama tidak dapat dipakai | Mode multipemain, ganti skema simpanan tanpa migrasi |
| Kedua, 1.5.1 → 1.6.0 | Fitur atau konten baru yang dirasakan pemain, sedangkan permainan dan simpanan lama tetap berlaku | Misi, kendaraan, cuaca, atau layar baru, perubahan keseimbangan skor |
| Ketiga, 1.5.1 → 1.5.2 | Perbaikan tanpa fitur baru | Bug, kinerja, perapian visual atau teks |
| Tidak naik | Pemain tidak merasakan apa pun | Dokumen, uji, alat, komentar |

1. Selama bekerja, tulis satu baris per perubahan di bagian **Belum dirilis**, termasuk perubahan yang tidak menaikkan nomor. Tulis akibatnya bagi pemain atau agent, bukan nama fungsi.
2. Naikkan nomor sekali per rilis, bukan per commit. Rilis berarti pengguna meminta commit rilis, push, atau penerbitan. Bila pengguna menyebut nomornya, pakai nomor itu. Kenaikan angka pertama selalu dikonfirmasi ke pengguna.
3. Saat rilis, jalankan `npm version <nomor> --no-git-tag-version` agar package.json dan package-lock.json berubah bersama. Ganti **Belum dirilis** menjadi `## <nomor> · <tanggal>`, lalu buat bagian **Belum dirilis** yang kosong di atasnya.
4. Samakan nomor di judul AGENTS.md, DESIGN.md, dan ARCHITECTURE.md, dan perbarui `aboutNew` di src/ui/strings.ts. Layar About membaca nomornya dari package.json. tests/unit/version.test.ts gagal bila ada berkas yang tertinggal.
5. Commit rilis berjudul `Release <nomor>: ringkasan`. Jangan mengubah catatan versi yang sudah dirilis, kecuali untuk membetulkan fakta.

SCORE_VERSION dan versi skema simpanan punya aturan sendiri di Batas perubahan. Keduanya tidak mengikuti nomor versi game.

## Uji tertunda

Hapus butir yang sudah lulus, dan hapus bagian ini bila kosong.

- [ ] Ukur kelancaran di ponsel fisik pada High, Medium, dan Low. Emulasi memakai GPU komputer, jadi hasilnya bukan bukti untuk ponsel.

Uji mengemudi di tests/e2e/play.spec.ts (M01 keyboard, M01 sentuhan potret, cache keyboard, dan T02) dapat gagal saat tiga worker berbagi GPU, karena bingkai yang tertahan menjeda permainan. Ulangi yang gagal dengan `npx playwright test --workers=1 --grep "<judul>"`. Jangan menghapus assertion.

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
