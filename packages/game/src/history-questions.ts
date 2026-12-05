// Server-side fact bank. Do not import from browser components or export through content.
export interface HistoryQuestion {
  id: string; prompt: string; options: readonly [string, string, string, string]; answerIndex: number; sourceId: string;
}

export const HISTORY_SOURCES: Record<string, { title: string; url: string }> = {
  "S01": {
    "title": "Kerajaan Sriwijaya: Didukung Armada Yang Kuat",
    "url": "https://kebudayaan.kemdikbud.go.id/bpkw5/kerajaan-sriwijaya-didukung-armada-yang-kuat/"
  },
  "S02": {
    "title": "Mataram Kuna: Agraris atau Maritim",
    "url": "https://kebudayaan.kemdikbud.go.id/dpk/mataram-kuna-agraris-atau-maritim/"
  },
  "S03": {
    "title": "Merefleksi Kejayaan Majapahit, Menggali Potensi Indonesia",
    "url": "https://www.museumnasional.or.id/2276/"
  },
  "S04": {
    "title": "Maluku Pusat Rempah-rempah dan Pengaruhnya dalam Era Niaga",
    "url": "https://kebudayaan.kemdikbud.go.id/bpkw20/maluku-pusat-rempah-rempah-dan-pengaruhnya-dalam-era-niaga-sebelum-abad-ke-19/"
  },
  "S05": {
    "title": "Modul IPS Kelas IX",
    "url": "https://emodul.kemdikbud.go.id/B-IPS-9/B-IPS-9.pdf"
  },
  "S06": {
    "title": "Perpusnas: Indonesia Bergerak: 1900–1942",
    "url": "https://www.perpusnas.go.id/berita/puluhan-koleksi-langka-perpusnas-hadir-di-indonesia-bergerak%3A-1900-1942"
  },
  "S07": {
    "title": "Pedoman Hari Kebangkitan Nasional 2025",
    "url": "https://internal-portal.kemdikbud.go.id/download/file/1174"
  },
  "S09": {
    "title": "Perpusnas Kepustakaan Presiden: Mohammad Hatta",
    "url": "https://dev-kepustakaanpresiden.perpusnas.go.id/presiden/soekarno/wakil-presiden"
  },
  "S11": {
    "title": "ANRI: Pameran Arsip Virtual HUT 75",
    "url": "https://anri.go.id/page/pameran-arsip-virtual-hut-75"
  },
  "S12": {
    "title": "ANRI: Arsip Kemerdekaan dan Kebebasan Memperoleh Informasi",
    "url": "https://www.anri.go.id/download/arsip-kemerdekaan-dan-kebebasan-memperoleh-informasi-edisi-61mei-agustus-2013-1571894104"
  },
  "S13": {
    "title": "Direktorat Pelindungan Kebudayaan: Mengenal Bendera Sang Saka Merah Putih",
    "url": "https://kebudayaan.kemdikbud.go.id/dpk/mengenal-bendera-sang-saka-merah-putih-lebih-dekat/"
  },
  "S14": {
    "title": "ANRI: Arsip Konferensi Asia Afrika",
    "url": "https://mow.anri.go.id/warisan-dokumenter/dunia/detail/arsip-konferensi-asia-afrika"
  },
  "S15": {
    "title": "ANRI: Kajian Kebijakan Akuisisi Arsip Pemilu dan Pemilukada",
    "url": "https://www.anri.go.id/download/kajian-kebijakan-akuisisi-arsip-pemilu-dan-pemilukada-oleh-lembaga-kearsipan-1675132679"
  }
};

/** Fifty reviewed short questions; shuffled independently for each challenge. */
export const HISTORY_QUESTIONS: readonly HistoryQuestion[] = [
  {
    "id": "hist_001",
    "prompt": "Kerajaan Sriwijaya dikenal kuat di bidang apa?",
    "options": [
      "Maritim",
      "Pertambangan",
      "Peternakan",
      "Industri tekstil"
    ],
    "answerIndex": 0,
    "sourceId": "S01"
  },
  {
    "id": "hist_002",
    "prompt": "Sriwijaya berkembang di pulau apa?",
    "options": [
      "Jawa",
      "Sumatra",
      "Sulawesi",
      "Bali"
    ],
    "answerIndex": 1,
    "sourceId": "S01"
  },
  {
    "id": "hist_004",
    "prompt": "Pusat Sriwijaya dikaitkan dengan kota modern?",
    "options": [
      "Medan",
      "Palembang",
      "Banda Aceh",
      "Padang"
    ],
    "answerIndex": 1,
    "sourceId": "S01"
  },
  {
    "id": "hist_005",
    "prompt": "Prasasti penting Sriwijaya bernama?",
    "options": [
      "Ciaruteun",
      "Kedukan Bukit",
      "Yupa",
      "Tugu"
    ],
    "answerIndex": 1,
    "sourceId": "S01"
  },
  {
    "id": "hist_008",
    "prompt": "Relief perahu besar dapat dilihat di Candi?",
    "options": [
      "Prambanan",
      "Borobudur",
      "Sewu",
      "Mendut"
    ],
    "answerIndex": 1,
    "sourceId": "S02"
  },
  {
    "id": "hist_009",
    "prompt": "Majapahit diperintah oleh raja bernama?",
    "options": [
      "Hayam Wuruk",
      "Sultan Agung",
      "Airlangga",
      "Purnawarman"
    ],
    "answerIndex": 0,
    "sourceId": "S03"
  },
  {
    "id": "hist_010",
    "prompt": "Teks Proklamasi disusun di kediaman siapa?",
    "options": [
      "Laksamana Maeda",
      "Jenderal Sudirman",
      "Sutan Sjahrir",
      "Ahmad Yani"
    ],
    "answerIndex": 0,
    "sourceId": "S11"
  },
  {
    "id": "hist_011",
    "prompt": "Kawasan penghasil rempah terkenal di Indonesia timur adalah?",
    "options": [
      "Maluku",
      "Madura",
      "Melayu",
      "Minahasa"
    ],
    "answerIndex": 0,
    "sourceId": "S04"
  },
  {
    "id": "hist_012",
    "prompt": "Tujuan awal kedatangan Eropa ke Nusantara adalah?",
    "options": [
      "Mencari rempah",
      "Membuka universitas",
      "Membuat rel kereta",
      "Berwisata"
    ],
    "answerIndex": 0,
    "sourceId": "S04"
  },
  {
    "id": "hist_013",
    "prompt": "Kongsi dagang Belanda di Nusantara disebut?",
    "options": [
      "EIC",
      "VOC",
      "KNIL",
      "BPUPKI"
    ],
    "answerIndex": 1,
    "sourceId": "S04"
  },
  {
    "id": "hist_014",
    "prompt": "Pusat dagang VOC kemudian berada di?",
    "options": [
      "Ambon",
      "Batavia",
      "Banten",
      "Makassar"
    ],
    "answerIndex": 1,
    "sourceId": "S04"
  },
  {
    "id": "hist_015",
    "prompt": "Nama Jayakarta setelah dikuasai VOC ialah?",
    "options": [
      "Batavia",
      "Bandung",
      "Bogor",
      "Surabaya"
    ],
    "answerIndex": 0,
    "sourceId": "S04"
  },
  {
    "id": "hist_016",
    "prompt": "VOC runtuh pada tahun?",
    "options": [
      "1799",
      "1602",
      "1811",
      "1908"
    ],
    "answerIndex": 0,
    "sourceId": "S04"
  },
  {
    "id": "hist_017",
    "prompt": "Tokoh utama Perang Padri adalah?",
    "options": [
      "Tuanku Imam Bonjol",
      "Pattimura",
      "Diponegoro",
      "Sultan Nuku"
    ],
    "answerIndex": 0,
    "sourceId": "S05"
  },
  {
    "id": "hist_018",
    "prompt": "Perang Padri berlangsung di wilayah?",
    "options": [
      "Sumatra Barat",
      "Jawa Tengah",
      "Maluku",
      "Sulawesi Selatan"
    ],
    "answerIndex": 0,
    "sourceId": "S05"
  },
  {
    "id": "hist_019",
    "prompt": "Tokoh perlawanan Maluku bernama asli Thomas Matulessy adalah?",
    "options": [
      "Pattimura",
      "Sisingamangaraja",
      "Sultan Hasanuddin",
      "Teuku Umar"
    ],
    "answerIndex": 0,
    "sourceId": "S05"
  },
  {
    "id": "hist_020",
    "prompt": "Perang Diponegoro berlangsung terutama di pulau?",
    "options": [
      "Jawa",
      "Sumatra",
      "Kalimantan",
      "Papua"
    ],
    "answerIndex": 0,
    "sourceId": "S05"
  },
  {
    "id": "hist_021",
    "prompt": "Organisasi modern yang berdiri pada 1908 adalah?",
    "options": [
      "Budi Utomo",
      "PNI",
      "Gerindo",
      "Putera"
    ],
    "answerIndex": 0,
    "sourceId": "S06"
  },
  {
    "id": "hist_022",
    "prompt": "Peristiwa Rengasdengklok melibatkan Soekarno dan?",
    "options": [
      "Mohammad Hatta",
      "Sudirman",
      "Tan Malaka",
      "Ki Hajar Dewantara"
    ],
    "answerIndex": 0,
    "sourceId": "S11"
  },
  {
    "id": "hist_023",
    "prompt": "Tokoh perempuan yang terkenal melalui kumpulan suratnya ialah?",
    "options": [
      "R.A. Kartini",
      "Cut Nyak Dien",
      "Martha Christina Tiahahu",
      "Dewi Sartika"
    ],
    "answerIndex": 0,
    "sourceId": "S06"
  },
  {
    "id": "hist_025",
    "prompt": "Pidato pembelaan Soekarno tahun 1930 dikenal sebagai?",
    "options": [
      "Indonesia Menggugat",
      "Indonesia Raya",
      "Nawaksara",
      "Trisakti"
    ],
    "answerIndex": 0,
    "sourceId": "S06"
  },
  {
    "id": "hist_026",
    "prompt": "Pembacaan Proklamasi 1945 berlangsung di Jalan?",
    "options": [
      "Pegangsaan Timur",
      "Malioboro",
      "Asia Afrika",
      "Diponegoro"
    ],
    "answerIndex": 0,
    "sourceId": "S11"
  },
  {
    "id": "hist_027",
    "prompt": "Budi Utomo didirikan oleh pelajar sekolah?",
    "options": [
      "STOVIA",
      "HBS",
      "AMS",
      "MULO"
    ],
    "answerIndex": 0,
    "sourceId": "S07"
  },
  {
    "id": "hist_028",
    "prompt": "Sumpah Pemuda terjadi pada tahun?",
    "options": [
      "1908",
      "1911",
      "1928",
      "1945"
    ],
    "answerIndex": 2,
    "sourceId": "S07"
  },
  {
    "id": "hist_030",
    "prompt": "Siapa yang mengetik naskah Proklamasi?",
    "options": [
      "Sayuti Melik",
      "Ahmad Soebardjo",
      "Soepomo",
      "Sutan Sjahrir"
    ],
    "answerIndex": 0,
    "sourceId": "S12"
  },
  {
    "id": "hist_031",
    "prompt": "Konsep teks Proklamasi ditulis tangan oleh?",
    "options": [
      "Soekarno",
      "Mohammad Hatta",
      "Sayuti Melik",
      "B.M. Diah"
    ],
    "answerIndex": 0,
    "sourceId": "S12"
  },
  {
    "id": "hist_032",
    "prompt": "Siapa yang menjahit Bendera Sang Saka Merah Putih?",
    "options": [
      "Fatmawati",
      "R.A. Kartini",
      "Dewi Sartika",
      "Cut Nyak Dien"
    ],
    "answerIndex": 0,
    "sourceId": "S13"
  },
  {
    "id": "hist_034",
    "prompt": "Mohammad Hatta menjabat sebagai?",
    "options": [
      "Wakil presiden pertama",
      "Presiden kedua",
      "Ketua VOC",
      "Gubernur jenderal"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_035",
    "prompt": "Soekarno dan Hatta memproklamasikan kemerdekaan pada?",
    "options": [
      "17 Agustus 1945",
      "1 Juni 1945",
      "28 Oktober 1928",
      "10 November 1945"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_036",
    "prompt": "PPKI dibentuk pada bulan?",
    "options": [
      "Agustus 1945",
      "Januari 1945",
      "Maret 1945",
      "Desember 1945"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_037",
    "prompt": "Wakil ketua PPKI adalah?",
    "options": [
      "Mohammad Hatta",
      "Soepomo",
      "Ahmad Soebardjo",
      "Ki Bagus Hadikusumo"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_038",
    "prompt": "Hatta pernah menjadi ketua organisasi pelajar di Belanda bernama?",
    "options": [
      "Perhimpoenan Indonesia",
      "Budi Utomo",
      "Sarekat Islam",
      "Parindra"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_039",
    "prompt": "Kota tempat Konferensi Meja Bundar berlangsung adalah?",
    "options": [
      "Den Haag",
      "Jakarta",
      "Yogyakarta",
      "Bandung"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_040",
    "prompt": "Negara yang berunding dengan Indonesia dalam KMB 1949?",
    "options": [
      "Belanda",
      "Jepang",
      "Inggris",
      "Portugis"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_041",
    "prompt": "Pemilu pertama Indonesia berlangsung pada tahun?",
    "options": [
      "1955",
      "1945",
      "1949",
      "1959"
    ],
    "answerIndex": 0,
    "sourceId": "S15"
  },
  {
    "id": "hist_044",
    "prompt": "KAA 1955 diselenggarakan di kota?",
    "options": [
      "Bandung",
      "Jakarta",
      "Yogyakarta",
      "Surabaya"
    ],
    "answerIndex": 0,
    "sourceId": "S14"
  },
  {
    "id": "hist_046",
    "prompt": "KAA 1955 mempertemukan negara-negara dari benua?",
    "options": [
      "Asia dan Afrika",
      "Asia dan Eropa",
      "Eropa dan Afrika",
      "Amerika dan Asia"
    ],
    "answerIndex": 0,
    "sourceId": "S14"
  },
  {
    "id": "hist_047",
    "prompt": "Salah satu tujuan KAA 1955 adalah mendorong?",
    "options": [
      "Perdamaian dunia",
      "Monopoli dagang",
      "Penjajahan baru",
      "Pembubaran negara"
    ],
    "answerIndex": 0,
    "sourceId": "S14"
  },
  {
    "id": "hist_048",
    "prompt": "Ke kota mana ibu kota RI dipindahkan pada 1946?",
    "options": [
      "Yogyakarta",
      "Bandung",
      "Surabaya",
      "Bukittinggi"
    ],
    "answerIndex": 0,
    "sourceId": "S13"
  },
  {
    "id": "hist_049",
    "prompt": "Pada 1949, Hatta memimpin delegasi Indonesia ke?",
    "options": [
      "Konferensi Meja Bundar",
      "Konferensi Asia Afrika",
      "Konferensi Malino",
      "Konferensi Linggajati"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_050",
    "prompt": "Hatta menjadi wakil presiden pertama sejak?",
    "options": [
      "18 Agustus 1945",
      "17 Agustus 1945",
      "1 Juni 1945",
      "27 Desember 1949"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_051",
    "prompt": "Maklumat 3 November 1945 membuka peluang berdirinya?",
    "options": [
      "Partai politik",
      "Kerajaan baru",
      "VOC baru",
      "Tentara Jepang"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_052",
    "prompt": "KNIP merupakan singkatan dari?",
    "options": [
      "Komite Nasional Indonesia Pusat",
      "Komando Nasional Indonesia Perang",
      "Konferensi Nasional Indonesia Pertama",
      "Kantor Negara Indonesia Pusat"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_053",
    "prompt": "Masa pemerintahan kolonial Belanda menggunakan nama wilayah?",
    "options": [
      "Hindia Belanda",
      "Hindia Portugis",
      "India Timur",
      "Nusantara Raya"
    ],
    "answerIndex": 0,
    "sourceId": "S04"
  },
  {
    "id": "hist_054",
    "prompt": "Rempah utama yang terkenal dari Kepulauan Banda adalah?",
    "options": [
      "Pala",
      "Teh",
      "Kopi",
      "Tebu"
    ],
    "answerIndex": 0,
    "sourceId": "S04"
  },
  {
    "id": "hist_055",
    "prompt": "Tokoh VOC yang memindahkan pusat dagang ke Batavia ialah?",
    "options": [
      "J.P. Coen",
      "Daendels",
      "Raffles",
      "Van den Bosch"
    ],
    "answerIndex": 0,
    "sourceId": "S04"
  },
  {
    "id": "hist_057",
    "prompt": "KAA 1955 dihadiri oleh berapa negara?",
    "options": [
      "29",
      "17",
      "45",
      "55"
    ],
    "answerIndex": 0,
    "sourceId": "S14"
  },
  {
    "id": "hist_058",
    "prompt": "Hatta menandatangani Proklamasi bersama?",
    "options": [
      "Soekarno",
      "Sutan Sjahrir",
      "Tan Malaka",
      "Soepomo"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_059",
    "prompt": "Pada 1948 Hatta merangkap sebagai perdana menteri dan menteri?",
    "options": [
      "Pertahanan",
      "Pendidikan",
      "Pertanian",
      "Kesehatan"
    ],
    "answerIndex": 0,
    "sourceId": "S09"
  },
  {
    "id": "hist_060",
    "prompt": "Pemilu 1955 memilih wakil rakyat untuk lembaga?",
    "options": [
      "DPR",
      "VOC",
      "BPUPKI",
      "PPKI"
    ],
    "answerIndex": 0,
    "sourceId": "S15"
  }
];
