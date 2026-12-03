# Bina Talenta — Portal Pembina Ekstrakurikuler SMP Labschool Ciracas

Aplikasi web untuk Pembina, Pelatih, dan Kesiswaan SMP Labschool Ciracas:

- absensi latihan dari HP (tetap tersimpan saat sinyal hilang),
- jurnal sesi dan foto dokumentasi,
- rekap kehadiran dan peringatan dini (EWS),
- nilai serta deskripsi rapor ekskul,
- radar lomba dan pengajuan delegasi.

**Buka aplikasi:** https://farel26.github.io/bina-talenta/

Data lomba diambil langsung dari **Bina Prestasi** (prestasi.smplabscira.sch.id), jadi guru cukup sekali mengisi lomba di sana.

## Isi repo

| File | Fungsi |
|---|---|
| `index.html` | Halaman pembungkus (GitHub Pages) yang memuat aplikasi Apps Script |
| `apps-script/Code.gs` | Backend Google Apps Script: login, data ekskul, absensi, rapor, integrasi Bina Prestasi |
| `apps-script/Index.html` | Tampilan aplikasi (mobile-first) |
| `PANDUAN.md` | Langkah pasang & catatan pemakaian |

Data siswa, nilai, dan absensi tidak disimpan di repo ini. Semuanya ada di Google Sheet sekolah dan dibaca oleh Apps Script.

## Login

- **Guru:** email dan password akun Bina Prestasi.
- **Pelatih eksternal:** email dan PIN dari Kesiswaan.
