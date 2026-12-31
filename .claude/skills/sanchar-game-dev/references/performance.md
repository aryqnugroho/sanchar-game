# Kinerja

Target: 60 bingkai per detik, atau 16,7 ms per bingkai, di komputer pengembang dengan Intel UHD 620. GPU ini sengaja dijadikan acuan karena lemah.

## Mengukur

```sh
npx vite build --mode test --outDir dist-test
node .claude/skills/sanchar-game-dev/scripts/measure-frame.mjs dist-test
```

Tambahkan folder build kedua untuk membandingkan dua versi. Skrip menjalankan keduanya berselang pada skenario yang sama. Build pembanding dibuat dari `git archive <commit>` di folder sementara, supaya folder kerja tidak tersentuh.

| Kolom | Arti |
|---|---|
| vsync p50, p95 | Jarak antarbingkai yang dirasakan pemain. 33 ms berarti satu bingkai terlewat |
| scale | Resolusi otomatis di akhir pengukuran vsync. 1 berarti penuh |
| cost p50, p95 | CPU+GPU per bingkai pada resolusi penuh dengan sinkronisasi paksa. Pakai ini untuk membandingkan build |
| js | Bagian CPU saja |
| MB/s | Laju alokasi. Lonjakan berarti ada objek baru dibuat tiap bingkai |
| calls, tri k | Draw call dan ribuan segitiga |

- Jangan mengukur saat uji atau build lain berjalan.
- Laptop melambat setelah beban panjang. Pada ablasi 1 Januari 2027, adegan yang sama berubah dari 17 menjadi 31 ms. Bandingkan hanya angka dari satu kali jalan, dan ulangi bila selisihnya di bawah 10%.
- Bila GPU yang tercetak adalah SwiftShader, angkanya tidak mewakili pemain.
- Emulasi ponsel memakai GPU komputer. Hasilnya bukan bukti untuk ponsel fisik.

## Yang sudah diketahui

- Biaya didominasi jumlah piksel dikali shader. Pada M10 High, seperempat jumlah piksel menurunkan biaya dari sekitar 19 menjadi 9 ms.
- Tidak ada satu penyebab tunggal. Pada M10 High, dua lampu sorot sekitar 13%, seluruh bayangan matahari 7%, IBL 5%, dan anisotropi tekstur 5%. Angka ini kasar, karena derau pengukurannya beberapa persen.
- Resolusi otomatis (src/rendering/resolution.ts) menurunkan jumlah piksel saat bingkai terlewat. Fitur ini menutupi biaya yang membengkak di kolom vsync, jadi nilai perubahan dari kolom cost.
- JavaScript hanya 2–4 ms per bingkai. Mengoptimalkan CPU jarang terasa.

## Urutan mencari penghematan

1. Kurangi pembacaan tekstur di material tanah, karena tanah menutup hampir seluruh layar.
2. Jangan menambah lampu asli. Pakai titik cahaya dan cakram.
3. Kurangi permukaan transparan yang bertumpuk.
4. Turunkan `ratio`, lalu `shadow`, di `QUALITY` pada view.ts. Ini mengubah tampilan, jadi tanyakan ke pengguna.
5. Kurangi segitiga hanya bila `calls` atau `tri k` memang melonjak.

Catat hasil akhir di ROADMAP.md beserta tanggal dan perangkatnya, bukan di berkas ini.
