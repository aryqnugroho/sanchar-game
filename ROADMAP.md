# SANCHAR • Urutan implementasi 1.1

Tabel pertama memuat urutan dan bukti minimum, tabel Status memuat keadaan terkini. Gunakan TODO, ACTIVE, BLOCKED atau DONE disertai bukti. Urutan berikut memetakan dependensi. Jangan menunda pekerjaan yang independen karena aset atau dataset belum tersedia.

| Tiket | Setelah | Hasil dan bukti minimum |
|---|---|---|
| A00 | — | Inventaris game dan sumber riset, master logo atau catatan akses, baseline pemeriksaan dan risiko |
| A01 | A00 | Toolchain TypeScript, Vite, Three.js, Rapier, Vitest dan Playwright sesuai kebutuhan. Build dan halaman lokal tanpa CDN |
| A02 | A01 | Jam, seed, input rekaman, snapshot dan fixture headless. T09 tanpa renderer |
| A03 | A02 | N1, model Wi-Fi, cache dan zona. RF01–02, RF04–08 serta T04 |
| A04 | A03 | M01 blok, UGV, input dasar keyboard dan sentuh, penghalang, HUD minimal. T02–04, T09. Akhir P0 |
| B01 | A04 | N2–N3, overlap, tabel status, jejak dan tutorial. T04 multi-node |
| B02 | B01 | Multirotor, energi, pergantian kendaraan, frame SiK, heartbeat dan ACK. T05–06, RF03, RF09, RF11 |
| B03 | B02 | Hop 3 dan penyerahan lokal. T07, RF10 dan RF12 |
| B04 | B03 | M01 sampai hasil, skor, retry, penyimpanan dan ekspor. T01, T10–12 |
| B05 | B04 | Menu lengkap, kamera, sentuhan, bahasa, aksesibilitas, tampilan akhir dan logo resmi. T08, T16–17 |
| B06 | B04 | Audio adaptif, kontrol dan fallback. T18 dengan bukti dengar |
| B07 | B05, B06 | Regresi P1 T01–12 dan T16–18. Dua jalur menang, satu kegagalan, uji perangkat dan pemain |
| C01 | B07 | Fixed-wing, orbit dan pendekatan. T13 |
| C02 | B07 | M02 dan M03, uji tenggat dan pemadaman |
| C03 | C01, C02 | M04 dan M05, T15 dengan dua pilihan UAV |
| C04 | A03 + dataset | Kalibrasi per hop, laporan evaluasi, T14. Bisa dimulai lebih awal |
| C05 | C03, C04 | Ulangi T01–18 dengan profil rilis, cek perubahan kelayakan rute dan beban |
| D00 | C05 | Evaluasi replay, multi-UAV dan dashboard. Perlu pemilihan scope baru |

Setiap tiket harus memiliki kondisi awal, hasil teramati dan bukti pengujian. Gunakan nomor T di [PRD.md](PRD.md) dan RF di [RF_MODEL.md](RF_MODEL.md). Jangan menandai pengujian perangkat nyata lulus hanya berdasarkan browser emulasi. Jika T14 tertahan, label sintetis tetap tampil dan progres pengembangan lain tetap dapat dilanjutkan.

## Status

Diperbarui 1 Januari 2027 pada kode 1.5.2. 190/190 uji unit dan 49/49 uji browser lulus: 45 dengan tiga worker, dan empat uji mengemudi yang peka GPU dengan satu worker. T13 pernah satu kali tertahan di TAKEOFF pada regresi 31 Desember 2026, sebabnya belum diketahui, dan kali ini lulus. Layar About diperiksa pada 1280×720, 390×844, dan 360×640. Semua di Chromium dengan emulasi layar dan sentuhan. Typecheck dan build lulus.

| Tiket | Status | Bukti |
|---|---|---|
| A00–A04 | DONE | Sumber riset revisi 022a0f3, hash logo di [content/assets.json](content/assets.json), tests/unit/run.test.ts, rf.test.ts, protocol.test.ts |
| B01 | DONE | Tiga node dan overlap M01 di tests/unit/missions.test.ts, tutorial di hints.test.ts |
| B02 | DONE | T05, T06, RF03, RF09, RF11 di tests/unit/links.test.ts |
| B03 | DONE | T07, RF10, RF12 di tests/unit/links.test.ts dan missions.test.ts |
| B04 | DONE | T10 di rules.test.ts, T11 dan T12 di storage.test.ts, alur lengkap di tests/e2e/play.spec.ts |
| B05 | DONE | T08 dengan keyboard dan sentuhan potret, tata letak di 13 ukuran layar. Varian logo tanpa descriptor belum ada |
| B06 | ACTIVE | Isyarat, jeda, senyap, dan puncak −1,80 dBFS teruji otomatis. Uji dengar manusia (T18) belum dilakukan |
| B07 | ACTIVE | Regresi otomatis lulus. Uji ponsel fisik, sesi lima menit, dan uji lima pemain belum dilakukan |
| UX-3 | DONE | Training First Signal bebas eksplorasi 1 km² (tanpa tenggat/energi/kuis) dengan ganti Multirotor dan Fixed-wing di dalam sesi, Field Guide berbatas pudar, Link Telemetry tanpa scrollbar dengan tab kategori serta status LOS/penghalang, tombol lipat HUD berprogres ringkas, pemisahan badge tepi minimap, dan perbaikan safe-area penanda. Uji training, telemetry, shell, hints, scenery, dan audio. Uji manusia tetap di B06–B07. |
| C01 | DONE | T13 di tests/unit/flight.test.ts |
| C02 | DONE | M02 dan M03 di tests/unit/missions.test.ts |
| C03 | DONE | T15 dan dua pilihan UAV M05, juga diputar ulang di browser dengan jumlah event dan skor yang sama |
| C04 | BLOCKED | Alat dan evaluasi selesai, gerbang tidak lulus. Lihat [RF_MODEL.md](RF_MODEL.md). Butuh data lapangan baru, profil tetap SYNTHETIC |
| C05 | BLOCKED | Regresi otomatis lulus dengan profil sintetis. Menunggu T14, T18, dan uji perangkat |
| UX-2 | DONE | Umpan balik pemain 31 Desember 2026. Menu gelap transparan di atas dunia hidup, briefing sebagai peta misi interaktif dengan saran rute, peta dan telemetri terbuka sambil mengemudi, kendaraan lebih cepat dengan Boost dan drift, skor v2. Uji drive, route, shell, dan play. Penilaian rasa berkendara oleh pemain belum dilakukan |
| V1.3 | DONE | M06–M10, bukit, waktu, cuaca, dan pemilih suasana Training. tests/unit/terrain.test.ts, sectors.test.ts, baseline.test.ts, T15 dan T08 cuaca di browser. Rasa berkendara, keterbacaan malam di ponsel fisik, dan suara hujan belum dinilai manusia |
| V1.3 poles | DONE | Hujan bersel tetap yang tidak berayun bersama zoom dan embusan, latar Title acak dengan silang pudar, layar muat dengan rantai sinyal dan kiat. tests/unit/preview.test.ts dan shell di browser. Pemuatan adegan 1 km menahan utas utama sampai 1,3 detik di balik gambar diam |
| V1.5.1 visual | DONE | Tekstur permukaan, bayangan kontak, tanaman dan bodi kendaraan berdetail, serta menara Yagi posko, menyamai video promosi. Murni tampilan: collider, RF, energi, dan skor tidak berubah. tests/unit/visuals.test.ts. Belum dinilai di ponsel fisik |
| V1.5.2 | DONE | Resolusi otomatis saat bingkai terlewat, tests/unit/resolution.test.ts, dan teks statistik kunjungan di README serta About. Belum dinilai di ponsel fisik |
| V1.5.3 | DONE | Perpindahan Title ke Training tanpa latar membeku, HUD ponsel ringkas, dan kendali sentuh baru. Suite browser penuh belum diulang pada kode akhir, dan ponsel fisik belum diuji. |
| D00 | TODO | Perlu pemilihan scope baru |
| AUDIT 1–4 | DONE | Audit A01–A07 pada versi 0.1.0: geometri UAV, status tujuan dan paket, ringkasan hop, Title, Briefing, ikon resmi. Uji vehicles, status, dan shell |

Kinerja M01 selama 10 detik, Chromium di komputer pengembang: menu dan mengemudi dengan panel telemetri median 16,7 ms, p95 16,9 ms pada 1280×720. Pada emulasi 390×844 skala 2 median 16,7 ms, p95 17,1 ms di menu dan 33,3 ms saat mengemudi dengan telemetri terbuka. Unduhan JS 1,86 MB gzip.

Versi 1.3, 6 detik mengemudi pada 1280×720, Intel UHD 620, grafis High: median 16,7 ms di M01 dan M06–M10. p95 16,8–17,0 ms, kecuali M10 33,3 ms.

Versi 1.5.1, 1 Januari 2027, komputer yang sama. Dengan vsync, 5 detik mengemudi pada grafis High: median 16,7 ms di M01, M07, dan M10, p95 16,8 ms kecuali M10 33,3 ms. Biaya CPU+GPU per bingkai dengan sinkronisasi paksa, sebelum → sesudah: M01 High 14,7 → 16,8 ms, M10 High 18,0 → 20,6 ms, emulasi ponsel 390×844 Medium 12,2 → 14,4 ms, dan Low 7,0 → 8,2 ms.

Pengukuran ulang 1 Januari 2027 dengan [measure-frame.mjs](.claude/skills/sanchar-game-dev/scripts/measure-frame.mjs), kode sebelum 1.5.1 → 1.5.1, median biaya per bingkai: M01 High 15,6 → 15,4 ms, M10 High 18,3 → 20,8 ms, emulasi ponsel M10 Medium 16,1 → 17,5 ms, dan M01 Low 7,0 → 7,5 ms. Median vsync 16,7 ms di semua skenario. p95 33 ms hanya di M10 High, sama seperti sebelum 1.5.1. Tepat setelah uji browser 12 menit, kemungkinan karena komputer panas, M01 High dan M10 Medium ikut mencapai p95 33 ms, sehingga cadangan pada High dan Medium tipis. Biaya terbesar ada pada jumlah piksel dikali shader, bukan geometri atau JavaScript.

Versi 1.5.2, 1 Januari 2027, M10 High 1280×720 dalam satu sesi: dengan resolusi otomatis 60 fps tanpa bingkai terlewat setelah dua detik pertama, pada skala 0,72 lalu 0,85. Dengan resolusi ditahan penuh 47–55 fps dan 9–27% bingkai terlewat.

## Berikutnya

1. Uji dengar manusia dengan headphone dan speaker ponsel (B06), lalu sesi lima menit di ponsel fisik dan uji lima pemain baru (B07). Catat berapa pemain yang menyelesaikan First Signal tanpa bantuan dalam 15 menit dan dapat membedakan CACHED dari DELIVERED.
2. Minta pemain menilai laju, Boost, dan drift. Angkanya ada di src/vehicles.
3. Kumpulkan data lapangan yang disebut di [RF_MODEL.md](RF_MODEL.md) untuk membuka C04.

## Sebelum rilis

- typecheck, uji unit, build, dan uji browser lulus. Lihat perintahnya di [README.md](README.md).
- Mainkan M01 lewat relay dan lewat pendaratan, M03 dengan penyerahan lokal, M04 dengan Loiter, dan M05, M09, serta M10 dengan kedua UAV. Periksa Retry, kegagalan, ekspor, dan muat ulang.
- Tidak ada rahasia, path lokal, atau data riset di `git ls-files` maupun di dist/.
- Label SIMULATED · SYNTHETIC tetap tampil selama T14 belum lulus.
