/** Istilah dan kiat untuk layar muat. Istilah berbahasa Inggris, penjelasan berbahasa Indonesia. */
export const tips: readonly (readonly [term: string, text: string])[] = [
  ['Node', 'Sensor di lapangan. N1 memantau bangunan, N2 memantau lereng, dan N3 mencari tanda korban.'],
  ['UGV', 'Kendaraan darat yang mengambil laporan dari sensor lewat Wi-Fi. Makin dekat, makin jelas sinyalnya.'],
  ['UAV', 'Pesawat yang membawa laporan dari UGV ke posko. Terbang lebih tinggi membantu melewati bukit dan atap.'],
  ['Basecamp', 'Posko penerima laporan. Jika jalur radionya mati, mendaratlah di pad untuk menyerahkan data langsung.'],
  ['Hop', 'Satu tahap perjalanan data. Laporan melewati tiga hop: sensor ke UGV, UGV ke UAV, lalu UAV ke posko.'],
  ['RSSI', 'Daya sinyal yang diterima. Nilai −60 dBm lebih kuat daripada −85 dBm.'],
  ['SNR', 'Perbandingan sinyal dengan derau. Makin tinggi nilainya, makin mudah paket terbaca.'],
  ['Line of Sight', 'Jalur pandang bebas antara dua antena. Bangunan, pohon, dan bukit dapat menghalanginya.'],
  ['Stale', 'Laporan sudah lama tidak diperbarui, tetapi salinan terakhirnya masih aman di kendaraan.'],
  ['ACK', 'Balasan dari posko bahwa laporan sudah diterima.'],
  ['Loiter', 'Fixed-wing tidak bisa berhenti di udara. Gunakan Loiter untuk berputar di atas satu area.'],
  ['Boost', 'Tahan Boost saat mendaki bukit. Energinya cepat habis, jadi lepaskan di jalan datar.'],
  ['Rain', 'Jalan basah memperpanjang jarak rem. Kurangi laju sebelum tikungan.'],
  ['Lightning', 'Petir menaikkan derau radio sesaat. Tunggu sebentar, sinyal akan pulih.'],
  ['Coverage', 'Overlay Coverage mewarnai jalur yang sudah dilalui menurut kuat sinyalnya. Area lain dibiarkan kosong.'],
]
