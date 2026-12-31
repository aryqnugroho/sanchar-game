# Gaya visual SANCHAR

Diorama desa tropis pascagempa: siluet sederhana, warna bumi yang redup, cahaya hangat dari kiri atas, dan detail kecil yang baru terlihat saat mendekat. Semuanya dibuat kode saat muat. Tidak ada model atau foto yang diunduh, sehingga paket tetap kecil dan bebas masalah lisensi.

Nilai resmi ada di DESIGN.md §§2–3, dan kode adalah acuan akhir. Bagian ini menjelaskan alasannya.

## Isi

1. Resep satu objek
2. Warna
3. Kamera dan cahaya
4. Material
5. Tanaman dan benda berulang
6. Waktu dan cuaca
7. Anggaran
8. Memakai gaya ini di game lain

## 1. Resep satu objek

`Mesher` (src/rendering/mesher.ts) merangkai bentuk dasar berwarna menjadi satu geometri. Warna disimpan per titik, jadi satu bangunan utuh cukup satu draw call dan satu material.

```ts
const m = new Mesher()
m.box('#E2D8C0', x, 0, z, 8, 3.2, 6)                  // dinding, titik asal di tengah alas
m.gable('#AA7860', x, 3.2, z, 8.6, 6.8, 2.1)          // atap pelana
m.box('#46524F', x + 1.5, 1, z + 3, 1.2, 1.1, 0.16)   // jendela di sisi yang menghadap kamera
const mesh = new Mesh(m.build(), sharedMaterial)
mesh.castShadow = mesh.receiveShadow = true
```

- Satu unit sama dengan satu meter, Y ke atas, dan kendaraan menghadap −Z.
- Mulai dari siluet. Bila objek tidak dikenali sebagai bentuk gelap pada bidikan UGV, detail tidak akan menolong.
- Taruh detail di sisi selatan (z1) dan barat (x0). Hanya dua sisi itu yang menghadap kamera.
- Tambahkan bekas gempa: retakan, atap yang runtuh sebagian, bata yang terbuka. Cukup satu atau dua per bangunan agar desa tetap dikenali.
- `build()` memberi permukaan datar untuk bangunan. `build(false, true)` mempertahankan normal halus untuk bodi kendaraan. `build(true)` menggelapkan pangkal objek.
- Struktur di lereng memakai `lift`, dan tinggi tanah selalu dari `heightAt` di src/world/relief.ts.

## 2. Warna

Token ada di src/ui/theme.ts dan dipakai bersama oleh dunia dan HUD. Mulailah dari token, lalu geser gelap-terangnya sedikit untuk variasi.

| Keluarga | Nilai |
|---|---|
| Tumbuhan | `forest` #7D9067, `grass` #B7C08B |
| Tanah dan genteng | `road` #CEB68E, `roof` #AA7860 |
| Beton dan air | `rubble` #92978C, `water` #597D87 |
| Aksen tunggal | `signal` #C4F542 |

Shader bangunan mengenali bahan dari warna titiknya: kemerahan pada bidang miring menjadi genteng, terang pada bidang tegak menjadi plester, cokelat gelap menjadi kayu, dan #46524F menjadi kaca jendela yang menyala saat gelap. Memilih warna berarti memilih tekstur. Bila tembok baru tiba-tiba bergenteng, geser warnanya. Ambangnya ada di `createStructureMaterial`.

## 3. Kamera dan cahaya

- Kamera orthographic dengan yaw tetap 30°. Sudut turun dan lebar bidang tiap kendaraan ada di `SHOTS` pada view.ts. Proyeksi ini yang membuat dunia terbaca seperti maket.
- Satu matahari untuk semua objek, hemisphere light sebagai ambient, IBL `RoomEnvironment` yang lemah, dan `NeutralToneMapping`.
- Bayangan kontak (contact.ts) melengkapi shadow map. Tambahkan setiap objek yang menapak ke daftar `Footprint` di world.ts.
- Lampu asli (`SpotLight`) hanya milik UGV dan UAV, karena setiap lampu dihitung pada seluruh piksel. Lentera, node, dan jendela memakai titik `glowPoints`, cakram `lightPools`, atau emissive.
- Jumlah lampu tetap selama satu peta. Menambah atau menyembunyikan lampu di tengah permainan mengompilasi ulang shader dan membuat gambar tersendat.

## 4. Material

Semua material adalah `MeshStandardMaterial` yang ditambal lewat `onBeforeCompile` di materials.ts.

- Derau dipanggang sekali ke satu tekstur 512×512 (`makeDetailTexture`), lalu shader cukup membacanya. Menghitung derau per piksel jauh lebih mahal.
- Koordinat tekstur berasal dari posisi dunia, jadi tidak perlu UV dan tidak ada jahitan.
- Detail memudar menurut `fwidth` posisi dunia (`closeK`, `nearK`). Tanpa ini permukaan berkilau saat kamera naik.
- `relief()` memiringkan normal dari tinggi semu, sehingga kerikil dan genteng tampak timbul tanpa geometri.
- Setelah mengubah kode shader, naikkan string `customProgramCacheKey`. Bila dua material berbeda memakai kunci yang sama, Three.js memakai ulang program lama.
- Air memakai tiga material berbeda: sungai mengalir, laut berombak, dan genangan berkilap. Air tidak boleh tampak seperti jalan.

## 5. Tanaman dan benda berulang

- Daun adalah segitiga tunggal dengan normal yang mengikuti bentuk tajuk, bukan normal bidangnya. Cahaya pun jatuh lembut walau daunnya sedikit. Inti gelap menutup celahnya. Contoh lengkap: `crown()` di foliage.ts.
- Benda berulang memakai `chunked()` di world.ts: `InstancedMesh` per petak 130 m, sehingga petak di luar layar tidak digambar.
- Pohon di dalam arena selalu berasal dari struktur `trunk` atau `grove`, karena pohon memengaruhi tabrakan dan sinyal. Hanya hiasan di luar batas yang boleh bebas.
- Jumlah instans dikalikan `detail` dari `QUALITY`, sehingga Low otomatis lebih ringan.

## 6. Waktu dan cuaca

atmosphere.ts menyimpan satu `Atmosphere` per keadaan: warna matahari, langit, udara, exposure, lampu, kabut, dan awan. Suasana baru cukup berupa entri baru di `KEYS`. Malam memiliki batas cahaya minimum agar jalan terbaca tanpa lampu. Hujan membasahi tanah lewat uniform `uWet`, dan tetesnya berada di ruang dunia sehingga zoom tidak membuat tirainya berayun.

Setiap gerak ambient dan guncangan harus padam saat Reduced Motion aktif. Baca `calm` atau `uWind`.

## 7. Anggaran

| Objek | Batas segitiga |
|---|---:|
| Kendaraan | 12.000 |
| Bangunan biasa | 3.000 |
| Pohon | 500 |
| Semak, rumput, batu | 200 |

Batas kendaraan, pohon, dan tanaman kecil dijaga tests/unit/visuals.test.ts. Total satu adegan saat ini sekitar 100 draw call dan 350–400 ribu segitiga pada High.

## 8. Memakai gaya ini di game lain

Buat proyek terpisah. Repo ini adalah satu game, bukan mesin game. Salin berkas berikut menurut urutan ini, karena tiap langkah sudah menghasilkan gambar yang dapat dinilai.

| Langkah | Berkas | Ketergantungan yang perlu dibawa |
|---|---|---|
| 1. Bentuk dan warna | ui/theme.ts, rendering/mesher.ts | three |
| 2. Permukaan | rendering/materials.ts | three |
| 3. Tanaman | rendering/foliage.ts | core/rng.ts |
| 4. Suasana | rendering/atmosphere.ts | tipe dari world/weather.ts |
| 5. Bayangan kontak dan lampu | rendering/contact.ts, rendering/lights.ts | tipe Level, `heightAt`, `slopeAt` |
| 6. Kamera dan renderer | konstruktor, `aim`, dan `placeSun` di rendering/view.ts | rendering/axes.ts |

Untuk tanah datar, `heightAt` cukup mengembalikan 0 dan `slopeAt` mengembalikan `{ x: 0, z: 0 }`.

Bangun satu adegan kecil dahulu: satu rumah, satu pohon, jalan, dan kendaraan pada cahaya siang. Bandingkan dengan docs/images/boost.jpg. Lanjutkan ke peta penuh setelah adegan itu terasa benar, karena kesalahan nilai cahaya jauh lebih murah diperbaiki di sana.

Tema boleh berganti, misalnya salju atau pelabuhan. Ganti token dan `KEYS`, tetapi pertahankan kamera, satu arah cahaya, bayangan kontak, dan satu warna aksen. Empat hal itu yang membentuk gayanya. Logo dan nama SANCHAR tidak ikut dipakai di game lain.
