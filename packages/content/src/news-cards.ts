import type { Card, Effect } from '../../game/src/types.ts';
import { gain, group, move, pay, repairOrWait, risk, skip } from './news-helpers.ts';
import { PROGRAM_CARDS } from './program-cards.ts';

// Takdir contains opportunities and setbacks; Musibah contains setbacks only.
// The complete collection retains 140 cards per deck and the overall 70/30 split.
const MUSIBAH_URUS_BERKAS = group('musibah', 'negative', 'Urus Berkas', ['ombudsman-laporan-2024'], [
  ['stempel-pindah', 'Stempel Pindah Meja', 'Ombudsman mencatat peningkatan laporan masyarakat sepanjang 2024 akibat pengurusan administrasi yang masih berbelit dari loket ke loket.', [pay(250_000)], 'file'],
  ['unggah-ulang', 'Unggah Berkas Berulang', 'Dugaan penyimpangan prosedur menjadi salah satu keluhan layanan publik terbanyak ketika dokumen yang sudah diserahkan masih diminta berulang kali.', [pay(300_000)], 'phone'],
  ['rapat-koordinasi', 'Koordinasi Tanpa Ujung', 'Penundaan berlarut tetap menjadi bentuk maladministrasi yang banyak dilaporkan warga saat kepastian layanan tak kunjung keluar.', [skip()], 'community'],
  ['loket-tutup', 'Loket Istirahat Sebentar', 'Laporan mengenai layanan publik yang tidak diberikan tepat waktu masih mendominasi pengaduan masyarakat kepada Ombudsman.', [repairOrWait(400_000)], 'file'],
  ['portal-pengaduan', 'Laporan Berputar-putar', 'Jumlah pengaduan masyarakat ke Ombudsman meningkat seiring masih banyaknya keluhan yang harus diteruskan berlapis antarbagian.', [pay(350_000)], 'phone'],
  ['syarat-tambahan', 'Syarat Tambahan Mendadak', 'Sektor pertanahan dan administrasi dokumen mendominasi pengaduan masyarakat sepanjang 2024 akibat persyaratan yang kerap bertambah di tengah proses.', [pay(450_000)], 'file'],
  ['papan-anggaran', 'Anggaran Dalam Kabut', 'KPK terus mendorong keterbukaan rincian anggaran dan penguatan pengendalian antikorupsi di lingkungan perusahaan negara.', [pay(500_000)], 'bank', false, ['kpk-tata-kelola-2025']],
  ['tender-kopi', 'Tender Rasa Kopi', 'KPK menempatkan celah pengadaan barang dan jasa sebagai titik rawan tata kelola yang membutuhkan pengawasan ketat.', [pay(700_000)], 'work', false, ['kpk-tata-kelola-2025']],
  ['pita-peresmian', 'Pita Peresmian Lebih Panjang', 'Pengendalian gratifikasi dan seremoni proyek menjadi bagian sistem pencegahan korupsi yang didorong KPK di lingkungan BUMN.', [pay(600_000)], 'storefront', false, ['kpk-tata-kelola-2025']],
  ['validasi-tertunda', 'Validasi Menunggu Validasi', 'Tingginya antrean verifikasi layanan membuat Ombudsman turut membuka kanal pengaduan masyarakat melalui WhatsApp.', [skip()], 'lock'],
  ['izin-dua-jalur', 'Izin Usaha Dua Jalur', 'Keluhan mengenai tidak diberikannya pelayanan perizinan tepat waktu masih tercatat sebagai laporan maladministrasi di Ombudsman.', [repairOrWait(650_000)], 'file'],
  ['audit-gerai', 'Gerai Kena Audit', 'KPK mendorong penguatan pemeriksaan internal dan sistem pelaporan pelanggaran yang tepercaya pada unit usaha negara.', [risk(200_000, 500_000, 900_000)], 'tax', false, ['kpk-tata-kelola-2025']],
]);

const MUSIBAH_CARI_NAFKAH = group('musibah', 'negative', 'Cari Nafkah', ['bps-kerja-2026'], [
  ['kontrak-menggantung', 'Kontrak Kerja Menggantung', 'Di tengah tingkat pengangguran terbuka yang dicatat BPS sebesar 4,74 persen, masa tunggu kepastian kontrak kerja kerap menguras dana cadangan pekerja.', [pay(600_000)], 'work'],
  ['wawancara-maraton', 'Wawancara Lima Babak', 'Dengan rata-rata upah buruh nasional tercatat Rp3,33 juta pada November 2025, ongkos tahapan seleksi kerja yang panjang terasa membebani pencari kerja.', [pay(350_000)], 'work'],
  ['pabrik-relokasi', 'Pabrik Pindah Kota', 'Penyesuaian industri membuat dua fasilitas perusahaan garmen dinonaktifkan sehingga pekerja harus menata ulang lokasi mencari nafkah.', [repairOrWait(900_000)], 'transport', false, ['antara-garmen-2026']],
  ['shift-dipangkas', 'Shift Tinggal Separuh', 'Pemerintah menindaklanjuti isu ketenagakerjaan yang melibatkan 178 pekerja garmen di Cimahi akibat penyesuaian kapasitas produksi.', [pay(500_000)], 'work', false, ['antara-garmen-2026']],
  ['sertifikat-loker', 'Sertifikat Serba Wajib', 'Kemnaker mengimbau pencari kerja memeriksa syarat sertifikasi dan informasi lowongan secara selektif melalui kanal resmi.', [repairOrWait(400_000)], 'school', false, ['kemnaker-loker-2025']],
  ['upah-nyangkut', 'Upah Masih Diproses', 'Data BPS mengenai rata-rata upah buruh nasional menggambarkan ketatnya arus kas rumah tangga ketika pencairan penghasilan mengalami keterlambatan.', [pay(450_000)], 'wallet'],
  ['order-dibatalkan', 'Order Besar Batal', 'Dinamika pasar kerja dan usaha yang tercatat dalam laporan BPS membuat pembatalan pesanan mendadak berdampak langsung pada modal harian.', [pay(750_000)], 'shopping'],
  ['alat-kerja-pensiun', 'Laptop Minta Pensiun', 'Kemnaker mengingatkan pencari kerja mencermati kesiapan perangkat dan syarat teknis lowongan kerja sebelum melamar.', [repairOrWait(800_000)], 'repair', false, ['kemnaker-loker-2025']],
  ['ongkos-cari-kerja', 'CV Keliling Kota', 'Kemnaker menegaskan lowongan kerja resmi tidak memungut biaya rekrutmen meski pencari kerja tetap menanggung ongkos dokumen dan perjalanan.', [pay(300_000)], 'file', false, ['kemnaker-loker-2025']],
  ['pesangon-antre', 'Pesangon Masih Antre', 'Survei ketenagakerjaan BPS memantau pergerakan pekerja di tengah masa tunggu penyelesaian hak dan peralihan pekerjaan.', [risk(200_000, 600_000, 1_000_000)], 'coins'],
]);

const MUSIBAH_RUANG_DIGITAL = group('musibah', 'negative', 'Ruang Digital', ['ojk-modus-2026'], [
  ['deposit-tugas', 'Tugas Ringan, Deposit Berat', 'Satgas PASTI mencatat maraknya modus penipuan kerja paruh waktu daring yang meminta setoran deposit sebelum komisi dapat dicairkan.', [pay(750_000)], 'phone'],
  ['cs-tiruan', 'CS Sangat Meyakinkan', 'OJK memperingatkan munculnya situs dan akun layanan pelanggan palsu yang mencatut nama Indonesia Anti-Scam Centre (IASC).', [risk(200_000, 600_000, 1_000_000)], 'phone', false, ['ojk-situs-palsu-2025']],
  ['investasi-tetangga', 'Untung Pasti Katanya', 'Satgas PASTI menghentikan ratusan entitas ilegal dan penawaran investasi tanpa izin yang menjanjikan imbal hasil tinggi tanpa risiko.', [pay(1_000_000)], 'money'],
  ['aplikasi-ganda', 'Aplikasi Kembar Palsu', 'OJK meminta masyarakat memverifikasi keaslian aplikasi keuangan sebelum bertransaksi agar terhindar dari pencurian akses perangkat.', [repairOrWait(500_000)], 'lock'],
  ['data-bocor-lagi', 'Data Jadi Selebaran', 'Satgas PASTI mengingatkan pentingnya menjaga kerahasiaan data pribadi di tengah maraknya penyalahgunaan nomor identitas untuk penawaran ilegal.', [pay(400_000)], 'phone'],
  ['backup-terakhir', 'Cadangan Terakhir Kapan?', 'Gangguan pada Pusat Data Nasional Sementara mendorong Kominfo, BSSN, dan Telkom mengoperasikan server pengganti untuk memulihkan arsip layanan.', [risk(300_000, 700_000, 1_200_000)], 'repair', false, ['komdigi-pdns-2024']],
  ['sinyal-putus', 'Portal Putus Saat Penawaran', 'Pemerintah melakukan pemulihan bertahap terhadap berbagai portal layanan publik yang sempat terhambat akibat gangguan server PDNS.', [pay(250_000)], 'phone', false, ['komdigi-pdns-2024']],
  ['akun-palsu-atasan', 'Atasan Nomor Baru', 'OJK dan Satgas PASTI memperingatkan modus penipuan berbasis kecerdasan buatan yang meniru identitas pimpinan atau rekan kerja.', [pay(650_000)], 'work', false, ['ojk-ai-scam-2025']],
  ['komisi-naik-level', 'Komisi Naik Level', 'Satgas PASTI menyoroti skema tugas daring ilegal yang terus meminta setoran berulang dengan dalih menaikkan level pencairan komisi.', [pay(550_000)], 'coins'],
  ['server-minta-waktu', 'Server Sedang Berjuang', 'Pengoperasian server baru dilakukan untuk mempercepat pemulihan antrean layanan publik yang sempat tertahan gangguan pusat data.', [skip()], 'digital', false, ['komdigi-pdns-2024']],
]);

const MUSIBAH_BIAYA_NASIONAL = group('musibah', 'negative', 'Dompet Nasional', ['antara-biaya-2026'], [
  ['beras-geser-budget', 'Beras Geser Anggaran', 'BPS mencatat inflasi tahunan Januari 2026 berada pada titik tertinggi sejak Mei 2023 sehingga belanja kebutuhan pokok menggeser anggaran rumah tangga lainnya.', [pay(350_000)], 'shopping'],
  ['telur-perbutir', 'Telur Dihitung Ulang', 'Perubahan harga barang konsumsi harian yang tercatat dalam data inflasi membuat dapur rumah tangga harus menghitung ulang porsi belanja.', [pay(250_000)], 'shopping'],
  ['token-cepat-habis', 'Token Cepat Habis', 'Komponen pengeluaran perumahan, air, dan listrik turut menyumbang pergerakan indeks harga konsumen yang dipantau setiap bulan.', [pay(400_000)], 'house'],
  ['air-ada-tagihan', 'Air Menetes, Tagihan Deras', 'Pemantauan harga konsumen oleh BPS di berbagai daerah mencerminkan naiknya beban tagihan utilitas dan kebutuhan dasar rumah tangga.', [pay(300_000)], 'house'],
  ['sewa-ruko-ulang', 'Ruko Ikut Naik Kelas', 'Laju inflasi tahunan menjadi salah satu acuan kenaikan biaya sewa tempat usaha dan beban operasional pedagang.', [pay(800_000)], 'storefront'],
  ['bahan-impor-seret', 'Bahan Baku Tertahan', 'Dengan nilai impor Indonesia Juli 2026 mencapai US$26,09 miliar, keterlambatan pasokan bahan baku impor berdampak pada jadwal produksi dalam negeri.', [repairOrWait(700_000)], 'shopping', false, ['bps-perdagangan-2026']],
  ['kurs-pesanan', 'Kurs Bergerak Duluan', 'Di tengah aktivitas ekspor Juli 2026 senilai US$26,22 miliar, fluktuasi biaya perdagangan internasional menuntut penyesuaian modal pelaku usaha.', [risk(200_000, 500_000, 900_000)], 'money', false, ['bps-perdagangan-2026']],
  ['paket-kemasan', 'Kemasan Lebih Mahal', 'Kenaikan harga pada berbagai kelompok pengeluaran membuat ongkos pengemasan dan pengiriman barang dagangan ikut meningkat.', [pay(300_000)], 'shopping'],
  ['ongkos-gudang', 'Barang Menginap', 'Arus perdagangan nasional sepanjang Januari–Juli 2026 yang padat membuat masa tunggu penyimpanan logistik di gudang menambah beban biaya.', [pay(450_000)], 'transport', false, ['bps-perdagangan-2026']],
  ['stok-salah-baca', 'Stok Salah Prediksi', 'Perubahan harga konsumen yang bergerak cepat menuntut pelaku usaha lebih cermat membaca pergeseran daya beli agar stok tidak menumpuk.', [pay(550_000)], 'storefront'],
]);

const TAKDIR_LINGKUNGAN = group('takdir', 'negative', 'Cuaca & Lingkungan', ['bmkg-kemarau-2026'], [
  ['sumur-pelan', 'Sumur Mulai Pelan', 'BMKG memprakirakan puncak musim kemarau pada Juli–September 2026 yang berdampak pada menyusutnya debit air sumur warga.', [pay(500_000)], 'rain'],
  ['panen-menunggu', 'Panen Menunggu Hujan', 'BMKG meminta sektor pertanian menyiapkan langkah antisipasi dan pengairan tambahan menghadapi pergeseran curah hujan.', [pay(650_000)], 'care'],
  ['asap-masuk-rumah', 'Asap Ikut Bertamu', 'Potensi El Nino yang memperkuat kekeringan selama musim kemarau meningkatkan risiko penurunan kualitas udara di permukiman.', [pay(350_000)], 'house'],
  ['banjir-arsip', 'Arsip Kena Genangan', 'Banjir dan tanah longsor di Sumatera Barat tidak hanya menghambat jalur darat tetapi juga merusak fasilitas penyimpanan warga.', [pay(550_000)], 'file', false, ['bnpb-banjir-sumbar-2025']],
  ['saluran-tersumbat', 'Saluran Jadi Gudang', 'Alat berat dan petugas gabungan dikerahkan membersihkan material lumpur, batu, dan sumbatan yang menutup saluran serta badan jalan.', [repairOrWait(400_000)], 'repair', false, ['bnpb-banjir-sumbar-2025']],
  ['longsor-jalur', 'Jalur Terputus', 'Kerusakan jalan dan jembatan akibat banjir serta longsor menghambat mobilitas darat dan distribusi logistik di Sumatera Barat.', [move('padang'), pay(500_000)], 'transport', false, ['bnpb-banjir-sumbar-2025']],
  ['atap-kepanasan', 'Atap Panggang Siang', 'BMKG menyerukan kesiapsiagaan menghadapi suhu terik dan cuaca kering berkepanjangan selama puncak musim kemarau.', [pay(450_000)], 'house'],
  ['stok-air-usaha', 'Usaha Berburu Air', 'BMKG menekankan pentingnya pengelolaan cadangan air bersih agar kegiatan ekonomi warga tetap berjalan selama puncak kemarau.', [risk(200_000, 600_000, 1_000_000)], 'storefront'],
  ['kayu-menutup-akses', 'Akses Tertutup Material', 'Tumpukan material kayu dan longsoran yang menutup badan jalan membuat perjalanan darat harus dihentikan sementara hingga jalur aman.', [skip()], 'rain', false, ['bnpb-banjir-sumbar-2025']],
  ['kebun-kering', 'Kebun Minta Bantuan', 'BMKG mengingatkan pemerintah daerah dan petani memperkuat mitigasi lahan guna menekan risiko gagal panen akibat dampak El Nino.', [pay(700_000)], 'care'],
]);

const TAKDIR_LAYANAN = group('takdir', 'negative', 'Sehat & Sekolah', ['bgn-keamanan-pangan-2025'], [
  ['rantai-dingin', 'Rantai Dingin Putus', 'Badan Gizi Nasional menekankan pengendalian mutu dan suhu penyimpanan bahan baku agar keamanan pangan tetap terjaga.', [pay(750_000)], 'care'],
  ['dapur-periksa', 'Dapur Berhenti Dulu', 'Kepemilikan Sertifikat Laik Higiene Sanitasi (SLHS) diwajibkan bagi setiap dapur layanan gizi sebelum melanjutkan operasional.', [skip()], 'repair', false, ['bgn-slhs-2025']],
  ['hasil-skrining', 'Jadwal Tindak Lanjut', 'Program Cek Kesehatan Gratis mencakup pemeriksaan awal yang dilanjutkan dengan arahan pengobatan atau kunjungan medis lanjutan.', [pay(250_000)], 'care', false, ['kemkes-ckg-2026']],
  ['alat-kesehatan-rumah', 'Peralatan Perawatan', 'Hasil skrining kesehatan masyarakat membantu keluarga menyiapkan pemantauan rutin dan kebutuhan perawatan lanjutan di rumah.', [pay(500_000)], 'care', false, ['kemkes-ckg-2026']],
  ['nik-beasiswa', 'Data Beasiswa Tidak Cocok', 'Pendaftaran akun KIP Kuliah melalui portal resmi menuntut kecocokan data nomor induk dan dokumen pendidikan sebelum diverifikasi.', [skip()], 'school', false, ['isbi-kip-2026']],
  ['ongkos-kuliah', 'Kuliah Bukan Cuma Kelas', 'Selama masa pendaftaran KIP Kuliah Februari–Oktober 2026, calon mahasiswa tetap harus menyiapkan biaya pendukung studi dan transportasi.', [pay(450_000)], 'school', false, ['isbi-kip-2026']],
  ['kantin-ganti-stok', 'Kantin Ganti Stok', 'BGN mewajibkan pemeriksaan ketat atas kesegaran bahan baku dan kebersihan dapur sebelum makanan diolah serta dibagikan.', [repairOrWait(600_000)], 'shopping'],
  ['pindah-kos-belajar', 'Kos Dekat Kampus Penuh', 'Seiring dibukanya pendaftaran mahasiswa baru dan KIP Kuliah melalui laman resmi, kebutuhan hunian terjangkau di sekitar kampus ikut meningkat.', [pay(350_000)], 'house', false, ['isbi-kip-2026']],
]);

const TAKDIR_JALAN = group('takdir', 'negative', 'Di Jalan', ['antara-mudik-2026'], [
  ['tiket-akhir', 'Tiket Tinggal Sisa', 'Tingginya antusiasme masyarakat berburu kuota tiket mudik Lebaran 2026 membuat pemudik yang terlambat mendaftar harus membeli tiket reguler yang tersisa.', [pay(700_000)], 'train'],
  ['koper-mutasi', 'Koper Salah Tujuan', 'Padatnya arus keberangkatan angkutan darat selama musim mudik Lebaran menuntut ketelitian ekstra agar barang bawaan tidak tertukar di perjalanan.', [pay(300_000)], 'shopping'],
  ['jadwal-bergeser', 'Jadwal Geser Lagi', 'Penyesuaian jadwal keberangkatan angkutan mudik Lebaran mengharuskan penumpang memantau pengumuman terbaru pada kanal resmi penyelenggara.', [repairOrWait(450_000)], 'train'],
  ['bensin-memutar', 'Bensin untuk Memutar', 'Kelompok pengeluaran transportasi dan bahan bakar menjadi salah satu komponen biaya perjalanan yang terus dipantau dalam data inflasi BPS.', [pay(250_000)], 'transport', false, ['antara-biaya-2026']],
  ['rem-minta-servis', 'Rem Minta Diperiksa', 'Pemeriksaan kelaikan jalan dan pengereman kendaraan menjadi syarat utama sebelum menempuh perjalanan jauh angkutan Lebaran.', [repairOrWait(550_000)], 'repair'],
  ['parkir-berlapis', 'Parkir Berlapis', 'Kenaikan biaya jasa transportasi dan perparkiran di kawasan ramai turut tercatat dalam pemantauan indeks harga konsumen.', [pay(200_000)], 'tax', false, ['antara-biaya-2026']],
  ['gerbang-terlewat', 'Gerbang Terlewat', 'Padatnya arus perjalanan darat selama masa angkutan Lebaran 2026 membuat pengemudi yang terlewat simpang harus memutar jauh melalui gerbang tol berikutnya.', [move('tol-3'), pay(400_000)], 'toll'],
  ['terminal-menunggu', 'Menunggu di Terminal', 'Lonjakan penumpang di simpul keberangkatan angkutan Lebaran membuat waktu tunggu bus di terminal berlangsung lebih lama.', [skip()], 'transport'],
  ['titipan-terlalu-banyak', 'Titipan Satu Kampung', 'Perjalanan mudik lintas 34 provinsi kerap disertai membengkaknya barang bawaan dan oleh-oleh yang menambah biaya bagasi.', [pay(350_000)], 'community'],
  ['kendaraan-muat-ulang', 'Muat Ulang di Perjalanan', 'Penataan kapasitas angkutan darat bagi puluhan ribu penumpang ekonomi menuntut pengaturan ulang beban muatan demi keselamatan di jalan.', [risk(200_000, 450_000, 800_000)], 'transport'],
]);

// MUSIBAH: 54 more adverse scenarios plus 33 relief stories complement the 23 originals.
const MUSIBAH_BERKAS = group('musibah', 'negative', 'Layanan Tersendat', ['ombudsman-laporan-2024'], [
  ['map-hilang', 'Map Hilang di Sistem', 'Laporan masyarakat kepada Ombudsman mencakup kendala pencatatan berkas administrasi yang mengharuskan penyiapan salinan ulang.', [pay(350_000)], 'file'],
  ['proyek-galian', 'Galian Belum Selesai', 'KPK mendorong evaluasi tata kelola dan ketepatan pelaksanaan proyek infrastruktur di lingkungan badan usaha negara.', [pay(650_000)], 'repair', false, ['kpk-tata-kelola-2025']],
  ['papan-layanan', 'Papan Layanan Pudar', 'Melalui kegiatan jemput bola On The Spot, Ombudsman menjaring berbagai keluhan warga terkait kejelasan standar dan informasi layanan publik.', [pay(250_000)], 'file'],
  ['surat-silang', 'Surat Saling Silang', 'Ombudsman mencatat masih adanya pengaduan atas prosedur layanan yang saling menunggu rekomendasi antarinstansi.', [repairOrWait(500_000)], 'file'],
  ['mutu-pekerjaan', 'Baru Jadi, Sudah Retak', 'KPK menyoroti sektor pengadaan dan mutu pengerjaan proyek sebagai area berisiko yang memerlukan pengawasan berlapis.', [risk(300_000, 700_000, 1_100_000)], 'house', false, ['kpk-tata-kelola-2025']],
  ['pelayanan-dipindah', 'Pelayanan Pindah Alamat', 'Urusan administrasi kepegawaian dan layanan pusat termasuk substansi pengaduan masyarakat yang ditangani Ombudsman sepanjang 2024.', [move('jakarta'), pay(300_000)], 'transport'],
  ['bantuan-salah-data', 'Bantuan Tertahan Data', 'Sektor pendidikan dan sinkronisasi data penerima layanan menjadi salah satu substansi laporan masyarakat kepada Ombudsman.', [pay(400_000)], 'care'],
  ['revisi-sepihak', 'Revisi Setelah Sepakat', 'KPK menekankan pentingnya transparansi kontrak dan spesifikasi pengadaan guna mencegah perubahan sepihak yang merugikan mitra usaha.', [pay(750_000)], 'work', false, ['kpk-tata-kelola-2025']],
  ['pengadaan-dibekukan', 'Pengadaan Ditinjau Ulang', 'Penguatan pengawasan tata kelola BUMN mengharuskan peninjauan ulang dan penghentian sementara proses pengadaan yang belum memenuhi standar.', [{ type: 'build_ban', rounds: 1 }], 'lock', true, ['kpk-tata-kelola-2025']],
]);

const MUSIBAH_PENIPUAN = group('musibah', 'negative', 'Waspada Scam', ['ojk-modus-2026'], [
  ['hadiah-administrasi', 'Hadiah Minta Biaya', 'Satgas PASTI memasukkan iming-iming undian berhadiah yang memungut biaya administrasi pencairan ke dalam daftar modus penipuan.', [pay(500_000)], 'gift'],
  ['pemulihan-palsu', 'Penolong Palsu', 'OJK mengingatkan bahwa pelaporan penipuan hanya melalui iasc.ojk.go.id dan mewaspadai pihak yang meminta bayaran untuk mengurus pengembalian dana.', [pay(650_000)], 'phone', false, ['ojk-situs-palsu-2025']],
  ['invoice-ditukar', 'Invoice Ditukar', 'Penipuan pengalihan nomor rekening pada tagihan pembayaran masih membayangi pelaku usaha di tengah upaya IASC OJK menindaklanjuti laporan korban scam.', [pay(900_000)], 'file', false, ['ojk-pemulihan-2026']],
  ['investasi-logo', 'Logo Resmi, Tawaran Palsu', 'Satgas PASTI terus memantau modus penawaran investasi ilegal yang mencatut lambang lembaga resmi untuk mengelabui masyarakat.', [risk(200_000, 600_000, 1_200_000)], 'bank'],
  ['utang-bukan-milikmu', 'Tagihan Salah Orang', 'Satgas PASTI menghentikan 951 entitas pinjaman daring ilegal yang kerap menyalahgunakan nomor telepon warga sebagai sasaran penagihan.', [pay(300_000)], 'phone'],
  ['toko-cermin', 'Toko Cermin', 'Maraknya akun toko daring tiruan yang menghilang setelah pembayaran diterima mendorong OJK mengarahkan pengaduan transaksi ke kanal resmi IASC.', [pay(550_000)], 'shopping', false, ['ojk-pemulihan-2026']],
  ['akun-usaha-terkunci', 'Akun Usaha Terkunci', 'Tautan tawaran kerja dan kemitraan palsu yang dipantau Satgas PASTI dapat berujung pada pengambilalihan akun usaha korban.', [repairOrWait(600_000)], 'lock'],
  ['afiliasi-piramida', 'Komisi Cari Anggota', 'Masyarakat diminta memeriksa legalitas penawaran usaha agar tidak terjebak skema perekrutan berjenjang ilegal yang merugikan pendaftar baru.', [pay(700_000)], 'community'],
  ['arsip-terkunci', 'Arsip Minta Tebusan', 'Insiden gangguan siber pada Pusat Data Nasional Sementara mendorong percepatan migrasi dan pemulihan sistem layanan terdampak.', [pay(1_000_000)], 'repair', false, ['komdigi-pdns-2024']],
]);

const MUSIBAH_ALAM = group('musibah', 'negative', 'Dampak Lingkungan', ['bnpb-banjir-sumbar-2025'], [
  ['barang-lembap', 'Gudang Jadi Lembap', 'Banjir dan cuaca ekstrem yang memutus akses darat di Sumatera Barat turut merusak persediaan barang di sepanjang jalur distribusi.', [pay(800_000)], 'rain'],
  ['jembatan-darurat', 'Jembatan Tak Bisa Dilewati', 'Putusnya penghubung antarwilayah akibat banjir membuat BNPB mencatat kebutuhan mendesak 22 jembatan darurat Bailey di Sumatera Barat.', [move('medan'), pay(550_000)], 'transport'],
  ['tandon-retak', 'Tandon Retak di Kemarau', 'BMKG mengingatkan pentingnya kesiapan penampungan dan cadangan air bersih sebelum memasuki puncak musim kemarau.', [repairOrWait(700_000)], 'repair', false, ['bmkg-kemarau-2026']],
  ['pompa-kewalahan', 'Pompa Kewalahan', 'Genangan tinggi dan kerusakan infrastruktur membuat BNPB bersama pemerintah daerah harus mengoptimalkan peralatan penanganan darurat di lapangan.', [risk(250_000, 550_000, 950_000)], 'rain'],
  ['cuaca-tunda-kirim', 'Cuaca Menunda Kiriman', 'Terputusnya jalur darat akibat bencana membuat penyaluran logistik harus menunggu dukungan pengiriman lewat udara.', [skip()], 'umbrella'],
  ['pembersihan-lumpur', 'Lumpur Setelah Air Surut', 'Petugas dan alat berat harus bekerja ekstra menyingkirkan endapan lumpur serta bebatuan sisa banjir bandang sebelum aktivitas warga pulih.', [pay(600_000)], 'repair'],
  ['air-usaha-dijatah', 'Air Usaha Dijatah', 'BMKG mendorong langkah antisipasi dini menghadapi berkurangnya pasokan air bersih selama periode kemarau panjang.', [pay(450_000)], 'storefront', false, ['bmkg-kemarau-2026']],
  ['panas-rusak-stok', 'Panas Merusak Stok', 'Suhu tinggi pada puncak musim kemarau Juli–September meningkatkan risiko kerusakan komoditas pangan dan barang dagangan yang sensitif panas.', [pay(650_000)], 'shopping', false, ['bmkg-kemarau-2026']],
  ['atap-lepas', 'Atap Lepas Setelah Banjir', 'Terjangan banjir dan tanah longsor mengakibatkan kerusakan berat pada bangunan tempat tinggal serta infrastruktur di Sumatera Barat.', [{ type: 'remove_house' }], 'house', true],
]);

const MUSIBAH_DOMPET = group('musibah', 'negative', 'Ekonomi Rumah Tangga', ['antara-biaya-2026'], [
  ['tabungan-terkikis', 'Tabungan Tergerus Belanja', 'Kenaikan inflasi tahunan Januari 2026 membuat nilai riil uang tunai tergerus oleh meningkatnya harga kebutuhan pokok sehari-hari.', [{ type: 'pay_percent', percent: 5 }], 'wallet'],
  ['pelanggan-nunda', 'Pelanggan Minta Tempo', 'Laporan BPS mengenai rata-rata upah buruh Rp3,33 juta mencerminkan ketatnya perputaran uang tunai yang kerap membuat pembayaran dagang tertunda.', [pay(500_000)], 'storefront', false, ['bps-kerja-2026']],
  ['bahan-naik-tiba', 'Harga Bahan Saat Checkout', 'Pergerakan indeks harga konsumen yang dipantau BPS tercermin langsung ketika harga bahan baku pemasok naik tepat saat pesanan harus dipenuhi.', [pay(700_000)], 'shopping'],
  ['alat-produksi', 'Mesin Berhenti di Tengah', 'Kenaikan harga komponen dan jasa perawatan dalam indeks harga konsumen membuat perbaikan mesin produksi yang mogok membutuhkan biaya ekstra.', [repairOrWait(900_000)], 'repair'],
  ['ekspor-balik', 'Paket Ekspor Kembali', 'Di tengah ketatnya standar perdagangan internasional Juli 2026, ketidaksesuaian dokumen kemasan membuat barang kiriman harus diproses ulang.', [pay(650_000)], 'shopping', false, ['bps-perdagangan-2026']],
  ['stok-grosir', 'Grosir Minta Tunai', 'Lonjakan inflasi tahunan Januari 2026 yang tertinggi sejak Mei 2023 mendorong pemasok grosir memperketat pembayaran tunai bagi pedagang kecil.', [pay(350_000)], 'coins'],
  ['pindah-industri', 'Kawasan Kerja Menjauh', 'Dinonaktifkannya dua fasilitas pabrik garmen dalam rangka penyesuaian usaha mengharuskan pekerja berpindah kota mengikuti lapangan kerja baru.', [move('solo'), pay(550_000)], 'work', false, ['antara-garmen-2026']],
  ['jam-kerja-turun', 'Jam Kerja Turun', 'Isu ketenagakerjaan pada industri garmen di Cimahi yang dibahas pemerintah menggambarkan dampak pengurangan jam kerja terhadap penghasilan buruh.', [risk(200_000, 450_000, 800_000)], 'work', false, ['antara-garmen-2026']],
  ['kontrakan-revisi', 'Kontrakan Revisi Harga', 'Kelompok pengeluaran perumahan dan tarif hunian sewa menjadi salah satu komponen tetap yang menekan biaya hidup bulanan masyarakat.', [pay(600_000)], 'house'],
]);

const MUSIBAH_SEHAT = group('musibah', 'negative', 'Layanan Dasar', ['kemkes-ckg-2026'], [
  ['stok-dapur-ditarik', 'Stok Dapur Ditarik', 'Badan Gizi Nasional memperkuat pengawasan mutu bahan makanan sehingga pasokan yang tidak memenuhi standar keamanan harus segera diganti.', [pay(700_000)], 'care', false, ['bgn-keamanan-pangan-2025']],
  ['suhu-penyimpanan', 'Suhu Lemari Melenceng', 'Ketatnya standar penyimpanan dan suhu bahan pangan membuat dapur layanan gizi harus segera memperbaiki pendingin yang bermasalah.', [repairOrWait(850_000)], 'repair', false, ['bgn-keamanan-pangan-2025']],
  ['kunjungan-lanjutan', 'Kunjungan Lanjutan Jauh', 'Temuan risiko kesehatan dari skrining Cek Kesehatan Gratis perlu segera ditindaklanjuti melalui pemeriksaan lanjutan di fasilitas rujukan.', [pay(300_000)], 'care'],
  ['jadwal-pendamping', 'Jadi Pendamping Keluarga', 'Setelah hasil pemeriksaan awal CKG keluar, anggota keluarga yang memerlukan penanganan lanjutan butuh didampingi ke fasilitas kesehatan.', [skip()], 'care'],
  ['data-sekolah-ulang', 'Data Sekolah Berbeda', 'Pembuatan akun KIP Kuliah pada laman resmi mewajibkan sinkronisasi ulang apabila terdapat perbedaan data arsip sekolah.', [pay(250_000)], 'school', false, ['isbi-kip-2026']],
  ['peralatan-belajar', 'Peralatan Belajar Rusak', 'Kelancaran pendaftaran daring KIP Kuliah maupun kegiatan perkuliahan sangat bergantung pada kesiapan perangkat belajar yang memadai.', [repairOrWait(550_000)], 'school', false, ['isbi-kip-2026']],
  ['biaya-kos-mahasiswa', 'Kos Mahasiswa Menjauh', 'Selama periode pendaftaran mahasiswa baru hingga Oktober 2026, keterbatasan kamar kos dekat kampus menambah beban ongkos transportasi harian.', [pay(400_000)], 'house', false, ['isbi-kip-2026']],
  ['dapur-disinfeksi', 'Dapur Perlu Dibersihkan', 'Pemenuhan standar Sertifikat Laik Higiene Sanitasi menuntut pembersihan menyeluruh dan pembenahan fasilitas sanitasi dapur.', [risk(200_000, 500_000, 900_000)], 'repair', false, ['bgn-slhs-2025']],
  ['uang-buku-tiba', 'Buku Datang Bersamaan', 'Pengumuman jadwal akademik dan pendaftaran KIP Kuliah 2026 diikuti kebutuhan menyiapkan perlengkapan serta buku penunjang perkuliahan.', [pay(350_000)], 'school', false, ['isbi-kip-2026']],
]);

const MUSIBAH_TRANSPORT = group('musibah', 'negative', 'Mobilitas Warga', ['antara-mudik-2026'], [
  ['salah-peron', 'Salah Peron, Tiket Hangus', 'Padatnya arus penumpang selama penyelenggaraan angkutan Lebaran 2026 membuat kelalaian membaca jalur peron berujung pada hangusnya tiket keberangkatan.', [pay(450_000)], 'train'],
  ['kapal-menunggu', 'Kapal Menunggu Jadwal', 'Penyesuaian jadwal keberangkatan antarmuda selama masa angkutan Lebaran 2026 membuat penumpang harus menunggu giliran pemberangkatan berikutnya.', [skip()], 'transport'],
  ['ban-bocor-jauh', 'Ban Bocor Jauh dari Rumah', 'Kemenhub menekankan pentingnya pemeriksaan kelaikan kendaraan agar pemudik tidak mengalami kendala teknis di tengah perjalanan jauh.', [pay(350_000)], 'repair'],
  ['rute-putar-kota', 'Rute Putar Satu Kota', 'Pengaturan jalur kereta mudik lintas utara, tengah, dan selatan menuntut penyesuaian rute perjalanan menuju kota tujuan di Jawa Timur.', [move('surabaya'), pay(400_000)], 'transport'],
  ['bagasi-berlebih', 'Bagasi Terlalu Optimis', 'Meski terdapat program diskon kereta Lebaran pada 14–29 Maret 2026, kelebihan berat barang bawaan tetap dikenakan biaya bagasi tersendiri.', [pay(500_000)], 'shopping'],
  ['pendingin-bus', 'Pendingin Ikut Cuti', 'Pengoperasian ratusan armada bus mudik Lebaran 2026 membutuhkan perawatan ekstra agar fasilitas kabin tetap nyaman sepanjang perjalanan.', [pay(200_000)], 'transport'],
  ['tiket-terpisah', 'Tiket Sambungan Terpisah', 'Pemudik yang menggunakan angkutan lanjutan perlu mencocokkan jadwal kedatangan pada kanal resmi agar tiket sambungan tidak terlewat.', [repairOrWait(650_000)], 'train'],
  ['parkir-menutup-jalan', 'Akses Toko Tertutup', 'Membludaknya kendaraan di sekitar terminal dan jalur mudik memerlukan penertiban parkir agar akses usaha warga tidak tertutup.', [pay(300_000)], 'storefront'],
  ['ongkos-kirim-balik', 'Kiriman Putar Balik', 'Padatnya arus lalu lintas selama musim mudik Lebaran turut menghambat ketepatan waktu pengiriman paket logistik darat.', [risk(200_000, 450_000, 750_000)], 'transport'],
]);

const TAKDIR_PULIH = group('takdir', 'positive', 'Kabar Baik', ['ojk-pemulihan-2026'], [
  ['dana-kembali', 'Dana Akhirnya Kembali', 'Indonesia Anti-Scam Centre (IASC) berhasil memulihkan Rp161 miliar dana masyarakat yang menjadi korban penipuan transaksi keuangan.', [gain(750_000)], 'bank'],
  ['tautan-diblokir', 'Grup Berhenti Klik', 'Peringatan resmi OJK mengenai situs asli iasc.ojk.go.id membantu masyarakat mengenali dan menghindari tautan penipuan sejak dini.', [gain(300_000)], 'shield', false, ['ojk-situs-palsu-2025']],
  ['invoice-diperiksa', 'Invoice Dicek Bersama', 'Layanan pelaporan terpusat IASC mendorong pelaku usaha lebih teliti memverifikasi nomor rekening tagihan sebelum mengirim pembayaran.', [gain(450_000)], 'file'],
  ['pengaduan-ditangani', 'Pengaduan Ditangani', 'OJK mencatat sebanyak 1.070 korban penipuan daring telah menerima pengembalian dana melalui penanganan cepat IASC hingga Januari 2026.', [gain(500_000)], 'file'],
  ['belanja-transparan', 'Belanja Terbuka', 'Penerapan transparansi anggaran dan pengendalian antikorupsi yang didorong KPK menghasilkan efisiensi belanja yang bermanfaat bagi publik.', [gain(400_000)], 'tax', false, ['kpk-tata-kelola-2025']],
  ['pelatihan-keuangan', 'Kelas Dompet Waras', 'Edukasi Satgas PASTI mengenai ciri-ciri investasi dan pinjaman ilegal berhasil menyelamatkan dana warga dari tawaran bodong.', [gain(350_000)], 'wallet', false, ['ojk-modus-2026']],
]);

const TAKDIR_USAHA = group('takdir', 'positive', 'Usaha Tumbuh', ['bps-perdagangan-2026'], [
  ['bayar-tanpa-kembalian', 'Pembeli Tinggal Pindai', 'Program QRIS Jelajah Indonesia 2025 dari Bank Indonesia memperluas kemudahan pembayaran digital bagi pelaku usaha dan kawasan wisata budaya.', [gain(500_000)], 'qris', false, ['bi-qris-2025']],
  ['pameran-dagang', 'Sampel Jadi Pesanan', 'Kinerja ekspor Indonesia Juli 2026 yang mencapai US$26,22 miliar membuka peluang pasar lebih luas bagi komoditas dan produk unggulan dalam negeri.', [gain(800_000)], 'shopping'],
  ['kemasan-lolos', 'Kemasan Lolos Periksa', 'Kelancaran arus perdagangan dan pasokan bahan baku impor Juli 2026 senilai US$26,09 miliar mendukung pemenuhan standar produksi usaha.', [gain(700_000)], 'file'],
  ['jahit-kolektif', 'Pesanan untuk Penjahit', 'Upaya penyesuaian dan pendampingan pada sentra industri garmen di Cimahi membuka ruang kolaborasi produksi bagi pelaku usaha konveksi.', [gain(650_000)], 'work', false, ['antara-garmen-2026']],
  ['keahlian-diterima', 'Keahlian Ketemu Loker', 'Data ketenagakerjaan BPS menunjukkan peningkatan serapan tenaga kerja terampil dengan rata-rata upah buruh nasional Rp3,33 juta.', [gain(600_000)], 'work', false, ['bps-kerja-2026']],
  ['pemasok-lokal', 'Pemasok Lokal Siap', 'Volume perdagangan nasional yang melampaui US$26 miliar memperkuat jaringan pemasok dalam negeri dalam memenuhi kebutuhan usaha.', [gain(400_000)], 'storefront'],
  ['kelas-produk', 'Produk Naik Mutu', 'Menguatnya neraca perdagangan Indonesia pada laporan BPS Juli 2026 memberi momentum bagi pelaku usaha untuk meningkatkan kapasitas produksi.', [{ type: 'choice', options: [
    { id: 'jual', label: 'Ambil hasil penjualan', description: 'Terima Rp500.000 dari Negara.', effects: [gain(500_000)] },
    { id: 'alat', label: 'Lengkapi alat', description: 'Bayar Rp200.000 ke Negara dahulu, lalu terima Rp900.000 dari Negara setelah pembayaran selesai.', effects: [pay(200_000), gain(900_000)] },
  ] }], 'repair'],
]);

const TAKDIR_WARGA = group('takdir', 'positive', 'Warga Saling Jaga', ['bnpb-banjir-sumbar-2025'], [
  ['saluran-bersih', 'Saluran Kembali Lancar', 'Pengerahan alat berat oleh BNPB dan pemerintah daerah berhasil membuka kembali jalur darat yang sempat tertutup material banjir.', [gain(400_000)], 'community'],
  ['tandon-patungan', 'Tandon untuk Bersama', 'Langkah antisipasi dan pengelolaan cadangan air yang didorong BMKG membantu masyarakat melewati puncak musim kemarau dengan tertib.', [gain(500_000)], 'care', false, ['bmkg-kemarau-2026']],
  ['posko-cepat', 'Posko Tepat Sasaran', 'Optimalisasi distribusi logistik oleh BNPB memastikan bantuan darurat cepat menjangkau masyarakat di wilayah terdampak bencana Sumatera Barat.', [gain(700_000)], 'care'],
  ['rumah-pulih', 'Rumah Kembali Layak', 'Percepatan pemulihan infrastruktur pascabencana oleh BNPB dan pemerintah daerah mendukung perbaikan hunian warga yang terdampak.', [{ type: 'free_build', level: 1 }], 'house'],
  ['peta-rute-aman', 'Warga Punya Rute Aman', 'Pemetaan jalur alternatif darat oleh petugas lapangan memulihkan kelancaran mobilitas dan distribusi barang antarwilayah.', [gain(350_000)], 'transport'],
  ['kebun-tahan-kering', 'Kebun Lebih Siap', 'Rekomendasi adaptasi iklim dari BMKG membantu sektor pertanian mengatur pola tanam dan irigasi hemat air selama musim kemarau.', [{ type: 'choice', options: [
    { id: 'panen', label: 'Terima hasil panen', description: 'Terima Rp450.000 dari Negara.', effects: [gain(450_000)] },
    { id: 'rawat', label: 'Rawat bersama', description: 'Bayar Rp150.000 ke Negara dahulu, lalu terima Rp800.000 dari Negara setelah pembayaran selesai.', effects: [pay(150_000), gain(800_000)] },
  ] }], 'care', false, ['bmkg-kemarau-2026']],
  ['arsip-warga-rapi', 'Arsip Warga Rapi', 'Partisipasi aktif masyarakat dalam melaporkan kendala layanan ke Ombudsman mendorong perbaikan tata kelola administrasi publik.', [gain(300_000)], 'file', false, ['ombudsman-laporan-2024']],
]);

const TAKDIR_LAYANAN_BAIK = group('takdir', 'positive', 'Akses Terbuka', ['kemkes-ckg-2026'], [
  ['skrining-dekat', 'Pemeriksaan Dekat Rumah', 'Perluasan layanan Cek Kesehatan Gratis oleh Kemenkes memudahkan masyarakat memperoleh pemeriksaan kesehatan awal di fasilitas terdekat.', [gain(350_000)], 'care'],
  ['tindak-lanjut-jelas', 'Tindak Lanjut Jelas', 'Kemenkes memperkuat tahapan tindak lanjut hasil skrining CKG agar masyarakat memperoleh panduan kesehatan yang tepat dan terukur.', [gain(400_000)], 'care'],
  ['beasiswa-terverifikasi', 'Beasiswa Tepat Sasaran', 'Pembukaan pendaftaran akun KIP Kuliah 2026 melalui portal resmi memperluas akses pembiayaan pendidikan tinggi bagi calon mahasiswa.', [gain(800_000)], 'school', false, ['isbi-kip-2026']],
  ['operator-membantu', 'Operator Sekolah Sigap', 'Sosialisasi jadwal dan prosedur pendaftaran KIP Kuliah 2026 oleh perguruan tinggi membantu kelancaran verifikasi berkas calon pendaftar.', [gain(300_000)], 'school', false, ['isbi-kip-2026']],
  ['dapur-aman', 'Dapur Lulus Pemeriksaan', 'Penerapan kewajiban Sertifikat Laik Higiene Sanitasi oleh BGN memastikan dapur layanan gizi beroperasi sesuai standar kebersihan.', [gain(550_000)], 'care', false, ['bgn-slhs-2025']],
  ['alat-belajar-bersama', 'Pojok Belajar Bersama', 'Rentang waktu pendaftaran KIP Kuliah 2026 yang panjang memberi keleluasaan bagi siswa untuk melengkapi dokumen secara tertib.', [gain(450_000)], 'school', false, ['isbi-kip-2026']],
  ['keluarga-berdaya', 'Pendampingan Membantu', 'Deteksi dini melalui program Cek Kesehatan Gratis membantu keluarga merencanakan pola hidup sehat dan pencegahan penyakit.', [gain(500_000)], 'community'],
]);

const TAKDIR_MOBILITAS_BAIK = group('takdir', 'positive', 'Perjalanan Lancar', ['antara-mudik-2026'], [
  ['mudik-kebagian', 'Kebagian Mudik Gratis', 'Penyelenggaraan program mudik gratis Lebaran 2026 oleh Kemenhub membantu masyarakat menghemat pengeluaran biaya perjalanan pulang kampung.', [gain(650_000)], 'transport'],
  ['diskon-kereta', 'Diskon Tiket Ketemu Jadwal', 'Penyediaan puluhan ribu kuota tiket angkutan Lebaran dan program diskon tarif kereta meringankan ongkos perjalanan antarkota.', [gain(450_000)], 'train'],
  ['angkutan-terhubung', 'Sambungan Tepat Waktu', 'Kuota mudik kereta gratis bagi 28.182 penumpang di lintas Pulau Jawa memperlancar konektivitas perjalanan masyarakat saat Lebaran.', [gain(350_000)], 'train'],
  ['tap-transport', 'Tinggal Tap, Berangkat', 'Inovasi pembayaran nirsentuh QRIS TAP berbasis NFC dari Bank Indonesia mempercepat transaksi penumpang pada layanan transportasi.', [gain(300_000)], 'qris', false, ['bi-qris-tap-2025']],
  ['kurir-komunitas', 'Antaran Bareng Warga', 'Dukungan ratusan armada angkutan darat pada program mudik pemerintah membantu kelancaran mobilitas warga menuju daerah tujuan.', [gain(500_000)], 'community'],
  ['pulang-sampai', 'Pulang dengan Kabar Baik', 'Fasilitasi perjalanan mudik gratis lintas jalur darat dan kereta api mengantarkan pemudik tiba dengan selamat di kota tujuan.', [move('yogyakarta'), gain(550_000)], 'gift'],
]);

// These verified themes retain their effects; opportunities belong only to Takdir.
// The source establishes the theme, never these personal incidents or game amounts.
const VIRAL_2025: Card[] = [
  ...group('takdir', 'negative', 'Viral Indonesia', ['kkp-pagar-laut-2025'], [
    ['pagar-jalur-perahu', 'Pagar Laut, Perahu Memutar', 'Keberadaan pagar bambu di perairan Tangerang yang akhirnya dibongkar KKP bersama instansi maritim sempat menghambat jalur melaut.', [pay(450_000)], 'transport'],
  ]),
  ...group('takdir', 'negative', 'Viral Indonesia', ['kemendag-minyakita-2025'], [
    ['minyak-label-penuh', 'MinyaKita: Label Satu Liter', 'Kemendag menarik peredaran kemasan MinyaKita satu liter yang terbukti tidak sesuai takaran sehingga pedagang harus menata ulang stok.', [pay(350_000)], 'shopping'],
  ]),
  ...group('takdir', 'negative', 'Viral Indonesia', ['djp-coretax-2025'], [
    ['coretax-putar', 'Coretax: Simpan Masih Berputar', 'Masa awal penerapan sistem Coretax DJP pada Januari 2025 diwarnai penyesuaian teknis dalam pengurusan administrasi perpajakan.', [repairOrWait(250_000)], 'digital'],
  ]),
  ...group('takdir', 'negative', 'Viral Indonesia', ['esdm-lpg-2025'], [
    ['lpg-antrian-sore', 'LPG 3 Kg Menjelang Magrib', 'Penataan jalur distribusi LPG 3 kg sebelum penaikan status 375 ribu pengecer menjadi subpangkalan sempat memicu antrean pembelian.', [pay(300_000)], 'storefront'],
  ]),
  ...group('takdir', 'negative', 'Viral Indonesia', ['mui-sound-horeg-2025'], [
    ['horeg-kaca-getar', 'Sound Horeg, Etalase Ikut Dansa', 'MUI Jawa Timur menerbitkan Fatwa Nomor 1 Tahun 2025 menyusul keluhan atas getaran dan kebisingan penggunaan sound horeg berlebihan.', [risk(100_000, 350_000, 700_000)], 'house'],
  ]),
  ...group('takdir', 'negative', 'Viral Indonesia', ['antara-one-piece-2025'], [
    ['bendera-komplek', 'Bendera One Piece, Rapat RT', 'Ramainya tren pengibaran bendera bajak laut One Piece menjelang Agustus ditanggapi pemerintah dengan penegasan bahwa bendera Merah Putih wajib diutamakan.', [repairOrWait(150_000)], 'community'],
  ]),
  ...group('takdir', 'negative', 'Viral Indonesia', ['ojk-ai-scam-2025'], [
    ['video-panggilan', 'Deepfake Atasan Minta Transfer', 'OJK dan Satgas PASTI memperingatkan bahaya penyalahgunaan teknologi video deepfake untuk mengelabui korban dalam instruksi transfer dana.', [{ type: 'roll', outcomes: [
      { values: [1, 2, 3], text: 'Transfer telanjur terkirim kepada penyamar. Bayar Rp800.000 ke Negara.', effects: [pay(800_000)] },
      { values: [4, 5, 6], text: 'Verifikasi lewat saluran lain membongkar penyamaran. Tidak ada pembayaran.', effects: [] },
    ] }], 'phone'],
  ]),
  ...group('takdir', 'positive', 'Viral Indonesia', ['bi-qris-jepang-2025'], [
    ['qris-jepang', 'QRIS Jepang, Kasir Tersenyum', 'Perluasan layanan pembayaran lintas negara oleh Bank Indonesia memungkinkan wisatawan bertransaksi menggunakan QRIS di merchant Jepang.', [gain(400_000)], 'qris'],
  ]),
  ...group('takdir', 'positive', 'Viral Indonesia', ['setkab-raja-ampat-2025'], [
    ['terumbu-dijaga', 'Raja Ampat, Terumbu Dijaga', 'Keputusan pemerintah mencabut empat izin usaha pertambangan di Raja Ampat memperkuat perlindungan ekosistem laut dan wisata bahari.', [gain(500_000)], 'care'],
  ]),
  ...group('takdir', 'positive', 'Viral Indonesia', ['rri-padel-2025'], [
    ['padel-komunitas', 'Padel: Court Penuh, Kontak Bertambah', 'Liputan RRI mengenai tumbuhnya komunitas olahraga padel hingga ratusan anggota di Jakarta membuka jejaring pertemanan dan kebugaran baru.', [gain(350_000)], 'community'],
  ]),
  ...group('musibah', 'negative', 'Viral Indonesia', ['kkp-pagar-laut-2025'], [
    ['pagar-ombak', 'Pagar Laut, Es Keburu Cair', 'Operasi pembongkaran pagar bambu sepanjang pesisir Tangerang oleh gabungan instansi maritim dilakukan untuk memulihkan alur pelayaran nelayan.', [pay(500_000)], 'transport'],
  ]),
  ...group('musibah', 'negative', 'Viral Indonesia', ['kemendag-minyakita-2025'], [
    ['belanja-ulang-minyak', 'MinyaKita Ditakar Ulang', 'Penertiban kemasan MinyaKita satu liter yang kurang takaran oleh Kemendag mengharuskan pemeriksaan ulang persediaan minyak goreng di pasaran.', [pay(400_000)], 'shopping'],
  ]),
  ...group('musibah', 'negative', 'Viral Indonesia', ['djp-coretax-2025'], [
    ['kode-otorisasi', 'Coretax: Kode Otorisasi Belum Cocok', 'DJP melakukan perbaikan bertahap terhadap kendala akses dan penerbitan kode otorisasi pada masa transisi implementasi Coretax.', [repairOrWait(300_000)], 'file'],
  ]),
  ...group('musibah', 'negative', 'Viral Indonesia', ['esdm-lpg-2025'], [
    ['subpangkalan-jauh', 'LPG 3 Kg, Pangkalan Memutar', 'Transformasi pengecer menjadi subpangkalan resmi LPG 3 kg oleh Kementerian ESDM menuntut penyesuaian jalur distribusi gas bersubsidi.', [repairOrWait(350_000)], 'storefront'],
  ]),
  ...group('musibah', 'negative', 'Viral Indonesia', ['mui-sound-horeg-2025'], [
    ['volume-kampung', 'Sound Horeg Lewat Depan Rumah', 'Kajian MUI Jawa Timur mengenai fatwa sound horeg menyoroti dampak kebisingan ekstrem yang mengganggu ketenteraman warga sekitar.', [pay(450_000)], 'house'],
  ]),
  ...group('musibah', 'negative', 'Viral Indonesia', ['antara-one-piece-2025'], [
    ['stiker-bajak-laut', 'One Piece di Grup Tetangga', 'Perbincangan hangat mengenai tren atribut One Piece mengingatkan panitia lingkungan untuk tetap memprioritaskan kehormatan bendera Merah Putih.', [pay(200_000)], 'community'],
  ]),
  ...group('musibah', 'negative', 'Viral Indonesia', ['ojk-ai-scam-2025'], [
    ['suara-ibu-palsu', 'Suara Ibu, Ternyata Kloning AI', 'Satgas PASTI mengimbau masyarakat melakukan verifikasi panggilan langsung guna menangkal modus penipuan kloning suara berbasis AI.', [risk(0, 500_000, 1_000_000)], 'phone'],
  ]),
  ...group('takdir', 'positive', 'Viral Indonesia', ['bi-qris-jepang-2025'], [
    ['qris-haneda', 'QRIS Jepang, Oleh-Oleh Jadi Mudah', 'Resmi berlakunya pembayaran QRIS di Jepang sejak 17 Agustus 2025 memudahkan transaksi ritel dalam mata uang rupiah tanpa penukaran uang tunai.', [gain(300_000)], 'qris'],
  ]),
  ...group('takdir', 'positive', 'Viral Indonesia', ['setkab-raja-ampat-2025'], [
    ['patroli-terumbu', 'Raja Ampat: Pesanan untuk Penjaga Laut', 'Komitmen menjaga kawasan konservasi Raja Ampat pascapencabutan izin tambang melibatkan masukan pemangku kepentingan dan pengawasan lingkungan.', [gain(450_000)], 'care'],
  ]),
  ...group('takdir', 'positive', 'Viral Indonesia', ['rri-padel-2025'], [
    ['komunitas-padel', 'Padel: Foto Court Jadi Pesanan', 'Berkembangnya lapangan dan klub olahraga padel di Jakarta menciptakan ekosistem kegiatan komunitas yang aktif sepanjang pekan.', [gain(500_000)], 'community'],
  ]),
];

export const NEWS_CARDS: Card[] = [
  ...MUSIBAH_URUS_BERKAS, ...MUSIBAH_CARI_NAFKAH, ...MUSIBAH_RUANG_DIGITAL, ...MUSIBAH_BIAYA_NASIONAL,
  ...TAKDIR_LINGKUNGAN, ...TAKDIR_LAYANAN, ...TAKDIR_JALAN,
  ...MUSIBAH_BERKAS, ...MUSIBAH_PENIPUAN, ...MUSIBAH_ALAM, ...MUSIBAH_DOMPET,
  ...MUSIBAH_SEHAT, ...MUSIBAH_TRANSPORT, ...TAKDIR_PULIH, ...TAKDIR_USAHA,
  ...TAKDIR_WARGA, ...TAKDIR_LAYANAN_BAIK, ...TAKDIR_MOBILITAS_BAIK,
  ...VIRAL_2025, ...PROGRAM_CARDS,
];
