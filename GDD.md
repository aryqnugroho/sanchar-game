# SANCHAR — Game Design Document

**Every Signal Matters.**  
Versi 1.3 · 31 Desember 2026 · Pendamping [PRD.md](PRD.md)

Aturan bahasa berlaku untuk semua layar sesuai bagian 9.

## 1. Pengalaman yang dituju

Dalam perjalanan menuju sekolah yang rusak, UGV menangkap indikasi aktivitas dari sensor VICTIM. Jalan di depan tertutup. Pemain bisa berbalik mencari jalan lain, atau memarkir UGV di sela dua bangunan dan menaikkan UAV sampai sinyal pulih. Saat posko mengonfirmasi laporan pertama, dua sensor lain masih menunggu. Keputusan berikutnya ada di tangan pemain.

SANCHAR adalah permainan petualangan taktis satu pemain dengan simulasi komunikasi. Durasi sasaran 5–15 menit per misi. Pemain menguasai permainan ketika ia dapat membaca medan, memperkirakan posisi radio yang baik dan memutuskan kapan laporan parsial layak dikirim.

- Beri umpan balik langsung untuk perubahan posisi, kemudian perlihatkan akibat pada paket dan tujuan.
- Sediakan minimal dua rute yang masuk akal. Hindari kewajiban menyentuh sensor.
- Pertahankan dunia saat pemain berganti kendaraan.
- Kaitkan setiap rintangan dengan akses, waktu, energi atau propagasi.
- Hormati konteks bencana. Hindari kekerasan grafis, hitungan korban sebagai hadiah dan klaim bahwa deteksi sensor memastikan keberadaan korban.

## 2. Alur, menu dan waktu

**Layar judul.** Tampilkan SANCHAR dan tagline resmi dengan latar diorama desa. Sediakan Start, Mission Select, Settings, dan About. Start membuka misi pertama yang belum selesai atau pemilihan misi jika semuanya selesai. Audio aktif setelah interaksi pertama.

**Briefing.** Tampilkan dunia misi yang sebenarnya dari atas, dapat digeser dan diperbesar, dengan saran rute UGV ke tiga area sensor lalu penerbangan UAV ke posko. Pratinjau memutar alurnya sekali saat dibuka. Rute memakai area perkiraan, bukan posisi sensor persis. Tampilkan juga dugaan lokasi sensor, UAV yang tersedia, tujuan wajib, bonus, waktu, kondisi penyerahan, dan sumber profil. Pemain memilih UAV bila diizinkan. Waktu dimulai saat menekan Terjunkan UGV.

**Sesi.** Pemain mengendalikan UGV. UAV menunggu di posko dan dapat diterbangkan kapan saja. Pengiriman berlangsung otomatis. Perintah pindah kendali pertama ke UAV di darat memunculkan tombol Take Off. Pemain dapat kembali ke UGV tanpa menunggu semua laporan terkirim.

**Jeda.** Jeda eksplisit, kehilangan fokus, tab tersembunyi dan kehilangan konteks grafis membekukan seluruh jam. Peta taktis, panel telemetri, dan overlay RF terbuka di atas dunia yang tetap berjalan, dan pemain tetap mengemudi. Esc menutup panel lebih dahulu, lalu baru menjeda. Tampilkan status PAUSED. Kosongkan input saat kembali. Jangan mengejar waktu yang terlewat.

**Akhir.** Begitu semua tujuan wajib terpenuhi, akhiri otomatis. Tampilkan Mission Report, Route, Telemetry, Export, Retry, dan Next Mission bila tersedia. Misi gagal tetap menyediakan evaluasi. Mulai ulang menggunakan seed yang sama dan state kosong. Simpan progres antarmisi, tanpa penyimpanan posisi di tengah misi untuk P1.

### Urutan setiap tick

1. Ambil perintah berdasarkan tick dan urutan input, lalu gerakkan kendaraan serta perbarui energi.
2. Evaluasi geometri RF saat jadwalnya tiba. Buat paket yang jatuh tempo dan proses kedatangan menurut waktu lalu nomor event.
3. Perbarui cache, status tautan, ACK, inventori UAV dan buku penerimaan server.
4. Evaluasi keberhasilan, lalu batas waktu, energi dan kondisi gagal. Penerimaan pada tenggat tepat dihitung.
5. Publikasikan snapshot, event visual dan log. Batasi animasi HUD tanpa mengubah event asli.

Jam gerak 60 Hz tetap. Gunakan tick integer dengan waktu acuan tick × 1.000/60 ms. Eksekusi event pada tick pertama yang mencapai tenggat. Jadwalkan periode berikut dari tenggat sebelumnya agar waktu tidak bergeser. RF 10 Hz, HUD 4–10 Hz, jejak posisi 2 Hz. Gunakan generator acak berseed terpisah per link dan satu aliran khusus kosmetik. Seed M01 awal 101. FPS, jumlah partikel dan membuka HUD tidak mengubah urutan paket.

## 3. Dunia dan rancangan level

Wilayah fiktif Indonesia pascagempa terdiri dari desa, permukiman padat, sungai, dataran tinggi dan pesisir. Tiap sektor merupakan arena tersendiri dengan beberapa jalur. Peta dunia membuka sektor berikut setelah kemenangan pertama. P1 menampilkan M01 saja.

| Misi | Area dan UAV | Syarat wajib | Tantangan dan bonus informatif |
|---|---|---|---|
| M01 · First Contact | 250 × 250 m, multirotor | Posko menerima tiga node dalam 300 detik | Pelajari pemulihan koneksi dan pilih jalur pengiriman. Lencana bila dua node pernah usable bersamaan. |
| M02 · Signal in the Rubble | 500 × 500 m, multirotor | Tiga node dalam 360 detik termasuk SHM yang diambil setelah inspeksi kedua mulai di detik 60 | Dinding beton dan gang sempit. Lencana bila SHM terbaru tiba dalam 45 detik sejak dibuat. |
| M03 · Across the Divide | 500 × 500 m, multirotor | Tiga node dalam 300 detik. Salah satu laporan harus melalui penyerahan lokal | Jembatan putus. Sensor seberang tetap terjangkau dari tepian. Jalur wireless posko mati selama misi. |
| M04 · Beyond the Horizon | 2 × 2 km, fixed-wing | Tiga node dalam 420 detik, satu laporan diterima UAV selama loiter | Satu klaster darat dalam 250 m dari titik awal UGV, posko di seberang bukit. Lencana bila semua data terantar langsung. |
| M05 · Critical Window | 1 × 1 km, pilihan kedua jenis UAV | VICTIM tiba sebelum atau tepat detik 90, seluruh laporan tiba paling lambat detik 360 | Satu klaster dekat UGV. Pilih antara kecepatan jelajah dan presisi. Lencana bila VICTIM tiba dalam 45 detik. |
| M06 · Golden Ridge | 500 × 500 m, multirotor, Sunset | Tiga node dalam 300 detik | N2 di puncak bukit lewat jalan berkelok. Bukit memutus radio N1 dan N3. Lencana bila N2 tiba dalam 90 detik. |
| M07 · Blackout | 500 × 500 m, multirotor, Night | Tiga node dalam 300 detik | Posko padam pada detik 100–140. Lencana bila N1 tiba dalam 60 detik sejak dibuat. |
| M08 · Monsoon Road | 500 × 500 m, multirotor, Rain | Tiga node dalam 330 detik | Jalan pendek tergenang atau jalan bukit yang memutar. Lencana bila N2 tiba dalam 90 detik. |
| M09 · Thunder Ridge | 1 × 1 km, pilihan kedua jenis UAV, Storm | Tiga node dalam 360 detik | Angin, petir, dan posko padam 25 detik pada detik 60, 150, dan 240. Lencana bila semua data terantar langsung. |
| M10 · First Light | 1 × 1 km, pilihan kedua jenis UAV, Sunrise | VICTIM paling lambat detik 110, seluruh laporan paling lambat detik 360 | Dua bukit dan lembah berkabut. Lencana bila semua data terantar langsung. |

Lencana tidak memengaruhi skor dan tidak mengunci progres. M02 memberi tahu jadwal inspeksi pada briefing. M03 harus menyebut pemadaman sejak awal. Untuk M04, tempatkan lintasan loiter di area pembaruan yang aktif. Pada M05, uji tenggat dengan kedua jenis UAV. Jangan mengharuskan UGV menyeberangi seluruh peta berskala kilometer.

### Bukit, waktu, dan cuaca

Bukit adalah gundukan analitik berpuncak datar. Jalan dibatasi pada kemiringan 0,32, dan lereng di atas 0,55 membuat UGV merosot. Tanjakan g mengalikan laju puncak dengan 1 − 1,5g, atau 1 − 0,9g saat Boost, dan menambah energi 0,08 per meter naik. Turunan mempercepat. Bangunan, sensor, antena, dan batas bawah terbang mengikuti tinggi tanah.

Waktu hanya memengaruhi cahaya. Sunset menggelap dan Sunrise menerang selama misi. Hujan dan badai mengubah permainan:

| Sasaran | Pengaruh pada hujan penuh |
|---|---|
| UGV | Cengkeraman −50%, rem −45%, laju di luar jalan −14%. Laju puncak di jalan tetap |
| UAV | Terdorong angin dan embusan, lebih cepat searah angin, energi bertambah. Fixed-wing mengoreksi orbit Loiter. Lepas landas dan pendekatan otomatis terlindung |
| Radio | Redaman per meter, vegetasi basah, dan noise naik sesaat saat petir. Lihat §5.1 |
| Hop 3 | Jangkauan posko −30% |

### M01 — spesifikasi peta blok

Gunakan meter. Titik (0,0) berada di sudut barat laut. X ke timur, Z ke selatan, Y ke atas. Tanah awal datar. Semua pasangan berikut adalah (x,z). Bentuk dan angka ini merupakan konfigurasi prototipe.

| Objek | Posisi atau batas | Fungsi |
|---|---|---|
| Posko | (35,215), radius 12 m | Pendaratan dan penyerahan. UAV mulai di pad. |
| UGV | (45,202), menghadap sepanjang jalan barat | Area belajar input tanpa hambatan |
| N1 SHM | (62,130) | Sekolah retak. Memperkenalkan penerimaan otomatis. |
| N2 STABILITY | (177,90) | Kaki lereng (172,67). Digeser dari (140,75) karena jangkauan usable profil sintetis sekitar 40 m tidak memberi overlap. |
| N3 VICTIM | (203,145) | Klinik. Memperkenalkan pengiriman parsial. |
| Sekolah | x 78–101, z 99–144, tinggi 12 m | Collider dan redaman beton |
| Klinik | x 159–184, z 117–157, tinggi 18 m | Menghalangi radio dari barat |
| Puing | x 110–132, z 155–173, tinggi 2 m | Menutup jalan tengah. Dapat diputari di utara atau selatan. |
| Genangan | x 134–158, z 172–192 | Kecepatan darat ×0,55 tanpa penalti RF otomatis |
| Lapangan | (123,112), radius 12 m | Titik orientasi untuk menguji overlap dan perbedaan LOS |

Jalur barat mengikuti (45,202), (62,155), (54,130), (62,85), (108,88), (150,101), (194,101). Jalur timur mengikuti (45,202), (140,200), (200,182), (194,150), (194,101). Buat lebar jalan minimal 8 m. Sediakan lintasan antara lapangan dan kedua jalur. Semua jalan bebas dilalui dua arah. Dekorasi tidak boleh mengubah collision atau radio tanpa metadata.

**Uji desain awal.** Di sekitar (105,86), periksa penerimaan N1 dan N2. Di (150,145), bandingkan N3 dengan posisi (203,165). Bila seluruh laporan dapat dikumpulkan dari spawn atau tidak ada satu pun area overlap, sesuaikan tata letak, bahan dan rute. Pertahankan profil hasil kalibrasi. Pastikan setiap sensor dapat didekati dari lokasi terbuka dalam jarak 10 m.

### Tutorial kontekstual

**Training · First Signal** memakai peta pesisir 1 km² dengan jalan melingkar di sekitar klinik, sekolah, bukit barat dan teluk selatan. Pilih Multirotor atau Fixed-wing sebelum bermain, atau ganti langsung selama sesi melalui tombol deck HUD maupun menu Pause (UAV baru mulai aman di pad tanpa mengubah posisi UGV, cache laporan, jejak peta, atau Flight Log). Eksplorasi bebas tanpa tenggat, pengurasan energi, skor, atau kuis. Sesi berlanjut setelah semua laporan sampai. Pemain dapat mengulang atau keluar melalui Pause. Aturan radio, jarak, hambatan dan penerimaan server sama dengan kampanye. Pemilih suasana menyediakan Day, Sunset, Night, Sunrise, Rain, dan Storm, dengan pengaruh yang sama seperti di kampanye.

Flight Log di Pause → Field Guide menandai tujuh langkah dalam urutan bebas. Buka Map, buka Link Telemetry, ambil satu laporan, terbang minimal 60 m dari pad, naik 10 m dari ketinggian awal, terima laporan di UAV dan teruskan ke posko. Indikator 7/7 tidak menghentikan kendaraan. Tekan H atau ketuk panah di panel misi untuk menyembunyikan petunjuk.

Percobaan pertama melewati rumpun pohon di dekat N3. Untuk menguji LOS, parkir UGV di jalan barat klinik dan terbangkan multirotor di sisi timur. Bandingkan posisi rendah dan tinggi. Setelah atap terlewati, kenaikan lebih lanjut juga memperbesar jarak antarantena. Periksa RSSI, SNR dan PDR. Gunakan data simulasi yang tersedia, termasuk N/A ketika penerima belum memperoleh pengukuran.

| Pemicu pertama | Petunjuk | Hilang ketika |
|---|---|---|
| Mulai | “Arahkan UGV ke sekolah atau klinik.” | UGV bergerak 5 m |
| Node terasosiasi | “Tunggu paket valid. Anda tetap bisa bergerak.” | Paket pertama diterima |
| Data STALE | “Koneksi berubah. Laporan terakhir masih tersimpan.” | Pemain menutup atau 5 detik |
| Cache pertama | “Terbangkan UAV untuk menerima laporan.” | Lepas landas |
| SiK terganggu | “Coba naik atau geser ke sisi terbuka.” | Frame valid masuk |
| UAV membawa laporan, posko tidak terjangkau | “Dekati posko untuk relay atau mendarat untuk menyerahkan data.” | Konfirmasi server |
| Konfirmasi pertama | “Posko menerima laporan. Periksa node yang tersisa.” | 5 detik |

Tampilkan satu pesan pada satu waktu. Dahulukan energi dan tenggat, kemudian hambatan misi, lalu tutorial. Sediakan Skip Tutorial dan Replay Tutorial. Tidak ada langkah tutorial yang memblokir tujuan.

## 4. Kendaraan dan kendali

| Parameter prototipe | UGV | Multirotor | Fixed-wing |
|---|---:|---:|---:|
| Jelajah | 12 m/s di jalan, 8,9 m/s di luar jalan | 16 m/s | 30 m/s |
| Maksimum tanpa Boost | 12 m/s | 23 m/s | 46 m/s |
| Maksimum dengan Boost | 17 m/s | 33 m/s | — |
| Minimum di udara | — | 0 m/s | 18 m/s |
| Ketinggian jelajah AGL | — | 8–100 m | 45–130 m |
| Laju vertikal maksimum | — | 10 m/s | 9 m/s |
| Perilaku pasif | Parkir | Tahan posisi | Loiter |
| Energi awal | 100 | 100 | 100 |

Angka di atas dan di bawah adalah nilai permainan agar perjalanan terasa cepat, bukan spesifikasi kendaraan riset.

**UGV.** Akselerasi 9 m/s², pengereman 20 m/s², mundur maksimal 5 m/s, belok 150°/s saat pelan dan 104°/s saat melaju penuh. Badan dapat selip ke samping: cengkeraman paling kuat di jalan, lebih longgar di tanah, dan lepas saat rem ditahan sambil membelok. Di luar jalan laju puncak ×0,74. Radius collider awal 1,2 m. Hentikan komponen kecepatan yang menembus dinding. Jangan memantulkan kendaraan. Jika tertahan tiga detik, tawarkan Recover ke posisi aman terakhir yang pernah dilalui. Pemulihan memakan 2,5 detik waktu simulasi melalui tick normal, tanpa teleport melintasi penghalang.

**Boost.** UGV dan multirotor memiliki muatan yang habis dalam 2,6 detik dan pulih dalam 7 detik. Saat UGV drift, pulihnya 2,4 detik, sehingga tikungan yang bagus memberi dorongan berikutnya. Boost menambah konsumsi energi 0,35 per detik.

**Multirotor.** Gerak horizontal relatif layar, percepatan 15 m/s². Lepas landas otomatis hingga 12 m di pad, stabil saat input dilepas. Hindari benturan dengan menahan gerak menuju penghalang dan menampilkan peringatan. Saat mendarat di pad, turunkan ketinggian otomatis. Posisi antena menggunakan koordinat dunia sebenarnya.

**Fixed-wing.** Lepas landas dan pendekatan akhir otomatis. Di udara input lateral mengubah arah dengan radius minimum awal 45 m. Batasi laju perubahan arah menjadi v/45 rad/s. Loiter memakai radius 60 m. Masuk secara tangensial ke orbit yang muat di peta dan bebas terrain. Tampilkan proyeksi lintasan. Jika calon orbit tidak layak, gunakan orbit aman terdekat yang telah diuji pada level. Mulai belok pelindung sebelum batas peta. Jangan memotong posisi ke tepi peta. Sediakan perintah Loiter saat kendaraan aktif. Saat mendekati posko dalam 120 m, tawarkan pendekatan otomatis melalui koridor yang telah disiapkan.

### Energi dan kegagalan

Dalam simulasi awal, konsumsi per detik memakai v sebagai kelajuan horizontal m/s dan u sebagai laju naik positif m/s. UGV memakai 0,025 + 0,018v. Multirotor di udara memakai 0,16 + 0,004v + 0,015u. Fixed-wing di udara memakai 0,08 + 0,002v + 0,01u. UAV di pad memakai nol. Semua nilai dibatasi 0–100. Angka ini hanya untuk permainan. Jangan menyimpulkan endurance perangkat nyata.

Peringatkan pada 25% dan 10%. Tampilkan perkiraan biaya kembali berdasarkan jarak dan kecepatan jelajah dengan cadangan 20%, serta label estimasi. Pada nol, UGV berhenti dan radionya mati. UAV yang kehabisan daya di luar posko gagal. UAV yang sudah mendarat di posko dapat menyerahkan data dengan daya posko. Jika UGV mati, izinkan penyelesaian selama seluruh laporan wajib sudah ada di UAV atau server dan tidak memerlukan sampel baru. Jika syarat tidak mungkin terpenuhi, jelaskan penyebab dan tawarkan ulang.

### Pemetaan input

| Aksi | PC | Layar sentuh |
|---|---|---|
| Gerak darat | W/S maju dan mundur, A/D belok, Spasi rem | Joystick kiri menunjuk arah layar, rem kanan |
| Multirotor | WASD relatif layar | Joystick kiri |
| Fixed-wing | A/D belok, W/S ubah target kecepatan | Joystick menunjuk arah terbang, simpangan mengatur kecepatan |
| Boost (UGV dan multirotor) | Tahan Shift | Tahan tombol panah ganda |
| Naik dan turun | E dan Q | Tombol kanan + dan − |
| Tukar kendaraan | Tab saat kanvas fokus atau V | Ikon kendaraan |
| Aksi kontekstual | F | Tombol berlabel |
| Loiter | L | Ikon orbit |
| Peta, overlay RF, telemetri | M, R, T | Ketuk peta, antena, atau panel |
| Jeda atau kembali | Esc | Tombol jeda atau tutup |

Gunakan Pointer Events, satu pointer per kontrol, dead zone joystick 12%, dan pelepasan saat pointercancel. Jangan mencegat Tab ketika fokus berada di menu. Esc mengembalikan fokus ke kontrol UI. Transisi kamera 0,6 detik. Arah pandang tetap, diputar 30° dari utara agar dua sisi bangunan terlihat, dan minimap memakai sudut yang sama. Mode gerak terbatas berpindah langsung.

## 5. Simulasi jaringan

### 5.1 Profil prototipe yang dapat dijalankan

Setiap hop memiliki konfigurasi terpisah. Nilai di bawah adalah **SYNTHETIC** untuk menguji permainan. Jangan gunakan sebagai data lapangan. Untuk P2, ikuti gerbang kalibrasi PRD bagian 4. Simpan profil RF terpisah dari konstanta protokol.

| Parameter sintetis | Wi-Fi node ke UGV | SiK UGV ke UAV |
|---|---:|---:|
| Jarak acuan | 1 m | 1 m |
| Daya terima acuan P0 | −35 dBm | −30 dBm |
| Eksponen n | 2,8 | 2,4 |
| Noise acuan | −95 dBm | −108 dBm |
| SNR peluang 50% | 12 dB | 10 dB |
| Lebar transisi k | 2 dB | 3 dB |
| Beton per volume | 16 dB | 10 dB |
| Vegetasi per kelompok | 5 dB | 3 dB |
| Bukit yang memotong segmen | 22 dB | 16 dB |
| Simpangan shadowing | 2 dB | 2 dB |
| Waktu transit nominal | 30 ms | 150 ms |

1. Tentukan posisi antena dunia. Sensor dan UGV berada 1 m di atas tanah, UAV mengikuti posisi udara. Hitung d sebagai jarak Euclidean 3D, minimum 1 m. LOS menggunakan segmen antarantenanya. Hitung satu penalti per volume unik, bukan per segitiga mesh. Abaikan collider perangkat sendiri.
2. Setiap 100 ms, perbarui shadowing X dengan X baru = 0,9 X lama + σ √(1 − 0,9²) Z. Z mengikuti normal baku berseed. Mulai dari X = 0. Untuk fixture tetap, set σ = 0.
3. RSSI = P0 − 10 n log10(d / 1 m) − jumlah redaman + X. SNR = RSSI − noise. Peluang sukses p = 1 / (1 + exp(−(SNR − SNR50) / k)).
4. Saat transmisi, ambil U seragam dalam [0,1). Jika U < p, jadwalkan kedatangan setelah waktu transit. Jika gagal, catat DROP. Untuk fixture korupsi, ubah satu byte setelah CRC dibuat dan tolak di penerima. Jangan menghitung kegagalan yang sama dua kali.
5. Bedakan peluang model dengan PDR hasil pengamatan. Profil ini menyederhanakan multipath, difraksi, interferensi, Fresnel dan airtime. Jangan menyebutnya simulator elektromagnetik penuh.

**Cuaca.** Dengan kelebatan hujan r (0–1), tambahkan redaman r × 0,09 dB/m pada Wi-Fi atau r × 0,04 dB/m pada SiK, dan r × 3 dB atau r × 2 dB per kelompok vegetasi. Petir menaikkan noise sesaat hingga 16 dB pada Wi-Fi dan 24 dB pada SiK. Nilai ini sengaja dibuat jauh lebih besar daripada kenyataan. Lihat [RF_MODEL.md](RF_MODEL.md).

**Uji numerik.** Wi-Fi pada 10 m tanpa penghalang dan X = 0 menghasilkan −63 dBm dan SNR 32 dB. Satu volume beton menghasilkan −79 dBm dan 16 dB. SiK pada 100 m tanpa penghalang menghasilkan −78 dBm. Jika seluruh peta M01 memiliki SiK kuat, manfaatkan titik buta lokal atau skenario gangguan terjadwal. Jangan memalsukan angka RSSI. Putus dan pulih SiK wajib dapat diuji juga lewat fixture.

### 5.2 Hop 1 — Wi-Fi UDP 2,4 GHz

UGV bertindak sebagai SoftAP. Setiap sensor membuat sampel setiap 1.000 ms dengan offset 0, 330 dan 660 ms untuk N1–N3. Ini jadwal game. Kirim UDP hanya saat terasosiasi. Sequence transmisi bertambah pada pengiriman lokal yang berhasil diajukan. Sampel sebelum asosiasi tidak masuk denominator. Gunakan data skenario fiktif dengan stempel waktu simulasi.

| ID | Fungsi | Contoh informasi yang dapat dibaca pemain |
|---|---|---|
| N1 SHM | Pemantauan struktur | Perubahan getaran sekolah terdeteksi |
| N2 STABILITY | Pemantauan kestabilan | Kelembapan lereng meningkat |
| N3 VICTIM | Indikasi aktivitas | Pola suara berulang di sektor klinik |

**Asosiasi sintetis.** Poll setiap detik. Dua sampel berturut-turut ≥ −82 dBm memulai asosiasi, dua sampel < −88 dBm memutusnya. Di antara batas itu pertahankan status dan reset hitungan kandidat. Ini pendekatan game untuk perilaku radio. SoftAP aktual menggunakan daftar station. Saat polling gagal, tampilkan UNKNOWN dan tahan zona terakhir dengan penanda usang.

**Zona.** Bentuk connected_mask dari bit N1=1, N2=2, N3=4. Konfirmasi zone_id setelah dua polling berturut-turut dengan mask sama. Sebelum konfirmasi tampilkan SCANNING. Nilai 0 berarti kosong, 1 N1, 2 N2, 3 N1+N2, 4 N3, 5 N1+N3, 6 N2+N3, 7 semua. Jangan menyamakan zona dengan kualitas.

**Data.** Simpan satu laporan valid terbaru per node. Paket pertama menghasilkan AVAILABLE. Tepat 3.000 ms tanpa sequence baru, status menjadi STALE dan payload dipertahankan. Belum pernah menerima berarti UNAVAILABLE. Duplikat, versi lama dan paket rusak tidak menyegarkan waktu. Boot baru memulai tracker baru, arsipkan sesi sebelumnya dan abaikan paket tertunda dari sesi lama. Inisialisasi EMA dengan RSSI pertama, lalu EMA = 0,25 × sampel + 0,75 × EMA lama. Node usable jika terasosiasi, AVAILABLE dan EMA ≥ −80 dBm. Ambang ini tidak langsung memutus koneksi.

### 5.3 Hop 2 — SiK 433 MHz

- Profil permainan utama mengikuti peran Raspberry Pi 5. Aktifkan penerima saat lepas landas. UGV tetap mengirim selama memiliki daya. Jadwalkan satu frame ringkas per node secara bergiliran, jeda minimum 700 ms setelah akhir frame sebelumnya. Gunakan durasi kirim sintetis 350 ms sebelum transit. Frame membawa sequence radio sendiri, identitas UGV, umur, versi asli dan ringkasan node.
- Prioritaskan versi baru. Bila tidak ada versi baru, kirim ulang laporan tersimpan secara bergiliran agar UAV yang datang belakangan dapat menerima data. Setiap node berisi data harus mendapat giliran maksimal setelah dua giliran node lain. Kebijakan pengulangan ini adalah adaptasi gameplay.
- Jika tidak ada data, kirim heartbeat tiap 2 detik. Sisipkan heartbeat setiap 5 detik pada slot berikutnya bila aliran aktif. Heartbeat menjaga tautan dan tidak dihitung sebagai laporan sensor.
- Serialisasikan payload JSON UTF-8 dan gunakan CRC-32 IEEE atas byte payload. Format frame game mengikuti pola @SIK|CRC32_8HEX|JSON diakhiri LF. Validasi skema dan CRC sebelum memperbarui state. Ini simulasi semantik, interoperabilitas byte dengan perangkat belum menjadi syarat.
- Sebelum frame valid pertama gunakan WAITING. Sejak frame valid terakhir, CONNECTED jika umur <3 detik, DEGRADED jika 3 hingga kurang dari 6 detik, DISCONNECTED mulai 6 detik. Frame valid berikut memulihkan koneksi.
- Balasan status UAV setiap 3 detik pada slot kosong memakai model balik SiK. Setelah 10 detik tanpa balasan baru, tandai status balasan usang. ACK ini hanya bukti penerimaan di UAV. Pada profil RX-only nonaktifkan balasan dan tampilkan N/A.
- Simpan satu laporan terbaru per node di UAV. Transmisi ulang versi lama tidak mengubah waktu pembuatan. Catatan yang sudah dikonfirmasi tetap tersedia pada riwayat.

### 5.4 Hop 3 — pengiriman hibrida

Gunakan gateway skenario di posko. Profil MVP tidak mengasumsikan perangkat RF tertentu. Definisikan link aktif bila UAV sudah terbang, jarak 3D ke antena posko setinggi 6 m ≤110 m, LOS terbuka, dan tidak ada pemadaman. Gunakan jarak keluar 120 m untuk mengurangi pergantian cepat. Tampilkan status, jarak dan alasan kegagalan. RSSI dan SNR Hop 3 tetap N/A.

1. Saat aktif, kirim satu laporan tertunda per detik dengan round-robin. Pilih VICTIM pertama bila tenggat khusus aktif. Setelah giliran prioritas, layani node lain agar setiap node tetap mendapat giliran. Kunci versi yang sedang dikirim sampai selesai atau timeout. Pembaruan baru menggantikan hanya versi yang masih menunggu pada node yang sama.
2. Server menerima setelah 250 ms jika link masih aktif. Catat kunci unik, waktu ingest dan jalur. Kirim ACK setelah 250 ms berikutnya. Jika hubungan putus sebelum ingest, pertahankan antrean. Bila ACK hilang, ulang kunci sama setelah timeout 2 detik. Server membalas duplikat tanpa menambah progres atau menimpa waktu awal.
3. Bila jalur wireless putus, UAV tetap membawa data. Setelah mendarat di pad radius 12 m, mulai penyerahan lokal otomatis selama 2 detik. Salin laporan terbaru yang belum diterima dan rekonsiliasi ACK yang hilang. Jika lepas landas lebih awal, batalkan penyerahan tanpa menghapus data. Fitur ini tetap aktif saat pemadaman Hop 3.
4. Simpan riwayat ingest per node. Kondisi menang membaca buku server. UI UAV boleh menampilkan PENDING ACK hingga ACK. Saat misi berakhir, layar hasil memakai catatan server meskipun ACK terakhir belum tiba. Jika server belum menerima laporan wajib, misi belum selesai.

| Keadaan | Pesan pemain | Tindakan yang tersedia |
|---|---|---|
| Node hilang setelah akuisisi | CACHED · Age 18 s | Lanjutkan atau kunjungi ulang |
| UAV belum menerima | WAITING FOR SiK | Ubah posisi/ketinggian UAV |
| Sudah di UAV | ON UAV | Cari akses posko atau kembali |
| Server menerima, balasan hilang | PENDING ACK | Tunggu atau ulang otomatis |
| ACK valid | DELIVERED | Periksa node tersisa |

**Contoh sesi uji.** N1 versi 12 diterima UGV pada detik 10, menjadi STALE pada detik 13, dan diterima UAV pada detik 25. Tetapkan waktu sampel detik 9. Jika ingest terjadi pada detik 50, umur untuk skor 41 detik. ACK yang baru datang pada detik 53 tidak mengubahnya. Versi 12 yang dikirim dua kali hanya memberi satu entri server.

## 6. Statistik dan evaluasi

Pisahkan setiap node dan boot untuk Wi-Fi, lalu setiap sesi UGV dan UAV untuk SiK. PDR observasi = 100 × paket unik diterima / (sequence tertinggi − sequence pertama dalam jendela + 1). PLR = 100 − PDR untuk jendela sama. Tandai N/A jika belum ada paket. Gunakan bitmap 32 posisi untuk duplikasi. Paket lama di luar jendela dicatat terpisah. Paket terlambat yang masih unik dapat memperbaiki PDR tanpa mengganti cache.

Throughput = 8 × byte payload unik / durasi observasi dalam detik. IAT adalah selang antara dua kedatangan unik, variasi IAT adalah selisih absolut dua IAT berturut-turut. Jangan tampilkan hasil tanpa cukup sampel. Pisahkan frame heartbeat dari hitungan laporan. Untuk waktu tempuh, gunakan label Simulation Time. Jangan mengklaim OWD terukur. Garis grafik berhenti pada celah sumber.

### Aturan skor v2

Rumusnya sama dengan v1. Nomor versi naik karena laju kendaraan dan batas waktu berubah, sehingga skor lama tidak dibandingkan dengan yang baru. Hasil v1 di simpanan tetap utuh.

Semua komponen dibatasi 0–100. T adalah durasi misi dan D batas waktu, dalam detik. Hitung sebelum pembulatan.

| Komponen | Bobot | Definisi |
|---|---:|---|
| C · kelengkapan | 40% | 100 × jumlah node wajib dengan laporan memenuhi syarat di server / jumlah node wajib |
| F · kebaruan | 20% | Rata-rata nilai per node wajib. Pilih versi paling baru yang memenuhi syarat. Nilai = 100 × max(0, 1 − umur saat ingest / 180 detik). Node tanpa laporan bernilai 0. |
| Q · komunikasi | 15% | Rata-rata dari dua nilai, yaitu rerata PDR observasi Wi-Fi per node wajib dan PDR SiK. Ambil sesi aktif. Kontribusi tanpa observasi bernilai 0 untuk skor saja. UI statistik tetap N/A. |
| E · efisiensi | 15% | 0,5 × 100 × (1 − T/D) + 0,5 × rerata persen energi akhir UGV dan UAV |
| S · keselamatan | 10% | 100 dikurangi 5 per tabrakan dan 10 per pemulihan. Hitung satu tabrakan saat kontak dimulai, tunggu kontak berakhir dan 2 detik sebelum menghitung lagi. |

Skor = round(0,40C + 0,20F + 0,15Q + 0,15E + 0,10S). Gunakan peringkat S mulai 95, A mulai 85, B mulai 75, C mulai 60, D di bawah 60. Contoh fixture komponen 100, 82, 91, 76, 95 menghasilkan 90,95 lalu 91 atau A. Jika tujuan wajib gagal, tampilkan Mission Failed dengan skor diagnostik tanpa peringkat dan tanpa membuka sektor. STALE sendiri tidak menggagalkan misi.

## 7. Bahasa visual, HUD dan suara

Gunakan aset 3D orisinal. Jadikan Art of Rally acuan keterbacaan lanskap dan Overland acuan komposisi reruntuhan. Gunakan bentuk sederhana, atap genteng, petak sawah, vegetasi tropis, bayangan lembut dan sedikit variasi warna permukaan. Hindari mereproduksi peta atau aset referensi. Kendaraan harus terlihat dari kamera permainan dan dikenali melalui siluet.

| Elemen | Arahan |
|---|---|
| Kamera | Orthographic, tampilan 2.5D. Sudut turun terhadap horizontal 52° UGV, 60° multirotor, 65° fixed-wing, 90° peta. Lebar dunia terlihat awal 64, 120 dan 260 m pada 16:9. Pada potret, angka yang sama dihitung dari sisi layar yang lebih pendek. |
| Pelacakan | Kamera mengikuti mulus, mendahului arah kecepatan fixed-wing sekitar 1 detik. Bangunan yang menutup kendaraan dibuat transparan lokal tanpa mengubah radio. |
| Warna | Hutan #7D9067, rumput #B7C08B, jalan #CEB68E, atap #AA7860, beton #92978C, air #597D87. HUD #202823, sinyal #C4F542, peringatan #E5B45E, putus #C96059. |
| Huruf | Montserrat untuk nama, Inter untuk antarmuka, JetBrains Mono untuk telemetri. Gunakan aset berlisensi lokal atau fallback sistem. |
| HUD | Tujuan dan waktu kiri atas, minimap kanan atas, energi dan kecepatan kiri bawah, link aktif kanan bawah. Tiga ikon node di tengah bawah dengan tahap pengiriman. Pada mobile pindahkan status di atas kontrol ibu jari. |
| Overlay | Normal, cakupan dan jaringan. Cakupan menampilkan sampel yang dijelajahi dalam sel 5 m dengan waktu serta ketinggian. Area belum diamati tetap kosong. Jaringan menampilkan garis berarah, putus-putus saat terganggu dan identitas hop. |
| Panel teknis | Pilih node dan hop. Sajikan jarak 2D/3D, RSSI, SNR, PDR, PLR, throughput, IAT, CRC, zona, sequence dan umur sesuai ketersediaan. Label SIMULATED selalu terlihat. |

Gunakan suara motor yang mengikuti kelajuan, angin ringan, bunyi singkat berbeda untuk akuisisi, putus, pulih dan konfirmasi. Batasi notifikasi berulang per tautan hingga satu setiap tiga detik. Sertakan indikator teks setara. P1 mencakup identitas suara orisinal, musik adaptif ringkas dan efek spasial sesuai DESIGN.md. Album penuh di luar MVP. Pengaturan mencakup volume efek, senyap, gerak terbatas, bantuan tutorial dan kualitas grafis.

## 8. Uji permainan dan penyetelan

- **Rute A.** Terbangkan UAV dan tahan di area terbuka dekat posko. Jalankan UGV ke tiga node. Periksa relay parsial dan penambahan progres posko tanpa menunggu pemain berganti kendali.
- **Rute B.** Kumpulkan tiga laporan sebelum menerbangkan UAV. Matikan Hop 3 melalui fixture. Terima data cache lewat SiK, kembali, mendarat dan tunggu penyerahan lokal. Periksa tidak ada laporan ganda.
- **Rute C.** Hilangkan SiK setelah satu laporan. Pastikan UGV masih memperbarui cache, status berubah sesuai waktu, lalu pulih tanpa reset run.
- **Rute D.** Terbangkan fixed-wing di M04, aktifkan loiter, pindah ke UGV dan pantau lintasan. Ulang dengan energi rendah dan periksa peringatan kembali.

Catat waktu ke paket pertama, waktu ke konfirmasi pertama, jumlah pergantian kendaraan, durasi tanpa progres, rute dan alasan gagal. Gunakan log lokal. Jika pemain berhenti karena tidak memahami tujuan, perbaiki petunjuk. Jika satu posisi selalu memenangkan seluruh misi tanpa pilihan, ubah tata letak dan prioritas data. Jangan mengubah koefisien terkalibrasi demi skor.

**Kriteria siap ditinjau.** Tunjukkan satu rekaman sesi sukses lewat setiap jalur, satu kegagalan yang dapat dijelaskan, laporan per hop, dan hasil matriks uji PRD sesuai tahap. Semua angka rancangan tetap dapat disetel sampai diuji pada perangkat dan pemain sasaran.

## 9. Pengalaman audiovisual v1.1

Semua nama kontrol yang ditulis deskriptif dalam tabel di atas harus dipetakan ke katalog Inggris pada [DESIGN.md](DESIGN.md). Kalimat tutorial tetap berbahasa Indonesia. Label primer hasil adalah Mission Complete atau Mission Failed. Gunakan nama SANCHAR dan tagline Every Signal Matters. Pertahankan logo master. Jangan menjadikan tagline sebagai bagian baru dari berkas master.

M01 dimulai dengan suara lapangan dan putaran motor dekat tanah. Setelah laporan valid pertama, satu lapisan harmoni masuk. Saat beralih ke UAV, persepsi ruang melebar seiring kamera naik. Bila SiK terputus, lapisan komunikasi menghilang tetapi suara kendaraan tetap berjalan. Hanya ingest unik pertama per tujuan yang dapat memicu perkembangan musik. Penutup penuh mengikuti event kemenangan sekali per run. Jika ACK terakhir tertunda, gunakan Mission Report untuk menjelaskan bahwa server sudah mencatat laporan. Detail mix, aksesibilitas dan uji dengar mengikuti DESIGN.

Dalam P0 gunakan model sederhana dan event audio teruji tanpa mengklaim aset final tersedia. Pada P1 semua aset resmi dan interaksi audio harus lulus T16–T18. [RF_MODEL.md](RF_MODEL.md) merinci fixture untuk pemutusan dan pemulihan. [ARCHITECTURE.md](ARCHITECTURE.md) mengatur kontrak runtime.
