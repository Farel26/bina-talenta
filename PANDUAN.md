# Bina Talenta — Panduan Pasang (± 10 menit)

Portal Pembina Ekstrakurikuler SMP Labschool Ciracas, terintegrasi dengan Bina Prestasi.

## Cara kerja integrasi lomba

```
Guru input/ubah lomba di prestasi.smplabscira.sch.id
        │  (tersimpan di sheet "Lomba" spreadsheet Bina Prestasi)
        ▼
Bina Talenta membaca sheet "Lomba" itu LANGSUNG (cache maks. 60 detik)
        ▼
Lomba dicocokkan ke ekskul → muncul di dashboard pembina + badge "Baru"
```

Tidak ada input ganda. Bina Prestasi tidak perlu diubah sama sekali.

Pencocokan lomba ke ekskul, berurutan:

1. **Dipetakan Kesiswaan.** Super Admin memilih ekskul lewat tombol "Atur ekskul" di kartu lomba.
2. **Cocok tag ekskul.** Kata kunci ekskul ditemukan di nama, penyelenggara, atau catatan lomba. Contoh: "badminton" atau "bulutangkis" cocok ke Bulu Tangkis.
3. **Bidang sama.** Jika tidak ada ekskul yang cocok kata kunci, lomba ditawarkan ke semua ekskul dengan Bidang yang sama. Contoh: lomba Olahraga multi-cabang seperti ACEX muncul di semua ekskul olahraga.

Kata kunci tiap ekskul bisa diubah di **Monitoring → Ubah**.

Master siswa juga diambil dari sheet **Siswa** Bina Prestasi, jadi data siswa tidak dobel.

## Langkah pasang

1. Buka https://script.google.com, lalu klik **New project**. Beri nama `Bina Talenta`.
   Pakai akun Google yang punya akses ke spreadsheet Bina Prestasi.
2. Hapus isi `Code.gs`, lalu tempel isi file **Code.gs** dari paket ini.
3. Klik **+ → HTML**, beri nama `Index` (tanpa .html). Tempel isi file **Index.html**.
4. Pilih fungsi `setup` di toolbar, lalu klik **Run**. Izinkan akses (Spreadsheet, Drive).
   Buka **Execution log**. Di sana tertulis:
   - link database baru ("Bina Talenta — Database Ekskul …"),
   - **email + PIN Super Admin** (catat PIN-nya),
   - jumlah lomba yang terbaca dari Bina Prestasi.
5. Klik **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   Lalu salin URL web app.
6. Buka URL itu dan login.
   - **Guru (Admin & Pembina):** pakai email dan password yang sama dengan akun Bina Prestasi.
     - Lupa atau ganti password dilakukan di Bina Prestasi, lalu otomatis berlaku di sini.
     - Bina Talenta hanya membaca sheet Pengguna Bina Prestasi untuk mencocokkan password. Tidak ada data yang ditulis ke sana.
     - Admin Bina Prestasi dan Koordinator Ekskul (`CONFIG.ADMIN_TAMBAHAN`) menjadi Super Admin. Guru lain menjadi Pembina.
   - **Pelatih eksternal:** pakai email + PIN yang dibuat di Monitoring → Pengguna.
   - PIN Super Admin dari langkah 4 adalah cadangan kalau Bina Prestasi sedang tidak bisa diakses.
7. Ambil data dari spreadsheet **Nilai Ekskul Akhir**. Pilih salah satu cara:
   - Di aplikasi: buka **Monitoring → Semester & integrasi → Impor sekarang**.
   - Di editor: jalankan fungsi `imporNilaiEkskulAkhir`.

   Hasilnya:
   - Pelatih, anggota, serta nilai/deskripsi dari 23 sheet masuk ke Bina Talenta.
   - Nama siswa dicocokkan ke master Siswa Bina Prestasi.
   - Nama yang cuma mirip dan nama yang tidak ditemukan ditampilkan supaya bisa dicek.
   - Aman dijalankan ulang, data tidak dobel.
8. Di **Monitoring**:
   - Lengkapi nama pelatih untuk tiap ekskul. Export rapor/LPJ diblokir selama nama pelatih kosong.
   - Nama Guru Pembina, jadwal, dan tempat 23 ekskul sudah terisi otomatis dari surat 047/YPSSB/SMP/B/8/2026.
   - Nama pelatih 23 ekskul sudah terisi dari sheet "Gaji Pelatih" (Daftar Hadir Ekstrakurikuler). Yang diambil hanya nama; rekening dan honor tidak.
   - Tambah akun Pelatih dan Pembina. PIN dibuat otomatis, dan ada tombol "Salin pesan akun" untuk WA.
   - Akun yang emailnya tercantum di "Email Pembina" atau "Email Pelatih" sebuah ekskul otomatis mendapat akses ke ekskul itu.
     Email 8 pembina yang sudah punya akun Bina Prestasi sudah terisi.
9. Opsional: arahkan subdomain `talenta.smplabscira.sch.id` ke URL web app (sama seperti Bina Prestasi).

## Catatan

- "Who has access: Anyone" diperlukan agar pelatih eksternal bisa login dengan email pribadi.
  Keamanan dijaga oleh login email + PIN di aplikasi. Data ekskul lain tidak bisa dibuka pelatih.
- **Kirim nominasi ke Bina Prestasi** (Monitoring → Semester & integrasi) default **Tidak**.
  - Jika diubah ke **Ya**, nominasi yang disetujui Pembina ditulis ke sheet `Lomba_Peserta` Bina Prestasi dengan status `Diusulkan Ekskul`.
  - Cek dulu apakah Bina Prestasi menampilkan status itu dengan benar sebelum mengaktifkannya.
- Foto dokumentasi masuk ke folder Drive "Bina Talenta — Dokumentasi Sesi".
- Sheet Bina Prestasi belum punya kolom "Terkurasi Puspresnas". Untuk sementara, tulis kata **Puspresnas** di kolom Catatan lomba agar badge muncul.
- Pilihan nilai rapor default **A / B** (sesuai format sekolah). Bisa diubah ke A / B / C di Monitoring → Semester & integrasi.
- Ganti nama aplikasi cukup di `CONFIG.APP_NAME` (baris atas Code.gs).
