# SANCHAR • Kontrak RF dan bukti kalibrasi 1.1

Konstanta dan rumus runtime berada di [GDD.md](GDD.md) §5.1–5.4. Kriteria penerimaan kalibrasi berada di [PRD.md](PRD.md) §4. Dokumen ini menentukan implementasi dan cara membuktikannya. Jangan menyimpan dua tabel koefisien runtime yang bisa menyimpang.

## Profil

Sediakan satu konfigurasi per hop dan versi. Contoh fixture Wi-Fi untuk unit test tanpa fading.

~~~json
{
  "id": "wifi-test-v1",
  "source": "SIMULATED",
  "kind": "SYNTHETIC",
  "hop": "wifi",
  "d0M": 1,
  "p0Dbm": -35,
  "pathLossExponent": 2.8,
  "noiseDbm": -95,
  "snr50Db": 12,
  "transitionDb": 2,
  "lossDb": {"concrete": 16, "vegetation": 5, "hill": 22},
  "sigmaDb": 0,
  "rho": 0.9,
  "transitMs": 30
}
~~~

Gunakan sigmaDb 2 pada permainan sintetis normal. p0Dbm adalah daya terima acuan yang sudah mencakup kontribusi pemancar dan antena. Jangan menambah daya pemancar dua kali. Gunakan log10 dan norm vektor 3D. Pastikan d0M dan transitionDb positif, |rho| < 1 dan semua angka terbatas. Gunakan aliran RNG eksplisit per perangkat dan arah. Saat frame dikirim, bekukan kondisi radio untuk undian tersebut. Matikan efek sampling pada fixture geometri. Untuk Hop 3 gunakan SCENARIO dengan metrik daya null.

## Cuaca

Koefisien berada di [content/weather-synthetic-v1.ts](content/weather-synthetic-v1.ts), terpisah dari profil v1 yang tidak berubah. Rumusnya di [GDD.md](GDD.md) §5.1.

**Redaman hujan sengaja diperbesar untuk permainan.** Pada 2,4 GHz dan 433 MHz, redaman hujan nyata hanya sekitar 0,01 dB/km dan tidak terasa pada jarak permainan. Gim memakai 90 dB/km untuk Wi-Fi dan 40 dB/km untuk SiK pada hujan penuh. Jangan mengutip angka ini sebagai sifat fisik, dan jangan memakainya saat kalibrasi. Label SYNTHETIC dan penjelasan di Field Guide harus tetap tampil.

Uji di tests/unit/terrain.test.ts: tanpa cuaca hasilnya identik, hujan menambah redaman menurut jarak, petir menaikkan noise sesaat, dan bukit memutus segmen hingga UAV naik.

## Fixture wajib

| Kasus | Masukan | Ekspektasi |
|---|---|---|
| RF01 | Wi-Fi 10 m, tanpa volume, X=0 | −63 dBm, 32 dB, p sekitar 0,999955 |
| RF02 | RF01 dengan dua segitiga milik satu blok beton | −79 dBm, 16 dB, p sekitar 0,880797 |
| RF03 | SiK 100 m, X=0, LOS | −78 dBm dan SNR 30 dB |
| RF04 | SNR=SNR50 dan U=0,50 | p=0,5 dan paket gagal karena U harus lebih kecil |
| RF05 | EMA awal −76 lalu sampel −92 | EMA −80. Masih usable bila terasosiasi dan AVAILABLE |
| RF06 | Mask 1,3,3 setelah zona 1 aktif | Tetap 1 saat kandidat 3 pertama lalu menjadi 3 |
| RF07 | Seq 10,12,12,11 pada boot sama | 1 duplikat, 3 unik, cache 12. Baru setelah boot baru seq 1 diterima sebagai sesi baru. |
| RF08 | Umur cache 2.999 dan 3.000 ms | AVAILABLE lalu STALE. Payload tetap ada. |
| RF09 | Umur SiK 2.999, 3.000, 5.999, 6.000 ms | CONNECTED, DEGRADED, DEGRADED, DISCONNECTED |
| RF10 | Hilangkan balasan server, kirim versi sama | Satu ingest, waktu pertama tetap, ACK ulang |
| RF11 | Heartbeat valid tanpa data sensor | Link hidup, tujuan belum bertambah |
| RF12 | Putus saat transit sebelum ingest lalu mendarat | Antrean bertahan, penerimaan lokal setelah 2 detik penuh |

Toleransi numerik 0,001 untuk angka kontinu. Uji batas waktu pada fungsi status dengan jam buatan, kemudian pada tick pertama yang mencapai batas. Jangan membulatkan ambang sebelum perbandingan.

## Log dan interpretasi

PDR observasi menggunakan jendela sequence. PDR berbasis pengiriman diketahui dari log TX adalah metrik diagnostik terpisah. Jangan memasukkan periode saat node tidak melakukan TX sebagai loss. PDR jendela dapat tetap tinggi ketika penerimaan berhenti. Tampilkan lastRxAge dan status bersama PDR. Bedakan RX radio duplikat dari retransmisi laporan yang sama dengan frameSeq baru.

Untuk fitting, petakan waktu, sesi boot, sequence, posisi, kualitas fix, power, noise, RSSI, arah, kondisi penghalang dan alasan eksklusi. Rekonsiliasi clock sebelum memasangkan sampel. Jangan hitung OWD lintas perangkat dari uptime berbeda. Simpan faktor konversi dan asal satuan jika memakai ATI7. Tandai field tanpa sumber sebagai N/A.

### Hasil evaluasi 30 Desember 2026

Keputusan: kedua hop tetap **SYNTHETIC** dan T14 belum lulus. Alatnya [tools/calibration/evaluate.py](tools/calibration/evaluate.py). Laporan per sesi (tools/calibration/report.json) disimpan lokal dan tidak masuk repo, karena berasal dari data riset yang belum dipublikasikan. Sumber hanya dibaca, tanpa koordinat di keluaran.

| Hop | Data | Hasil |
|---|---|---|
| Wi-Fi | 3.291 paket dengan RSSI | Posisi node dan jarak tidak tercatat, sehingga rugi lintasan tidak dapat diestimasi |
| SiK | 356 ACK berjarak, 7 sesi, 3,3–78 m, 1.001 paket | Validasi silang per sesi: MAE RSSI 19,28 menjadi 9,02 dB, galat PDR 1,69 menjadi 1,94 poin. Gerbang PRD §4 gagal karena PDR memburuk |

Batas lain: kondisi LOS tidak tercatat, ACK hanya ada saat link bekerja (bias seleksi), jarak dekat bergantung pada akurasi GNSS, dan permainan memakai SiK jauh di luar 78 m. Untuk membuka tiket ini, rekam posisi tiap node, kondisi LOS, dan sesi SiK pada 100–1.000 m dengan log TX di kedua sisi.

Laporan kalibrasi harus memuat daftar sesi latih/uji anonim, commit parser, rentang jarak, jumlah paket, baseline, MAE RSSI, galat PDR berbobot, keterbatasan dan keputusan per hop. Gunakan label SIMULATED · CALIBRATED hanya pada hop yang lulus T14. Sediakan rollback ke profil sebelumnya. Profil campuran harus tetap menyebut status masing-masing hop.
