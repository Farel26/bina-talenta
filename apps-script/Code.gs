/**
 * =====================================================================
 *  BINA TALENTA — Portal Pembina Ekstrakurikuler SMP Labschool Ciracas
 *  Backend Google Apps Script (Code.gs)
 * ---------------------------------------------------------------------
 *  Integrasi Bina Prestasi:
 *   - Lomba  : dibaca LANGSUNG dari sheet "Lomba" spreadsheet Bina Prestasi.
 *              Guru cukup input/ubah lomba di prestasi.smplabscira.sch.id,
 *              lomba otomatis muncul di sini (cache maks. 60 detik).
 *   - Siswa  : master siswa memakai sheet "Siswa" Bina Prestasi (satu sumber).
 *   - Nominasi (opsional): saat disetujui, siswa ditulis ke sheet
 *              "Lomba_Peserta" Bina Prestasi (aktifkan di Pengaturan).
 *
 *  Cara pasang: lihat PANDUAN.md. Ringkasnya: tempel file ini + Index.html,
 *  jalankan fungsi setup() sekali, lalu Deploy > Web app
 *  (Execute as: Me, Who has access: Anyone).
 * =====================================================================
 */

var CONFIG = {
  APP_NAME: 'Bina Talenta',
  APP_SUBTITLE: 'Bidang Kesiswaan & Ekstrakurikuler',
  SCHOOL: 'SMP Labschool Ciracas',
  BINA_PRESTASI_ID: '1UfsazaIHGE5rK2u05NxKxb5W7D_7W4bHNqbl935szkc',
  BINA_PRESTASI_URL: 'https://prestasi.smplabscira.sch.id/',
  SUMBER_NILAI_ID: '16ZXQTPOp27yYUedZ7Accmufcmbtv2w-XbvgcNKB3Xbo', // spreadsheet "Nilai Ekskul Akhir" (format rapor sekolah)
  DB_ID: '',                 // kosongkan: setup() membuat database baru & menyimpan ID-nya
  CACHE_LOMBA_DETIK: 60,     // jeda maksimal lomba baru muncul
  CACHE_SISWA_DETIK: 300,
  SESI_DETIK: 21600,         // login berlaku 6 jam
  LOGIN_BINA_PRESTASI: true, // guru masuk memakai email & password akun Bina Prestasi (sheet Pengguna)
  // Selain Admin Bina Prestasi, email berikut juga menjadi Super Admin di Bina Talenta:
  ADMIN_TAMBAHAN: ['Riyan Sah Putra'], // nama/email akun BP — Koordinator Majelis Pembina Ekstrakurikuler
  TZ: 'Asia/Jakarta'
};

var SKEMA = {
  Ekskul: ['ID', 'Nama', 'Klaster', 'Bidang Bina Prestasi', 'Kata Kunci', 'Tag Integrasi', 'Tipe Delegasi',
    'Pelatih', 'Email Pelatih', 'Pembina', 'Email Pembina', 'Jadwal', 'Tipe Lokasi', 'Venue', 'Aktif', 'Diubah',
    'Link Lokasi', 'Template WA Berangkat', 'Template WA Pulang'],
  Anggota: ['ID', 'ID Ekskul', 'ID Siswa', 'Nama', 'Kelas', 'Tahun Ajaran', 'Status', 'Ditambah Oleh', 'Ditambah'],
  Sesi: ['ID', 'ID Ekskul', 'Tanggal', 'Jam Mulai', 'Jam Selesai', 'Jenis', 'Status Sesi', 'Tipe Lokasi', 'Venue',
    'Topik', 'Pelatih Hadir', 'Foto', 'Absen', 'Dibuat Oleh', 'Dibuat', 'Diubah', 'Nama Pelatih Hadir', 'Lomba', 'Absen Pelatih'],
  Nilai: ['ID', 'ID Ekskul', 'ID Anggota', 'Tahun Ajaran', 'Semester', 'Kehadiran', 'Predikat', 'Deskripsi',
    'Diubah Oleh', 'Diubah'],
  Nominasi: ['ID', 'ID Lomba', 'Nama Lomba', 'Mulai', 'Selesai', 'ID Ekskul', 'Tipe Delegasi', 'Nama Tim',
    'Kategori', 'Judul Karya', 'Link Portofolio', 'Siswa', 'Status', 'Catatan', 'Diajukan Oleh', 'Dibuat',
    'Diubah', 'Terkirim BP'],
  Pemetaan_Lomba: ['ID Lomba', 'ID Ekskul', 'Sembunyikan', 'Diubah Oleh', 'Diubah'],
  Pengguna: ['ID', 'Email', 'Nama', 'Peran', 'ID Ekskul', 'PIN Hash', 'Aktif', 'Login Terakhir', 'Dibuat'],
  Pengaturan: ['Kunci', 'Nilai'],
  Log: ['Waktu', 'Email', 'Aksi', 'Detail']
};

var PENGATURAN_AWAL = [
  ['Tahun Ajaran', '2026/2027'],
  ['Semester', '1'],
  ['Kirim Nominasi ke Bina Prestasi', 'Tidak'],
  ['Status Nominasi di Bina Prestasi', 'Diusulkan Ekskul'],
  ['Batas EWS Kehadiran (%)', '75'],
  ['Pilihan Nilai', 'A,B'],
  ['Mulai Absen', '2027-01-01']
];

/** 23 ekskul aktif. Kata kunci = pencocokan otomatis dengan Nama/Catatan lomba di Bina Prestasi. */
var EKSKUL_AWAL = [
  ['EKS-BASKET', 'Basket', 'Olahraga & Bela Diri', 'Olahraga', 'basket, basketball, bola basket, 3x3', 'olahraga, basket, tim', 'tim', 'Sekolah'],
  ['EKS-FUTSAL', 'Futsal', 'Olahraga & Bela Diri', 'Olahraga', 'futsal', 'olahraga, futsal, tim', 'tim', 'Sekolah'],
  ['EKS-BULUTANGKIS', 'Bulu Tangkis', 'Olahraga & Bela Diri', 'Olahraga', 'bulutangkis, bulu tangkis, badminton', 'olahraga, bulutangkis, o2sn', 'individu', 'Luar Sekolah'],
  ['EKS-PANAHAN', 'Panahan', 'Olahraga & Bela Diri', 'Olahraga', 'panahan, memanah, archery', 'olahraga, panahan, o2sn', 'individu', 'Sekolah'],
  ['EKS-MENEMBAK', 'Menembak', 'Olahraga & Bela Diri', 'Olahraga', 'menembak, tembak, air rifle, air pistol', 'olahraga, menembak, o2sn', 'individu', 'Sekolah'],
  ['EKS-RENANG', 'Renang', 'Olahraga & Bela Diri', 'Olahraga', 'renang, swimming, akuatik, aquatic', 'olahraga, renang, o2sn', 'individu', 'Luar Sekolah'],
  ['EKS-SILAT', 'Silat', 'Olahraga & Bela Diri', 'Olahraga', 'silat, pencak silat, ipsi', 'olahraga, beladiri, pencak-silat, o2sn', 'individu', 'Sekolah'],
  ['EKS-TAEKWONDO', 'Taekwondo', 'Olahraga & Bela Diri', 'Olahraga', 'taekwondo, poomsae, kyorugi', 'olahraga, beladiri, taekwondo, o2sn', 'individu', 'Sekolah'],
  ['EKS-BAND', 'Band', 'Seni, Musik & Budaya', 'Seni & Budaya', 'band, musik, music, akustik, acoustic', 'seni, musik, band, fls2n', 'tim', 'Sekolah'],
  ['EKS-PADUANSUARA', 'Paduan Suara', 'Seni, Musik & Budaya', 'Seni & Budaya', 'paduan suara, choir, vokal grup, vocal group', 'seni, musik, paduan-suara, fls2n', 'tim', 'Sekolah'],
  ['EKS-GAMBANGKROMONG', 'Gambang Kromong', 'Seni, Musik & Budaya', 'Seni & Budaya', 'gambang kromong, musik tradisional, betawi, karawitan, ansambel', 'seni, musik, musik-tradisional, fls2n', 'tim', 'Sekolah'],
  ['EKS-TARI', 'Tari', 'Seni, Musik & Budaya', 'Seni & Budaya', 'tari, menari, dance, tari kreasi, tari tradisional', 'seni, tari, fls2n', 'tim', 'Sekolah'],
  ['EKS-RATOEHJAROE', 'Ratoeh Jaroe', 'Seni, Musik & Budaya', 'Seni & Budaya', 'ratoeh jaroe, ratoh jaroe, ratoh, saman, tari aceh', 'seni, tari, ratoeh-jaroe, fls2n', 'tim', 'Sekolah'],
  ['EKS-THEATER', 'Theater', 'Seni, Musik & Budaya', 'Seni & Budaya', 'teater, theater, theatre, drama, monolog, musikal', 'seni, teater, fls2n', 'tim', 'Sekolah'],
  ['EKS-FOTOGRAFI', 'Fotografi', 'Seni, Musik & Budaya', 'Seni & Budaya', 'fotografi, photography, foto, photo', 'seni, visual, fotografi, fls2n', 'karya', 'Sekolah'],
  ['EKS-MANGA', 'Manga', 'Seni, Musik & Budaya', 'Seni & Budaya', 'manga, komik, comic, ilustrasi, illustration, poster, desain, design, menggambar, kartun', 'seni, visual, komik, ilustrasi, desain, fls2n', 'karya', 'Sekolah'],
  ['EKS-KIR', 'KIR', 'Akademik, Bahasa & Riset', 'Akademik', 'kir, karya ilmiah, karya tulis, penelitian, riset, research, science fair, science, sains, invention, inovasi, innovation, opsi, science project', 'riset, sains, kir, karya-ilmiah, opsi', 'karya', 'Sekolah'],
  ['EKS-ROBOTIC', 'Robotic', 'Akademik, Bahasa & Riset', 'Teknologi', 'robot, robotik, robotic, robotics, coding, programming, pemrograman, stem, iot, informatika', 'teknologi, stem, robotik, coding', 'karya', 'Sekolah'],
  ['EKS-ENGLISH', 'English Club', 'Akademik, Bahasa & Riset', 'Akademik', 'english, speech, debate, debat, storytelling, story telling, spelling bee, bahasa inggris, model united nations, mun', 'bahasa, english, storytelling, speech, debate', 'individu', 'Sekolah'],
  ['EKS-JEPANG', 'Bahasa Jepang', 'Akademik, Bahasa & Riset', 'Akademik', 'jepang, japanese, nihongo, rodoku, kana, bunka', 'bahasa, bahasa-jepang', 'individu', 'Sekolah'],
  ['EKS-BT2Q', 'BT2Q', 'Keagamaan, Kepemimpinan & Esports', 'Keagamaan', 'mtq, mhq, tilawah, tahfidz, tahfiz, quran, al quran, musabaqah, pentas pai, pai, hafalan, adzan, azan, kaligrafi, dai', 'keagamaan, pai, mtq, mhq, tilawah, tahfidz', 'individu', 'Sekolah'],
  ['EKS-PENGGALANG', 'Dewan Penggalang', 'Keagamaan, Kepemimpinan & Esports', 'Lainnya', 'pramuka, penggalang, jambore, lomba regu, pionering, scout, lomba tingkat', 'pramuka, penggalang, kepemimpinan, lomba-regu', 'regu', 'Sekolah'],
  ['EKS-MLBB', 'Mobile Legend', 'Keagamaan, Kepemimpinan & Esports', 'Lainnya', 'mobile legends, mobile legend, mlbb, esports, e-sports, esport, e-sport', 'esports, mobile-legends, gaming', 'esports', 'Sekolah']
];

/**
 * Guru Pembina, jadwal & tempat per ekskul — sumber: Surat 047/YPSSB/SMP/B/8/2026
 * "Penyesuaian Kegiatan Ekstrakurikuler TA 2026/2027" (lampiran jadwal Semester I).
 * Kolom: [Pembina, Email Pembina, Jadwal, Tempat, Tipe Lokasi (informasi)]
 * Email diisi untuk guru yang sudah punya akun di Bina Prestasi; pembina dengan email
 * yang sama otomatis mendapat akses ke ekskulnya saat login.
 */
var PEMBINA_AWAL = {
  'EKS-PENGGALANG': ['Aditya Trilaksono, S.Pd.', '', 'Kamis 15.30-17.00', 'Ruang kelas / Lapangan', 'Sekolah'],
  'EKS-KIR': ['Tsaniya Sholihah, M.Pd.', '', 'Jumat 13.00-14.30', 'Lab IPA', 'Sekolah'],
  'EKS-ENGLISH': ['Ahmad Yazid Noval, S.Pd.', '', 'Kamis 15.30-17.00', 'Ruang kelas', 'Sekolah'],
  'EKS-JEPANG': ['Nur Fadilah Zahidah, M.Pd.', '', 'Selasa 16.00-17.30', 'Ruang kelas', 'Sekolah'],
  'EKS-ROBOTIC': ['Sulton Ibrahim, S.Pd., Gr.', '', 'Kamis 15.30-17.00', 'Ruang kelas', 'Sekolah'],
  'EKS-PADUANSUARA': ['Nurul Wafa Amatullah, S.Pd.', '', 'Jumat 13.00-14.30', 'Ruang kelas / Studio musik', 'Sekolah'],
  'EKS-TARI': ['Nurul Sakinah, S.Pd., Gr.', '', 'Selasa 16.00-18.00', 'Teater kecil', 'Sekolah'],
  'EKS-RATOEHJAROE': ['Adzra Kholwa, S.Pd.', '', 'Senin 15.30-17.00', 'Teater kecil / Ruang kelas', 'Sekolah'],
  'EKS-BAND': ['Aksal Ramadhan, S.Pd., Gr.', '', 'Senin 15.30-17.00', 'Studio musik', 'Sekolah'],
  'EKS-THEATER': ['Septa Kurnia Sari, S.Pd., Gr.', '', 'Kamis 15.30-17.00', 'Auditorium / Teater kecil', 'Sekolah'],
  'EKS-FOTOGRAFI': ['Asmaa Mufida Rahman, S.Pd.', '', 'Senin 15.30-17.00', 'Ruang kelas', 'Sekolah'],
  'EKS-MANGA': ['Yunita Hirmania, S.Pd.', '', 'Selasa 15.30-17.00', 'Ruang kelas', 'Sekolah'],
  'EKS-GAMBANGKROMONG': ['Aris Mayadih, S.Pd.', '', 'Rabu 15.30-17.00', 'Ruang musik', 'Sekolah'],
  'EKS-BASKET': ['Ardiansyah Sanusi, S.Pd. & Fauzan Hanafi, S.Sos.', '', 'Jumat 13.00-15.00 & Sabtu 07.00-09.00', 'Lapangan basket', 'Sekolah'],
  'EKS-FUTSAL': ['Pradipta Krisnamurti, S.IP.', '', 'Selasa 15.30-17.30 & Jumat 13.00-15.00', 'Lapangan futsal', 'Sekolah'],
  'EKS-MENEMBAK': ['Farhan Imanullah, S.Pd., Gr.', '', 'Kamis 15.30-17.30', 'Ampiteater', 'Sekolah'],
  'EKS-TAEKWONDO': ['Avarha Mahaputri Jasmine Novarman, M.Pd.', '', 'Senin 15.30-17.00', 'Selasar', 'Sekolah'],
  'EKS-SILAT': ['Ainnaya Widyaningsih, S.Pd.', '', 'Selasa 15.30-17.00', 'Selasar', 'Sekolah'],
  'EKS-PANAHAN': ['Alif Fadli, S.Pd., Gr.', '', 'Selasa 15.30-17.00', 'Lapangan rumput', 'Sekolah'],
  'EKS-BULUTANGKIS': ['Jihan Maulida Fadhilah, S.Pd. & Muhammad Farel Pramudya, S.Pd.', '', 'Jumat 14.00-16.00', 'Taufik Hidayat Arena', 'Luar Sekolah'],
  'EKS-RENANG': ['Marcellino Danu Ega, S.Pd., Gr.', '', 'Jumat 14.30-16.00', 'Kolam renang', 'Luar Sekolah'],
  'EKS-MLBB': ['Gleen Dani Caesar Hutasoit, S.Pd.', '', 'Jumat 16.00-17.30', 'Ruang kelas', 'Sekolah'],
  'EKS-BT2Q': ['Ujang Azwar, S.Pd., M.Ak.', '', 'Kamis 15.30-17.00', 'Ruang kelas / Masjid', 'Sekolah']
};

/**
 * Pelatih per ekskul — sumber: spreadsheet "Daftar Hadir Ekstrakurikuler", sheet "Gaji Pelatih"
 * (diambil nama saja; data rekening & honor TIDAK disalin). Dipakai bila kolom Pelatih masih kosong.
 */
var PELATIH_AWAL = {
  'EKS-TAEKWONDO': 'Rivo Arief Ardiansyah',
  'EKS-RATOEHJAROE': 'Fadhil',
  'EKS-BAND': 'Haykal Ghifari Qurniatama',
  'EKS-FOTOGRAFI': 'Radno Hardiyansah, S.Pd.',
  'EKS-JEPANG': 'Nur Fadilah Zahidah, M.Pd.',
  'EKS-PANAHAN': 'Rahmat Kurniawan & Nuha Khairunnisa',
  'EKS-SILAT': 'Andrew Singgih Suharso',
  'EKS-TARI': 'Wisma Linda (Tradisional) & Sefiana Nur Kholifah (Modern)',
  'EKS-MANGA': 'Riantika Diah Ayu, M.Pd.',
  'EKS-GAMBANGKROMONG': 'Aris Mayadih & Azka Kacrit',
  'EKS-PENGGALANG': 'Eko Prabowo Sunarman',
  'EKS-ENGLISH': 'Muhammad Haikal Agusty',
  'EKS-ROBOTIC': 'Ardiansyah Siddiq',
  'EKS-BT2Q': 'Ahmad Ashfia, Lc., M.Pd.',
  'EKS-MENEMBAK': 'Glenn Clifton Apfel',
  'EKS-THEATER': 'Ilman Bahri',
  'EKS-KIR': 'Bella Tanira',
  'EKS-FUTSAL': 'Muhammad Armidi',
  'EKS-BULUTANGKIS': 'Rico Agus Saputro, Junio Ekina, Fatihilah Anwar & Ghaftan Nabil',
  'EKS-RENANG': 'Perwira Adi Nugroho',
  'EKS-BASKET': 'Swilia Galih Puspa, S.Pd.',
  'EKS-MLBB': 'Devon Sharon Imanuel',
  'EKS-PADUANSUARA': 'Rekha Putri Amelia'
};

/**
 * Template broadcast WhatsApp per ekskul. Placeholder diisi otomatis dari form sesi:
 * {emoji} {ekskul} {EKSKUL} {sekolah} {SEKOLAH} {hari_tanggal} {jam_mulai} {jam_selesai}
 * {lokasi} {link_lokasi} {materi} {pelatih} {pembina}
 * Ekskul tanpa template memakai template umum di Index.html. Bisa diubah dari tab Input Absen.
 * Kolom: [Link Lokasi, Template berangkat, Template pulang]
 */
var TEMPLATE_WA_AWAL = {
  'EKS-BULUTANGKIS': ['https://share.google/ZH9scI7Iu8I6U69GG',
    '🏸 LATIHAN EKSKUL BULUTANGKIS {SEKOLAH} 🏸\n\n' +
    'Assalamu\'alaikum warahmatullahi wabarakatuh.\nHalo, siswa-siswi {sekolah}! 👋\n\n' +
    'Waktunya yang ditunggu-tunggu tiba! Latihan Ekskul Bulutangkis {sekolah} akan segera dimulai kembali!\n\n' +
    '📅 Hari/Tanggal: {hari_tanggal}\n🕒 Waktu: {jam_mulai} - {jam_selesai} WIB\n📍 Lokasi: {lokasi}\n{link_lokasi}\n\n' +
    'Untuk kalian yang akan ikut, yuk merapat ke latihan kita ini!\nPerlengkapan yang wajib dibawa:\n' +
    '✅ Baju olahraga\n✅ Sepatu olahraga/bulutangkis\n✅ Raket\n✅ Botol minum\n✅ Semangat dan kedisiplinan\n\n' +
    '📌 Info penting:\nSetelah sholat Jumat, siswa harap sudah kumpul di lobby sekolah ya, karena kita akan berangkat bareng-bareng ke arena menggunakan grab car.\n\n' +
    'Untuk kepulangan setelah selesai latihan, siswa harap dijemput oleh orang tua masing-masing langsung di GOR {lokasi}.\n\n' +
    'Yuk, tunjukkan semangat, kekompakan, dan skill terbaik kalian! Jadi bagian dari perjuangan bulu tangkis {sekolah}!\n\n' +
    'Kami tunggu di lapangan! 💙🏸\n\n#LabschoolCiracas #EkskulBulutangkis #LatihanPerdana #SmashYourLimits',
    'Halo semuanya! 🏸\n\nAlhamdulillah, sesi latihan bulutangkis hari ini sudah berakhir. Terima kasih buat semangat luar biasa dari teman-teman semua hari ini! 🔥\n\n' +
    'Jangan lupa untuk wajib mengisi absensi kehadiran latihan melalui tautan di bawah ini ya:\n👉 https://bit.ly/Absen_Badminton_Labscira\n\n' +
    'Hati-hati di jalan saat pulang, jangan lupa minum air putih, dan selamat beristirahat. Sampai jumpa di jadwal latihan selanjutnya! 🙏✨']
};

/* =================================================================== *
 *  ENTRY POINT
 * =================================================================== */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(CONFIG.APP_NAME + ' — ' + CONFIG.SCHOOL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Satu pintu untuk semua panggilan dari frontend: google.script.run.api(aksi, token, data) */
function api(aksi, token, data) {
  try {
    data = data || {};
    if (aksi === 'config') return ok_(configPublik_());
    if (aksi === 'login') return ok_(aksiLogin_(data));
    var user = wajibLogin_(token);
    var fn = AKSI_[aksi];
    if (!fn) throw new Error('Aksi tidak dikenal: ' + aksi);
    return ok_(fn(user, data));
  } catch (e) {
    return { ok: false, error: (e && e.message) ? e.message : String(e) };
  }
}

var AKSI_ = {
  logout: aksiLogout_,
  bootstrap: aksiBootstrap_,
  ekskulDetail: aksiEkskulDetail_,
  siswaCari: aksiSiswaCari_,
  anggotaTambah: aksiAnggotaTambah_,
  anggotaImpor: aksiAnggotaImpor_,
  anggotaKeluar: aksiAnggotaKeluar_,
  sesiSimpan: aksiSesiSimpan_,
  lomba: aksiLomba_,
  sinkronLomba: aksiSinkronLomba_,
  cekBentrok: aksiCekBentrok_,
  nominasiSimpan: aksiNominasiSimpan_,
  nominasiStatus: aksiNominasiStatus_,
  nilaiSimpan: aksiNilaiSimpan_,
  monitoring: aksiMonitoring_,
  ekskulSimpan: aksiEkskulSimpan_,
  penggunaList: aksiPenggunaList_,
  penggunaSimpan: aksiPenggunaSimpan_,
  gantiPin: aksiGantiPin_,
  pemetaanSimpan: aksiPemetaanSimpan_,
  pengaturanSimpan: aksiPengaturanSimpan_,
  diagnostik: aksiDiagnostik_,
  templateWaSimpan: aksiTemplateWaSimpan_,
  imporNilaiSheet: aksiImporNilaiSheet_
};

/* =================================================================== *
 *  SETUP (jalankan sekali dari editor Apps Script)
 * =================================================================== */

function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SALT')) props.setProperty('SALT', Utilities.getUuid());

  var dbId = CONFIG.DB_ID || props.getProperty('DB_ID');
  var ss;
  if (dbId) {
    ss = SpreadsheetApp.openById(dbId);
  } else {
    ss = SpreadsheetApp.create(CONFIG.APP_NAME + ' — Database Ekskul ' + CONFIG.SCHOOL);
    props.setProperty('DB_ID', ss.getId());
  }

  Object.keys(SKEMA).forEach(function (nama) {
    var sh = ss.getSheetByName(nama);
    if (!sh) sh = ss.insertSheet(nama);
    var kolom = SKEMA[nama];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, sh.getMaxRows(), kolom.length).setNumberFormat('@');
      sh.getRange(1, 1, 1, kolom.length).setValues([kolom]).setFontWeight('bold');
      sh.setFrozenRows(1);
    } else {
      var ada = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String);
      var kurang = kolom.filter(function (k) { return ada.indexOf(k) < 0; });
      if (kurang.length) sh.getRange(1, ada.length + 1, 1, kurang.length).setValues([kurang]).setFontWeight('bold');
    }
  });
  var bawaan = ss.getSheetByName('Sheet1') || ss.getSheetByName('Lembar1');
  if (bawaan && ss.getSheets().length > 1) ss.deleteSheet(bawaan);

  // Seed ekskul
  var tEks = tabel_('Ekskul', ss);
  if (tEks.rows.length === 0) {
    var now = sekarang_();
    var baris = EKSKUL_AWAL.map(function (e) {
      var r = [e[0], e[1], e[2], e[3], e[4], e[5], e[6], '', '', '', '', '', e[7], '', 'Ya', now];
      while (r.length < SKEMA.Ekskul.length) r.push('');
      return r;
    });
    tEks.sh.getRange(2, 1, baris.length, SKEMA.Ekskul.length).setValues(baris);
    tEks = tabel_('Ekskul', ss);
  }
  // Isi Pembina/Jadwal/Tempat dari surat jadwal ekskul (hanya kolom yang masih kosong)
  tEks.rows.forEach(function (r) {
    var p = PEMBINA_AWAL[r['ID']];
    if (!p) return;
    var ubahan = false;
    [['Pembina', 0], ['Email Pembina', 1], ['Jadwal', 2], ['Venue', 3]].forEach(function (k) {
      if (!r[k[0]] && p[k[1]]) { r[k[0]] = p[k[1]]; ubahan = true; }
    });
    if (!r['Pelatih'] && PELATIH_AWAL[r['ID']]) { r['Pelatih'] = PELATIH_AWAL[r['ID']]; ubahan = true; }
    var w = TEMPLATE_WA_AWAL[r['ID']];
    if (w) [['Link Lokasi', 0], ['Template WA Berangkat', 1], ['Template WA Pulang', 2]].forEach(function (k) {
      if (!r[k[0]] && w[k[1]]) { r[k[0]] = w[k[1]]; ubahan = true; }
    });
    if (ubahan) ubah_(tEks, r._row, r);
  });

  // Pengaturan
  var tSet = tabel_('Pengaturan', ss);
  var ada = {};
  tSet.rows.forEach(function (r) { ada[r['Kunci']] = true; });
  PENGATURAN_AWAL.forEach(function (p) { if (!ada[p[0]]) tSet.sh.appendRow(p); });

  // Folder dokumentasi foto
  if (!props.getProperty('FOLDER_ID')) {
    var folder = DriveApp.createFolder(CONFIG.APP_NAME + ' — Dokumentasi Sesi');
    props.setProperty('FOLDER_ID', folder.getId());
  }

  // Akun Super Admin pertama = pemilik script
  var tUser = tabel_('Pengguna', ss);
  var pesan = 'Database: ' + ss.getUrl();
  if (tUser.rows.length === 0) {
    var email = (Session.getEffectiveUser().getEmail() || '').toLowerCase();
    var pin = pinAcak_();
    tUser.sh.appendRow(['USR-' + idPendek_(), email, 'Super Admin', 'super_admin', '', hashPin_(email, pin), 'Ya', '', sekarang_()]);
    pesan += '\nAkun Super Admin: ' + email + '  PIN: ' + pin + '  (catat, lalu ganti PIN setelah login)';
  }
  // Uji akses ke Bina Prestasi
  var bp = SpreadsheetApp.openById(CONFIG.BINA_PRESTASI_ID);
  pesan += '\nTerhubung ke Bina Prestasi: ' + bp.getName() + ' (' + (bp.getSheetByName('Lomba').getLastRow() - 1) + ' baris lomba)';
  Logger.log(pesan);
  return pesan;
}

/* =================================================================== *
 *  UTILITAS SHEET
 * =================================================================== */

function db_() {
  var id = CONFIG.DB_ID || PropertiesService.getScriptProperties().getProperty('DB_ID');
  if (!id) throw new Error('Database belum dibuat. Jalankan fungsi setup() di editor Apps Script.');
  return SpreadsheetApp.openById(id);
}

function bp_() { return SpreadsheetApp.openById(CONFIG.BINA_PRESTASI_ID); }

/** Baca sheet menjadi array objek (kunci = judul kolom). */
function tabel_(nama, ss) {
  ss = ss || db_();
  var sh = ss.getSheetByName(nama);
  if (!sh) throw new Error('Sheet "' + nama + '" tidak ditemukan.');
  var v = sh.getDataRange().getValues();
  var h = (v[0] || []).map(function (x) { return String(x).trim(); });
  var rows = [];
  for (var i = 1; i < v.length; i++) {
    var kosong = true;
    var o = { _row: i + 1 };
    for (var j = 0; j < h.length; j++) {
      if (!h[j]) continue;
      var s = teks_(v[i][j]);
      if (s !== '') kosong = false;
      o[h[j]] = s;
    }
    if (!kosong) rows.push(o);
  }
  return { sh: sh, h: h, rows: rows };
}

function barisDari_(t, obj) { return t.h.map(function (k) { return obj[k] == null ? '' : obj[k]; }); }
function tambah_(t, obj) { t.sh.appendRow(barisDari_(t, obj)); }
function ubah_(t, rowNo, obj) { t.sh.getRange(rowNo, 1, 1, t.h.length).setValues([barisDari_(t, obj)]); }

function simpanObj_(t, obj, kunciFn) {
  var cocok = null;
  for (var i = 0; i < t.rows.length; i++) { if (kunciFn(t.rows[i])) { cocok = t.rows[i]; break; } }
  if (cocok) {
    var gabung = {};
    Object.keys(cocok).forEach(function (k) { gabung[k] = cocok[k]; });
    Object.keys(obj).forEach(function (k) { gabung[k] = obj[k]; });
    ubah_(t, cocok._row, gabung);
    return gabung;
  }
  tambah_(t, obj);
  return obj;
}

/** Ubah nilai sel jadi string. Tanggal → yyyy-MM-dd, jam → HH:mm. */
function teks_(x) {
  if (x === null || x === undefined) return '';
  if (Object.prototype.toString.call(x) === '[object Date]') {
    if (isNaN(x.getTime())) return '';
    if (x.getFullYear() < 1900) return Utilities.formatDate(x, CONFIG.TZ, 'HH:mm');
    var jam = Utilities.formatDate(x, CONFIG.TZ, 'HH:mm:ss');
    return jam === '00:00:00' ? Utilities.formatDate(x, CONFIG.TZ, 'yyyy-MM-dd')
      : Utilities.formatDate(x, CONFIG.TZ, "yyyy-MM-dd'T'HH:mm:ss");
  }
  return String(x).trim();
}

function tanggalIso_(s) {
  s = String(s || '').trim();
  if (!s) return '';
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/); // dd/mm/yyyy
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}

function hariIni_() { return Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-MM-dd'); }
function sekarang_() { return Utilities.formatDate(new Date(), CONFIG.TZ, "yyyy-MM-dd'T'HH:mm:ss"); }
function idPendek_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(); }
function pinAcak_() { return String(Math.floor(100000 + Math.random() * 900000)); }
function ok_(data) { return { ok: true, data: data }; }
function daftar_(s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(String); }
function ya_(s) { return /^(ya|y|yes|true|1)$/i.test(String(s || '').trim()); }

function normal_(s) {
  s = String(s || '');
  if (s.normalize) s = s.normalize('NFKD');
  return s.toLowerCase().replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** "8C" / "VIII C" / "VIII - C" → "VIII - C" (format standar sekolah) */
function kelasStandar_(k) {
  k = String(k || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!k) return '';
  var rom = { '7': 'VII', '8': 'VIII', '9': 'IX' };
  var m = k.match(/^([789])\s*-?\s*([A-Z])$/);
  if (m) return rom[m[1]] + ' - ' + m[2];
  m = k.match(/^(VII|VIII|IX)\s*-?\s*([A-Z])$/);
  if (m) return m[1] + ' - ' + m[2];
  return k;
}

function pengaturan_() {
  var o = {};
  tabel_('Pengaturan').rows.forEach(function (r) { o[r['Kunci']] = r['Nilai']; });
  PENGATURAN_AWAL.forEach(function (p) { if (o[p[0]] === undefined) o[p[0]] = p[1]; });
  return o;
}

/** Rentang tanggal semester aktif. Semester 1: Jul–Des, Semester 2: Jan–Jun. */
function rentangSemester_(ta, sem) {
  var th = String(ta || '').split('/');
  var a = parseInt(th[0], 10), b = parseInt(th[1] || (a + 1), 10);
  if (!a) { var y = new Date().getFullYear(); a = y; b = y + 1; }
  return String(sem) === '2' ? { dari: b + '-01-01', sampai: b + '-06-30' } : { dari: a + '-07-01', sampai: a + '-12-31' };
}

function jsonAman_(t) { try { return t ? JSON.parse(t) : {}; } catch (e) { return {}; } }

/** Tanggal mulai absen (YYYY-MM-DD) dari Pengaturan; kosong = tidak dibatasi. */
function mulaiAbsen_(set) {
  return tanggalIso_((set || pengaturan_())['Mulai Absen']) || '';
}

/** Rentang semester aktif yang dipotong oleh Mulai Absen (dipakai rekap & monitoring). */
function rentangAktif_(set) {
  var r = rentangSemester_(set['Tahun Ajaran'], set['Semester']);
  var m = mulaiAbsen_(set);
  if (m && m > r.sampai) {
    // Mulai absen jatuh di semester berikutnya (mis. Januari saat Semester masih 1): pakai sisa rentang semester 2.
    var r2 = rentangSemester_(set['Tahun Ajaran'], '2');
    return { dari: m, sampai: m <= r2.sampai ? r2.sampai : m, mulaiAbsen: m };
  }
  if (m && m > r.dari) r = { dari: m, sampai: r.sampai, mulaiAbsen: m };
  return r;
}

function catatLog_(user, aksi, detail) {
  try { tabel_('Log').sh.appendRow([sekarang_(), user ? user.email : '', aksi, String(detail || '').slice(0, 500)]); } catch (e) { }
}

function kunci_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* =================================================================== *
 *  AUTENTIKASI (email + PIN, mendukung pelatih eksternal non-domain)
 * =================================================================== */

function hashPin_(email, pin) {
  var salt = PropertiesService.getScriptProperties().getProperty('SALT') || '';
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + String(email).toLowerCase() + '|' + String(pin));
  return Utilities.base64Encode(raw);
}

function configPublik_() {
  return { appName: CONFIG.APP_NAME, subtitle: CONFIG.APP_SUBTITLE, school: CONFIG.SCHOOL, bpUrl: CONFIG.BINA_PRESTASI_URL,
    sumberNilai: 'https://docs.google.com/spreadsheets/d/' + CONFIG.SUMBER_NILAI_ID + '/edit' };
}

/** Hash password versi Bina Prestasi: x = H(salt + ':' + pw), lalu 300x x = H(x + salt); H = base64url(SHA-256). */
function hashBP_(pw, salt) {
  var h = function (t) {
    return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8));
  };
  var x = h(salt + ':' + pw);
  for (var i = 0; i < 300; i++) x = h(x + salt);
  return x;
}
/** Akun guru di sheet Pengguna Bina Prestasi (Email | Nama | Peran | Aktif | Hash Password | Salt | ... | Terkunci Sampai). */
function akunBP_(email) {
  if (!CONFIG.LOGIN_BINA_PRESTASI) return null;
  try {
    return tabel_('Pengguna', bp_()).rows.filter(function (x) { return String(x['Email']).trim().toLowerCase() === email; })[0] || null;
  } catch (e) { return null; }
}

/** Nama orang sama? Gelar (setelah koma) diabaikan; boleh beda 1 huruf / singkatan. */
function namaSama_(a, b) {
  var inti = function (x) { return tokenNama_(String(x || '').split(',')[0]); };
  var p = inti(a), q = inti(b);
  if (p.length < 2 || q.length < 2) return p.join(' ') === q.join(' ') && p.length > 0;
  var pendek = p.length <= q.length ? p : q, panjang = pendek === p ? q : p;
  return panjang.length - pendek.length <= 1 && tokenUrut_(pendek, panjang);
}

function aksiLogin_(d) {
  var email = String(d.email || '').trim().toLowerCase();
  var pw = String(d.pin || '');
  if (!email || !pw) throw new Error('Isi email dan password.');
  var cache = CacheService.getScriptCache();
  var kGagal = 'gagal_' + email;
  var gagal = parseInt(cache.get(kGagal) || '0', 10);
  if (gagal >= 5) throw new Error('Terlalu banyak percobaan. Coba lagi 15 menit lagi.');

  var t = tabel_('Pengguna');
  var lokal = t.rows.filter(function (r) { return String(r['Email']).toLowerCase() === email; })[0] || null;
  var bp = akunBP_(email), sumber = null;

  // 1) Email & password akun Bina Prestasi (hanya dibaca & dicocokkan; tidak ada yang ditulis ke Bina Prestasi)
  if (bp && bp['Hash Password'] && bp['Salt']) {
    if (!ya_(bp['Aktif'])) throw new Error('Akun Bina Prestasi Anda nonaktif. Hubungi admin.');
    var kunci = bp['Terkunci Sampai'] ? new Date(String(bp['Terkunci Sampai']).replace(' ', 'T')) : null;
    if (kunci && !isNaN(kunci.getTime()) && kunci > new Date()) throw new Error('Akun sedang terkunci di Bina Prestasi. Coba lagi nanti.');
    if (hashBP_(pw, bp['Salt']) === bp['Hash Password'] || hashBP_(pw.trim(), bp['Salt']) === bp['Hash Password']) sumber = 'bp';
  }
  // 2) Akun lokal Bina Talenta (pelatih eksternal) dengan PIN
  if (!sumber && lokal && ya_(lokal['Aktif']) && lokal['PIN Hash'] === hashPin_(email, pw.trim())) sumber = 'lokal';
  if (!sumber) {
    cache.put(kGagal, String(gagal + 1), 900);
    throw new Error(bp ? 'Password salah. Gunakan password yang sama dengan Bina Prestasi.' : 'Email atau PIN salah.');
  }
  cache.remove(kGagal);
  if (lokal && !ya_(lokal['Aktif'])) throw new Error('Akses Bina Talenta untuk akun ini dinonaktifkan.');

  // Peran: pengaturan di sheet Pengguna Bina Talenta menang; selain itu Admin BP = Super Admin, lainnya Pembina
  var peran = lokal ? lokal['Peran'] : (/admin/i.test(bp['Peran']) ? 'super_admin' : 'pembina');
  var namaBP = (bp && bp['Nama']) || '';
  if (CONFIG.ADMIN_TAMBAHAN.some(function (x) { return x.toLowerCase() === email || (namaBP && namaSama_(x, namaBP)); })) peran = 'super_admin';
  var user = { id: lokal ? lokal['ID'] : 'BP:' + email, email: email, nama: (bp && bp['Nama']) || (lokal && lokal['Nama']) || email,
    peran: peran, ekskul: lokal ? daftar_(lokal['ID Ekskul']) : [], sumber: sumber };
  // Akses ekskul otomatis: email tercantum di kolom Email Pelatih/Pembina, atau nama akun BP = nama di kolom Pembina
  tabel_('Ekskul').rows.forEach(function (r) {
    var surel = daftar_(r['Email Pelatih']).concat(daftar_(r['Email Pembina'])).map(function (x) { return x.toLowerCase(); });
    var olehNama = namaBP && String(r['Pembina'] || '').split(/\s*(?:&|\/|;|\bdan\b)\s*/).some(function (p) { return namaSama_(p, namaBP); });
    if ((surel.indexOf(email) >= 0 || olehNama) && user.ekskul.indexOf(r['ID']) < 0) user.ekskul.push(r['ID']);
  });
  var token = Utilities.getUuid();
  cache.put('tok_' + token, JSON.stringify(user), CONFIG.SESI_DETIK);
  if (lokal) t.sh.getRange(lokal._row, t.h.indexOf('Login Terakhir') + 1).setValue(sekarang_());
  catatLog_(user, 'login', sumber);
  return { token: token, user: user };
}

function wajibLogin_(token) {
  if (!token) throw new Error('SESI_HABIS');
  var s = CacheService.getScriptCache().get('tok_' + token);
  if (!s) throw new Error('SESI_HABIS');
  return JSON.parse(s);
}

function aksiLogout_(user, d) { CacheService.getScriptCache().remove('tok_' + d.token); return true; }

function isAdmin_(u) { return u.peran === 'super_admin'; }
function wajibAdmin_(u) { if (!isAdmin_(u)) throw new Error('Hanya Super Admin.'); }
function bolehEkskul_(u, id) { return isAdmin_(u) || u.ekskul.indexOf(id) >= 0; }
function wajibEkskul_(u, id) { if (!bolehEkskul_(u, id)) throw new Error('Anda tidak punya akses ke ekskul ini.'); }

function aksiGantiPin_(user, d) {
  if (user.sumber === 'bp') throw new Error('Akun ini memakai password Bina Prestasi. Ganti password lewat prestasi.smplabscira.sch.id.');
  var baru = String(d.pinBaru || '');
  if (!/^\d{6}$/.test(baru)) throw new Error('PIN baru harus 6 digit angka.');
  var t = tabel_('Pengguna');
  var u = t.rows.filter(function (r) { return r['ID'] === user.id; })[0];
  if (!u || u['PIN Hash'] !== hashPin_(user.email, d.pinLama)) throw new Error('PIN lama salah.');
  u['PIN Hash'] = hashPin_(user.email, baru);
  ubah_(t, u._row, u);
  return true;
}

/* =================================================================== *
 *  DATA EKSKUL, SISWA, ANGGOTA
 * =================================================================== */

function ekskulList_() {
  return tabel_('Ekskul').rows.filter(function (r) { return r['Aktif'] !== 'Tidak'; }).map(function (r) {
    return {
      id: r['ID'], nama: r['Nama'], klaster: r['Klaster'], bidang: daftar_(r['Bidang Bina Prestasi']),
      kataKunci: daftar_(r['Kata Kunci']), tag: daftar_(r['Tag Integrasi']), tipe: r['Tipe Delegasi'] || 'individu',
      pelatih: r['Pelatih'], emailPelatih: r['Email Pelatih'], pembina: r['Pembina'], emailPembina: r['Email Pembina'],
      jadwal: r['Jadwal'], tipeLokasi: r['Tipe Lokasi'] || 'Sekolah', venue: r['Venue'], linkLokasi: r['Link Lokasi'] || '',
      waBerangkat: r['Template WA Berangkat'] || '', waPulang: r['Template WA Pulang'] || ''
    };
  });
}

function aksiBootstrap_(user) {
  var set = pengaturan_();
  var semua = ekskulList_();
  var milik = semua.filter(function (e) { return bolehEkskul_(user, e.id); });
  var lomba = lombaUntuk_(semua);
  var hitung = {};
  milik.forEach(function (e) {
    hitung[e.id] = lomba.filter(function (l) { return l.aktif && l.ekskul.indexOf(e.id) >= 0; }).length;
  });
  return {
    user: user, config: configPublik_(), pengaturan: set,
    semester: rentangAktif_(set), mulaiAbsen: mulaiAbsen_(set),
    ekskul: milik, jumlahEkskulSekolah: semua.length, lombaAktif: hitung, hariIni: hariIni_()
  };
}

/** Master siswa dari Bina Prestasi (sheet Siswa), status Aktif. */
function siswaBP_() {
  var cache = CacheService.getScriptCache();
  var c = cache.get('siswa_bp');
  if (c) return JSON.parse(c);
  var list = tabel_('Siswa', bp_()).rows.filter(function (r) {
    return !r['Status'] || /aktif/i.test(r['Status']);
  }).map(function (r) {
    return { id: r['ID'], nis: r['NIS'], nisn: r['NISN'], nama: r['Nama'], kelas: kelasStandar_(r['Kelas']) };
  });
  try { cache.put('siswa_bp', JSON.stringify(list), CONFIG.CACHE_SISWA_DETIK); } catch (e) { }
  return list;
}

function aksiSiswaCari_(user, d) {
  var q = normal_(d.q);
  var kelas = String(d.kelas || '');
  var hasil = siswaBP_().filter(function (s) {
    if (kelas && s.kelas.indexOf(kelas) !== 0) return false;
    return !q || normal_(s.nama).indexOf(q) >= 0 || String(s.nis).indexOf(q) === 0;
  });
  return hasil.slice(0, 60);
}

function aksiEkskulDetail_(user, d) {
  wajibEkskul_(user, d.ekskulId);
  var set = pengaturan_();
  var eks = ekskulList_().filter(function (e) { return e.id === d.ekskulId; })[0];
  if (!eks) throw new Error('Ekskul tidak ditemukan.');
  var anggota = tabel_('Anggota').rows.filter(function (r) {
    return r['ID Ekskul'] === d.ekskulId && r['Status'] !== 'Keluar';
  }).map(function (r) {
    return { id: r['ID'], idSiswa: r['ID Siswa'], nama: r['Nama'], kelas: kelasStandar_(r['Kelas']), ta: r['Tahun Ajaran'] };
  }).sort(urutKelasNama_);
  var sesi = tabel_('Sesi').rows.filter(function (r) { return r['ID Ekskul'] === d.ekskulId; }).map(sesiObj_)
    .sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : (a.mulai < b.mulai ? -1 : 1); });
  var nominasi = tabel_('Nominasi').rows.filter(function (r) { return r['ID Ekskul'] === d.ekskulId; }).map(nominasiObj_);
  var nilai = tabel_('Nilai').rows.filter(function (r) {
    return r['ID Ekskul'] === d.ekskulId && r['Tahun Ajaran'] === set['Tahun Ajaran'] && String(r['Semester']) === String(set['Semester']);
  }).map(function (r) {
    return { anggotaId: r['ID Anggota'], kehadiran: r['Kehadiran'], predikat: r['Predikat'], deskripsi: r['Deskripsi'], diubah: r['Diubah'] };
  });
  return { ekskul: eks, anggota: anggota, sesi: sesi, nominasi: nominasi, nilai: nilai };
}

function urutKelasNama_(a, b) {
  var ka = kelasUrut_(a.kelas), kb = kelasUrut_(b.kelas);
  if (ka !== kb) return ka < kb ? -1 : 1;
  return a.nama.localeCompare(b.nama);
}
function kelasUrut_(k) {
  var m = String(k).match(/^(VII|VIII|IX)\s*-\s*([A-Z])/);
  if (!m) return 'Z' + k;
  return ({ VII: '7', VIII: '8', IX: '9' })[m[1]] + m[2];
}

function sesiObj_(r) {
  var absen = {};
  try { absen = r['Absen'] ? JSON.parse(r['Absen']) : {}; } catch (e) { absen = {}; }
  return {
    id: r['ID'], ekskulId: r['ID Ekskul'], tanggal: tanggalIso_(r['Tanggal']), mulai: r['Jam Mulai'], selesai: r['Jam Selesai'],
    jenis: r['Jenis'], lomba: r['Lomba'] || '', absenPelatih: jsonAman_(r['Absen Pelatih']), status: r['Status Sesi'] || 'Normal', tipeLokasi: r['Tipe Lokasi'], venue: r['Venue'], topik: r['Topik'],
    pelatihHadir: ya_(r['Pelatih Hadir']), pelatihNama: String(r['Nama Pelatih Hadir'] || '').split(/\s*;\s*/).filter(String), foto: daftar_(r['Foto']), absen: absen, dibuatOleh: r['Dibuat Oleh'], diubah: r['Diubah']
  };
}

function aksiAnggotaTambah_(user, d) {
  wajibEkskul_(user, d.ekskulId);
  var set = pengaturan_();
  var master = {};
  siswaBP_().forEach(function (s) { master[s.id] = s; });
  return kunci_(function () {
    var t = tabel_('Anggota');
    var ada = {};
    t.rows.forEach(function (r) { if (r['ID Ekskul'] === d.ekskulId && r['Status'] !== 'Keluar') ada[r['ID Siswa']] = true; });
    var baru = 0;
    (d.siswaIds || []).forEach(function (sid) {
      var s = master[sid];
      if (!s || ada[sid]) return;
      tambah_(t, { 'ID': 'AGT-' + idPendek_(), 'ID Ekskul': d.ekskulId, 'ID Siswa': sid, 'Nama': s.nama, 'Kelas': s.kelas,
        'Tahun Ajaran': set['Tahun Ajaran'], 'Status': 'Aktif', 'Ditambah Oleh': user.email, 'Ditambah': sekarang_() });
      ada[sid] = true; baru++;
    });
    catatLog_(user, 'anggotaTambah', d.ekskulId + ' +' + baru);
    return { ditambah: baru };
  });
}

/** Impor roster (format spreadsheet sekolah: No | Kelas | Nama Siswa | Nilai). Nama dicocokkan ke master Bina Prestasi. */
function aksiAnggotaImpor_(user, d) {
  wajibEkskul_(user, d.ekskulId);
  var set = pengaturan_();
  var idx = indeksSiswa_(siswaBP_());
  return kunci_(function () {
    var t = tabel_('Anggota');
    var ada = {};
    t.rows.forEach(function (r) {
      if (r['ID Ekskul'] === d.ekskulId && r['Status'] !== 'Keluar') ada[r['ID Siswa'] || normal_(r['Nama'])] = true;
    });
    var hasil = { cocok: 0, tanpaMaster: [], lewati: 0 };
    var baru = [];
    (d.baris || []).forEach(function (b) {
      var nama = String(b.nama || '').trim();
      if (!nama) return;
      var c = cocokSiswa_(nama, b.kelas, idx);
      var s = c.siswa;
      var sid = s ? s.id : idLokal_(nama);
      if (ada[sid]) { hasil.lewati++; return; }
      baru.push(barisDari_(t, { 'ID': 'AGT-' + idPendek_(), 'ID Ekskul': d.ekskulId, 'ID Siswa': sid, 'Nama': s ? s.nama : nama,
        'Kelas': s ? s.kelas : kelasStandar_(b.kelas), 'Tahun Ajaran': set['Tahun Ajaran'], 'Status': 'Aktif', 'Ditambah Oleh': user.email, 'Ditambah': sekarang_() }));
      ada[sid] = true;
      if (s) hasil.cocok++; else hasil.tanpaMaster.push(nama);
    });
    if (baru.length) t.sh.getRange(t.sh.getLastRow() + 1, 1, baru.length, t.h.length).setValues(baru);
    catatLog_(user, 'anggotaImpor', d.ekskulId + ' cocok=' + hasil.cocok + ' tanpaMaster=' + hasil.tanpaMaster.length);
    return hasil;
  });
}

/* ---------- pencocokan nama siswa ke master Bina Prestasi ---------- */
function tokenNama_(s) { return normal_(s).split(' ').filter(String); }
function jarak_(a, b) {
  var m = a.length, n = b.length, d = [], i, j;
  for (i = 0; i <= m; i++) d[i] = [i];
  for (j = 0; j <= n; j++) d[0][j] = j;
  for (i = 1; i <= m; i++) for (j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
function tokenSama_(a, b) {
  if (a === b) return true;
  if (a.length === 1 || b.length === 1) return a[0] === b[0];          // singkatan: "H." = Hanania
  return a.length >= 5 && b.length >= 5 && jarak_(a, b) <= 1;          // salah ketik 1 huruf
}
/** Semua token a ditemukan berurutan di b? */
function tokenUrut_(a, b) {
  var j = 0;
  for (var i = 0; i < a.length; i++) {
    var ketemu = false;
    for (var k = j; k < b.length; k++) { if (tokenSama_(a[i], b[k])) { ketemu = true; j = k + 1; break; } }
    if (!ketemu) return false;
  }
  return true;
}
function indeksSiswa_(list) {
  var byNama = {};
  list.forEach(function (s) { var k = normal_(s.nama); (byNama[k] = byNama[k] || []).push(s); s._tok = tokenNama_(s.nama); });
  return { list: list, byNama: byNama };
}
/** Cocokkan nama (+kelas) ke master. Urutan: nama persis → nama mirip di kelas yang sama (singkatan/salah ketik). */
function cocokSiswa_(nama, kelas, idx) {
  kelas = kelasStandar_(kelas);
  var kand = idx.byNama[normal_(nama)] || [];
  if (kand.length > 1 && kelas) kand = kand.filter(function (s) { return s.kelas === kelas; });
  if (kand.length === 1) return { siswa: kand[0], cara: 'persis' };
  // nama & kelas identik = data dobel di master Bina Prestasi → pakai yang pertama
  if (kand.length > 1 && kand.every(function (x) { return x.kelas === kand[0].kelas; })) return { siswa: kand[0], cara: 'duplikat', lain: kand.slice(1) };
  if (kand.length > 1) return { siswa: null, cara: 'ganda' };
  var tq = tokenNama_(nama);
  var hasil = idx.list.filter(function (s) {
    if (kelas && s.kelas !== kelas) return false;
    var pendek = tq.length <= s._tok.length ? tq : s._tok, panjang = pendek === tq ? s._tok : tq;
    return pendek.length >= 2 && panjang.length - pendek.length <= 2 && tokenUrut_(pendek, panjang);
  });
  if (hasil.length === 1) return { siswa: hasil[0], cara: 'mirip' };
  return { siswa: null, cara: hasil.length ? 'ganda' : 'tidak' };
}
/** ID tetap untuk siswa yang belum ada di master, supaya 1 siswa di beberapa ekskul tetap terdeteksi sama. */
function idLokal_(nama) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, normal_(nama));
  return 'LOK-' + b.slice(0, 5).map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join('').toUpperCase();
}

/* ---------- impor dari spreadsheet "Nilai Ekskul Akhir" (1 sheet per ekskul) ---------- */
function idSpreadsheet_(s) {
  var m = String(s || '').match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  return m ? m[1] : String(s || '').trim();
}
function bersihPelatih_(s) {
  s = String(s || '').replace(/\.{2,}/g, '').replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim();
  if (!/[a-z]/i.test(s)) return '';
  if (s === s.toUpperCase()) s = s.toLowerCase().replace(/(^|\s)\S/g, function (c) { return c.toUpperCase(); });
  return s;
}
/** Baca 1 sheet format rapor: baris "Ekskul :", "Pelatih :", header "No | Kelas | Nama Siswa | Nilai [| Deskripsi]". */
function bacaSheetNilai_(values) {
  var info = { ekskul: '', pelatih: '', semester: '', rows: [] }, head = -1;
  for (var i = 0; i < values.length && i < 20; i++) {
    var a = teks_(values[i][0]), m;
    if ((m = a.match(/^ekskul\s*:\s*(.*)$/i))) info.ekskul = m[1].trim();
    if ((m = a.match(/^pelatih\s*:\s*(.*)$/i))) info.pelatih = bersihPelatih_(m[1]);
    if ((m = a.match(/^semester\s*(\d)/i))) info.semester = m[1];
    if (/^no\.?$/i.test(a) && /nama/i.test(teks_(values[i][2]))) { head = i; break; }
  }
  if (head < 0) return null;
  for (var r = head + 1; r < values.length; r++) {
    var v = values[r], nama = teks_(v[2]), d = teks_(v[3]);
    if (/^jakarta/i.test(d) || /pembina/i.test(d)) break;
    if (!nama) continue;
    var nilai = d.toUpperCase();
    if (['A', 'B', 'C'].indexOf(nilai) < 0) nilai = '';
    info.rows.push({ kelas: teks_(v[1]), nama: nama, nilai: nilai, deskripsi: teks_(v[4]) });
  }
  return info;
}

/** Bisa dijalankan dari editor Apps Script (sekali, setelah setup). */
function imporNilaiEkskulAkhir() {
  var r = imporNilaiEkskul_(CONFIG.SUMBER_NILAI_ID, { email: 'editor' }, false);
  Logger.log(JSON.stringify(r, null, 1));
  return r;
}
function aksiImporNilaiSheet_(user, d) {
  wajibAdmin_(user);
  return imporNilaiEkskul_(d.sumber || CONFIG.SUMBER_NILAI_ID, user, !!d.timpaNilai);
}
function imporNilaiEkskul_(sumber, user, timpaNilai) {
  var src = SpreadsheetApp.openById(idSpreadsheet_(sumber));
  var set = pengaturan_(), ta = set['Tahun Ajaran'], sem = String(set['Semester']);
  var byNama = {};
  ekskulList_().forEach(function (e) { byNama[normal_(e.nama)] = e; });
  var idx = indeksSiswa_(siswaBP_());
  return kunci_(function () {
    var tE = tabel_('Ekskul'), tA = tabel_('Anggota'), tN = tabel_('Nilai');
    var lap = { sumber: src.getName(), semester: sem, ekskul: [], anggotaBaru: 0, nilai: 0, cocokMirip: [], tidakCocok: [], duplikatMaster: [], sheetDilewati: [] };
    var agt = {}, nil = {};
    tA.rows.forEach(function (r) { if (r['Status'] !== 'Keluar') agt[r['ID Ekskul'] + '|' + (r['ID Siswa'] || normal_(r['Nama']))] = r; });
    tN.rows.forEach(function (r) { if (r['Tahun Ajaran'] === ta && String(r['Semester']) === sem) nil[r['ID Ekskul'] + '|' + r['ID Anggota']] = r; });
    var barisA = [], barisN = [];
    src.getSheets().forEach(function (sh) {
      var data = bacaSheetNilai_(sh.getDataRange().getValues());
      if (!data) { lap.sheetDilewati.push(sh.getName()); return; }
      var e = byNama[normal_(sh.getName())] || byNama[normal_(data.ekskul)];
      if (!e) { lap.sheetDilewati.push(sh.getName() + ' (ekskul tidak dikenal)'); return; }
      if (data.semester && data.semester !== sem) { lap.sheetDilewati.push(sh.getName() + ' (semester ' + data.semester + ')'); return; }
      var info = { id: e.id, nama: e.nama, siswa: data.rows.length, anggotaBaru: 0, dinilai: 0, tidakCocok: 0, pelatih: e.pelatih || data.pelatih, pelatihBaru: false };
      if (data.pelatih && !e.pelatih) {
        var re = tE.rows.filter(function (r) { return r['ID'] === e.id; })[0];
        re['Pelatih'] = data.pelatih; re['Diubah'] = sekarang_(); ubah_(tE, re._row, re);
        e.pelatih = data.pelatih; info.pelatihBaru = true;
      }
      data.rows.forEach(function (b) {
        var c = cocokSiswa_(b.nama, b.kelas, idx), s = c.siswa;
        var sid = s ? s.id : idLokal_(b.nama);
        if (!s) { info.tidakCocok++; lap.tidakCocok.push(e.nama + ': ' + b.nama + (b.kelas ? ' (' + b.kelas + ')' : '')); }
        else if (c.cara === 'mirip') lap.cocokMirip.push(e.nama + ': "' + b.nama + '" → ' + s.nama + ' (' + s.kelas + ')');
        else if (c.cara === 'duplikat' && lap.duplikatMaster.indexOf(s.nama) < 0) lap.duplikatMaster.push(s.nama);
        var key = e.id + '|' + sid, ag = agt[key];
        if (!ag) {
          ag = { 'ID': 'AGT-' + idPendek_(), 'ID Ekskul': e.id, 'ID Siswa': sid, 'Nama': s ? s.nama : b.nama,
            'Kelas': s ? s.kelas : kelasStandar_(b.kelas), 'Tahun Ajaran': ta, 'Status': 'Aktif', 'Ditambah Oleh': 'impor ' + user.email, 'Ditambah': sekarang_() };
          barisA.push(barisDari_(tA, ag)); agt[key] = ag; info.anggotaBaru++;
        }
        if (!b.nilai) return;
        var nk = e.id + '|' + ag['ID'], lama = nil[nk];
        if (!lama) {
          var o = { 'ID': 'NIL-' + idPendek_(), 'ID Ekskul': e.id, 'ID Anggota': ag['ID'], 'Tahun Ajaran': ta, 'Semester': sem, 'Kehadiran': '',
            'Predikat': b.nilai, 'Deskripsi': b.deskripsi, 'Diubah Oleh': 'impor ' + user.email, 'Diubah': sekarang_() };
          barisN.push(barisDari_(tN, o)); nil[nk] = o; info.dinilai++;
        } else if (timpaNilai && lama._row) {
          lama['Predikat'] = b.nilai; if (b.deskripsi) lama['Deskripsi'] = b.deskripsi; lama['Diubah'] = sekarang_();
          ubah_(tN, lama._row, lama); info.dinilai++;
        } else info.dinilai++;
      });
      lap.ekskul.push(info); lap.anggotaBaru += info.anggotaBaru; lap.nilai += info.dinilai;
    });
    if (barisA.length) tA.sh.getRange(tA.sh.getLastRow() + 1, 1, barisA.length, tA.h.length).setValues(barisA);
    if (barisN.length) tN.sh.getRange(tN.sh.getLastRow() + 1, 1, barisN.length, tN.h.length).setValues(barisN);
    catatLog_(user, 'imporNilai', lap.sumber + ' anggotaBaru=' + lap.anggotaBaru + ' nilai=' + lap.nilai + ' tidakCocok=' + lap.tidakCocok.length);
    return lap;
  });
}

function aksiAnggotaKeluar_(user, d) {
  wajibEkskul_(user, d.ekskulId);
  return kunci_(function () {
    var t = tabel_('Anggota');
    t.rows.forEach(function (r) {
      if (r['ID'] === d.anggotaId && r['ID Ekskul'] === d.ekskulId) { r['Status'] = 'Keluar'; ubah_(t, r._row, r); }
    });
    return true;
  });
}

/* =================================================================== *
 *  SESI LATIHAN & ABSENSI
 * =================================================================== */

function aksiSesiSimpan_(user, d) {
  wajibEkskul_(user, d.ekskulId);
  var tgl = tanggalIso_(d.tanggal);
  if (!tgl) throw new Error('Tanggal sesi wajib diisi.');
  if (!d.id) throw new Error('ID sesi kosong.');
  if ((d.jenis === 'Pendampingan Lomba' || d.jenis === 'Lomba') && user.peran === 'coach') throw new Error('Pendampingan lomba diisi oleh Pembina.');
  var mulai = mulaiAbsen_();
  if (mulai && tgl < mulai) {
    var bln = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    var p = mulai.split('-');
    throw new Error('Absen baru dimulai ' + (+p[2]) + ' ' + bln[+p[1] - 1] + ' ' + p[0] + '. Pilih tanggal mulai hari itu.');
  }
  var fotoBaru = (d.fotoBaru || []).slice(0, 2);
  var urlFoto = (d.fotoLama || []).slice(0, 2);
  if (fotoBaru.length) {
    var folderId = PropertiesService.getScriptProperties().getProperty('FOLDER_ID');
    var folder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getRootFolder();
    fotoBaru.forEach(function (b64, i) {
      if (urlFoto.length >= 2) return;
      var isi = String(b64).replace(/^data:image\/\w+;base64,/, '');
      var blob = Utilities.newBlob(Utilities.base64Decode(isi), 'image/jpeg', d.ekskulId + '_' + tgl + '_' + (i + 1) + '.jpg');
      urlFoto.push(folder.createFile(blob).getUrl());
    });
  }
  return kunci_(function () {
    var t = tabel_('Sesi');
    if (!d.paksa) {
      var dobel = t.rows.filter(function (r) {
        return r['ID'] !== d.id && r['ID Ekskul'] === d.ekskulId && tanggalIso_(r['Tanggal']) === tgl && r['Jenis'] === d.jenis;
      });
      if (dobel.length) return { duplikat: true, pesan: 'Sudah ada sesi "' + d.jenis + '" pada ' + tgl + '. Simpan tetap sebagai sesi terpisah?' };
    }
    var lama = t.rows.filter(function (r) { return r['ID'] === d.id; })[0];
    var obj = {
      'ID': d.id, 'ID Ekskul': d.ekskulId, 'Tanggal': tgl, 'Jam Mulai': d.mulai || '', 'Jam Selesai': d.selesai || '',
      'Jenis': d.jenis || 'Latihan Rutin', 'Status Sesi': d.status || 'Normal', 'Tipe Lokasi': d.tipeLokasi || 'Sekolah',
      'Venue': d.venue || '', 'Topik': d.topik || '',
      'Pelatih Hadir': (d.pelatihNama && d.pelatihNama.length) || (!d.pelatihNama && d.pelatihHadir) ? 'Ya' : 'Tidak',
      'Lomba': d.lomba || '',
      'Absen Pelatih': d.absenPelatih && Object.keys(d.absenPelatih).length ? JSON.stringify(d.absenPelatih) : '',
      'Nama Pelatih Hadir': (d.pelatihNama || []).map(function (x) { return String(x).trim(); }).filter(String).join('; '),
      'Foto': urlFoto.join(', '), 'Absen': JSON.stringify(d.absen || {}),
      'Dibuat Oleh': lama ? lama['Dibuat Oleh'] : user.email, 'Dibuat': lama ? lama['Dibuat'] : sekarang_(), 'Diubah': sekarang_()
    };
    if (lama) ubah_(t, lama._row, obj); else tambah_(t, obj);
    catatLog_(user, 'sesiSimpan', d.ekskulId + ' ' + tgl);
    return { sesi: sesiObj_(obj) };
  });
}

/* =================================================================== *
 *  INTEGRASI BINA PRESTASI — RADAR LOMBA
 * =================================================================== */

/** Ambil lomba mentah dari sheet "Lomba" Bina Prestasi (cache 60 detik). */
function lombaBP_() {
  var cache = CacheService.getScriptCache();
  var c = cache.get('lomba_bp');
  if (c) return JSON.parse(c);
  var t = tabel_('Lomba', bp_());
  var list = t.rows.filter(function (r) { return !ya_(r['Dihapus']) && r['ID'] && r['Nama Lomba']; }).map(function (r) {
    return {
      id: r['ID'], nama: r['Nama Lomba'], penyelenggara: r['Penyelenggara'], bidang: r['Bidang'], tingkat: r['Tingkat'],
      linkInfo: r['Link Informasi'], linkPoster: r['Link Poster'], buka: tanggalIso_(r['Pendaftaran Dibuka']),
      deadline: tanggalIso_(r['Batas Pendaftaran']), mulai: tanggalIso_(r['Pelaksanaan Mulai']),
      selesai: tanggalIso_(r['Pelaksanaan Selesai']), lokasi: r['Lokasi'], biaya: r['Biaya'], tahap: r['Tahap'],
      publik: r['Tampil Publik'], catatan: r['Catatan'], dibuat: r['Dibuat'], diubah: r['Diubah']
    };
  });
  var paket = { diambil: sekarang_(), lomba: list };
  try { cache.put('lomba_bp', JSON.stringify(paket), CONFIG.CACHE_LOMBA_DETIK); } catch (e) { }
  return paket;
}

function kataAda_(teksNormal, kata) {
  var k = normal_(kata);
  if (!k) return false;
  return (' ' + teksNormal + ' ').indexOf(' ' + k + ' ') >= 0;
}

/**
 * Pencocokan lomba ↔ ekskul:
 *  1) "manual"  : Super Admin memetakan lomba ke ekskul (sheet Pemetaan_Lomba).
 *  2) "cocok"   : kata kunci ekskul ditemukan di Nama/Penyelenggara/Catatan lomba.
 *  3) "bidang"  : tidak ada ekskul yang cocok kata kunci → lomba ditawarkan ke semua
 *                 ekskul dengan Bidang yang sama (mis. lomba Olahraga multi-cabang).
 */
function lombaUntuk_(ekskul) {
  var paket = lombaBP_();
  var peta = {};
  try {
    tabel_('Pemetaan_Lomba').rows.forEach(function (r) {
      peta[r['ID Lomba']] = { ekskul: daftar_(r['ID Ekskul']), sembunyi: ya_(r['Sembunyikan']) };
    });
  } catch (e) { }
  var hari = hariIni_();
  var batasBaru = Utilities.formatDate(new Date(Date.now() - 7 * 864e5), CONFIG.TZ, "yyyy-MM-dd'T'HH:mm:ss");
  var hasil = [];
  paket.lomba.forEach(function (l) {
    var pm = peta[l.id];
    if (pm && pm.sembunyi) return;
    var teks = normal_([l.nama, l.penyelenggara, l.catatan].join(' '));
    var cocok = [], jenis = {};
    if (pm && pm.ekskul.length) {
      pm.ekskul.forEach(function (id) { cocok.push(id); jenis[id] = 'manual'; });
    } else {
      ekskul.forEach(function (e) {
        var kena = e.kataKunci.filter(function (k) { return kataAda_(teks, k); });
        if (kena.length) { cocok.push(e.id); jenis[e.id] = 'cocok'; }
      });
      if (!cocok.length) {
        ekskul.forEach(function (e) {
          if (e.bidang.some(function (b) { return normal_(b) === normal_(l.bidang); })) { cocok.push(e.id); jenis[e.id] = 'bidang'; }
        });
      }
    }
    var akhir = l.selesai || l.mulai;
    var status;
    if (l.deadline && hari <= l.deadline) status = 'buka';
    else if (!l.deadline && (!akhir || hari <= akhir)) status = 'buka';
    else if (akhir && hari <= akhir) status = 'tutup';
    else status = 'selesai';
    var o = {};
    Object.keys(l).forEach(function (k) { o[k] = l[k]; });
    o.ekskul = cocok; o.jenisCocok = jenis; o.status = status; o.aktif = status !== 'selesai';
    o.baru = (l.dibuat || '') >= batasBaru;
    o.puspresnas = /puspresnas/i.test(l.catatan + ' ' + l.nama);
    o.linkBP = CONFIG.BINA_PRESTASI_URL;
    hasil.push(o);
  });
  hasil.sort(function (a, b) {
    var ka = (a.aktif ? '0' : '1') + (a.deadline || a.mulai || '9999');
    var kb = (b.aktif ? '0' : '1') + (b.deadline || b.mulai || '9999');
    if (!a.aktif && !b.aktif) return ka < kb ? 1 : -1; // yang lewat: terbaru dulu
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  return hasil;
}

function aksiLomba_(user, d) {
  var semua = ekskulList_();
  var list = lombaUntuk_(semua);
  if (!isAdmin_(user) && !d.semua) {
    list = list.filter(function (l) { return l.ekskul.some(function (id) { return user.ekskul.indexOf(id) >= 0; }); });
  }
  if (d.ekskulId && !d.semua) list = list.filter(function (l) { return l.ekskul.indexOf(d.ekskulId) >= 0; });
  var paket = lombaBP_();
  return { lomba: list, diambil: paket.diambil, totalBP: paket.lomba.length };
}

function aksiSinkronLomba_(user, d) {
  CacheService.getScriptCache().remove('lomba_bp');
  return aksiLomba_(user, d);
}

function aksiPemetaanSimpan_(user, d) {
  wajibAdmin_(user);
  return kunci_(function () {
    var t = tabel_('Pemetaan_Lomba');
    simpanObj_(t, { 'ID Lomba': d.lombaId, 'ID Ekskul': (d.ekskulIds || []).join(', '), 'Sembunyikan': d.sembunyikan ? 'Ya' : 'Tidak',
      'Diubah Oleh': user.email, 'Diubah': sekarang_() }, function (r) { return r['ID Lomba'] === d.lombaId; });
    return true;
  });
}

/* =================================================================== *
 *  NOMINASI DELEGASI + DETEKSI BENTROK
 * =================================================================== */

function nominasiObj_(r) {
  var siswa = [];
  try { siswa = r['Siswa'] ? JSON.parse(r['Siswa']) : []; } catch (e) { }
  return {
    id: r['ID'], lombaId: r['ID Lomba'], namaLomba: r['Nama Lomba'], mulai: tanggalIso_(r['Mulai']), selesai: tanggalIso_(r['Selesai']),
    ekskulId: r['ID Ekskul'], tipe: r['Tipe Delegasi'], namaTim: r['Nama Tim'], kategori: r['Kategori'], judul: r['Judul Karya'],
    link: r['Link Portofolio'], siswa: siswa, status: r['Status'] || 'Draft', catatan: r['Catatan'], oleh: r['Diajukan Oleh'],
    dibuat: r['Dibuat'], diubah: r['Diubah'], terkirimBP: r['Terkirim BP']
  };
}

function cariBentrok_(lomba, siswaIds, kecualiId) {
  var a1 = lomba.mulai, a2 = lomba.selesai || lomba.mulai;
  var nama = {};
  ekskulList_().forEach(function (e) { nama[e.id] = e.nama; });
  var hasil = [];
  tabel_('Nominasi').rows.map(nominasiObj_).forEach(function (n) {
    if (n.id === kecualiId || n.status === 'Ditolak' || n.status === 'Dibatalkan') return;
    var samaLomba = n.lombaId === lomba.id;
    var b1 = n.mulai, b2 = n.selesai || n.mulai;
    var irisan = a1 && b1 && a1 <= b2 && b1 <= a2;
    if (!samaLomba && !irisan) return;
    n.siswa.forEach(function (s) {
      if (s.idSiswa && siswaIds.indexOf(s.idSiswa) >= 0) {
        hasil.push({ idSiswa: s.idSiswa, nama: s.nama, ekskul: nama[n.ekskulId] || n.ekskulId, lomba: n.namaLomba,
          tanggal: b1 + (b2 && b2 !== b1 ? ' s.d. ' + b2 : ''), status: n.status, samaLomba: samaLomba });
      }
    });
  });
  return hasil;
}

function lombaById_(id) {
  var l = lombaBP_().lomba.filter(function (x) { return x.id === id; })[0];
  if (!l) throw new Error('Lomba ' + id + ' tidak ditemukan di Bina Prestasi (mungkin dihapus).');
  return l;
}

function aksiCekBentrok_(user, d) {
  var l = lombaById_(d.lombaId);
  return cariBentrok_(l, d.siswaIds || [], d.nominasiId || '');
}

function aksiNominasiSimpan_(user, d) {
  wajibEkskul_(user, d.ekskulId);
  var l = lombaById_(d.lombaId);
  var siswa = (d.siswa || []).filter(function (s) { return s && s.anggotaId; });
  if (!siswa.length) throw new Error('Pilih minimal 1 siswa.');
  var status = d.status === 'Diajukan' ? 'Diajukan' : 'Draft';
  if (status === 'Diajukan') {
    if ((d.tipe === 'tim' || d.tipe === 'regu' || d.tipe === 'esports') && !String(d.namaTim || '').trim()) throw new Error('Nama tim/regu wajib diisi.');
    if (d.tipe === 'individu' && !String(d.kategori || '').trim()) throw new Error('Nomor/kategori tanding wajib diisi.');
    if (d.tipe === 'karya' && !String(d.judul || '').trim()) throw new Error('Judul karya/proyek wajib diisi.');
    if (d.tipe === 'esports' && siswa.some(function (s) { return !String(s.ingame || '').trim(); })) throw new Error('In-Game ID / Nickname tiap pemain wajib diisi.');
  }
  var ids = siswa.map(function (s) { return s.idSiswa; }).filter(String);
  var bentrok = cariBentrok_(l, ids, d.id || '');
  if (bentrok.length && status === 'Diajukan' && !d.abaikanBentrok) return { bentrok: bentrok, tersimpan: false };
  return kunci_(function () {
    var t = tabel_('Nominasi');
    var id = d.id || ('NOM-' + idPendek_());
    var lama = t.rows.filter(function (r) { return r['ID'] === id; })[0];
    if (lama && lama['Status'] !== 'Draft' && lama['Status'] !== 'Ditolak' && !isAdmin_(user)) throw new Error('Nominasi sudah diajukan dan tidak bisa diubah.');
    var obj = {
      'ID': id, 'ID Lomba': l.id, 'Nama Lomba': l.nama, 'Mulai': l.mulai, 'Selesai': l.selesai, 'ID Ekskul': d.ekskulId,
      'Tipe Delegasi': d.tipe || '', 'Nama Tim': d.namaTim || '', 'Kategori': d.kategori || '', 'Judul Karya': d.judul || '',
      'Link Portofolio': d.link || '', 'Siswa': JSON.stringify(siswa), 'Status': status,
      'Catatan': bentrok.length ? 'Bentrok diketahui: ' + bentrok.map(function (b) { return b.nama + ' (' + b.ekskul + ')'; }).join('; ') : (d.catatan || ''),
      'Diajukan Oleh': lama ? lama['Diajukan Oleh'] : user.email, 'Dibuat': lama ? lama['Dibuat'] : sekarang_(), 'Diubah': sekarang_(),
      'Terkirim BP': lama ? lama['Terkirim BP'] : ''
    };
    if (lama) ubah_(t, lama._row, obj); else tambah_(t, obj);
    catatLog_(user, 'nominasiSimpan', id + ' ' + status);
    return { tersimpan: true, nominasi: nominasiObj_(obj), bentrok: bentrok };
  });
}

/** Pembina / Super Admin menyetujui atau menolak. Disetujui → (opsional) kirim ke Bina Prestasi. */
function aksiNominasiStatus_(user, d) {
  wajibEkskul_(user, d.ekskulId);
  if (user.peran === 'coach' && d.status !== 'Dibatalkan') throw new Error('Persetujuan nominasi dilakukan Pembina / Kesiswaan.');
  var boleh = ['Disetujui', 'Ditolak', 'Dibatalkan'];
  if (boleh.indexOf(d.status) < 0) throw new Error('Status tidak valid.');
  var set = pengaturan_();
  return kunci_(function () {
    var t = tabel_('Nominasi');
    var r = t.rows.filter(function (x) { return x['ID'] === d.nominasiId && x['ID Ekskul'] === d.ekskulId; })[0];
    if (!r) throw new Error('Nominasi tidak ditemukan.');
    r['Status'] = d.status;
    r['Diubah'] = sekarang_();
    if (d.catatan) r['Catatan'] = d.catatan;
    var kirim = 0;
    if (d.status === 'Disetujui' && ya_(set['Kirim Nominasi ke Bina Prestasi']) && !r['Terkirim BP']) {
      kirim = kirimKeBP_(nominasiObj_(r), set['Status Nominasi di Bina Prestasi'] || 'Diusulkan Ekskul');
      r['Terkirim BP'] = sekarang_();
    }
    ubah_(t, r._row, r);
    catatLog_(user, 'nominasiStatus', d.nominasiId + ' ' + d.status + (kirim ? ' kirimBP=' + kirim : ''));
    return { nominasi: nominasiObj_(r), terkirim: kirim };
  });
}

/** Tulis peserta ke sheet Lomba_Peserta Bina Prestasi (ID | ID Lomba | ID Siswa | Kelas | Status). */
function kirimKeBP_(n, statusBP) {
  var t = tabel_('Lomba_Peserta', bp_());
  var ada = {};
  t.rows.forEach(function (r) { ada[r['ID Lomba'] + '|' + r['ID Siswa']] = true; });
  var jml = 0;
  n.siswa.forEach(function (s) {
    if (!s.idSiswa || ada[n.lombaId + '|' + s.idSiswa]) return;
    var kelas = String(s.kelas || '').replace(/^(VII|VIII|IX)\s*-\s*/, function (m, r) { return ({ VII: '7', VIII: '8', IX: '9' })[r]; });
    tambah_(t, { 'ID': 'LP-' + idPendek_(), 'ID Lomba': n.lombaId, 'ID Siswa': s.idSiswa, 'Kelas': kelas, 'Status': statusBP });
    jml++;
  });
  return jml;
}

/* =================================================================== *
 *  NILAI RAPOR
 * =================================================================== */

function aksiNilaiSimpan_(user, d) {
  wajibEkskul_(user, d.ekskulId);
  var set = pengaturan_();
  return kunci_(function () {
    var t = tabel_('Nilai');
    var indeks = {};
    t.rows.forEach(function (r) {
      if (r['ID Ekskul'] === d.ekskulId && r['Tahun Ajaran'] === set['Tahun Ajaran'] && String(r['Semester']) === String(set['Semester'])) indeks[r['ID Anggota']] = r;
    });
    var baruRows = [];
    (d.items || []).forEach(function (it) {
      if (it.predikat && daftar_(set['Pilihan Nilai'] || 'A,B,C').indexOf(it.predikat) < 0) return;
      var obj = { 'ID Ekskul': d.ekskulId, 'ID Anggota': it.anggotaId, 'Tahun Ajaran': set['Tahun Ajaran'], 'Semester': set['Semester'],
        'Kehadiran': it.kehadiran, 'Predikat': it.predikat, 'Deskripsi': it.deskripsi, 'Diubah Oleh': user.email, 'Diubah': sekarang_() };
      var lama = indeks[it.anggotaId];
      if (lama) { obj['ID'] = lama['ID']; ubah_(t, lama._row, obj); }
      else { obj['ID'] = 'NIL-' + idPendek_(); baruRows.push(barisDari_(t, obj)); }
    });
    if (baruRows.length) t.sh.getRange(t.sh.getLastRow() + 1, 1, baruRows.length, t.h.length).setValues(baruRows);
    catatLog_(user, 'nilaiSimpan', d.ekskulId + ' n=' + (d.items || []).length);
    return { tersimpan: (d.items || []).length };
  });
}

/* =================================================================== *
 *  MONITORING SUPER ADMIN
 * =================================================================== */

function persenHadir_(anggotaId, sesiList) {
  var hadir = 0, total = 0;
  sesiList.forEach(function (s) {
    if (s.jenis && s.jenis !== 'Latihan Rutin') return; // persentase siswa hanya dari latihan reguler
    var a = s.absen[anggotaId];
    if (!a || !a.s) return;
    total++;
    if (a.s === 'H' || a.s === 'D') hadir++;
  });
  return total ? Math.round(hadir / total * 100) : null;
}

function aksiMonitoring_(user) {
  wajibAdmin_(user);
  var set = pengaturan_();
  var rentang = rentangAktif_(set);
  var ekskul = ekskulList_();
  var anggota = tabel_('Anggota').rows.filter(function (r) { return r['Status'] !== 'Keluar'; });
  var sesi = tabel_('Sesi').rows.map(sesiObj_).filter(function (s) {
    return s.status !== 'Diliburkan' && s.tanggal >= rentang.dari && s.tanggal <= rentang.sampai;
  });
  var nilai = tabel_('Nilai').rows.filter(function (r) {
    return r['Tahun Ajaran'] === set['Tahun Ajaran'] && String(r['Semester']) === String(set['Semester']) && r['Predikat'];
  });
  var nominasi = tabel_('Nominasi').rows.map(nominasiObj_);
  var lomba = lombaUntuk_(ekskul);
  var baris = ekskul.map(function (e) {
    var ang = anggota.filter(function (a) { return a['ID Ekskul'] === e.id; });
    var ses = sesi.filter(function (s) { return s.ekskulId === e.id; });
    var persen = ang.map(function (a) { return persenHadir_(a['ID'], ses); }).filter(function (p) { return p !== null; });
    var rata = persen.length ? Math.round(persen.reduce(function (x, y) { return x + y; }, 0) / persen.length) : null;
    var idAng = {};
    ang.forEach(function (a) { idAng[a['ID']] = true; });
    var dinilai = nilai.filter(function (n) { return n['ID Ekskul'] === e.id && idAng[n['ID Anggota']]; }).length;
    return {
      id: e.id, nama: e.nama, klaster: e.klaster, pelatih: e.pelatih, pembina: e.pembina, anggota: ang.length,
      sesi: ses.length, pelatihHadir: ses.filter(function (s) { return s.pelatihHadir; }).length,
      terakhir: ses.length ? ses.map(function (s) { return s.tanggal; }).sort().pop() : '',
      rataHadir: rata, dinilai: dinilai,
      lombaAktif: lomba.filter(function (l) { return l.aktif && l.ekskul.indexOf(e.id) >= 0; }).length,
      nominasi: nominasi.filter(function (n) { return n.ekskulId === e.id && n.status !== 'Dibatalkan'; }).length
    };
  });
  return { ekskul: baris, rentang: rentang, pengaturan: set, totalLombaAktif: lomba.filter(function (l) { return l.aktif; }).length };
}

/* =================================================================== *
 *  ADMIN: EKSKUL, PENGGUNA, PENGATURAN, DIAGNOSTIK
 * =================================================================== */

function aksiEkskulSimpan_(user, d) {
  wajibAdmin_(user);
  if (!d.id || !String(d.nama || '').trim()) throw new Error('ID dan nama ekskul wajib.');
  return kunci_(function () {
    var t = tabel_('Ekskul');
    simpanObj_(t, {
      'ID': d.id, 'Nama': d.nama, 'Klaster': d.klaster || '', 'Bidang Bina Prestasi': (d.bidang || []).join(', '),
      'Kata Kunci': (d.kataKunci || []).join(', '), 'Tag Integrasi': (d.tag || []).join(', '), 'Tipe Delegasi': d.tipe || 'individu',
      'Pelatih': d.pelatih || '', 'Email Pelatih': d.emailPelatih || '', 'Pembina': d.pembina || '', 'Email Pembina': d.emailPembina || '',
      'Jadwal': d.jadwal || '', 'Tipe Lokasi': d.tipeLokasi || 'Sekolah', 'Venue': d.venue || '', 'Aktif': d.aktif === false ? 'Tidak' : 'Ya',
      'Diubah': sekarang_()
    }, function (r) { return r['ID'] === d.id; });
    catatLog_(user, 'ekskulSimpan', d.id);
    return ekskulList_().filter(function (e) { return e.id === d.id; })[0];
  });
}

/** Pembina/pelatih ekskul boleh mengubah template broadcast WA & link lokasi ekskulnya sendiri. */
function aksiTemplateWaSimpan_(user, d) {
  wajibEkskul_(user, d.ekskulId);
  return kunci_(function () {
    var t = tabel_('Ekskul');
    var r = t.rows.filter(function (x) { return x['ID'] === d.ekskulId; })[0];
    if (!r) throw new Error('Ekskul tidak ditemukan.');
    if (d.berangkat != null) r['Template WA Berangkat'] = String(d.berangkat).slice(0, 5000);
    if (d.pulang != null) r['Template WA Pulang'] = String(d.pulang).slice(0, 5000);
    if (d.linkLokasi != null) r['Link Lokasi'] = String(d.linkLokasi).trim();
    r['Diubah'] = sekarang_();
    ubah_(t, r._row, r);
    catatLog_(user, 'templateWa', d.ekskulId);
    return ekskulList_().filter(function (e) { return e.id === d.ekskulId; })[0];
  });
}

function aksiPenggunaList_(user) {
  wajibAdmin_(user);
  return tabel_('Pengguna').rows.map(function (r) {
    return { id: r['ID'], email: r['Email'], nama: r['Nama'], peran: r['Peran'], ekskul: daftar_(r['ID Ekskul']),
      aktif: ya_(r['Aktif']), loginTerakhir: r['Login Terakhir'] };
  });
}

function aksiPenggunaSimpan_(user, d) {
  wajibAdmin_(user);
  var email = String(d.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Format email tidak valid.');
  if (['super_admin', 'pembina', 'coach'].indexOf(d.peran) < 0) throw new Error('Peran tidak valid.');
  return kunci_(function () {
    var t = tabel_('Pengguna');
    var lama = t.rows.filter(function (r) { return d.id ? r['ID'] === d.id : String(r['Email']).toLowerCase() === email; })[0];
    if (!lama && t.rows.some(function (r) { return String(r['Email']).toLowerCase() === email; })) throw new Error('Email sudah terdaftar.');
    var pin = null;
    var obj = {
      'ID': lama ? lama['ID'] : 'USR-' + idPendek_(), 'Email': email, 'Nama': d.nama || email, 'Peran': d.peran,
      'ID Ekskul': (d.ekskul || []).join(', '), 'Aktif': d.aktif === false ? 'Tidak' : 'Ya',
      'Login Terakhir': lama ? lama['Login Terakhir'] : '', 'Dibuat': lama ? lama['Dibuat'] : sekarang_()
    };
    if (!lama || d.resetPin || (lama && String(lama['Email']).toLowerCase() !== email)) {
      pin = pinAcak_();
      obj['PIN Hash'] = hashPin_(email, pin);
    } else obj['PIN Hash'] = lama['PIN Hash'];
    if (lama) ubah_(t, lama._row, obj); else tambah_(t, obj);
    catatLog_(user, 'penggunaSimpan', email + (pin ? ' (PIN baru)' : ''));
    return { id: obj['ID'], pin: pin };
  });
}

function aksiPengaturanSimpan_(user, d) {
  wajibAdmin_(user);
  return kunci_(function () {
    var t = tabel_('Pengaturan');
    Object.keys(d.nilai || {}).forEach(function (k) {
      simpanObj_(t, { 'Kunci': k, 'Nilai': String(d.nilai[k]) }, function (r) { return r['Kunci'] === k; });
      t = tabel_('Pengaturan');
    });
    return pengaturan_();
  });
}

function aksiDiagnostik_(user) {
  wajibAdmin_(user);
  var bp = bp_();
  var lomba = bp.getSheetByName('Lomba');
  var head = lomba.getRange(1, 1, 1, lomba.getLastColumn()).getValues()[0];
  var perlu = ['ID', 'Nama Lomba', 'Penyelenggara', 'Bidang', 'Tingkat', 'Link Informasi', 'Batas Pendaftaran', 'Pelaksanaan Mulai', 'Pelaksanaan Selesai', 'Dihapus'];
  var semua = lombaUntuk_(ekskulList_());
  return {
    spreadsheet: bp.getName(), kolomLomba: head, kolomHilang: perlu.filter(function (k) { return head.indexOf(k) < 0; }),
    jumlahLomba: semua.length, aktif: semua.filter(function (l) { return l.aktif; }).length,
    tanpaEkskul: semua.filter(function (l) { return !l.ekskul.length; }).map(function (l) { return l.id + ' — ' + l.nama + ' (' + l.bidang + ')'; }),
    jumlahSiswa: siswaBP_().length, diambil: lombaBP_().diambil
  };
}
