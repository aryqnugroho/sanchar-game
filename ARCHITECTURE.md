# SANCHAR • Arsitektur runtime 1.5.3

Acuan [PRD.md](PRD.md) §§5–7 dan [GDD.md](GDD.md) §§2–6.

## Peta kode

| Ingin mengubah | Mulai dari |
|---|---|
| Misi, peta, tenggat, titik awal | content/m01.ts sampai m10.ts, pembantu di content/build.ts |
| Bukit dan tinggi tanah | src/world/relief.ts (`heightAt` satu-satunya sumber tinggi), `Level.relief` di berkas misi |
| Cuaca dan waktu | content/weather-synthetic-v1.ts (koefisien dan preset), src/world/weather.ts, `Mission.conditions` |
| Laju, belok, Boost, energi | src/vehicles: ugv.ts, uav.ts, boost.ts |
| Urutan tick, pemulihan, skor akhir run | src/core/run.ts |
| Syarat menang, skor, SCORE_VERSION | src/missions/rules.ts |
| Kekuatan sinyal | content/wifi-synthetic-v1.ts, content/sik-synthetic-v1.ts, src/simulation/rf |
| Paket, cache, ACK, penyerahan | src/simulation: wifi-network.ts, sik-link.ts, base-link.ts, protocol |
| Saran rute di briefing | src/world/route.ts, digambar oleh src/ui/plan.ts |
| Kamera, bayangan, efek | src/rendering: view.ts, effects.ts, vehicles.ts, ground.ts, contact.ts |
| Tekstur permukaan, tanaman, bodi kendaraan, menara Yagi | src/rendering: materials.ts, foliage.ts, vehicle-bodies.ts, yagi.ts |
| Menyiapkan dunia tanpa membekukan latar | src/core/steps.ts, `worldSteps` di src/rendering/world.ts, `prepare` di view.ts, `loadDemo` dan `prepareAhead` di main.ts |
| Resolusi otomatis | src/rendering/resolution.ts, dipakai oleh view.ts |
| Warna langit, lampu, hujan, petir | src/rendering: atmosphere.ts, lights.ts, weather-fx.ts |
| Layar menu dan laporan | src/ui/screens.ts, teksnya di src/ui/strings.ts |
| HUD, penanda, petunjuk | src/ui/hud.ts, hints.ts, status.ts |
| Training dan Field Guide | content/training.ts memakai freeRoam pada Run (termasuk swapUav). src/ui/training.ts melacak tujuh langkah dan klasifikasi penghalang radio. src/main.ts mengatur sesi tanpa applyResult. |
| Panel peta dan telemetri | src/ui/panel.ts membuka mapPanel atau telemetryPanel dari screens.ts |
| Layar muat, kiat, latar Title | index.html dan src/boot.ts (masuk paling awal, lalu memuat src/main.ts), src/ui/tips.ts, src/ui/preview.ts |
| Alur layar, jeda, audio, input | src/main.ts, src/ui/input.ts, src/audio/engine.ts |
| Simpanan dan ekspor | src/storage/save.ts, src/telemetry/export.ts |
| Ukuran, warna, titik henti | src/ui/theme.ts, src/ui/style.css |

main.ts memiliki empat keadaan utama: menu, playing, paused, dan report, dengan ending sebagai jeda singkat sebelum laporan. Latar menu dan briefing memakai Run dan GameView yang sama dengan permainan. Panel peta dan telemetri tidak mengubah keadaan, sehingga simulasi terus berjalan.

Build uji (`--mode test`) memasang `window.__sancharTest` untuk membaca keadaan. Vite membuang cabang itu dari paket produksi, dan uji browser memeriksanya.

## Aliran data

Keyboard dan pointer menghasilkan command → core menjalankan tick → kendaraan menyediakan pose → world memeriksa volume → radio menghasilkan event → protokol memperbarui state → misi menilai buku server → snapshot dibaca renderer, HUD, audio dan eksportir. Presentasi tidak memanggil pengiriman paket secara langsung.

| Pemilik | Kontrak dan batas |
|---|---|
| core | createRun(config,seed), enqueue(command), step(), snapshot(), dispose(). Simpan tick, antrian, RNG, runId dan status jeda. |
| vehicles/world | Pose meter, kecepatan m/s, energi dan ID penghalang unik. Rapier di balik adapter. Fixture dapat menyuntikkan geometri tanpa GPU. |
| simulation/rf | evaluate(link, geometry, profile, rng) menghasilkan distanceM, obstacleIds, rssiDbm, snrDb dan probability. |
| simulation/protocol | Terima datagram, validasi, cache, frame SiK, ACK dan pengiriman lokal. Simpan waktu asal. |
| simulation/qos | Counter per sesi dari event. Tidak memengaruhi undian penerimaan. |
| missions | Satu reducer tujuan dan skor atas state server. Event akhir idempoten. |
| rendering/ui/audio | Satu konsumen per kanal. Snapshot read-only, efek sekali per eventId. |
| storage/telemetry | Validasi skema, migrasi, ekspor, progres, log ringkas dan pengaturan. |

## Scheduler

Gunakan accumulator riil untuk tick tetap. Satu tick = 1/60 detik. RF setiap 6 tick, HUD tiap 6–15 tick dan jejak tiap 30 tick. Interpolasi visual tidak memberi masukan balik. Tangani keterlambatan panjang dengan jeda eksplisit dan pemberitahuan, jangan membuang event untuk mengejar FPS. Tanggal sistem hanya untuk metadata ekspor.

Embusan angin dan petir memakai aliran RNG berseed sendiri. Misi tanpa `conditions` dan peta tanpa `relief` melewati jalur lama, sehingga M01–M05 menghasilkan event dan skor yang sama seperti versi 1.2 (tests/unit/baseline.test.ts).

Urutkan command berdasarkan tick dan nomor urut. Event memiliki dueMs dan serial monoton. Kerjakan semua dueMs ≤ waktu tick saat ini sebelum keputusan akhir sesuai GDD. Gunakan identitas run dan serial untuk mencegah audio ganda. Retry membuat runId baru, seed dan konfigurasi sama. Abaikan callback terlambat yang membawa runId lama. Pada uji determinisme, keluarkan runId dan timestamp host dari pembandingan.

## Manifest dan persistensi

Pakai tipe Report dan SimEvent PRD. Tambahkan metadata melalui skema versi berikut bila kontrak publik berubah. Simpan indeks configId, missionId, seed, buildId, profileByHop dan hash parameter efektif. Konten misi memuat spawn, ukuran, collider, RF volumes, briefingKey, vehicleOptions, deadlineMs, requiredReports, outages dan badgeRules. Tolak ID ganda, posisi di luar arena, durasi negatif atau referensi profil hilang sebelum mulai.

IndexedDB memisahkan settings, progression dan bestScores. Kunci skor mencakup missionId, profil dan versi aturan. Commit hasil sekali per run melalui transaksi. Jika gagal, gunakan memori dan peringatan. Reset memerlukan konfirmasi. Unduhan JSON/CSV hanya setelah aksi pengguna. Jangan menulis ke dashboard.

## Ketahanan dan pengujian

- Satu instance renderer, satu audio context setelah gestur dan satu loop utama. Dispose geometri, material, tekstur, event listener dan audio node yang sudah tidak digunakan. Uji lima retry tanpa pertambahan listener.
- Preload aset esensial M01, muat sektor berikut sesuai permintaan. Tidak ada permintaan eksternal saat gameplay. Bila model dekorasi hilang gunakan fallback lokal. Jika konfigurasi misi rusak, tampilkan Return to Menu dengan alasan Indonesia.
- Unit test headless untuk reducer, tick, fixture radio dan skor. Integration test menggunakan fake world serta ACK timeout. Browser test hanya memakai kontrol nyata atau fixture khusus build test. Jangan sertakan panel manipulasi tujuan di produksi.
- Setiap lampu asli dihitung untuk seluruh layar, jadi hanya sorot UGV dan UAV yang memakainya. Cahaya lain berupa genangan aditif. GameView.load menyiapkan shader efek tersembunyi agar bingkai tidak tertahan saat efek pertama muncul.
- Ukur p95 waktu frame dan jumlah draw calls sebelum optimasi. Pertimbangkan worker hanya setelah profiler menunjukkan hambatan. Jangan mengganti arsitektur saat masalah hanya berupa aset terlalu besar.
