import type { Card } from '../../game/src/types.ts';
import { gain, group, pay, repairOrWait, risk, skip } from './news-helpers.ts';

// Forty program cards: all twelve opportunities belong to Takdir; setbacks occur in both decks.
// Every scenario line below states only context supported by its cited source.
export const PROGRAM_CARDS: Card[] = [
  ...group('takdir', 'negative', 'KOPDES', ['kemenkop-risiko-2025'], [
    ['program-kopdes-nota', 'KOPDES: Pembukuan Perlu Dibenahi', 'Kemenkop menempatkan kerapian pencatatan dan tata kelola sebagai tantangan awal pembentukan Kopdes Merah Putih yang memerlukan biaya penataan.', [pay(250_000)], 'file'],
    ['program-kopdes-ruko', 'KOPDES: Penyesuaian Gerai Desa', 'Model usaha Kopdes Merah Putih perlu disesuaikan dengan potensi tiap desa agar unit usaha tidak salah sasaran.', [repairOrWait(400_000)], 'storefront'],
    ['program-kopdes-rapat', 'KOPDES: Menunggu Kuorum Anggota', 'Kemenkop mencatat tingkat partisipasi aktif anggota sebagai tantangan pembentukan Kopdes yang harus dimitigasi bersama.', [skip()], 'community'],
    ['program-kopdes-modal', 'KOPDES: Uji Kapasitas Pengelola', 'Pelatihan dan pendampingan intensif disiapkan Kemenkop untuk memperkuat kesiapan pengelola koperasi di tingkat desa.', [risk(150_000, 350_000, 650_000)], 'coins'],
  ]),
  ...group('takdir', 'negative', 'MBG', ['bgn-keamanan-pangan-2025'], [
    ['program-mbg-jam', 'MBG: Jeda Masak Terlalu Panjang', 'Badan Gizi Nasional menyebut rentang waktu pengolahan pangan yang terlalu lama sebagai risiko penurunan mutu makanan.', [pay(400_000)], 'shopping'],
    ['program-mbg-pemasok', 'MBG: Seleksi Ulang Pemasok Bahan', 'Pergantian pemasok bahan baku makan bergizi menuntut kehati-hatian dan pemeriksaan ulang standar kesegaran pangan.', [repairOrWait(450_000)], 'transport'],
    ['program-mbg-suhu', 'MBG: Inspeksi Mutu Penyimpanan', 'Pengawasan mutu dan suhu distribusi yang ketat diperlukan untuk mengatasi tantangan keamanan pangan pada layanan gizi.', [risk(200_000, 450_000, 800_000)], 'care'],
  ]),
  ...group('takdir', 'negative', 'MBG', ['bgn-slhs-2025'], [
    ['program-mbg-sanitasi', 'MBG: Wajib Sertifikat Sanitasi Dapur', 'Setiap Satuan Pelayanan Pemenuhan Gizi wajib mengantongi Sertifikat Laik Higiene Sanitasi sebelum mengolah dan menyalurkan makanan.', [pay(500_000)], 'repair'],
  ]),
  ...group('takdir', 'negative', 'Cek Kesehatan Gratis', ['kemkes-ckg-2026'], [
    ['program-ckg-lanjutan', 'CKG: Rujukan Pemeriksaan Lanjutan', 'Tahap tindak lanjut Cek Kesehatan Gratis mencakup edukasi medis, pengobatan rutin, pemantauan berkala, hingga rujukan fasilitas.', [pay(300_000)], 'care'],
  ]),
  ...group('takdir', 'negative', 'Sekolah Rakyat', ['kemensos-sr-kesiapan-2025'], [
    ['program-sr-gedung', 'Sekolah Rakyat: Antrean Seleksi Lokasi', 'Pada Maret 2025, sebanyak 45 lokasi awal Sekolah Rakyat disiapkan untuk tahapan seleksi guru serta calon murid mulai April.', [skip()], 'school'],
  ]),
  ...group('takdir', 'negative', 'Karhutla', ['bnpb-karhutla-evaluasi-2025'], [
    ['karhutla-warung-asap', 'Karhutla: Siaga Asap Lintas Wilayah', 'Penanganan kebakaran hutan dan lahan sepanjang 2025 mengharuskan pengerahan operasi darat, udara, serta modifikasi cuaca terpadu.', [pay(350_000)], 'house'],
    ['karhutla-kiriman-putar', 'Karhutla: Pengalihan Jalur Rawannya Titik Api', 'BNPB melakukan evaluasi menyeluruh terhadap operasi pengendalian karhutla sebelum beralih ke mitigasi bencana hidrometeorologi.', [pay(600_000)], 'transport'],
  ]),
  ...group('takdir', 'negative', 'Karhutla', ['bmkg-karhutla-awan-2025'], [
    ['karhutla-awan-tiada', 'Karhutla: Langit Kering Tanpa Awan Semai', 'Operasi Modifikasi Cuaca tidak dapat dijalankan secara efektif ketika awan potensial penghujan belum terbentuk di atmosfer.', [repairOrWait(450_000)], 'care'],
    ['karhutla-gambut-kering', 'Karhutla: Penjagaan Titik Rawan', 'BMKG mendorong peningkatan patroli dan penjagaan titik rawan gambut ketika kondisi cuaca kering menghambat penyemaian awan OMC.', [risk(250_000, 550_000, 900_000)], 'rain'],
  ]),
  ...group('takdir', 'positive', 'KOPDES', ['kemenkop-peluncuran-2025'], [
    ['program-kopdes-panen', 'KOPDES: Peluncuran Nasional', 'Sebanyak 80.081 Koperasi Desa dan Kelurahan Merah Putih resmi diluncurkan pada Juli 2025 untuk menggerakkan ekonomi desa.', [gain(600_000)], 'storefront'],
    ['program-kopdes-ikan', 'KOPDES: Pendampingan Unit Usaha Desa', 'Tahap pascapeluncuran Kopdes Merah Putih berfokus pada pengoperasian gerai usaha dan pendampingan manajemen koperasi.', [gain(450_000)], 'shopping'],
  ]),
  ...group('takdir', 'positive', 'MBG', ['bgn-pasok-lokal-2025'], [
    ['program-mbg-sayur', 'MBG: Petani dalam Rantai Pasok', 'Program Makan Bergizi Gratis melibatkan petani lokal sebagai pemasok bahan pangan segar untuk mendukung perputaran ekonomi daerah.', [gain(550_000)], 'shopping'],
  ]),
  ...group('takdir', 'positive', 'Cek Kesehatan Gratis', ['kemkes-ckg-2026'], [
    ['program-ckg-anggaran', 'CKG: Jangkauan 73,8 Juta Warga', 'Layanan Cek Kesehatan Gratis telah menjangkau 73,8 juta penduduk hingga akhir Juli 2026 untuk memperluas deteksi dini kesehatan.', [gain(250_000)], 'care'],
  ]),
  ...group('takdir', 'positive', 'Sekolah Rakyat', ['kemensos-sr-asrama-2025'], [
    ['program-sr-asrama', 'Sekolah Rakyat: Rencana Kendal', 'Pembangunan fasilitas Sekolah Rakyat di Kendal diproyeksikan mampu menampung hingga 1.000 siswa dalam lingkungan pendidikan berasrama.', [gain(500_000)], 'school'],
  ]),
  ...group('takdir', 'positive', 'Karhutla', ['bmkg-karhutla-omc-2025', 'bmkg-karhutla-awan-2025'], [
    ['karhutla-patroli-peta', 'Karhutla: Pemetaan Wilayah Rentan', 'BMKG dan BNPB memperkuat pemetaan wilayah rentan kebakaran serta kolaborasi modifikasi cuaca guna mencegah meluasnya titik api.', [gain(300_000)], 'file'],
  ]),

  ...group('musibah', 'negative', 'KOPDES', ['kemenkop-risiko-2025'], [
    ['program-kopdes-kas', 'KOPDES: Audit Sistem Pengawasan Kas', 'Pemantauan berbasis teknologi disiapkan Kemenkop sebagai langkah mitigasi risiko terhadap pengelolaan kas dan tata kelola Kopdes.', [pay(300_000)], 'file'],
    ['program-kopdes-potensi', 'KOPDES: Kesenjangan Potensi Antardesa', 'Perbedaan kesiapan infrastruktur dan potensi komoditas antardesa menjadi tantangan yang harus diatasi dalam pengembangan usaha Kopdes.', [repairOrWait(350_000)], 'storefront'],
    ['program-kopdes-grup', 'KOPDES: Sosialisasi Warga Belum Merata', 'Kemenkop menempatkan rendahnya keterlibatan warga pada tahap awal sebagai risiko yang perlu dimitigasi lewat pendampingan.', [skip()], 'community'],
    ['program-kopdes-stok', 'KOPDES: Tantangan Keberlanjutan Usaha', 'Risiko terhentinya perputaran usaha pascapembentukan menjadi perhatian utama dalam skema mitigasi Kopdes Merah Putih.', [risk(150_000, 400_000, 700_000)], 'coins'],
  ]),
  ...group('musibah', 'negative', 'MBG', ['bgn-keamanan-pangan-2025'], [
    ['program-mbg-bekal', 'MBG: Pengetatan Pemeriksaan Bahan Baku', 'Badan Gizi Nasional memperketat pengawasan rantai pasok bahan makanan untuk mencegah insiden keamanan pangan di lapangan.', [pay(350_000)], 'shopping'],
    ['program-mbg-rute', 'MBG: Batas Waktu Distribusi Makanan', 'Ketepatan jadwal pengolahan hingga pengantaran makanan menjadi titik krusial pengendalian mutu pangan layanan gizi.', [risk(200_000, 500_000, 850_000)], 'transport'],
  ]),
  ...group('musibah', 'negative', 'MBG', ['bgn-slhs-2025'], [
    ['program-mbg-cuci', 'MBG: Inspeksi Sanitasi Dapur Layanan', 'Pemeriksaan pemenuhan Sertifikat Laik Higiene Sanitasi melibatkan pengawasan ketat dinas kesehatan dan dinas lingkungan hidup.', [pay(450_000)], 'repair'],
    ['program-mbg-sertifikat', 'MBG: Evaluasi Standar Dapur SPPG', 'Satuan pelayanan yang belum memenuhi kelayakan sanitasi diwajibkan menjalani masa perbaikan dan pendampingan teknis.', [repairOrWait(300_000)], 'file'],
  ]),
  ...group('musibah', 'negative', 'Cek Kesehatan Gratis', ['kemkes-ckg-temuan-2025'], [
    ['program-ckg-gigi', 'CKG: Keluhan Gigi Jadi Temuan Utama', 'Evaluasi Kemenkes terhadap 50 juta peserta Cek Kesehatan Gratis sepanjang 2025 mengungkap masalah kesehatan gigi sebagai temuan terbanyak.', [pay(250_000)], 'care'],
  ]),
  ...group('musibah', 'negative', 'Sekolah Rakyat', ['kemensos-sr-verifikasi-2025'], [
    ['program-sr-berkas', 'Sekolah Rakyat: Verifikasi Berlapis Calon Siswa', 'Tingginya pendaftar Sekolah Rakyat mengharuskan tahapan seleksi ketat meliputi verifikasi berkas, kunjungan rumah, dan wawancara.', [skip()], 'school'],
  ]),
  ...group('musibah', 'negative', 'Karhutla', ['bnpb-karhutla-evaluasi-2025'], [
    ['karhutla-rak-abu', 'Karhutla: Pemadaman Darat di Lahan Kering', 'Tim gabungan harus berjibaku melakukan pemadaman darat pada lokasi kebakaran lahan yang sulit dijangkau sumber air.', [pay(400_000)], 'storefront'],
    ['karhutla-tutup-lapak', 'Karhutla: Penertiban dan Penegakan Hukum', 'Penegakan hukum terhadap pembukaan lahan dengan cara membakar menjadi bagian penting operasi pengendalian karhutla 2025.', [skip()], 'care'],
    ['karhutla-pompa', 'Karhutla: Pengerahan Water Bombing Udara', 'Operasi pengeboman air dari udara dikerahkan untuk membantu tim darat memadamkan titik api di medan yang berat.', [risk(200_000, 500_000, 900_000)], 'repair'],
  ]),
  ...group('musibah', 'negative', 'Karhutla', ['bmkg-karhutla-awan-2025'], [
    ['karhutla-ronda-kering', 'Karhutla: Patroli Darat Saat Awan Nihil', 'BMKG mengingatkan perlunya melipatgandakan patroli darat di lapangan ketika ketiadaan awan menghambat Operasi Modifikasi Cuaca.', [repairOrWait(350_000)], 'rain'],
  ]),
  ...group('takdir', 'positive', 'KOPDES', ['kemenkop-peluncuran-2025'], [
    ['program-kopdes-belanja', 'KOPDES: Distribusi Kebutuhan Pokok Desa', 'Kopdes Merah Putih diarahkan memperpendek jalur distribusi kebutuhan pokok agar lebih terjangkau bagi masyarakat desa.', [gain(350_000)], 'shopping'],
    ['program-kopdes-kemasan', 'KOPDES: Pemberdayaan Petani dan Nelayan', 'Pengembangan unit usaha Kopdes Merah Putih menjadi wadah pemberdayaan hasil produksi petani serta nelayan lokal.', [gain(500_000)], 'work'],
  ]),
  ...group('takdir', 'positive', 'MBG', ['bgn-pasok-lokal-2025'], [
    ['program-mbg-telur', 'MBG: Kemitraan Peternak Lokal', 'Rantai pasok Makan Bergizi Gratis menggandeng peternak daerah melalui kemitraan yang transparan dan berkelanjutan.', [gain(600_000)], 'shopping'],
  ]),
  ...group('takdir', 'positive', 'Cek Kesehatan Gratis', ['kemkes-ckg-2026'], [
    ['program-ckg-rutin', 'CKG: Pengendalian Hipertensi dan Gula Darah', 'Fokus tindak lanjut Cek Kesehatan Gratis 2026 diarahkan pada penanganan dini hipertensi, diabetes, dan kolesterol masyarakat.', [gain(300_000)], 'care'],
  ]),
  ...group('takdir', 'positive', 'Sekolah Rakyat', ['kemensos-sr-asrama-2025'], [
    ['program-sr-buku', 'Sekolah Rakyat: Fasilitas Asrama Ditanggung Negara', 'Sekolah Rakyat dirancang dengan sistem asrama penuh yang menanggung seluruh kebutuhan belajar serta tempat tinggal siswa.', [gain(450_000)], 'school'],
  ]),
  ...group('takdir', 'positive', 'Karhutla', ['bmkg-karhutla-omc-2025', 'bmkg-karhutla-awan-2025'], [
    ['karhutla-data-siaga', 'Karhutla: Operasi Modifikasi Cuaca Tepat Waktu', 'Pemantauan radar cuaca BMKG membantu pelaksanaan penyemaian awan selama tujuh hari guna menjaga kelembapan lahan gambut.', [gain(450_000)], 'file'],
  ]),
];
