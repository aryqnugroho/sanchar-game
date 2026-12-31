# SANCHAR Game

**Every Signal Matters.**

Jaringan sebuah desa terputus setelah gempa. Kemudikan UGV untuk mengumpulkan laporan dari tiga sensor, terbangkan UAV untuk meneruskannya, dan pastikan posko benar-benar menerimanya sebelum waktu habis.

Gim 3D ini berjalan di browser, di komputer maupun di ponsel, tegak atau mendatar. Tidak perlu akun atau server.

![Layar judul dengan UGV berkeliling desa](docs/images/title.jpg)

| Rencana misi yang bisa digeser dan diperbesar | Melaju dengan Boost |
|---|---|
| ![Briefing dengan saran rute di atas peta 3D](docs/images/briefing.jpg) | ![UGV melaju di jalan desa](docs/images/boost.jpg) |
| **Telemetri langsung sambil mengemudi** | **UAV sebagai penghubung sinyal** |
| ![Panel telemetri transparan di samping permainan](docs/images/telemetry.jpg) | ![UAV terbang dengan garis jaringan](docs/images/uav.jpg) |

<p align="center">
  <img src="docs/images/mobile-title.jpg" width="240" alt="Layar judul di ponsel">
  <img src="docs/images/mobile-briefing.jpg" width="240" alt="Rencana misi di ponsel">
  <img src="docs/images/mobile-drive.jpg" width="240" alt="Mengemudi dengan panel telemetri di ponsel">
</p>

> Semua sinyal di dalam gim adalah simulasi dengan profil radio sintetis, bukan hasil pengukuran lapangan. Laju dan energi kendaraan adalah angka permainan, bukan spesifikasi perangkat SANCHAR.

## Daftar isi

- [Kebutuhan](#kebutuhan)
- [Menjalankan gim](#menjalankan-gim)
- [Cara bermain](#cara-bermain)
- [Kontrol](#kontrol)
- [Misi](#misi)
- [Skor dan progres](#skor-dan-progres)
- [Menerbitkan ke web](#menerbitkan-ke-web)
- [Pengembangan](#pengembangan)
- [Masalah umum](#masalah-umum)
- [Lisensi dan aset](#lisensi-dan-aset)

## Kebutuhan

**Untuk bermain:** browser modern dengan WebGL 2 dan WebAssembly, misalnya versi terbaru Chrome, Edge, Firefox, atau Safari. Pengujian otomatis baru dilakukan di Chromium.

**Untuk menjalankan dari kode sumber:**

- [Node.js](https://nodejs.org) 22.12 atau lebih baru (versi 22 atau 24) beserta npm
- [Git](https://git-scm.com)
- Ruang disk sekitar 200 MB untuk dependensi

## Menjalankan gim

```sh
git clone https://github.com/aryqnugroho/sanchar-game.git
cd sanchar-game
npm ci
npm run dev
```

Buka alamat yang tercetak di terminal, biasanya <http://localhost:5173>.

### Mencoba di ponsel

Sambungkan ponsel dan komputer ke Wi-Fi yang sama, lalu jalankan:

```sh
npm run dev -- --host
```

Buka alamat **Network** yang tercetak dari browser ponsel. Selama perintah ini berjalan, siapa pun di jaringan yang sama dapat membukanya, jadi gunakan di jaringan tepercaya dan hentikan dengan `Ctrl+C` setelah selesai.

## Cara bermain

Pilih **Training → Start Training** untuk menjelajahi pesisir seluas 1 km² dengan Multirotor atau Fixed-wing. Pesawat juga dapat diganti langsung di dalam sesi melalui tombol di panel bawah atau menu **Pause** tanpa menghilangkan posisi UGV, data sensor, maupun jejak peta. Sesi bebas tidak memiliki tenggat, batas energi, kuis atau skor. Pengiriman laporan tidak mengakhiri latihan. Untuk keluar, buka **Pause → Exit Mission**.

Buka peta dan Link Telemetry untuk memantau status LOS/penghalang, berpindah tab kategori metrik (`Signal`, `Quality`, `Traffic`, `Packets`/`Reply`, serta `Graph` di layar kecil), dan mengetuk metrik untuk melihat artinya. Coba rute di balik klinik dan bandingkan RSSI saat UAV naik. **Pause → Field Guide → Flight Log** mencatat tujuh langkah yang dapat dikerjakan dalam urutan bebas. Progres latihan berlaku selama sesi dan tidak membuka sektor kampanye.

Pilih juga suasananya: **Day**, **Sunset**, **Night**, **Sunrise**, **Rain**, atau **Storm**. Dua yang terakhir mengubah kendali dan sinyal, bukan hanya tampilan.

Untuk memainkan kampanye, pilih **Start** atau **Mission Select**.

1. **Pilih misi** dan pelajari petanya. Garis hijau adalah saran jalan UGV, garis putih putus-putus adalah penerbangan UAV ke posko. Tekan **Preview Route** untuk melihat alurnya, lalu **Deploy UGV**.
2. **Dekati sensor.** Laporan masuk sendiri saat sinyal Wi-Fi cukup kuat. Bangunan dan bukit melemahkan sinyal, jadi posisi Anda berpengaruh.
3. **Terbangkan UAV** untuk mengambil laporan dari UGV. Jika terhalang, naikkan UAV atau geser ke tempat terbuka.
4. **Kirim ke posko.** UAV meneruskan laporan bila cukup dekat dengan posko. Bila jaringannya mati, mendaratlah di sana untuk menyerahkannya langsung.
5. **Ulangi sampai ketiga laporan diterima posko** sebelum tenggat.

Setiap laporan melewati empat titik: Sensor → UGV → UAV → Basecamp. Rel kecil di samping nama node menunjukkan posisinya.

## Kontrol

| Aksi | Keyboard | Sentuh |
|---|---|---|
| Bergerak | `W` `A` `S` `D` atau tombol panah | Joystick kiri |
| Boost (UGV dan multirotor) | Tahan `Shift` | Tahan tombol panah ganda |
| Rem UGV, atau drift saat membelok | `Spasi` | Tombol kotak |
| Pindah antara UGV dan UAV | `V` | Ketuk UGV atau UAV di panel bawah |
| Lepas landas, mendarat, pulihkan UGV | `F` | Tombol aksi yang muncul |
| Naik dan turun (UAV) | `E` dan `Q` | Tombol panah atas dan bawah |
| Loiter, terbang memutar (fixed-wing) | `L` | Tombol orbit |
| Ringkas panel misi dan petunjuk | `H` | Ketuk panah di header misi |
| Peta taktis | `M` | Ketuk minimap |
| Telemetri | `T` | Tombol grafik |
| Lapisan cakupan dan jaringan | `R` | Tombol lapisan |
| Tutup panel, lalu jeda | `Esc` | Tombol tutup atau jeda |

Peta dan telemetri terbuka di atas permainan yang tetap berjalan, jadi Anda bisa terus mengemudi.

**Di layar briefing:** seret untuk menggeser peta, gulir atau cubit untuk memperbesar, dan klik titik rute untuk mendekat. Tombol panah juga menggeser peta.

**Tips:** muatan Boost pulih lebih cepat saat UGV drift. Jalan tanah lebih cepat daripada rumput, dan genangan memperlambat. Tahan Boost saat menanjak. Saat hujan, rem lebih awal dan dekati sensor, karena jalan licin dan sinyal melemah. Redaman hujan di gim sengaja dibuat jauh lebih besar daripada kenyataan.

## Misi

| Misi | Batas waktu | UAV | Tantangan |
|---|---:|---|---|
| M01 First Contact | 5 menit | Multirotor | Mengenal alur laporan dan sinyal yang terhalang |
| M02 Signal in the Rubble | 6 menit | Multirotor | Gang sempit dan inspeksi kedua yang baru dimulai pada detik 60 |
| M03 Across the Divide | 5 menit | Multirotor | Jembatan putus dan jaringan posko mati, sehingga laporan harus diantar |
| M04 Beyond the Horizon | 7 menit | Fixed-wing | Peta 2 × 2 km, satu laporan diterima saat Loiter |
| M05 Critical Window | 6 menit | Pilih salah satu | Laporan VICTIM harus tiba dalam 90 detik |
| M06 Golden Ridge | 5 menit | Multirotor | Sunset. Sensor di puncak bukit, dicapai lewat jalan berkelok |
| M07 Blackout | 5 menit | Multirotor | Malam. Desa padam dan jaringan posko mati pada detik 100–140 |
| M08 Monsoon Road | 5,5 menit | Multirotor | Hujan. Pilih jalan tergenang atau memutar lewat bukit |
| M09 Thunder Ridge | 6 menit | Pilih salah satu | Hujan petir, angin kencang, dan jaringan posko yang mati berkala |
| M10 First Light | 6 menit | Pilih salah satu | Sunrise berkabut. Laporan VICTIM harus tiba dalam 110 detik |

Misi berikutnya terbuka setelah misi sebelumnya selesai.

## Skor dan progres

Skor 0 sampai 100 dihitung dari kelengkapan (40%), kebaruan laporan (20%), kualitas komunikasi (15%), efisiensi (15%), dan keselamatan (10%). Peringkat tertinggi adalah S.

Progres, skor terbaik, dan pengaturan hanya tersimpan di browser Anda (IndexedDB). Gim tidak mengirimnya ke mana pun. Hapus lewat **Settings → Reset Progress**. Data sesi dapat diunduh sebagai JSON atau CSV dari laporan misi.

## Menerbitkan ke web

```sh
npm run build      # memeriksa tipe, lalu menulis paket produksi ke dist/
npm run preview    # mencoba hasilnya di komputer sendiri
```

Unggah **isi folder `dist/`** ke hosting statis mana pun, seperti GitHub Pages, Netlify, Vercel, atau Cloudflare Pages. Untuk layanan yang membangun dari repo, isi:

| Pengaturan | Nilai |
|---|---|
| Build command | `npm run build` |
| Output directory | `dist` |
| Versi Node.js | 22 atau 24 |
| Environment variable | Tidak ada |

Paket ini bisa ditaruh di subfolder karena semua alamat asetnya relatif. Gunakan HTTPS.

**Statistik kunjungan:** situs yang diterbitkan di Vercel memuat [Vercel Web Analytics](https://vercel.com/docs/analytics/privacy-policy), yang mencatat kunjungan halaman secara anonim dan tanpa cookie. Progres, skor, dan data misi tidak ikut dikirim. Skrip ini tidak dimuat di localhost. Di hosting lain skripnya tidak ditemukan, dan gim tetap berjalan. Hapus pemanggilan `inject` di src/boot.ts bila tidak diperlukan.

**Keamanan paket:** gim tidak memakai backend, kunci API, atau CDN. Halaman produksi memasang Content Security Policy yang menolak skrip dan koneksi dari luar. Bila hosting mendukung header kustom, tambahkan `X-Content-Type-Options: nosniff` dan `Content-Security-Policy: frame-ancestors 'self'`, karena keduanya tidak bisa dipasang dari HTML. Jangan menerbitkan `dist-test/`, yang memuat kait pengujian.

## Pengembangan

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server pengembangan dengan muat ulang otomatis |
| `npm run typecheck` | Memeriksa tipe TypeScript |
| `npm test` | Uji unit simulasi, tanpa browser |
| `npm run test:e2e` | Uji di Chromium. Pertama kali, jalankan `npx playwright install chromium` |
| `npm run build` | Paket produksi |

Dibangun dengan TypeScript, Vite, Three.js, dan Rapier. Simulasi berjalan pada 60 langkah per detik dan terpisah dari tampilan, sehingga misi yang sama selalu dapat diulang dengan hasil yang sama.

```text
content/     misi, peta, profil sinyal, dan cuaca
src/core     jam, seed, dan urutan simulasi
src/vehicles laju, belok, Boost, dan energi
src/simulation  Wi-Fi, SiK, ACK, dan penyerahan ke posko
src/rendering   dunia 3D, kamera, dan efek
src/ui       menu, briefing, HUD, dan panel
tests/       uji unit dan uji browser
tools/       alat kalibrasi luring
```

Dokumen lanjutan:

- [ARCHITECTURE](ARCHITECTURE.md): peta kode dan batas modul. Mulai dari sini bila ingin mengubah sesuatu.
- [GDD](GDD.md): aturan permainan dan angka keseimbangan
- [DESIGN](DESIGN.md): tampilan, bahasa, dan suara
- [RF_MODEL](RF_MODEL.md): model sinyal dan status kalibrasi
- [PRD](PRD.md): cakupan dan kriteria penerimaan
- [CHANGELOG](CHANGELOG.md): isi tiap versi
- [ROADMAP](ROADMAP.md): status pekerjaan dan langkah berikutnya
- [ASSET_GUIDE](ASSET_GUIDE.md): aturan logo dan aset
- [AGENTS](AGENTS.md): panduan untuk agent AI

## Masalah umum

| Gejala | Solusi |
|---|---|
| Pesan browser tidak didukung | Aktifkan akselerasi perangkat keras di pengaturan browser, atau perbarui browser |
| Dunia 3D sesaat lebih lembut | Normal. Resolusi turun otomatis saat perangkat terbebani, lalu pulih |
| Gerakan tersendat | Turunkan **Settings → Graphics** dan tutup tab lain yang berat |
| Tidak ada suara | Klik layar sekali. Browser baru mengizinkan suara setelah interaksi. Periksa juga **Mute** |
| Gim terjeda sendiri | Normal saat jendela kehilangan fokus. Tekan **Resume** |
| Progres hilang | Mode penyamaran dan pembersihan data browser menghapus simpanan |
| `npm ci` gagal | Pastikan `node --version` menunjukkan 22.12 atau lebih baru |
| Membuka `dist/index.html` langsung hanya menampilkan layar kosong | Jalankan lewat `npm run preview` atau hosting, bukan klik dua kali |

## Lisensi dan aset

Repo ini belum memiliki berkas lisensi, sehingga hak atas kode dan aset tetap pada pemiliknya. Logo SANCHAR milik proyek SANCHAR. Three.js berlisensi MIT, Rapier berlisensi Apache-2.0, dan huruf Inter serta JetBrains Mono berlisensi OFL-1.1. Asal setiap aset dicatat di [content/assets.json](content/assets.json).

Gim ini terinspirasi dari proyek riset [SANCHAR](https://github.com/aryqnugroho/SANCHAR).
