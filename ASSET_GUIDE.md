# SANCHAR • Panduan aset 1.1

## Logo resmi

Sumbernya folder asset pada repo riset SANCHAR, dibaca saja sesuai batas [AGENTS.md](AGENTS.md). Berkas yang relevan ialah asset\SANCHAR_VISUAL_IDENTITY.md, asset\logo.png, asset\logo&typogragh.png dan asset\logo-geometric-breakdown.png. Nama kedua berkas logo mengikuti ejaan historis. Verifikasi isi sebenarnya secara visual, termasuk transparansi, rasio dan descriptor. Gambar konstruksi geometri hanya referensi.

Gunakan Get-FileHash -Algorithm SHA256 -LiteralPath pada master terpilih dan salinan. Salin ke public/assets/brand hanya file yang diperlukan untuk game dan telah diizinkan. Simpan master asli tanpa modifikasi. Gunakan nama runtime sanchar-symbol.png atau sanchar-lockup.png sesuai isi dan format aktual. Jangan mengganti ekstensi tanpa konversi. Pertahankan aspect ratio, padding dan warna. Untuk latar gelap dipakai sanchar-lockup-white.png, turunan mekanis satu warna dari master di content/brand, berstatus REVIEW sampai pemilik merek menyetujuinya. Utamakan pedoman resmi. Bila ada beberapa varian yang tidak jelas, dokumentasikan pilihan yang belum terselesaikan. Jika master tidak ada, pakai judul teks biasa pada prototipe dengan status internal BRAND PENDING. Jangan menggambar ulang logo, membuat versi generatif atau menyatakan T17 lulus.

## Produksi dunia

- Blender memakai 1 unit = 1 meter. Ekspor GLB dengan Y-up di runtime, arah hadap kendaraan −Z, X kanan. Terapkan transform sebelum ekspor. Titik asal UGV di tengah bidang kontak tanah, UAV di pusat badan, gedung di tengah alas.
- Pisahkan roda, rotor, baling-baling dan permukaan bergerak yang memang dianimasikan. Gunakan nama konsisten wheel_fl, wheel_fr, rotor_01, prop_main dan antenna_anchor. Sediakan pad_anchor serta collider sederhana. Jangan membuat collision dari semua segitiga dekoratif.
- Aset minimum M01 meliputi UGV, multirotor, tiga penanda sensor, tenda dan pad posko, sekolah, klinik, tiga varian rumah, jalan, puing, genangan, sawah dan pohon. Fixed-wing dan sektor lain masuk P2.
- Target awal LOD0 kendaraan ≤12 ribu segitiga, bangunan biasa ≤3 ribu, pohon ≤500. Uji ulang dengan profiler. Pakai instancing untuk vegetasi, material bersama, dan atlas maksimal 1.024 px untuk kelompok biasa. Gunakan tekstur warna sRGB dan data linear. Hindari detail mikro yang berkilau dari kamera jauh.
- Sediakan LOD berdasarkan ukuran layar. Jangan menghilangkan marker atau mengubah volume RF ketika mesh berganti. Uji skala di samping kendaraan, arah roda, asal bayangan dan clipping di semua sudut kamera.
- Simpan sumber produksi besar di luar public. Muat font lokal berlisensi dan subset karakter termasuk tanda minus, derajat dan huruf bahasa Indonesia. Ikon vektor satu keluarga dengan alas 24 px dan garis 2 px.

## Produksi suara

Siapkan master WAV 48 kHz 24-bit bila memungkinkan. Ekspor format terkompresi teruji pada browser sasaran dengan fallback lokal bila diperlukan. Efek posisi mono, ambience dan musik stereo kompatibel mono. Potong pada titik aman, gunakan fade pendek, simpan loopStart/loopEnd dalam sampel. Periksa seam setelah decoding, termasuk padding codec. Audit durasi, clipping, lisensi dan identitas tiap variasi.

Daftar P1 mengikuti [DESIGN.md](DESIGN.md) §6. Siapkan ambience desa, gerak UGV, ban per permukaan, rotor, UI, akuisisi, SiK, link terputus/pulih, energi, ingest, penutup berhasil/gagal dan musik adaptif. Simpan minimal tiga variasi ketukan yang sering terdengar dengan pemilihan tanpa pengulangan langsung. Jangan gunakan lagu komersial, sampel tak jelas atau imitasi tema yang sudah ada.

**Brief produksi musik orisinal**

> Buat lanskap musik instrumental untuk desa tropis setelah gempa. Mulai dekat dengan ketukan kayu kering dan satu resonansi logam lembut. Sisakan ruang untuk motor dan indikator radio. Perlahan buka harmoni senar rendah dan brass hangat saat jalur komunikasi pulih. Rasa megah muncul dari pelebaran ruang, bukan volume. Hindari vokal, sirene, dentuman trailer, pola synth generik dan klimaks setiap delapan birama. Target 72 BPM, 4/4, loop 16 birama. Buat penutup kemenangan terpisah 5–7 detik.

Brief adalah arahan produksi. Dengarkan dan kurasi setiap hasil. Jangan menganggap file yang dihasilkan otomatis sudah sesuai spesifikasi atau siap dirilis.

## Inventaris dan rilis

Catat setiap aset dengan id, kategori, path runtime, sumber relatif, pemilik, bukti izin, hash master dan hasil, format, ukuran byte, versi, status review dan penggunaan. Jangan simpan path privat lengkap dalam manifest publik. Pisahkan PLACEHOLDER, REVIEW dan APPROVED. Ukur transfer terkompresi sampai M01 playable maksimal 30 MB. Beri prioritas pada logo, kendaraan dan geometri navigasi. Penggantian placeholder harus mempertahankan pivot, ukuran, dan kontrak animasi. Periksa ulang screenshot dan uji audio setelah penggantian.
