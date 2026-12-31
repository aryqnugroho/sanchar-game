---
name: sanchar-game-dev
description: Panduan membangun game 3D browser bergaya diorama low-poly SANCHAR (Three.js, geometri dan tekstur prosedural, kamera orthographic, tanpa aset unduhan) dan melanjutkan repo sanchar-game dari agent lain. Pakai setiap kali pengguna meminta misi, peta, kendaraan, bangunan, tanaman, cuaca, efek, atau perbaikan visual dan kinerja di repo ini, meminta game baru dengan "art seperti ini" atau "gaya SANCHAR", atau menyebut handover, serah terima, lanjutkan pekerjaan agent sebelumnya, ganti AI agent, maupun rilis versi. Use for low-poly diorama Three.js games in the SANCHAR art style, for any work on sanchar-game, and for handing the project over between AI agents, even if the user does not name this skill.
---

# SANCHAR Game Dev

Skill ini menjawab tiga hal yang paling sering hilang saat agent berganti: posisi pekerjaan terakhir, cara membuat objek yang tampak berasal dari dunia yang sama, dan cara membuktikan bahwa game tetap lancar.

Aturan kerja, batas perubahan, dan aturan versi ada di AGENTS.md di root repo dan tidak diulang di sini. Bila keduanya berbeda, AGENTS.md yang berlaku.

## Pilih jalur

| Permintaan | Baca |
|---|---|
| Melanjutkan, menyerahkan, atau merilis pekerjaan | [references/handover.md](references/handover.md) |
| Membuat atau mengubah objek, material, cahaya, efek, atau peta | [references/art-style.md](references/art-style.md) |
| Membuat game baru dengan gaya yang sama | [references/art-style.md](references/art-style.md), mulai dari "Memakai gaya ini di game lain" |
| Game tersendat, atau perubahan menyentuh src/rendering | [references/performance.md](references/performance.md) |

## Alur untuk perubahan visual

1. **Lihat dulu.** Jalankan `npm run dev` dan ambil tangkapan layar keadaan sekarang. Gaya ini bergantung pada proporsi dan nilai gelap-terang, yang tidak terbaca dari kode.
2. **Cari kerabatnya.** Hampir semua objek baru punya saudara di src/rendering. Rumah baru meniru pelukis lain di models.ts, tanaman baru meniru foliage.ts. Meniru menjaga skala, palet, dan anggaran tanpa perlu menebak.
3. **Pisahkan tampilan dari aturan.** Simulasi tidak boleh membaca apa pun dari rendering. Collider dan volume RF berasal dari `Structure` di berkas misi, dan mesh digambar di dalam jejaknya. Karena itu mesh boleh dipercantik tanpa mengubah skor, dan pemain tidak menabrak dinding yang tidak terlihat.
4. **Bangun dengan seed.** Variasi acak memakai `createRng(seed, 'cosmetic/nama')`. Aliran kosmetik terpisah dari aliran simulasi, sehingga menambah semak tidak mengubah hasil misi.
5. **Periksa di tiga keadaan:** siang High, malam atau hujan, dan Low di ukuran ponsel. Low tidak memakai shadow map, jadi objek yang hanya menapak berkat bayangan akan tampak melayang.
6. **Ukur** dengan scripts/measure-frame.mjs bila material, lampu, atau jumlah instans berubah.
7. **Uji dan catat.** Tambahkan batas segitiga bentuk baru ke tests/unit/visuals.test.ts, lalu isi CHANGELOG.md.

## Menambah misi

Salin berkas misi yang paling mirip di content/, lalu ubah peta dan syaratnya. Pembantu seperti `house`, `block`, `grove`, `basecamp`, `sensors`, `scatter`, dan `roadside` ada di content/build.ts. Daftarkan misinya di content/missions.ts. tests/unit/sectors.test.ts dan solver di tests/unit/solve.ts membuktikan misi dapat diselesaikan. Jalankan sebelum memoles tampilannya, karena peta indah yang mustahil dimenangkan harus digambar ulang.

## Tanda hasilnya keluar dari gaya

- Warna jenuh merata. Hanya `signal` (#C4F542) yang boleh menyala, karena warna itu menandai kendaraan aktif dan aksi utama.
- Permukaan polos seperti plastik, atau sebaliknya tekstur foto. Detail di sini berasal dari derau prosedural ruang-dunia.
- Objek tidak menapak: tanpa bayangan kontak atau pangkal yang lebih gelap.
- Detail berkilau saat kamera menjauh, berarti pudar menurut ukuran piksel terlewat.
- Bloom, gradien neon, glitch, atau panel putih yang menutup dunia.
