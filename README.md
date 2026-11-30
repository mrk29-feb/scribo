# SCRIBO · Words, Well Written

Proofreading berbasis aturan untuk naskah jurnal berbahasa Inggris. Tanpa AI dan tanpa API: naskah .docx diproses seluruhnya di browser, tidak dikirim ke server mana pun, dan semua font tersimpan di repo ini.

- **Halaman utama** (`index.html`): unggah draf, tinjau, lalu unduh versi tracked changes, versi bersih, dan laporan.
- **Kelola aturan** (`kelola.html`): halaman khusus pemilik, tidak ditautkan dari halaman utama. Dipakai untuk membuat paket aturan baru dari koreksi editor dan dari dokumen.

## Memasang di GitHub Pages

1. Buat repository baru di GitHub, misalnya `scribo` (Public).
2. Unggah **seluruh isi** folder ini: *Add file › Upload files*, seret semua berkas dan folder, lalu *Commit changes*.
3. **Periksa folder `.github`.** Folder yang namanya diawali titik sering tidak ikut terunggah. Jika `.github/workflows/pages.yml` tidak ada di repo, buat manual: *Add file › Create new file*, ketik nama `.github/workflows/pages.yml`, tempel isi berkas `pages.yml` dari paket ini, lalu *Commit*.
4. Buka *Settings › Pages*, lalu pada *Source* pilih **GitHub Actions**.
5. Buka tab *Actions* dan tunggu proses "Build and deploy SCRIBO" berwarna hijau (1-2 menit).
6. Situs aktif di `https://<username>.github.io/scribo/`, dan halaman kelola di `https://<username>.github.io/scribo/kelola.html`.

Folder `dist/` sudah berisi hasil build, jadi `index.html` juga bisa dibuka langsung dari komputer tanpa server.

## Cara kerja

| Cara | Alur |
| --- | --- |
| **Cepat** | Unggah, lalu langsung unduh. Perbaikan pasti diterapkan sebagai tracked changes, sedangkan saran dan penanda menjadi komentar Word. |
| **Tinjau** | Setiap temuan diputuskan di dashboard (Terima `A`, Tolak `R`, pindah `J`/`K`), lalu dokumen dibuat. |

Kedua cara diakhiri uji integritas: angka (P01), sitasi (P02), istilah teknis dan label hipotesis (P03), tabel, persamaan, gambar, dan daftar pustaka (P04) dipastikan tidak berubah; tidak ada pelanggaran aturan penulis baru (P05); paragraf dan tabel tetap lengkap (P07); versi tracked yang semua revisinya diterima identik dengan versi bersih (P00). Properti dokumen (nama penulis, tanggal, jejak rsid, path template) dihapus secara bawaan.

## Lapisan pemeriksaan

| Kode | Lapisan | Contoh |
| --- | --- | --- |
| M | Mekanis | spasi ganda, spasi sebelum titik, kata ganda, a/an |
| G | Tata bahasa | salah ketik, affect/effect, "the results shows", "discuss about", "non tax", "in depth interviews" |
| K | Konsistensi | ejaan British/Amerika, tanda hubung, US/U.S., format angka, singkatan, tabel tidak dirujuk, sitasi tanpa referensi |
| D | Dash | em dash, en dash berspasi |
| A | Aturan penulis | frasa terlarang, kalimat > 45 kata, moderating di Metode/Hasil, Conclusion 2 paragraf, abstrak, jumlah kata dan referensi |
| B | Bank variasi | varian untuk kalimat baku yang berulang di setiap naskah |
| E | Paket aturan | koreksi yang dipelajari dari editor |
| O | Tumpang-tindih | kalimat yang sama dengan naskah lama (frasa 6 kata) |

Batasnya: aturan hanya mengenali jenis kesalahan yang ada di katalog. Pilihan kata, preposisi halus, dan kalimat yang ambigu tetap perlu dibaca sendiri sekali sebelum submit.

## Menambah aturan

- **Tanpa menyentuh kode:** buat paket di `kelola.html` (dari tracked changes editor, dari perbandingan dua versi, atau dari panen istilah), lalu unggah berkas `.json` ke folder `packs/`. Build otomatis memuatnya. Formatnya dijelaskan di `packs/README.md`.
- **Aturan inti:** semua daftar dan pola ada di `src/rules.js`. Setelah diubah, build berjalan otomatis lewat GitHub Actions.

## Pengembangan lokal

```bash
npm install
npm run build                                  # menghasilkan dist/
DOCS=/folder/berisi/d1.docx..d6.docx npm test   # uji ujung ke ujung pada naskah Anda
```

Naskah uji tidak disimpan di repo (`*.docx` ada di `.gitignore`).

## Struktur

```
index.html, kelola.html, style.css   antarmuka
dist/                                hasil build: app.js, kelola.js, fonts.css, fonts/
packs/                               paket aturan tambahan (*.json)
src/rules.js                         aturan inti dan daftar kata
src/engine.js                        mesin aturan
src/spell.js                         ejaan (kamus en-US + daftar putih + kamus pribadi)
src/docx.js                          baca/tulis .docx, tracked changes, komentar, hapus metadata
src/integrity.js                     uji integritas P00-P07
src/learn.js                         belajar dari koreksi editor, panen istilah
src/packs.js                         pemuat dan validator paket
src/overlap.js, src/report.js        tumpang-tindih, laporan
src/app.js, src/kelola.js            logika kedua halaman
.github/workflows/pages.yml          build dan publikasi otomatis
```

© 2026 mrk29. Lihat `LICENSE` dan `THIRD_PARTY_NOTICES.md`.
