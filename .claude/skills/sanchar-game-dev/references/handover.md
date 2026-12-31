# Serah terima antar-agent

Agent berikutnya tidak melihat percakapan ini. Apa pun yang tidak tertulis di repo akan hilang, jadi simpan keadaan proyek di berkas yang sudah punya tugasnya masing-masing. Jangan membuat HANDOVER.md, karena salinan kedua cepat usang dan tidak ada yang tahu mana yang benar.

| Yang ingin diketahui | Tempatnya |
|---|---|
| Aturan kerja dan keputusan pengguna | AGENTS.md |
| Status tiket, hasil uji, dan langkah berikutnya | ROADMAP.md |
| Isi tiap versi dan yang belum dirilis | CHANGELOG.md |
| Uji yang belum dijalankan | "Uji tertunda" di AGENTS.md |
| Pemilik tiap perilaku di kode | Peta kode di ARCHITECTURE.md |
| Maksud perubahan yang belum di-commit | `git diff` |

## Saat masuk

1. Jalankan `git status --short`, `git log --oneline -8`, dan `git diff`. Perubahan yang belum di-commit bisa jadi milik pengguna. Jangan menimpa atau membuangnya.
2. Baca AGENTS.md sampai habis, bagian teratas CHANGELOG.md, dan Status serta Berikutnya di ROADMAP.md. Dokumen lain dibaca sesuai pekerjaan.
3. Pastikan titik awal sehat sebelum mengubah apa pun: `npm ci` bila node_modules belum ada, lalu `npm run typecheck` dan `npm test`. Bila sudah gagal sejak awal, catat dan laporkan, supaya tidak dikira akibat perubahan Anda.
4. Sebutkan ke pengguna apa yang Anda pahami sebagai langkah berikutnya, lalu kerjakan.

## Saat menyerahkan

1. Jalankan uji sesuai "Syarat selesai" di AGENTS.md.
2. Perbarui CHANGELOG.md menurut aturan versi, dan ROADMAP.md bila status tiket atau hasil uji berubah.
3. Pindahkan uji yang belum sempat dijalankan ke "Uji tertunda", lengkap dengan perintah dan alasannya. Hapus butir yang sudah lulus.
4. Tulis keputusan baru dari pengguna di "Keputusan pengguna yang berlaku". Keputusan yang hanya ada di percakapan akan dilanggar oleh agent berikutnya.
5. Periksa `git diff` untuk rahasia, path lokal, dan data pribadi. Repo ini publik.
6. Laporkan dengan format di akhir AGENTS.md. Sebutkan apakah perubahan sudah di-commit atau masih di folder kerja.

## Pengetahuan yang mudah hilang

- Uji browser memakai dua build, `dist` dan `dist-test`. `npx playwright test` tanpa build ulang menguji kode lama. `npm run test:e2e` membangun keduanya.
- Uji mengemudi di play.spec.ts peka terhadap GPU yang dipakai bersama. Pesan gagal yang berakhir `mode paused` berarti bingkai tertahan. Jalankan uji itu dengan `--workers=1` sebelum menyimpulkan ada bug.
- Lompatan waktu besar menjeda permainan. Itu disengaja, dan uji menekan Resume.
- M01–M05 harus menghasilkan event dan skor yang sama persis seperti versi 1.2. Bila tests/unit/baseline.test.ts gagal setelah perubahan visual, ada rendering atau RNG yang bocor ke simulasi.
- Label SIMULATED · SYNTHETIC tetap tampil sampai kalibrasi T14 lulus.
- Folder .claude diabaikan Git, kecuali .claude/skills.
