# SANCHAR • Sistem visual, bahasa dan audio

Versi 1.5.3 · Every Signal Matters. · Berlaku untuk web PC (lanskap) dan ponsel (potret dan lanskap).

## 1. Identitas dan komposisi

Pemandangan pertama memperlihatkan desa tropis yang rusak tetapi masih dapat dikenali. Jalan tanah terang memandu mata dari posko ke sekolah. Klinik berada di balik dinding yang mengganggu komunikasi. Saat kamera naik, pemain memahami mengapa pemindahan UAV mengubah kualitas link. Gunakan bentuk sederhana dan bayangan untuk membangun kedalaman.

**Satu dunia, satu bahan.** Dunia 3D selalu terlihat. Semua layar memakai bayangan hitam transparan (carbon 66–90%) di belakang teks. Tidak ada halaman putih, dan tidak ada panel pekat yang menutup permainan berjalan.

Pertahankan siluet serta ruang kosong seperti diorama. Ambil inspirasi dari keterbacaan lanskap Art of Rally dan penceritaan melalui lingkungan Overland. Semua geometri, tekstur, tata letak dan animasi harus orisinal atau berlisensi. Hindari latar statis yang digeser, panel kaca bertumpuk, gradien neon, crosshair militer, grid dekoratif, ikon emoji dan efek glitch acak.

Gunakan master SANCHAR resmi sesuai [ASSET_GUIDE.md](ASSET_GUIDE.md). Tempatkan logo utuh dan satu tagline sebagai teks terpisah pada layar judul. Jika master memuat descriptor, pilih varian resmi lain bila ada. Jangan memotong atau menimpa tulisan master. Jangan mengulang wordmark di samping lockup yang sudah memuat nama. Ukuran awal lockup 220–340 px desktop dan 152–220 px mobile. Utamakan ketentuan master untuk clear space dan kontras. Di atas menu gelap pakai varian putih, yang dibuat mekanis dari master dengan bentuk dan rasio sama.

## 2. Token visual

Definisikan satu sumber token tema. Gunakan CSS custom properties untuk HUD dan nilai sama pada material dunia. Warna objek dunia tidak harus mendekati warna status UI.

| Token | Nilai | Penggunaan |
|---|---|---|
| forest / grass | #7D9067 / #B7C08B | Tajuk, sawah, bahu jalan |
| road / roof | #CEB68E / #AA7860 | Arah rute dan atap genteng |
| rubble / water | #92978C / #597D87 | Beton rusak, sungai |
| carbon / panel | #0D0E0D / #202823 | Latar gelap dan alas teks |
| ink / muted | #F6F5F0 / #C6D0C8 | Teks utama dan sekunder |
| signal | #C4F542 | Kendaraan aktif, fokus, aksi utama dengan teks carbon |
| warning / loss | #E5B45E / #C96059 | Ikon dan garis. Untuk pesan gunakan ink pada panel. |
| air | #EFECE2 | Jejak udara dan arah relay (putih hangat) |

- Grid 4 px. Gunakan jarak 4, 8, 12, 16, 24, 32 dan 48 px. Radius panel 8 px, tombol 6 px. Batasi elevasi ke dua tingkat. Gunakan garis tipis untuk pemisah atau outline fokus 2 px dengan offset 2 px.
- Inter untuk UI dan paragraf, JetBrains Mono dengan angka tabular untuk nilai, Montserrat hanya bila panduan logo mengizinkan tipografi pendamping. Jangan mengetik ulang wordmark sebagai pengganti master. Fallback system-ui dan monospace.
- Ukuran desktop/mobile dalam px CSS. Judul layar 36/26, judul panel 20/18, deskripsi 16/14 dengan line-height 1,45, kontrol 15/14, metrik 18/16, label 12/12. Batasi uraian sekitar 60 karakter per baris. Gunakan px sebagai acuan lalu dukung pembesaran teks.
- Target kontras teks biasa 4,5:1 dan grafis penting 3:1. Uji pada sawah terang maupun bayangan. Pasangkan warna dengan ikon, bentuk garis dan teks. Angka yang belum tersedia memakai N/A. Hindari angka yang berubah lebar.

## 3. Kamera, cahaya dan kendaraan

Gunakan kamera orthographic dengan pandangan tetap yang diputar 30° dari utara. Panah N di minimap dan peta menunjukkan arahnya. Sudut turun UGV 52°, multirotor 60°, fixed-wing 65°, peta 90°. Lebar tampilan awal 64/120/260 m pada 16:9. Pertahankan rentang sisi terpendek pada semua rasio, termasuk potret. Gunakan target halus dengan waktu respons sekitar 150 ms. Kamera melihat ke depan dan sedikit melebar sesuai kelajuan. Peralihan kendaraan 600 ms ease-in-out tanpa layar hitam. Reduced Motion menghilangkan perpindahan interpolasi, guncangan dan parallax.

Cahaya hangat dari kiri atas, ambient langit lembut, `NeutralToneMapping` + IBL `RoomEnvironment`, tekstur prosedural ruang-dunia pada tanah/bangunan/dedaunan, bayangan lunak (`PCFShadowMap`), dan bayangan kontak lembut di bawah UGV, nadir UAV, bangunan, pohon, semak, dan batu. Bayangan kontak tetap ada pada grafis Low yang tidak memakai shadow map. Genteng, bata yang terbuka, noda tembok, rumput, dan kerikil berasal dari satu tekstur derau yang dibuat saat muat. Detailnya memudar menurut ukuran piksel di tanah, sehingga tidak berkilau saat kamera menjauh. Gunakan satu arah matahari untuk semua objek. Turunkan detail bayangan sebelum mengurangi keterbacaan kendaraan. Saat bingkai sering terlewat, resolusi dunia 3D turun bertahap ke 85% lalu 72%, dan pulih setelah lancar. HUD tidak terpengaruh. Atmosfer berkabut tipis hanya untuk latar jauh. Hindari bloom di HUD. Sungai mengalir animasi ke hilir, laut berombak ke pantai, dan genangan air mengilap dengan riak organik sehingga tidak pernah tersamarkan sebagai jalan.

**Waktu dan cuaca.** Tetes hujan menempati dunia dan jatuh sejajar. Arahnya mengikuti angin perlahan, sehingga zoom kamera dan embusan sesaat tidak membuat tirai hujan berayun. Sunset memakai cahaya jingga rendah dengan bayangan panjang, malam biru dengan batas cahaya minimum agar jalan terbaca tanpa lampu, sunrise dari ungu ke emas dengan kabut lembah. Lampu UGV, lampu navigasi dan sorot UAV, suar node, posko, lentera, dan jendela menyala menurut kegelapan. Tepi cahaya selalu memudar, tanpa cakram bertepi keras. Hujan menampilkan garis hujan, percikan, tanah basah, dan riak. Kilat berupa satu pudaran tanpa kedipan berulang, dan Reduced Motion meniadakannya. HUD menampilkan cuaca dan panah angin menurut arah layar, hanya bila misi memilikinya.

| Objek | Identitas dari jauh | Gerak dan interaksi |
|---|---|---|
| UGV | Badan kotak terang, empat roda gelap, antena lentur, lampu rem, dan tanda arah | Roda depan membelok, badan miring saat tikungan, antena melentur mengikuti akselerasi/guncangan, debu dan jejak ban saat selip, melambat (0,55×) dengan percikan air dan riak ombak di genangan, cipratan lumpur dan potongan batang padi saat melintasi sawah, hentakan suspensi depan-belakang di lubang retakan gempa, tenggelam dengan cipratan/buih saat masuk sungai atau laut (memicu gagal/ulang dari awal), serpihan/percikan/recoil bodi saat benturan, pita tipis saat Boost |
| Multirotor | Empat lengan dan bayangan rotor | Pitch ringan ketika berakselerasi, bayangan kontak nadir menandai posisi horizontal, pusaran angin rotor (downwash shader + hembusan melingkar) terbatas di bawah 20 m AGL atas tanah, sawah, atau air |
| Fixed-wing | Sayap panjang dan ekor jelas | Bank mengikuti kurva belok, jejak ujung sayap tipis saat melaju cepat atau menikung, lintasan proyeksi ketika loiter |
| Sensor | Tiang pendek dengan badge N1/N2/N3 dan LED aktif | Satu pulsa pada paket valid pertama |
| Posko | Tenda, menara kisi dengan dua antena Yagi dan lampu berkedip, serta pad dengan tanda yang tegas | Antena berputar mengikuti UAV yang terbang. Arah ini hanya tampilan: link posko tetap aturan skenario di GDD §5.4. Lingkar pendekatan hanya muncul saat relevan |

Detail kehidupan ambient ringan (burung, dedaunan tertiup angin, bayangan awan, asap dapur, bendera posko, dan kunang-kunang malam) aktif di seluruh peta saat Reduced Motion nonaktif.

Bangunan yang menutup pemain memudar lokal sekitar 150 ms. Collider serta volume RF tetap identik. Beri penanda tepi layar bila target di luar layar, jangan tampilkan posisi sensor presisi sebelum ditemukan.

## 4. Spesifikasi layar

Training berdampingan dengan Mission Select. First Signal menyediakan pilihan UAV, pilihan suasana, dan tiga pengantar singkat. Saat layar pendek, tombol awal tetap didahulukan. Panel samping memakai scrim gradien penuh setinggi layar agar transisi ke dunia 3D mulus tanpa tepi keras; daftar panjang (Mission Select, Field Guide) digulir di dalam kontainer dengan gradien pudar bawah tanpa bilah gulir. Saat lembar jeda, panduan, atau hasil terbuka, sembunyikan kontrol dan penanda HUD di belakangnya. Pertahankan dunia 3D dan label sumber.

Tombol panah atau H meringkas rincian misi dan petunjuk sambil mempertahankan waktu serta progres ringkas (0/3 atau 0/7) dengan ruang yang seimbang. Pada layar sentuh, dek kendaraan berada di sisi kanan: berdiri di atas tombol aksi pada potret, dan di sebelah kirinya pada lanskap. Ringkasan link menjadi pil kecil di bawah panel misi. Pada ponsel kecil, panel hidup mendapat ruang dari rincian misi. Briefing menaruh catatan misi dan Bonus ke popover `Notes & Bonus` agar `Required Objectives` tetap proporsional dengan panel lain. Scrim atas dan bawah Briefing memudar mulus ke peta. Telemetry selalu menampilkan status hop dan jalur pandang (LOS Clear atau Blocked · Trees/Building/Hill), empat metrik per tab kategori (Signal, Quality, Traffic, Packets/Reply), tab Graph pada layar ringkas, kartu penjelasan per metrik dengan warna N/A netral, area grafik stabil pada desktop, serta panduan satu baris yang selalu utuh. Saat panel terbuka, penanda overlay disembunyikan agar tidak membayang di belakang panel. Animasi panel, tab, dialog, dan lembar memakai transisi GPU-composited halus serta menghormati `prefers-reduced-motion` dan pengaturan `Reduced Motion`. Badge tepi minimap dirapikan agar tidak saling bertumpuk. Kendali tetap aktif.

Detail lingkungan memakai gaya low-poly yang sama. Alur air, pasir dan rumpun tepi sungai mengikuti batas air. Genangan air memakai tepi lumpur basah yang memudar halus ke tanah, riak angin memanjang, serta rumpun alang-alang, batu basah, dan daun teratai di tepinya. Retakan rambut pascagempa tersebar jarang di tanah terbuka, sementara lubang jalan dangkal mengikuti bekas roda tanpa merusak keterbacaan jalan. Kerikil menandai bahu jalan. Detail atap, panel surya dan ventilasi tidak menambah penghalang radio maupun fisika.

| Layar | Hierarki dan aksi |
|---|---|
| Layar muat | Rantai sensor, UGV, UAV, dan posko di depan siluet bukit. Setiap tahap muat menyalakan satu hop, dan paket bergerak pada hop yang sedang berjalan. Kiat dan istilah dalam permainan berganti tiap 5 detik. Setelah siap, ketukan atau tombol apa pun melewati sisa animasi. Bila unduhan gagal, tersedia Reload. |
| Title | Saat berpindah ke Training atau kembali, latar lama terus bergerak sampai dunia baru siap, lalu silang pudar. Sektor acak mengisi layar, dan UGV menyusuri rutenya dengan simulasi yang sama seperti permainan. Suasana siang, sunset, malam, sunrise, hujan, dan badai masing-masing muncul sekali per putaran, berganti tiap 14 detik lewat silang pudar 1,5 detik. Pergantian hanya terjadi di Title. Reduced Motion memakai satu bidikan diam tanpa pergantian. Lockup putih dan aksi berada di bayangan yang memudar ke lanskap, tanpa tepi keras. Potret menaruh adegan di atas aksi. Aksi utama menyebut misi yang dibuka: Start, Continue, atau Replay bila semua selesai. Tanpa kartu statistik, tanpa gulir pada teks 100%. |
| Mission Select | Peta sektor, status Locked/Available/Complete, nama Inggris, satu paragraf alasan penguncian atau konteks Indonesia. |
| Briefing | Peta misi utuh mengisi layar: geser dengan tetikus, jari, atau tombol panah, perbesar dengan roda, cubitan, atau tombol. Garis lime utuh adalah jalan UGV, garis putih putus-putus adalah penerbangan ke posko. Di atas: judul dan syarat. Di bawah: langkah rute yang dapat diklik, Preview Route, Required Objectives, kondisi khusus, Bonus, pilihan UAV, Controls sesuai UAV, Deploy UGV. Label yang titiknya berada di balik teks disembunyikan. |
| Gameplay | Dunia mengambil ruang utama. Kiri atas tujuan dan waktu, kanan atas minimap, kiri bawah kendaraan, tengah bawah tiga node, kanan bawah link. Badge SIMULATED selalu terlihat selama sesi. |
| Vehicle Switch | Pilihan UGV dan UAV misi, energi, status Parked/Hover/Loiter. Tombol Take Off, Land, Approach atau Recover sesuai konteks. |
| Tactical Map | Panel transparan di sisi kanan, di potret tepat di bawah panel misi. Permainan tetap berjalan dan kamera menggeser kendaraan ke bidang yang bebas. Legenda dan jejak. Cakupan yang belum dikunjungi kosong. |
| Telemetry | Panel transparan yang sama, grafik 90 detik terakhir. Dari Mission Report tampil penuh untuk seluruh sesi. Pemilih hop dan node, metrik beserta satuan, keterangan singkat, status sumber. Tidak menyambungkan grafik melewati celah. |
| Pause | Resume, Retry, Settings, Exit Mission. Konfirmasi keluar jika progres sesi akan hilang. |
| Mission Report | Mission Complete atau Mission Failed, alasan Indonesia, Delivered, Score, Rank, Route, Telemetry, Export, Retry, Next Mission. Kegagalan tanpa rank. |
| Settings | Master Volume, Music, SFX, Ambience, Mute, Reduced Motion, Graphics, Replay Tutorial, Reset Progress. Konfirmasi reset. |

### Tata letak adaptif

Panel peta dan telemetri tidak menimpa panel misi, dek, atau tombol aksi pada setiap ukuran. Pada ponsel mendatar yang sempit, kendaraan digambar di bawah panel misi. Briefing pada layar pendek menyingkat cerita dan bonus agar peta tetap mendapat ruang.

Desktop mulai 1.024 px dengan tinggi minimal 540 px memakai margin 24 px dan minimap 144 px. Layar lainnya memakai margin 12 px ditambah safe area, minimap 84 px, joystick 106–138 px di kiri bawah dan aksi 54–68 px di kanan bawah. Ukurannya diatur oleh `--stick` dan `--btn` di blok Kendali sentuh pada style.css. Target sentuh minimal 44 × 44 px dengan sela 8 px. Jangan menutupi pusat layar. Pada tinggi ≤390 px gunakan minimap 72 px, ikon node dalam satu baris, ringkas angka sekunder ke Telemetry, dan tampilkan satu petunjuk di bawah tujuan. Panel panjang dapat digulir. HUD utama tidak menggulir seluruh halaman.

Potret memakai tiga lapis: panel misi selebar layar di atas (waktu, tiga rel node, tombol overlay, telemetri dan jeda), dunia di tengah, lalu kendali di kedua sisi bawah (joystick kiri, tombol aksi dan `#context` di kanan, dek kendaraan berdiri di atasnya). Bagian tengah bawah dibiarkan kosong. Rincian node hanya memakai rel dan status, tanpa nama. Tombol zoom Briefing (`+`, `−`, fit) selalu disusun vertikal di tepi layar agar peta utama tidak tertutup. Kendaraan aktif berada di bidang yang tidak tertutup HUD. Nama overlay menggantikan judul misi. Rotasi menata ulang layar tanpa jeda.

Joystick, Boost, Brake, dan Loiter memakai kaca gelap dan garis tipis yang sama dengan panel HUD, tanpa gradien, garis tebal, atau bingkai berwarna. Joystick memuat empat panah samar dan ikon kendaraan aktif, dan busur lime tipis muncul saat didorong. Boost ditandai ikon lime dan cincin muatan tipis. Brake netral dan baru bernuansa loss saat ditekan.

Rel node adalah tanda khas HUD: empat titik Sensor, UGV, UAV, Basecamp. Titik terisi adalah lokasi laporan yang sedang dikejar, garis utuh adalah link yang hidup. Bentuk yang sama dipakai di laporan akhir.

Tujuan dan paket dipisahkan. Setelah tujuan node tercapai, centang, DELIVERED, dan rel penuh bertahan. Baris kedua yang redup menampilkan paket terbaru: NEW ON UAV, PENDING ACK, atau ACK RECEIVED. Sebelum tercapai hanya tahap paket yang tampil.

Pada tata letak ringkas, panel tiga link menjadi satu baris yang mengikuti pekerjaan: Wi-Fi saat mencari laporan, SiK saat laporan menunggu diambil UAV, Basecamp saat laporan dibawa. Pilihan hanya bergantung pada letak laporan dan kendaraan aktif, tidak pada RSSI. Basecamp menampilkan jarak, bukan dBm. Ketukan membuka Telemetry pada tab yang sama.

Uji 667×375, 844×390, 375×667, 390×844, 1280×720 serta layar ultrawide. Fokus keyboard terlihat dan kembali ke pemicu setelah panel ditutup.

### Status informasi

Gunakan dua baris terpisah di detail node. Link menggambarkan kondisi sekarang. Delivery mencatat lokasi laporan dan versinya. Contoh DISCONNECTED bersamaan dengan CACHED tetap valid. Pada laporan lebih baru yang belum tiba, tunjukkan versi terakhir diterima posko di detail. Jangan menghapus pencapaian sebelumnya. Setiap event unik mengubah indikator satu kali. Gunakan garis utuh untuk link aktif, putus-putus untuk gangguan, ikon silang untuk terputus. Mode Normal, Coverage dan Network dapat diputar melalui R.

## 5. Kebijakan bahasa

Satu antarmuka dwibahasa tetap. Menu, tab, tombol, nama misi, label data, status, singkatan, istilah radio dan tagline memakai bahasa Inggris. Kalimat penjelasan, tutorial, tujuan berbentuk kalimat, pesan kesalahan, narasi serta alasan kegagalan memakai bahasa Indonesia yang wajar. Hindari terjemahan berdampingan dan kalimat campuran yang tidak perlu. Pertahankan kapitalisasi Wi-Fi, SiK, RSSI, PDR, PLR, Throughput dan CRC-32. Gunakan tanda minus yang jelas, spasi sebelum satuan, contoh −73 dBm, 433 MHz dan 20 m/s. Label teknis memakai titik desimal. Prosa Indonesia memakai koma desimal.

| Kunci | Judul atau kontrol | Isi |
|---|---|---|
| intro | First Contact | Jaringan desa terputus setelah gempa. Kumpulkan laporan dari tiga sensor dan kirimkan ke posko. |
| stale | STALE | Data terakhir masih tersimpan. Dekati sensor untuk memperoleh pembaruan. |
| link | Link Lost | Bangunan menghalangi jalur sinyal. Coba naikkan UAV atau geser ke area terbuka. |
| carry | ON UAV | Laporan sudah ada di UAV. Dekati posko atau mendarat untuk menyerahkannya. |
| ack | PENDING ACK | UAV sedang menunggu konfirmasi dari posko. |
| fail | Mission Failed | Waktu habis sebelum posko menerima laporan dari klinik. |
| reset | Reset Progress / Cancel | Semua skor dan sektor yang terbuka di perangkat ini akan dihapus. |
| source | SIMULATED · SYNTHETIC | Nilai berasal dari model simulasi dan belum dikalibrasi dengan pengukuran lapangan. |

Gunakan pesan penghalang hanya jika raycast membuktikannya. Jika penyebab belum diketahui, gunakan “Belum ada paket baru. Periksa posisi kedua kendaraan.” Katalog terpusat memisahkan label dan description. Tandai lang=en dan lang=id sesuai fragmen. Uji key hilang, plural, teks panjang, satuan, N/A, dan pembaca layar. Umumkan transisi penting saja.

## 6. Arahan suara — skala besar, detail dekat

Pulsa musik dimulai saat laporan Wi-Fi pertama diterima. Putusnya SiK saat UAV sudah mendarat tidak membunyikan alarm. Retry membersihkan riwayat isyarat dan lapisan musik. Musik penutup mengikuti volume Music dan isyarat penutup mengikuti SFX. Filter bunyi ban mengikuti jalan, tanah, air dan tingkat selip.

Tujuan emosional M01 ialah bergerak dari ruang desa yang sunyi ke rasa lega saat jaringan kembali berfungsi. Bangun kemegahan dengan rentang dinamika dan perubahan ruang. Sisakan keheningan agar suara kecil yang menandai paket pertama bermakna. Hindari dentuman trailer, riser berulang, arpeggio stok, suara robot, sirene konstan dan bunyi sukses yang sama untuk semua tindakan.

**Identitas orisinal.** Gabungkan ketukan kayu kering dekat, resonansi logam bernada lembut dengan ekor pendek, dan harmoni senar serta brass rendah yang membuka ruang saat tujuan tercapai. Pilih satu karakter resonansi yang dapat dikenali pada logo, relay dan penutup. Gunakan tekstur angin, gesekan daun, motor dan permukaan jalan yang direkam atau dibuat khusus. Jangan memakai rekaman penderitaan manusia sebagai dekorasi. Jangan menyalin musik referensi.

| Event | Desain dan durasi awal | Aturan |
|---|---|---|
| Start | Dua impuls dekat, resonansi menyebar, ekor 2,5 detik | Satu kali setelah interaksi pengguna. Jangan menunda menu. |
| UGV moving | Ban, kerikil, motor halus, perubahan beban saat menanjak | Crossfade idle dan drive. Hindari nada statis berulang. |
| Rain, thunder, night | Lapisan hujan, guntur yang tertunda menurut jarak, jangkrik malam | Masuk Ambience, tidak menutupi isyarat radio. |
| First valid sample | Ketuk kayu tunggal 120 ms | Sekali per node per run. Paket reguler diam. |
| Take Off | Rotor bertumbuh dan ruang melebar 1,2 detik | Ikuti gerak aktual. Jangan ubah musik setiap ganti kamera. |
| SiK received | Resonansi logam pendek 260 ms | Pertama per node di UAV. Berbeda jelas dari konfirmasi posko. |
| Link Lost / Restored | Lapisan komunikasi menyusut, lalu dua impuls halus saat pulih | Hanya transisi terkonfirmasi. Cooldown 3 detik per tautan. |
| Server ingest | Harmoni bertambah satu lapis dalam 800 ms | Sekali per tujuan baru. Tidak mengklaim balasan ACK telah tiba. |
| Low Energy | Dua impuls tumpul dengan indikator visual | Sekali saat melintasi setiap ambang. |
| Mission Complete | Ruang terbuka, senar lebar dan brass lembut 5–7 detik | Sekali. Gantikan bunyi ingest terakhir. |
| Mission Failed | Harmoni berakhir tenang dalam 2 detik | Tanpa ledakan atau ejekan. Sisakan ambience. |

### Musik adaptif dan mix

Siapkan tiga stem sejajar dengan awal, panjang dan titik loop identik. Lapisan dasar senar tipis, tekstur pulsa, dan harmoni luas. Sasaran awal 72 BPM, 4/4, 16 birama atau 53,33 detik per loop. Gunakan master asli dengan stem asli bila tersedia. Jika hanya ada stereo mix, buat variasi yang kompatibel atau crossfade ambience terpisah dan catat keterbatasan. Jangan menganggap hasil stereo sebagai stem terisolasi.

Mulai lapisan dasar setelah deployment. Buka pulsa saat cache pertama. Lebarkan harmoni setelah server mencatat dua tujuan. Pulsa melemah saat SiK putus dan kembali perlahan setelah pulih. Sinkronkan musik ke batas birama dengan audio clock. Efek kontrol harus langsung terdengar. Musik tidak mengubah tick simulasi.

Graf audio memakai Master dengan Music, Ambience dan SFX. SFX mencakup Vehicle, UI dan Alerts. Prioritaskan peringatan kritis, lalu konfirmasi, gerak, ambience. Awal mix Master 80%, Music 45%, SFX 75%, Ambience 55%. Redam musik dan motor sekitar 4 dB selama pesan penting dengan attack 50 ms dan release 450 ms. Batasi suara serentak awal 12 mobile dan 24 desktop. Buang dekorasi lebih dahulu. Pertahankan informasi penting di kanal tengah. Hindari ketergantungan pada sub-bass. Target puncak hasil render ≤ −1 dBTP bila meter tersedia. Jangan mengklaim hasil tanpa pengukuran.

Pause meredam suara dunia dalam 100 ms lalu menghentikan transport dunia. UI tetap dapat terdengar kecuali mute. Resume mempertahankan posisi loop. Retry menghentikan seluruh sumber lama, memutus listener lama dan menghapus jadwal musik terdahulu. Kegagalan decode tetap memungkinkan permainan dengan indikator visual.

### Review artistik P1

1. Bandingkan frame Title, UGV, UAV, Coverage, Lost Link dan Mission Report pada desktop serta ponsel. Periksa fokus mata, label, tepi layar, logo, dan skala kendaraan.
2. Dengarkan satu sesi dengan headphone, lalu speaker ponsel mono. Uji peralihan tenang–sibuk, tiga kegagalan beruntun, pengiriman ulang, akhir misi dan retry. Periksa klik pada batas loop dan penumpukan motor.
3. Putar efek akuisisi, relay dan posko tanpa gambar kepada penguji setelah tutorial. Target awal empat dari lima penguji membedakan ketiganya. Jalankan kembali dengan mute. Semua tujuan harus tetap terbaca.
4. Simpan bukti dan revisi spesifik. Jika musik menutupi radio, kurangi kepadatan atau gain sebelum menambah volume notifikasi. Penilaian manusia diperlukan untuk menyatakan arah artistik diterima.
