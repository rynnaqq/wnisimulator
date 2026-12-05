import type { Card, Effect, Tile } from '../../game/src/types.ts';
import { NEWS_CARDS } from './news-cards.ts';
export { NEWS_SOURCES, type NewsSource } from './news-sources.ts';

const property = (
  id: string, name: string, group: string, price: number,
  rents: [number, number, number], buildCost: number, upgradeCost: number,
  source: Tile['source'] = 'reconstruction', description = 'Nilai adaptasi untuk permainan digital.',
): Tile => ({ id, name, kind: 'property', group, color: GROUP_COLORS[group], price, rents, buildCost, upgradeCost, icon: '🏠', source, description });

const GROUP_COLORS: Record<string, string> = {
  Sumatera: '#e8a848', Kalimantan: '#55a878', Sulawesi: '#4d9bc4', Jawa: '#d96767', 'Bali & Nusa Tenggara': '#a77ac4', Papua: '#526f9f',
};

const special = (id: string, name: string, kind: Tile['kind'], color: string, icon: string, description: string): Tile =>
  ({ id, name, kind, color, icon, description, source: 'pdf' });

/** Ordered clockwise. Planet Bekasi is deliberately off-board. */
export const TILES: Tile[] = [
  special('gajian', 'Gajian', 'start', '#d64343', '💵', 'Terima Rp1.000.000 saat lewat atau tiba searah jarum jam.'),
  property('aceh', 'Aceh', 'Sumatera', 750_000, [200_000, 500_000, 850_000], 350_000, 450_000),
  special('takdir-1', 'Takdir', 'takdir', '#f2c84b', '✨', 'Ambil satu kartu Takdir.'),
  property('medan', 'Medan', 'Sumatera', 850_000, [250_000, 550_000, 900_000], 400_000, 500_000, 'pdf', 'Harga tanah Rp850.000 terdokumentasi; nilai lain adaptasi.'),
  special('pajak', 'Pajak Tahunan', 'tax', '#444b54', '🧾', 'Bayar Rp500.000 per sertifikat.'),
  special('tol-1', 'Jalan Tol Barat', 'toll', '#59636f', '🛣️', 'Bayar Rp500.000 lalu pindah satu gerbang tol.'),
  property('padang', 'Padang', 'Sumatera', 1_500_000, [400_000, 800_000, 1_300_000], 600_000, 750_000, 'pdf', 'Harga tanah Rp1.500.000 terdokumentasi; nilai lain adaptasi.'),
  special('musibah-1', 'Musibah', 'musibah', '#7b4a97', '⚡', 'Ambil satu kartu Musibah.'),
  property('lampung', 'Lampung', 'Sumatera', 1_500_000, [400_000, 900_000, 1_450_000], 750_000, 850_000, 'pdf', 'Harga tanah dan biaya Rumah Subsidi terdokumentasi; nilai lain adaptasi.'),
  property('bengkulu', 'Bengkulu', 'Sumatera', 1_200_000, [350_000, 700_000, 1_150_000], 500_000, 650_000, 'original'),
  special('lapas', 'Lapas', 'jail', '#30343a', '🔒', 'Lokasi tahanan. Mendarat biasa tidak memenjarakan.'),
  property('pontianak', 'Pontianak', 'Kalimantan', 2_000_000, [600_000, 1_000_000, 1_600_000], 350_000, 500_000, 'pdf', 'Harga, biaya bangunan, dan sewa Rumah Subsidi terdokumentasi.'),
  special('takdir-2', 'Takdir', 'takdir', '#f2c84b', '✨', 'Ambil satu kartu Takdir.'),
  property('palangkaraya', 'Palangkaraya', 'Kalimantan', 2_000_000, [600_000, 1_050_000, 1_650_000], 500_000, 650_000, 'pdf', 'Harga tanah terdokumentasi; nilai lain adaptasi.'),
  property('samarinda', 'Samarinda', 'Kalimantan', 2_200_000, [650_000, 1_100_000, 1_750_000], 550_000, 700_000),
  special('tol-2', 'Jalan Tol Tengah', 'toll', '#59636f', '🛣️', 'Bayar Rp500.000 lalu pindah satu gerbang tol.'),
  property('balikpapan', 'Balikpapan', 'Kalimantan', 2_400_000, [700_000, 1_200_000, 1_900_000], 600_000, 750_000, 'original'),
  special('musibah-2', 'Musibah', 'musibah', '#7b4a97', '⚡', 'Ambil satu kartu Musibah.'),
  property('manado', 'Manado', 'Sulawesi', 2_500_000, [700_000, 1_250_000, 2_000_000], 500_000, 700_000, 'pdf', 'Harga tanah dan biaya Rumah Subsidi terdokumentasi; nilai lain adaptasi.'),
  property('gorontalo', 'Gorontalo', 'Sulawesi', 1_800_000, [500_000, 950_000, 1_500_000], 500_000, 650_000, 'pdf', 'Biaya Rumah Subsidi terdokumentasi; nilai lain adaptasi.'),
  special('pungli', 'Bayar Pungli', 'pungli', '#ca7b35', '🅿️', 'Bayar Rp1.000.000, kecuali pemilik Bandung.'),
  property('palu', 'Palu', 'Sulawesi', 2_000_000, [550_000, 1_000_000, 1_600_000], 550_000, 700_000),
  special('takdir-3', 'Takdir', 'takdir', '#f2c84b', '✨', 'Ambil satu kartu Takdir.'),
  property('makassar', 'Makassar', 'Sulawesi', 2_500_000, [700_000, 1_300_000, 2_100_000], 650_000, 800_000, 'pdf', 'Harga tanah dan sewa kosong Rp700.000 terdokumentasi; nilai lain adaptasi.'),
  property('kendari', 'Kendari', 'Sulawesi', 2_200_000, [600_000, 1_100_000, 1_750_000], 600_000, 750_000),
  special('tol-3', 'Jalan Tol Timur', 'toll', '#59636f', '🛣️', 'Bayar Rp500.000 lalu pindah satu gerbang tol.'),
  property('jakarta', 'Jakarta', 'Jawa', 4_000_000, [1_300_000, 2_100_000, 3_200_000], 1_000_000, 1_250_000, 'pdf', 'Harga tanah Rp4.000.000 terdokumentasi; nilai lain adaptasi.'),
  property('bandung', 'Bandung', 'Jawa', 3_500_000, [1_100_000, 1_800_000, 2_800_000], 900_000, 1_100_000, 'pdf', 'Kekebalan Pungli terdokumentasi; seluruh nilai ekonomi adaptasi.'),
  special('musibah-3', 'Musibah', 'musibah', '#7b4a97', '⚡', 'Ambil satu kartu Musibah.'),
  property('yogyakarta', 'Yogyakarta', 'Jawa', 3_000_000, [1_200_000, 1_700_000, 2_500_000], 800_000, 1_000_000, 'pdf', 'Harga tanah dan sewa kosong Rp1.200.000 terdokumentasi; nilai lain adaptasi.'),
  special('pengadilan', 'Pengadilan', 'court', '#8a3645', '⚖️', 'Lempar satu dadu untuk putusan.'),
  property('solo', 'Solo', 'Jawa', 2_800_000, [850_000, 1_450_000, 2_250_000], 750_000, 900_000),
  property('surabaya', 'Surabaya', 'Jawa', 4_000_000, [1_300_000, 2_100_000, 3_200_000], 1_000_000, 1_250_000, 'pdf', 'Harga tanah Rp4.000.000 terdokumentasi; nilai lain adaptasi.'),
  property('denpasar', 'Denpasar', 'Bali & Nusa Tenggara', 2_600_000, [750_000, 1_300_000, 2_050_000], 650_000, 800_000, 'original'),
  special('pertamina', 'Pertamina', 'pertamina', '#e88b78', '⛽', 'Bayar bensin Rp16.000 per liter sesuai jumlah dadu saat berjalan ke petak ini.'),
  property('kupang', 'Kupang', 'Bali & Nusa Tenggara', 1_700_000, [450_000, 850_000, 1_350_000], 500_000, 650_000, 'original'),
  property('jayapura', 'Jayapura', 'Papua', 2_400_000, [650_000, 1_200_000, 1_900_000], 650_000, 800_000),
  property('timika', 'Timika', 'Papua', 2_600_000, [750_000, 1_300_000, 2_050_000], 700_000, 850_000),
  property('merauke', 'Merauke', 'Papua', 2_200_000, [600_000, 1_100_000, 1_750_000], 600_000, 750_000),
  property('manokwari', 'Manokwari', 'Papua', 2_400_000, [650_000, 1_200_000, 1_900_000], 650_000, 800_000),
];

const roll = (branches: Array<[number[], string, Effect[]]>): Effect => ({ type: 'roll', outcomes: branches.map(([values, text, effects]) => ({ values, text, effects })) });
const card = (id: string, deck: Card['deck'], title: string, text: string, effects: Effect[], source: Card['source'], stop = false, sourceNote = ''): Card =>
  ({ id, deck, title, text, effects, source, stop, sourceNote, tag: stop ? 'STOP' : deck === 'takdir' ? 'Hidup di +62' : 'Jadi Warga +62', icon: deck === 'takdir' ? '✨' : '⚡' });
const none = (values: number[], text = 'Tidak ada efek.'): [number[], string, Effect[]] => [values, text, []];

const KNOWN_TAKDIR: Card[] = [
  card('arisan','takdir','Arisan','Giliran namamu akhirnya keluar dari kocokan arisan warga. Terima Rp300.000 dari setiap pemain lain yang masih bermain.',[{type:'gain',amount:300_000,from:'each'}],'pdf'),
  card('reshuffle-kabinet','takdir','Reshuffle Kabinet','Kursi mendadak berganti, alamat ikut berpindah. Setiap pion aktif di papan bergeser ke posisi pion berikutnya sesuai urutan meja tanpa memicu efek lokasi atau menerima gaji. Pion di Planet Bekasi tetap di sana.',[{type:'swap_positions'}],'pdf'),
  card('doa-orang-tua','takdir','Doa Orang Tua','Restu dari rumah menyertai langkahmu di perantauan. Simpan kartu ini; sekali pakai untuk membatalkan satu kartu Musibah yang baru kamu tarik sebelum efeknya berjalan.',[{type:'hold',card:'shield'}],'pdf'),
  card('main-dukun','takdir','Main Dukun','Bisikan orang pintar memberi petunjuk arah langkah. Simpan kartu ini; sekali pakai setelah dadu gerakmu terlihat untuk mengubah satu dadu gerak menjadi angka 1–6 sebelum mengonfirmasi langkah.',[{type:'hold',card:'dukun'}],'pdf'),
  card('arus-balik','takdir','Arus Balik','Rekayasa lalu lintas membuat seluruh jalur berubah arah. Semua pion bergerak berlawanan arah jarum jam selama hitungan satu putaran meja, termasuk giliran ini. Urutan pemain tetap; melewati Gajian saat mundur tidak memberi gaji.',[{type:'reverse',rounds:1}],'pdf'),
  card('baterai-sekarat','takdir','Baterai Sekarat','Ponselmu nyaris mati di tengah urusan penting. Nyatakan kondisi baterai ponselmu sekarang: di atas 50% aman tanpa efek; 50% atau kurang membayar Rp250.000 ke Negara untuk sewa pengisi daya darurat.',[{type:'choice',options:[{id:'aman',label:'Baterai di atas 50%',description:'Baterai masih cukup. Tidak ada pembayaran atau efek lain.',effects:[]},{id:'sekarat',label:'Baterai 50% atau kurang',description:'Bayar Rp250.000 ke Negara untuk isi daya darurat.',effects:[{type:'pay',amount:250_000,to:'state'}]}]}],'pdf',false,'Kondisi di atas 50% terdokumentasi aman; penalti rendah adalah adaptasi.'),
  card('pewaris','takdir','Pewaris','Warisan keluarga membuka langkah lebih panjang di papan. Simpan kartu ini; sekali pakai sebelum lemparan gerakmu untuk menambah dadu ketiga sehingga ketiga dadu menentukan jumlah langkah.',[{type:'hold',card:'heir'}],'pdf'),
  card('psn','takdir','Proyek Strategis Nasional','Patok proyek besar dipasang di dekat wilayahmu. Lempar satu dadu: hasil genap tukar posisi dengan satu pemain pilihan di papan lalu kamu menjalankan efek petak tujuan tanpa gaji; hasil ganjil seluruh tanah kosong bersertifikat milikmu disita Negara tanpa kompensasi.',[roll([[[2,4,6],'Relokasi jalur proyek: tukar posisi dengan pemain pilihan di papan. Hanya kamu yang menjalankan efek petak tujuan; perpindahan ini tidak memberi gaji.',[{type:'swap_player'}]],[[1,3,5],'Lahan terkena patok proyek: seluruh tanah kosong bersertifikat milikmu disita Negara tanpa kompensasi.',[{type:'seize',scope:'self',which:'empty'}]]])],'pdf',true,'Nama dan mekanik kartu berasal dari materi permainan; relokasi dan pengambilalihan hanya berlaku pada papan.'),
  card('sengketa','takdir','Sengketa','Bukti kepemilikan lama ditemukan dan gugatan batas lahan berbalik memenangkan pihakmu. Pilih satu sertifikat milik lawan yang masih bermain; sertifikat beserta tingkat bangunannya langsung berpindah menjadi milikmu tanpa pembayaran.',[{type:'steal'}],'pdf',true),
  card('gubernur-foya','takdir','Gubernur Foya-Foya','Anggaran proyek mercusuar daerah mendadak cair menjelang akhir masa jabatan. Lempar satu dadu: pada angka 4, pilih satu tanah kosong atau Rumah Subsidi milikmu untuk langsung ditingkatkan menjadi Rumah OKB tanpa biaya.',[roll([[[4],'Kecipratan proyek daerah: satu tanah kosong atau Rumah Subsidi milikmu langsung menjadi Rumah OKB gratis jika tersedia.',[{type:'free_build',level:2}]],none([1,2,3,5,6],'Anggaran lewat begitu saja. Tidak ada efek.')])],'pdf',true,'Mekanik renovasi mengikuti hasil dadu pada aturan permainan.'),
  card('bedah-rumah','takdir','Bedah Rumah','Hunian milikmu terpilih masuk program renovasi lingkungan warga. Pilih satu Rumah Subsidi milikmu untuk ditingkatkan menjadi Rumah OKB tanpa biaya. Jika belum punya Rumah Subsidi, tidak ada perubahan.',[{type:'free_build',level:2}],'pdf',true),
  card('tambang-ilegal','takdir','Tambang Ilegal','Alat berat tahu-tahu sudah beroperasi di dekat aset terbaikmu. Lempar satu dadu: pada angka 3, properti milikmu dengan harga tanah tertinggi disita Negara, bangunannya diratakan, dan petaknya berubah menjadi jalan tol permanen tanpa kompensasi.',[roll([[[3],'Lahan terdampak tambang: properti milikmu dengan harga tanah tertinggi disita Negara dan berubah menjadi tol permanen tanpa kompensasi.',[{type:'seize',scope:'self',which:'most_expensive',toll:true}]],none([1,2,4,5,6],'Laporan warga cepat ditindaklanjuti. Asetmu tetap aman.')])],'pdf',true,'Mekanik perubahan petak menjadi tol berasal dari materi permainan.'),
  card('tanah-kosong','takdir','Tanah Kosong','Penertiban lahan telantar diberlakukan serentak di seluruh wilayah papan. Semua tanah kosong bersertifikat yang belum memiliki bangunan milik seluruh pemain disita Negara tanpa kompensasi.',[{type:'seize',scope:'all',which:'empty'}],'pdf',true,'Mekanik pengambilalihan berasal dari materi permainan dan hanya berlaku pada papan.'),
  card('sbmptn','takdir','Ujian Masuk Universitas (SBMPTN)','Kabar kelulusan ujian masuk universitas disambut syukuran keluarga, disusul tagihan uang pangkal semester pertama. Lempar satu dadu: pada angka 5, turunkan satu bangunan milikmu satu tingkat tanpa menerima uang untuk menutup biaya kuliah.',[roll([[[5],'Tagihan uang pangkal jatuh tempo: turunkan satu bangunan milikmu satu tingkat tanpa kompensasi.',[{type:'remove_house'}]],none([1,2,3,4,6],'Dapat keringanan biaya pendidikan. Bangunanmu tetap utuh.')])],'pdf',true,'Penurunan bangunan adalah abstraksi aturan permainan.'),
];

const NEW_TAKDIR: Card[] = [
  ['fotokopi','Fotokopi Cadangan','Map plastik berisi salinan dokumen cadangan menyelamatkanmu dari antre fotokopi keliling. Terima penghematan ongkos Rp300.000 dari Negara.',[{type:'gain',amount:300_000}]],
  ['antrean','Nomor Antrean Sakti','Baru duduk sebentar di ruang tunggu, nomor antreanmu langsung dipanggil petugas loket. Waktu luang bisa dipakai bekerja; terima Rp250.000 dari Negara.',[{type:'gain',amount:250_000}]],
  ['loket','Loket Terbuka','Hari ini jaringan layanan sedang lancar dan semua berkas langsung disetujui sekali datang. Terima penghematan waktu dan ongkos Rp400.000 dari Negara.',[{type:'gain',amount:400_000}]],
  ['kwitansi','Kwitansi Bicara','Bukti pembayaran lama yang kamu simpan rapi membuat kelebihan tagihan dikembalikan penuh. Terima Rp500.000 dari Negara.',[{type:'gain',amount:500_000}]],
  ['thr','THR Mendarat','Notifikasi saldo masuk yang ditunggu-tunggu akhirnya berbunyi nyaring di ponselmu. Terima tunjangan hari raya Rp1.000.000 dari Negara.',[{type:'gain',amount:1_000_000}]],
  ['pesanan','Pesanan Beruntun','Dua pelanggan datang bersamaan menawar waktumu. Pilih ambil pesanan biasa dengan bayaran pasti, atau keluarkan modal tambahan untuk mengejar pesanan besar yang berisiko batal.',[
    {type:'choice',options:[
      {id:'pasti',label:'Ambil pesanan biasa',description:'Terima Rp400.000 dari Negara tanpa lempar dadu.',effects:[{type:'gain',amount:400_000}]},
      {id:'risiko',label:'Kejar pesanan besar',description:'Lempar dadu: 1–3 bayar modal Rp200.000 ke Negara; 4–6 terima Rp1.000.000 dari Negara.',effects:[roll([
        [[1,2,3],'Pesanan mendadak batal setelah bahan dibeli. Bayar Rp200.000 ke Negara.',[{type:'pay',amount:200_000}]],
        [[4,5,6],'Pesanan besar selesai dibayar. Terima Rp1.000.000 dari Negara.',[{type:'gain',amount:1_000_000}]],
      ])]},
    ]},
  ]],
  ['qris','Warung Punya QRIS','Stiker kode QR di etalase membuat pelanggan yang tak membawa uang tunai tetap jadi berbelanja. Terima tambahan hasil dagang Rp500.000 dari Negara.',[{type:'gain',amount:500_000}]],
  ['viral','Lapak Viral','Video ulasan daganganmu ramai dibagikan hingga antrean mengular sampai ke pemain lain. Setiap lawan yang masih bermain membayarmu Rp100.000.',[{type:'gain',amount:100_000,from:'each'}]],
  ['payung','Patungan Payung','Hujan deras turun saat rombongan harus berpindah tempat. Bayar Rp100.000 kepada setiap lawan yang masih bermain untuk patungan di jalan, lalu terima uang pengganti Rp500.000 dari Negara.',[{type:'pay',amount:100_000,to:'each'},{type:'gain',amount:500_000}]],
  ['kerja-bakti','Kerja Bakti','Selokan warga bersih dan lingkungan bebas genangan. Terima kas warga Rp300.000 dari Negara dan simpan kartu ini; sekali pakai untuk membatalkan satu Musibah yang baru kamu tarik sebelum efeknya berjalan.',[{type:'gain',amount:300_000},{type:'hold',card:'shield'}]],
  ['dompet','Dompet Aman','Kamu rajin memeriksa mutasi dan tidak pernah membagikan kode rahasia. Simpan kartu ini; sekali pakai untuk membatalkan satu Musibah yang baru kamu tarik sebelum efeknya berjalan.',[{type:'hold',card:'shield'}]],
  ['loker-valid','Info Loker Valid','Lowongan kerja yang kamu lamar terbukti resmi dan bayaran proyek pertamamu langsung cair. Terima pendapatan Rp600.000 dari Negara.',[{type:'gain',amount:600_000}]],
  ['rekomendasi','Teman Rekomendasi','Rekomendasi teman lama membuat portofoliomu langsung dibaca perekrut hingga kontrak kerja diteken. Terima pendapatan awal Rp500.000 dari Negara.',[{type:'gain',amount:500_000}]],
  ['stasiun','Bareng ke Stasiun','Berangkat bersama tetangga searah membuat biaya transportasi harian jauh lebih hemat. Terima Rp300.000 dari Negara.',[{type:'gain',amount:300_000}]],
  ['kos-dekat','Kos Dekat Kantor','Pindah ke kamar kos yang bisa ditempuh jalan kaki ke kantor memangkas habis ongkos komuter bulananmu. Terima Rp500.000 dari Negara.',[{type:'gain',amount:500_000}]],
  ['hujan-reda','Hujan Reda','Cuaca kembali cerah sebelum air naik ke halaman dan tetangga sekitar siap saling membantu. Simpan kartu ini; sekali pakai untuk membatalkan satu Musibah yang baru kamu tarik sebelum efeknya berjalan.',[{type:'hold',card:'shield'}]],
  ['ongkir','Promo Ongkir','Potongan ongkos kirim membuat belanja bahan baku usahamu menyisakan uang lebih. Terima Rp200.000 dari Negara.',[{type:'gain',amount:200_000}]],
  ['pasar-kaget','Pasar Kaget','Keramaian akhir pekan lewat tepat di depan lapakmu. Pilih menjual stok yang tersedia sekarang atau menambah stok dadakan dengan risiko barang tersisa.',[
    {type:'choice',options:[
      {id:'aman',label:'Jual stok yang ada',description:'Terima Rp300.000 dari Negara tanpa lempar dadu.',effects:[{type:'gain',amount:300_000}]},
      {id:'risiko',label:'Tambah stok dadakan',description:'Lempar dadu: 1–2 bayar modal Rp300.000 ke Negara; 3–6 terima Rp800.000 dari Negara.',effects:[roll([
        [[1,2],'Cuaca berubah dan stok tambahan tidak habis terjual. Bayar Rp300.000 ke Negara.',[{type:'pay',amount:300_000}]],
        [[3,4,5,6],'Stok tambahan ludes diborong pengunjung. Terima Rp800.000 dari Negara.',[{type:'gain',amount:800_000}]],
      ])]},
    ]},
  ]],
  ['warga-sigap','Grup Warga Sigap','Di sela kiriman gambar selamat pagi, grup pesan RT membagikan peringatan dini yang menyelamatkan harimu. Simpan kartu ini; sekali pakai untuk membatalkan satu Musibah yang baru kamu tarik sebelum efeknya berjalan.',[{type:'hold',card:'shield'}]],
  ['nasi-bungkus','Nasi Bungkus Rapat','Berkat konsumsi dari rapat warga membuat uang makan harianmu tetap utuh di dompet. Terima Rp150.000 dari Negara.',[{type:'gain',amount:150_000}]],
  ['tumpangan','Tumpangan Pulang','Dapat tumpangan searah saat jam pulang kerja menghemat ongkos perjalanan: terima Rp200.000 dari Negara sekarang. Simpan kartu ini; sekali pakai sebelum lemparan gerakmu untuk menambah dadu ketiga sehingga ketiga dadu menambah langkah.',[{type:'gain',amount:200_000},{type:'hold',card:'heir'}]],
  ['kembalian','Kembalian Pas','Pelanggan hari ini kompak membayar dengan uang pas sehingga transaksi di lapakmu mengalir cepat. Terima Rp100.000 dari setiap lawan yang masih bermain.',[{type:'gain',amount:100_000,from:'each'}]],
  ['lembur','Insentif Lembur','Pekerjaan tambahan mengejar tenggat selesai tepat waktu dan uang lemburnya langsung cair. Terima Rp750.000 dari Negara.',[{type:'gain',amount:750_000}]],
  ['pompa','Patungan Pompa','Begitu kartu ini ditarik, simpan sebagai pembatal sekali pakai untuk satu Musibah yang baru kamu tarik sebelum efeknya berjalan. Untuk iuran pompa air warga, bayar Rp200.000 ke Negara terlebih dahulu, lalu terima dana dukungan Rp500.000 dari Negara setelah pembayaran selesai.',[{type:'pay',amount:200_000},{type:'hold',card:'shield'},{type:'gain',amount:500_000}]],
  ['naik-kelas','Usaha Naik Kelas','Pelanggan tetap mulai memesan dalam jumlah grosir hingga omzet usahamu melonjak naik. Terima Rp800.000 dari Negara.',[{type:'gain',amount:800_000}]],
  ['jalur-sepi','Jalur Sepi','Menemukan rute jalan tikus yang lengang tanpa hambatan lampu merah. Simpan kartu ini; sekali pakai sebelum lemparan gerakmu untuk menambah dadu ketiga sehingga ketiga dadu menambah langkah.',[{type:'hold',card:'heir'}]],
  ['poin-mypertamina','Tebus Poin MyPertamina','Poin transaksi pengisian BBM di SPBU Pertamina terkumpul banyak dan berhasil ditukar menjadi vocer perjalanan. Terima Rp350.000 dari Negara.',[{type:'gain',amount:350_000}]],
  ['spbu-rest-area','Istirahat di SPBU Pertamina','Mampir sejenak ke musala, toilet bersih, dan minimarket SPBU Pertamina membuat perjalanan jauh kembali segar tanpa salah rute. Terima Rp250.000 dari Negara.',[{type:'gain',amount:250_000}]],
  ['tangki-penuh-pertamax','Tangki Penuh dari SPBU','Kamu sudah mengisi penuh BBM di SPBU Pertamina sebelum jam berangkat kerja. Terima Rp200.000 dari Negara sekarang dan simpan kartu ini; sekali pakai sebelum lemparan gerakmu untuk menambah dadu ketiga sehingga ketiga dadu menambah langkah.',[{type:'gain',amount:200_000},{type:'hold',card:'heir'}]],
  ['spbu-angkut-bensin','Indikator Bensin Menyala','Lampu indikator bensin menyala kuning di tengah perjalanan. Pilih berjalan dari petak yang kamu singgahi ke Pertamina tanpa menerima gaji dan membayar pengisian bensin di sana, atau beli bensin eceran seharga Rp250.000 ke Negara.',[
    {type:'choice',options:[
      {id:'ke-pertamina',label:'Berjalan ke Pertamina',description:'Berjalan dari petak ini ke Pertamina tanpa menerima gaji, lalu bayar bensin Rp16.000 per liter sesuai jumlah dadu.',effects:[{type:'move',target:'pertamina',resolve:true}]},
      {id:'eceran',label:'Beli bensin eceran Rp250.000',description:'Tetap di petak ini dan bayar Rp250.000 ke Negara.',effects:[{type:'pay',amount:250_000}]},
    ]},
  ]],
  ['razzia-jeriken','Penertiban Kuota BBM Subsidi','Kuota pengisian BBM subsidi harian di SPBU Pertamina sudah mencapai batas untuk kendaraan operasionalmu. Bayar selisih biaya bahan bakar Rp300.000 ke Negara.',[{type:'pay',amount:300_000}]],
].map(([id,title,text,effects]) => card(`baru-${id}`,'takdir',title as string,text as string,effects as Effect[],'original',false,'Konsep riset Oktober 2026; nominal dan efek merupakan adaptasi.'));

const KNOWN_MUSIBAH: Card[] = [
  card('rupiah-melemah','musibah','Rupiah Melemah','Tagihan yang mengikuti nilai tukar mendadak membengkak. Lempar satu dadu: hasil 1–4 pindah ke Pajak tanpa memicu pajak biasa atau menerima gaji lalu bayar sesuai hasil dadu; hasil 5–6 tetap di tempat dan bayar Rp100.000 ke Negara.',[roll([
    [[1,2],'Pindah ke Pajak tanpa efek petak atau gaji. Bayar Rp2.500.000 ke Negara.',[{type:'move',target:'pajak'},{type:'pay',amount:2_500_000}]],
    [[3,4],'Pindah ke Pajak tanpa efek petak atau gaji. Bayar Rp1.000.000 ke Negara.',[{type:'move',target:'pajak'},{type:'pay',amount:1_000_000}]],
    [[5,6],'Tetap di tempat. Bayar Rp100.000 ke Negara.',[{type:'pay',amount:100_000}]],
  ])],'pdf'),
  card('digoreng-netizen','musibah','Digoreng Netizen','Potongan videomu mendadak ramai dikomentari warganet se-Indonesia. Lempar satu dadu: pada angka 5, menepi ke Planet Bekasi dan lewati satu giliran berikutnya, lalu kembali ke posisi semula tanpa memicu efek petak.',[roll([[[5],'Mengungsi ke Planet Bekasi: lewati satu giliran berikutnya, lalu kembali ke posisi semula tanpa efek petak.',[{type:'bekasi'}]],none([1,2,3,4,6],'Isu baru muncul dan warganet pindah topik. Tidak ada efek.')])],'pdf'),
  card('pemilu','musibah','Pemilu','Musim kampanye tiba, baliho bertebaran di setiap persimpangan dan kas ikut terkuras untuk bagi-bagi konsumsi warga. Lempar satu dadu: angka 4 membuatmu membayar Rp150.000 kepada setiap lawan yang masih bermain; angka lain tidak ada efek.',[roll([[[4],'Bagi-bagi konsumsi kampanye: bayar Rp150.000 kepada setiap lawan yang masih bermain.',[{type:'pay',amount:150_000,to:'each'}]],none([1,2,3,5,6],'Hanya ikut menonton debat dari rumah. Tidak ada pengeluaran.')])],'pdf'),
  card('kena-hoaks','musibah','Kena Hoaks','Tawaran menggiurkan dari pesan berantai grup membuatmu terburu-buru transfer sebelum cek kebenarannya. Lempar satu dadu: angka 1 membuatmu membayar kerugian Rp2.500.000 ke Negara; angka lain tidak ada efek.',[roll([[[1],'Uang telanjur terkirim karena pesan hoaks. Bayar Rp2.500.000 ke Negara.',[{type:'pay',amount:2_500_000}]],none([2,3,4,5,6],'Teman grup keburu mengingatkan bahwa pesan itu palsu. Tidak ada efek.')])],'pdf',false,'Nilai maksimum Rp2.500.000 dan cabang angka 1 terdokumentasi.'),
  card('awas-boomers','musibah','Awas Ada Boomers','Debat panjang soal aturan lingkungan dan perizinan membuat pembangunan di seluruh kota dibekukan sementara. Lempar satu dadu: pada hasil ganjil, pembelian tanah dan pembangunan oleh semua pemain ditutup selama hitungan satu putaran meja, termasuk giliran ini.',[roll([[[1,3,5],'Semua izin ditahan sementara: pembelian tanah dan pembangunan seluruh meja ditutup selama hitungan satu putaran meja.',[{type:'build_ban',rounds:1}]],none([2,4,6],'Perdebatan reda sebelum aturan diketok. Tidak ada efek.')])],'pdf',true,'Mekanik penutupan beli dan bangun satu putaran berasal dari materi permainan.'),
  card('groundbreaking','musibah','Pejabat Groundbreaking','Tenda seremoni peletakan batu pertama berdiri megah dan lahan kosong di sekitarnya ikut ditertibkan. Lempar satu dadu: pada angka 1, semua tanah kosong bersertifikat milik seluruh pemain disita Negara tanpa kompensasi.',[roll([[[1],'Penertiban lahan serentak: semua tanah kosong bersertifikat milik pemain disita Negara tanpa kompensasi.',[{type:'seize',scope:'all',which:'empty'}]],none([2,3,4,5,6],'Acara hanya potong tumpeng dan foto bersama. Tanahmu tetap aman.')])],'pdf',true,'Mekanik pengambilalihan berasal dari materi permainan dan hanya berlaku pada papan.'),
  card('macet-total','musibah','Macet Total','Kemacetan panjang mengunci jalan arteri. Lempar satu dadu: pada angka 5, pindah ke gerbang tol berikutnya searah jarum jam, bayar Rp500.000 ke Negara, lalu pindah satu gerbang lagi tanpa memicu gerbang tujuan atau menerima gaji.',[roll([[[5],'Keluar dari kemacetan lewat tol berikutnya searah jarum jam. Bayar Rp500.000 ke Negara, lalu pindah satu gerbang lagi tanpa efek tujuan atau gaji.',[{type:'move',target:'nearest_toll',resolve:true}]],none([1,2,3,4,6],'Berhasil melipir sebelum jalan terkunci. Tidak ada efek.')])],'pdf',true),
  card('salah-masuk-tol','musibah','Salah Masuk Tol','Salah ambil lajur di simpang susun membuat kendaraanmu masuk jalur tol golongan truk besar. Lempar satu dadu: pada angka 3, bayar tambahan Rp1.000.000 ke Negara, lalu pindah ke gerbang tol berikutnya searah jarum jam, bayar tarif tol Rp500.000, dan pindah satu gerbang lagi tanpa efek tujuan atau gaji.',[roll([[[3],'Terdeteksi sebagai truk tronton. Bayar tambahan Rp1.000.000 ke Negara, lanjut ke tol berikutnya searah jarum jam, bayar tarif Rp500.000, lalu pindah satu gerbang lagi tanpa efek tujuan atau gaji.',[{type:'pay',amount:1_000_000},{type:'move',target:'nearest_toll',resolve:true}]],none([1,2,4,5,6],'Sempat keluar di bahu simpang sebelum palang tol. Tidak ada efek.')])],'pdf',true),
];

const NEW_MUSIBAH: Card[] = [
  ['berkas','Berkas Kurang Satu','Satu lampiran fotokopi tertinggal di meja rumah hingga kamu harus mencetak ulang dan bolak-balik mengantar dokumen. Bayar ongkos Rp300.000 ke Negara.',[{type:'pay',amount:300_000}]],
  ['sistem','Sistem Sedang Gangguan','Layar antrean menampilkan pemberitahuan gangguan jaringan tepat saat nomor giliranmu dipanggil. Lewati satu giliran berikutnya sambil menunggu sistem pulih.',[{type:'skip',turns:1}]],
  ['biaya','Biaya Tak Jelas','Muncul tagihan pengurusan tambahan yang tak ada di papan informasi awal. Pilih bayar Rp500.000 ke Negara sekarang agar urusan langsung beres, atau lewati satu giliran berikutnya untuk mengurus ulang dari loket reguler.',[{type:'choice',options:[{id:'bayar',label:'Bayar Rp500.000 sekarang',description:'Bayar Rp500.000 ke Negara agar urusan selesai giliran ini.',effects:[{type:'pay',amount:500_000}]},{id:'tunda',label:'Antre jalur reguler',description:'Lewati satu giliran berikutnya tanpa pembayaran dari kartu ini.',effects:[{type:'skip',turns:1}]}]}]],
  ['kurir','Tautan Kurir Palsu','Pesan nomor resi kiriman berformat aplikasi tak sengaja diklik hingga mengacak keamanan perangkatmu. Bayar biaya pemulihan dan pengamanan akun Rp750.000 ke Negara.',[{type:'pay',amount:750_000}]],
  ['otp','OTP Diminta','Pesan mendesak masuk meminta kode rahasia enam digit dengan dalih pembaruan layanan. Pilih bayar Rp200.000 ke Negara untuk langsung mengganti kartu dan mengamankan akun sekarang, atau lempar dadu untuk memeriksa apakah saldomu sempat terpotong.',[
    {type:'choice',options:[
      {id:'bayar',label:'Amankan akun Rp200.000',description:'Bayar Rp200.000 ke Negara untuk blokir dan ganti kartu sekarang.',effects:[{type:'pay',amount:200_000}]},
      {id:'roll',label:'Periksa nasib saldo (dadu)',description:'Hasil 1–3: saldo terpotong Rp1.000.000 ke Negara; hasil 4–6: akses berhasil dicegah tanpa biaya.',effects:[roll([
        [[1,2,3],'Transaksi mencurigakan sempat lolos sebelum akun diblokir. Bayar Rp1.000.000 ke Negara.',[{type:'pay',amount:1_000_000}]],
        none([4,5,6], 'Peringatan keamanan berhasil menahan transaksi. Tidak ada pembayaran.'),
      ])]},
    ]},
  ]],
  ['pinjol','Pinjol Nyasar','Nomor teleponmu dicantumkan orang tak dikenal sebagai kontak darurat aplikasi ilegal hingga panggilan penagihan datang bertubi-tubi. Bayar biaya pemulihan perangkat dan pengamanan nomor Rp1.000.000 ke Negara.',[{type:'pay',amount:1_000_000}]],
  ['loker','Loker Berbayar','Panggilan kerja yang tampak menjanjikan ternyata memungut biaya administrasi dan pelatihan di muka sebelum kantornya menghilang. Bayar kerugian Rp500.000 ke Negara.',[{type:'pay',amount:500_000}]],
  ['order','Order Sepi','Cuaca buruk membuat pembeli enggan mampir sementara tagihan listrik dan operasional lapak tetap berjalan. Bayar ongkos operasional Rp250.000 ke Negara.',[{type:'pay',amount:250_000}]],
  ['bengkel','Motor Masuk Bengkel','Rantai dan pengapian motor memilih hari paling sibuk untuk mogok di jalan. Pilih bayar servis Rp600.000 ke Negara sekarang, atau lewati satu giliran berikutnya sambil menunggu perbaikan selesai.',[{type:'choice',options:[{id:'bayar',label:'Bayar servis Rp600.000',description:'Bayar Rp600.000 ke Negara untuk perbaikan sekarang.',effects:[{type:'pay',amount:600_000}]},{id:'tunda',label:'Tunggu perbaikan',description:'Lewati satu giliran berikutnya tanpa biaya kartu ini.',effects:[{type:'skip',turns:1}]}]}]],
  ['terendam','Lapak Terendam','Genangan air semalaman masuk ke tempat usaha dan merusak stok barang di rak bawah. Bayar biaya penggantian barang serta pembersihan lumpur Rp1.000.000 ke Negara.',[{type:'pay',amount:1_000_000}]],
  ['bocor','Atap Bocor','Tetesan air hujan di ruang penyimpanan tak lagi cukup ditadah dengan ember plastik. Bayar biaya terpal dan perbaikan genteng Rp400.000 ke Negara.',[{type:'pay',amount:400_000}]],
  ['macet-harian','Komuter Tiga Jam','Hujan deras disusul gangguan sinyal membuat perjalanan yang biasanya singkat berubah menjadi tiga jam di jalan. Lewati satu giliran berikutnya.',[{type:'skip',turns:1}]],
  ['kos-naik','Kos Naik Harga','Kamar dan pemandangannya masih sama, tetapi pemilik kos menaikkan tarif sewa perpanjangan bulan ini. Bayar selisih biaya kos Rp750.000 ke Negara.',[{type:'pay',amount:750_000}]],
  ['darurat','Patungan Darurat','Ada keperluan mendesak di lingkungan yang harus segera ditangani bersama warga meja ini. Bayar patungan Rp150.000 kepada setiap lawan yang masih bermain.',[{type:'pay',amount:150_000,to:'each'}]],
  ['salah-scan','Salah Scan','Nama tujuan dan nominal pembayaran QRIS baru kamu perhatikan setelah tombol konfirmasi ditekan. Pilih bayar Rp300.000 ke Negara untuk langsung menutup selisih transaksi, atau lempar dadu untuk mengurus pengembalian dana.',[
    {type:'choice',options:[
      {id:'bayar',label:'Tutup selisih Rp300.000',description:'Bayar Rp300.000 ke Negara sekarang.',effects:[{type:'pay',amount:300_000}]},
      {id:'roll',label:'Ajukan pengembalian (dadu)',description:'Hasil 1–2: bayar kerugian Rp1.200.000 ke Negara; hasil 3–6: dana kembali utuh tanpa biaya.',effects:[roll([
        [[1,2],'Pengajuan koreksi gagal diproses karena dana sudah ditarik. Bayar Rp1.200.000 ke Negara.',[{type:'pay',amount:1_200_000}]],
        none([3,4,5,6], 'Pemilik kode QR mengembalikan kelebihan transfer. Tidak ada pembayaran.'),
      ])]},
    ]},
  ]],
  ['kehabisan-bensin','Kehabisan Bensin','Jarum bensin mentok di huruf E di tengah jalan. Berjalan dari petak yang kamu singgahi sekarang menuju Pertamina tanpa menerima gaji, lalu bayar pengisian bensin Rp16.000 per liter sesuai jumlah dadu saat berjalan ke petak ini.',[{type:'move',target:'pertamina',resolve:true}]],
  ['qr-mypertamina','Barcode MyPertamina Buram','Saat giliran mengisi BBM subsidi di SPBU Pertamina, kode QR kendaraanmu gagal dipindai di depan antrean panjang. Pilih pindah ke jalur nonsubsidi dan bayar Rp350.000 ke Negara sekarang, atau menepi menunggu verifikasi satu giliran berikutnya.',[{type:'choice',options:[{id:'bayar',label:'Isi jalur nonsubsidi Rp350.000',description:'Bayar Rp350.000 ke Negara sekarang.',effects:[{type:'pay',amount:350_000}]},{id:'tunda',label:'Tunggu verifikasi QR',description:'Lewati satu giliran berikutnya tanpa biaya kartu ini.',effects:[{type:'skip',turns:1}]}]}]],
  ['isu-oplosan','Panik Isu BBM Oplosan','Kabar ramai soal kualitas bahan bakar membuatmu mengecek tangki dan filter bensin di bengkel. Lempar satu dadu: 1–2 ganti komponen injektor bayar Rp800.000 ke Negara; 3–4 kuras tangki bayar Rp400.000 ke Negara; 5–6 mesin aman tanpa pembayaran.',[roll([
    [[1,2],'Injektor ikut dibersihkan dan diganti. Bayar Rp800.000 ke Negara.',[{type:'pay',amount:800_000}]],
    [[3,4],'Tangki dikuras di bengkel. Bayar Rp400.000 ke Negara.',[{type:'pay',amount:400_000}]],
    none([5,6], 'Filter dan tangki bersih. Tidak ada pembayaran.'),
  ])]],
  ['antrean-solar','Antrean Mengular di SPBU','Kendaraan mengular sampai ke bahu jalan menunggu mobil tangki Pertamina selesai bongkar muat di SPBU. Lewati satu giliran berikutnya karena tertahan di antrean.',[{type:'skip',turns:1}]],
  ['pertalite-habis','Stok Pertalite Kosong','Papan "Pertalite Habis, Dalam Pengiriman" terpasang di nosel SPBU Pertamina saat tangkimu kering, sehingga kamu terpaksa mengisi BBM RON tinggi penuh. Bayar selisih biaya Rp300.000 ke Negara.',[{type:'pay',amount:300_000}]],
].map(([id,title,text,effects]) => card(`baru-${id}`,'musibah',title as string,text as string,effects as Effect[],'original',false,'Konsep riset Oktober 2026; nominal dan efek merupakan adaptasi.'));

/** Tone describes the drawing player's opportunity or setback, not approval of a character's conduct. */
const ADVERSE_TAKDIR = new Set(['reshuffle-kabinet', 'arus-balik', 'baterai-sekarat', 'psn', 'tambang-ilegal', 'tanah-kosong', 'sbmptn', 'baru-spbu-angkut-bensin', 'baru-razzia-jeriken']);
export const CARDS: Card[] = [
  ...[...KNOWN_TAKDIR, ...NEW_TAKDIR, ...KNOWN_MUSIBAH, ...NEW_MUSIBAH].map((entry): Card => ({
    ...entry,
    sentiment: entry.deck === 'musibah' || ADVERSE_TAKDIR.has(entry.id) ? 'negative' : 'positive',
    ...(entry.source === 'original' ? { sourceNote: 'Kartu original edisi web; cerita, nominal, dan efek merupakan adaptasi fiksi.' } : {}),
  })),
  ...NEWS_CARDS,
];
export const CARD_BY_ID: Record<string, Card> = Object.fromEntries(CARDS.map((entry) => [entry.id, entry]));
export const TILE_BY_ID: Record<string, Tile> = Object.fromEntries(TILES.map((entry) => [entry.id, entry]));

