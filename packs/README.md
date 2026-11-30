# Paket aturan SCRIBO

Setiap berkas `.json` di folder ini adalah satu paket aturan. Paket dimuat otomatis saat build (GitHub Actions berjalan setiap kali ada perubahan). Paket yang tidak valid dilewati, tidak merusak situs.

Cara termudah membuat paket: buka halaman **kelola.html** di situs SCRIBO Anda, lalu unduh paketnya dan unggah ke folder ini (*Add file › Upload files › Commit*).

## Format

```json
{
  "name": "koreksi-editor-emerald-2026",
  "description": "Koreksi copyeditor dari naskah JED",
  "whitelist": ["retribusi", "opsen"],
  "compounds": ["post reform", "in depth"],
  "replacements": [
    { "from": "discuss about", "to": "discuss", "note": "Koreksi editor" }
  ],
  "banned": ["delve deeper"],
  "bank": [
    { "name": "Penutup kontribusi",
      "sentence": "This study contributes to the literature in three ways.",
      "variants": ["This study makes three contributions to the literature.", "The contributions of this study are threefold."] }
  ]
}
```

| Kunci | Isi | Efek di SCRIBO |
| --- | --- | --- |
| `name` | wajib, nama pendek | identitas paket |
| `whitelist` | kata | tidak pernah ditandai salah ketik |
| `compounds` | dua kata atau lebih, dipisah spasi | disarankan diberi tanda hubung bila mendahului nomina (G11) |
| `replacements` | `from`, `to`, `note` | disarankan sebagai perbaikan (E01) |
| `banned` | frasa | ditandai seperti frasa terlarang (A01) |
| `bank` | kalimat baku dan variannya | ditawarkan di Bank variasi |

Untuk menghapus aturan, hapus atau edit berkas paketnya.
