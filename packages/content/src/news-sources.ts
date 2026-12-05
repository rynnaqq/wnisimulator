export interface NewsSource {
  title: string;
  url: string;
  /** Publication date of the referenced page, not a fictional scenario's date. */
  publishedAt: string;
  outlet: string;
}

/** Fact-checked 23 October 2026. News context is separate from simulated board consequences. */
export const NEWS_SOURCES: Record<string, NewsSource> = {
  'ombudsman-laporan-2024': {
    title: 'Jumlah Laporan Masyarakat ke Ombudsman RI Meningkat',
    url: 'https://ombudsman.go.id/news/r/jumlah-laporan-masyarakat-ke-ombudsman-ri-meningkat',
    publishedAt: '2025-01-22', outlet: 'Ombudsman RI',
  },
  'kemnaker-loker-2025': {
    title: 'Kemnaker Minta Masyarakat Selektif Terhadap Informasi Lowongan Pekerjaan',
    url: 'https://kemnaker.go.id/news/detail/kemnaker-minta-masyarakat-selektif-terhadap-informasi-lowongan-pekerjaan',
    publishedAt: '2025-01-12', outlet: 'Kementerian Ketenagakerjaan',
  },
  'bi-qris-tap-2025': {
    title: 'Inovasi QRIS TAP Sebagai Alternatif Cara Pembayaran Cepat, Mudah, Murah, Aman, dan Handal',
    url: 'https://www.bi.go.id/id/publikasi/ruang-media/news-release/Pages/sp_275825.aspx',
    publishedAt: '2025-03-14', outlet: 'Bank Indonesia',
  },
  'bnpb-banjir-sumbar-2025': {
    title: 'BNPB dan Pemerintah Daerah Optimalkan Perbaikan Akses Darat Sumbar',
    url: 'https://bnpb.go.id/index.php/berita/bnpb-dan-pemerintah-daerah-optimalkan-perbaikan-akses-darat-sumbar',
    publishedAt: '2025-12-04', outlet: 'BNPB',
  },
  'kemenkop-peluncuran-2025': {
    title: 'Presiden Prabowo Resmikan Kopdes/Kel Merah Putih, Momentum Kembalikan Sistem Ekonomi Ke Pasal 33 UUD 45',
    url: 'https://kop.go.id/read/presiden-prabowo-resmikan-kopdes-kel-merah-putih-momentum-kembalikan-sistem-ekonomi-ke-pasal-33-uud-45',
    publishedAt: '2025-07-21', outlet: 'Kementerian Koperasi',
  },
  'kemenkop-risiko-2025': {
    title: 'Kemenkop Pastikan Mitigasi Risiko Guna Menghadapi Tantangan dari Pembentukan Koperasi Desa/Kelurahan Merah Putih',
    url: 'https://kop.go.id/read/kemenkop-pastikan-mitigasi-risiko-guna-menghadapi-tantangan-dari-pembentukan-koperasi-desa-kelurahan-merah-putih',
    publishedAt: '2025-05-14', outlet: 'Kementerian Koperasi',
  },
  'bgn-slhs-2025': {
    title: 'BGN Wajibkan Seluruh SPPG Miliki SLHS',
    url: 'https://www.bgn.go.id/news/berita/bgn-wajibkan-seluruh-sppg-miliki-slhs',
    publishedAt: '2025-09-09', outlet: 'Badan Gizi Nasional',
  },
  'bgn-keamanan-pangan-2025': {
    title: 'Program MBG Hadapi Tantangan Keamanan Pangan Layaknya Negara Lain',
    url: 'https://www.bgn.go.id/news/berita/program-mbg-hadapi-tantangan-keamanan-pangan-layaknya-negara-lain',
    publishedAt: '2025-10-03', outlet: 'Badan Gizi Nasional',
  },
  'bgn-pasok-lokal-2025': {
    title: 'Program MBG Libatkan Rantai Pasok Pangan Lokal',
    url: 'https://www.bgn.go.id/news/berita/program-mbg-libatkan-rantai-pasok-pangan-lokal',
    publishedAt: '2025-03-20', outlet: 'Badan Gizi Nasional',
  },
  'kemkes-ckg-temuan-2025': {
    title: '50 Juta Warga Ikut Cek Kesehatan Gratis, Kemenkes Ungkap Masalah Kesehatan Masyarakat',
    url: 'https://kemkes.go.id/id/50-juta-warga-ikut-cek-kesehatan-gratis-kemenkes-ungkap-masalah-kesehatan-masyarakat',
    publishedAt: '2025-11-05', outlet: 'Kementerian Kesehatan',
  },
  'kemensos-sr-kesiapan-2025': {
    title: 'Guru dan Murid Sekolah Rakyat Diseleksi Mulai April 2025',
    url: 'https://kemensos.go.id/berita-terkini/menteri-sosial/Guru-dan-Murid-Sekolah-Rakyat-Diseleksi-Mulai-April-2025',
    publishedAt: '2025-03-19', outlet: 'Kementerian Sosial',
  },
  'kemensos-sr-verifikasi-2025': {
    title: 'Antusias, 5.000 Calon Siswa Sudah Daftar Sekolah Rakyat',
    url: 'https://sekolahrakyat.kemensos.go.id/berita/Antusias,-5.000-Calon-Siswa-Sudah-Daftar-Sekolah-Rakyat',
    publishedAt: '2025-05-06', outlet: 'Kementerian Sosial',
  },
  'kemensos-sr-asrama-2025': {
    title: 'Sekolah Rakyat di Kendal Mampu Tampung 1.000 Siswa',
    url: 'https://sekolahrakyat.kemensos.go.id/berita/Sekolah-Rakyat-di-Kendal-Mampu-Tampung-1.000-Siswa',
    publishedAt: '2025-06-05', outlet: 'Kementerian Sosial',
  },
  'bnpb-karhutla-evaluasi-2025': {
    title: 'Operasi Pengendalian dan Ancaman Karhutla 2025 Dinyatakan Selesai, Fokus Mitigasi Beralih ke Bencana Hidrometeorologi',
    url: 'https://www.bnpb.go.id/index.php/berita/operasi-pengendalian-dan-ancaman-karhutla-2025-dinyatakan-selesai-fokus-mitigasi-beralih-ke-bencana-hidrometeorologi',
    publishedAt: '2025-10-13', outlet: 'BNPB',
  },
  'bmkg-karhutla-awan-2025': {
    title: 'BMKG: Perlu Kewaspadaan Ekstra, OMC Tak Efektif Saat Awan Tak Terbentuk, Patroli dan Penjagaan Harus Ditingkatkan',
    url: 'https://www.bmkg.go.id/berita/utama/bmkg-perlu-kewaspadaan-ekstra-omc-tak-efektif-saat-awan-tak-terbentuk-patroli-dan-penjagaan-harus-ditingkatkan',
    publishedAt: '2025-07-28', outlet: 'BMKG',
  },
  'bmkg-karhutla-omc-2025': {
    title: 'Cegah Karhutla, BMKG dan BNPB Kolaborasi Gelar Operasi Modifikasi Cuaca Selama 7 Hari di Riau',
    url: 'https://www.bmkg.go.id/berita/utama/cegah-karhutla-bmkg-gelar-operasi-modifikasi-cuaca-selama-7-hari-di-riau',
    publishedAt: '2025-05-06', outlet: 'BMKG',
  },
  'kpk-integritas-2026': {
    title: 'Menakar Keberhasilan Pemberantasan Korupsi dari Tiga Indikator Utama',
    url: 'https://aclc.kpk.go.id/aksi-informasi/Eksplorasi/20260331-menakar-keberhasilan-pemberantasan-korupsi-dari-tiga-indikator-utama',
    publishedAt: '2026-03-31', outlet: 'KPK',
  },
  'kpk-tata-kelola-2025': {
    title: 'KPK Dorong Sistem Antikorupsi di BUMN, Fokus pada Gratifikasi dan Whistleblowing',
    url: 'https://www.kpk.go.id/id/ruang-informasi/berita/kpk-dorong-sistem-antikorupsi-di-bumn-fokus-pada-gratifikasi-dan-whistleblowing',
    publishedAt: '2025-05-20', outlet: 'KPK',
  },
  'ojk-pemulihan-2026': {
    title: 'Indonesia Anti-Scam Centre Berhasil Kembalikan Rp161 Miliar Dana Masyarakat Korban Scam',
    url: 'https://ojk.go.id/id/berita-dan-kegiatan/siaran-pers/Pages/IASC-Berhasil-Kembalikan-Rp161-Miliar-Dana-Masyarakat-Korban-Scam.aspx',
    publishedAt: '2026-01-21', outlet: 'OJK',
  },
  'ojk-modus-2026': {
    title: 'Satgas PASTI Hentikan 953 Entitas Pinjol Ilegal dan Penawaran Investasi Ilegal',
    url: 'https://ojk.go.id/id/berita-dan-kegiatan/info-terkini/Pages/Satgas-Pasti-Hentikan-953-Entitas-Pinjol-Ilegal-Dan-Penawaran-Investasi-Ilegal-Mei-2026.aspx',
    publishedAt: '2026-05-26', outlet: 'OJK',
  },
  'ojk-situs-palsu-2025': {
    title: 'Waspada Penipuan Website Mengatasnamakan Indonesia Anti-Scam Centre (IASC)',
    url: 'https://ojk.go.id/id/berita-dan-kegiatan/info-terkini/Pages/Waspada-Penipuan-Website-Mengatasnamakan-Indonesia-Anti-Scam-Centre-IASC.aspx',
    publishedAt: '2025-03-28', outlet: 'OJK',
  },
  'bps-kerja-2026': {
    title: 'November 2025: Tingkat Pengangguran Terbuka sebesar 4,74 persen dan rata-rata upah buruh 3,33 juta rupiah',
    url: 'https://www.bps.go.id/id/pressrelease/2026/02/05/2547/november-2025-tingkat-pengangguran-terbuka-tpt-sebesar-4-74-persen-dan-rata-rata-upah-buruh-sebesar-3-33-juta-rupiah.html',
    publishedAt: '2026-02-05', outlet: 'BPS',
  },
  'antara-biaya-2026': {
    title: 'BPS sebut inflasi tahunan Januari 2026 tertinggi sejak Mei 2023',
    url: 'https://www.antaranews.com/berita/5391598/bps-sebut-inflasi-tahunan-januari-2026-tertinggi-sejak-mei-2023',
    publishedAt: '2026-02-02', outlet: 'ANTARA',
  },
  'bi-qris-2025': {
    title: 'QRIS Jelajah Indonesia 2025 Dorong Digitalisasi Dengan Wisata Budaya',
    url: 'https://www.bi.go.id/id/publikasi/ruang-media/news-release/Pages/sp_2717025.aspx',
    publishedAt: '2025-08-04', outlet: 'Bank Indonesia',
  },
  'bps-perdagangan-2026': {
    title: 'Ekspor dan Impor Indonesia Juli 2026 masing-masing tercatat USD 26,22 miliar dan USD 26,09 miliar',
    url: 'https://www.bps.go.id/id/pressrelease/2026/09/01/2615/ekspor-dan-impor-indonesia-juli-2026-masing-masing-tercatat-usd-26-22-miliar-dan-usd-26-09-miliar.html',
    publishedAt: '2026-09-01', outlet: 'BPS',
  },
  'bmkg-kemarau-2026': {
    title: 'BMKG: Puncak Musim Kemarau Agustus 2026, Perkuat Kesiapan Hadapi Dampak El Nino',
    url: 'https://www.bmkg.go.id/berita/utama/bmkg-puncak-musim-kemarau-agustus-2026-perkuat-kesiapan-hadapi-dampak-el-nino',
    publishedAt: '2026-06-10', outlet: 'BMKG',
  },
  'ap-pangan-sekolah-2026': {
    title: "Nearly 2,000 fall ill in suspected food poisoning linked to Indonesia's free school meals program",
    url: 'https://apnews.com/article/indonesia-free-meals-poisoning-outbreak-fc1dfade9dca3b819a907fbbc0d63f98',
    publishedAt: '2026-09-05', outlet: 'Associated Press',
  },
  'kemkes-ckg-2026': {
    title: 'Kemenkes Perkuat Tindak Lanjut Cek Kesehatan Gratis Usai Tembus 73,8 Juta Peserta',
    url: 'https://www.kemkes.go.id/id/kemenkes-perkuat-tindak-lanjut-cek-kesehatan-gratis-usai-tembus-73,8-juta-peserta',
    publishedAt: '2026-08-04', outlet: 'Kementerian Kesehatan',
  },
  'antara-mudik-2026': {
    title: 'Menhub siapkan puluhan ribu tiket mudik gratis Lebaran 2026',
    url: 'https://www.antaranews.com/berita/5408002/menhub-siapkan-puluhan-ribu-tiket-mudik-gratis-lebaran-2026',
    publishedAt: '2026-02-10', outlet: 'ANTARA',
  },
  'isbi-kip-2026': {
    title: 'Pendaftaran Akun KIP Kuliah Tahun 2026 Telah Dibuka',
    url: 'https://isbi.ac.id/pendaftaran-akun-kip-kuliah-tahun-2026-telah-dibuka/',
    publishedAt: '2026-02-04', outlet: 'ISBI Bandung',
  },
  'antara-garmen-2026': {
    title: 'Menperin beri penjelasan soal isu PHK garmen di Cimahi',
    url: 'https://www.antaranews.com/berita/5683192/menperin-beri-penjelasan-soal-isu-phk-garmen-di-cimahi',
    publishedAt: '2026-08-06', outlet: 'ANTARA',
  },
  'komdigi-pdns-2024': {
    title: 'Percepat Pemulihan, Kominfo, BSSN dan Telkom Operasikan Server Baru Pengganti',
    url: 'https://www.komdigi.go.id/berita/siaran-pers/detail/siaran-pers-np-tentang-percepat-pemulihan-kominfo-bssn-dan-telkom-operasikan-server-baru-pengganti',
    publishedAt: '2024-06-27', outlet: 'Kominfo (arsip Komdigi)',
  },
  'kkp-pagar-laut-2025': {
    title: 'KKP Bersama Gabungan Instansi Maritim Bongkar Pagar Laut Tangerang',
    url: 'https://www.kkp.go.id/news/news-detail/kkp-bersama-gabungan-instansi-maritim-bongkar-pagar-laut-tangerang-vQZr.html',
    publishedAt: '2025-01-22', outlet: 'Kementerian Kelautan dan Perikanan',
  },
  'kemendag-minyakita-2025': {
    title: 'Pengumuman! Mendag Tarik Minyakita Kemasan 1 Liter di Pasaran',
    url: 'https://www.kemendag.go.id/berita/pojok-media/pengumuman-mendag-tarik-minyakita-kemasan-1-liter-di-pasaran',
    publishedAt: '2025-03-11', outlet: 'Kemendag — publikasi ulang CNBC Indonesia',
  },
  'djp-coretax-2025': {
    title: 'Keterangan Tertulis KT-02/2025: Implementasi Coretax DJP',
    url: 'https://www.pajak.go.id/sites/default/files/2025-01/KT-2_2025%20Keterangan%20Tertulis%20-%20Implementasi%20Coretax%20DJP.pdf',
    publishedAt: '2025-01-10', outlet: 'Direktorat Jenderal Pajak',
  },
  'esdm-lpg-2025': {
    title: 'Jalankan Instruksi Presiden, Menteri Bahlil Naikkan 375 Ribu Pengecer Jadi Sub Pangkalan LPG 3 Kg',
    url: 'https://www.esdm.go.id/en/media-center/news-archives/jalankan-instruksi-presiden-menteri-bahlil-naikkan-375-ribu-pengecer-jadi-sub-pangkalan-lpg-3-kg',
    publishedAt: '2025-02-04', outlet: 'Kementerian ESDM',
  },
  'mui-sound-horeg-2025': {
    title: 'MUI Jatim Resmi Tetapkan Fatwa Sound Horeg, Berikut Isi Fatwanya',
    url: 'https://mui.or.id/public/baca/berita/mui-jatim-resmi-tetapkan-fatwa-sound-horeg-berikut-isi-fatwanya',
    publishedAt: '2025-07-15', outlet: 'Majelis Ulama Indonesia',
  },
  'antara-one-piece-2025': {
    title: "Govt says 'One Piece' pirate flag trend not banned in Indonesia",
    url: 'https://en.antaranews.com/news/370721/govt-says-one-piece-pirate-flag-trend-not-banned-in-indonesia',
    publishedAt: '2025-08-02', outlet: 'ANTARA',
  },
  'ojk-ai-scam-2025': {
    title: 'Satgas PASTI Imbau Masyarakat Waspadai Penipuan Menggunakan Artificial Intelligence',
    url: 'https://ojk.go.id/id/berita-dan-kegiatan/info-terkini/Pages/Satgas-PASTI-Imbau-Masyarakat-Waspadai-Penipuan-Menggunakan-AI.aspx',
    publishedAt: '2025-11-15', outlet: 'OJK / Satgas PASTI',
  },
  'bi-qris-jepang-2025': {
    title: 'QRIS Resmi Dapat Digunakan di Jepang',
    url: 'https://www.bi.go.id/id/publikasi/ruang-media/news-release/Pages/sp_2719325.aspx',
    publishedAt: '2025-08-17', outlet: 'Bank Indonesia',
  },
  'setkab-raja-ampat-2025': {
    title: 'Empat Izin Tambang Dicabut, Pemerintah Tegaskan Komitmen Jaga Kawasan Konservasi Raja Ampat',
    url: 'https://setkab.go.id/empat-izin-tambang-dicabut-pemerintah-tegaskan-komitmen-jaga-kawasan-konservasi-raja-ampat/',
    publishedAt: '2025-06-10', outlet: 'Sekretariat Kabinet',
  },
  'rri-padel-2025': {
    title: 'Eighties Padel Club, Gaya Hidup Sehat Anak Jakarta',
    url: 'https://rri.co.id/jakarta/wawancara/1704014/eighties-padel-club-gaya-hidup-sehat-anak-jakarta',
    publishedAt: '2025-07-14', outlet: 'RRI',
  },
};
