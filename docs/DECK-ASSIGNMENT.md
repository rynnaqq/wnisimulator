# Penempatan kartu Takdir dan Musibah

Koreksi 23 Oktober 2026 mengikuti aturan pengguna: kartu yang menambah uang dan keuntungan lain hanya berada di **Takdir**; kartu yang mengurangi uang boleh berada di **Takdir maupun Musibah**. Musibah tidak lagi memuat kartu bermanfaat. Pemeriksaan mencakup semua cabang dadu dan pilihan, bukan hanya efek pertama atau label positif/negatif.

| Dek | Merugikan | Menguntungkan | Total katalog |
| --- | --- | --- | --- |
| Takdir | 56 | 84 | 140 |
| Musibah | 140 | 0 | 140 |
| Keseluruhan | 196 | 84 | 280 |

Sebanyak 42 kartu bermanfaat dipindahkan dari Musibah ke Takdir, termasuk penerimaan uang melalui pilihan, pemindahan pion disertai penerimaan, serta pembangunan gratis. Sebanyak 42 kartu merugikan dari empat kelompok berita Urus Berkas, Cari Nafkah, Ruang Digital dan Dompet Nasional ditukar ke Musibah. ID, nominal, efek, teks, referensi, polaritas dan status STOP setiap kartu tetap sama. Komposisi 70/30 kini berlaku untuk keseluruhan koleksi, bukan masing-masing dek.

## Pertandingan tersimpan

Sebelum kartu diambil atau buangan didaur ulang, server menyelaraskan ID kartu pada tumpukan tarik, buangan dan cadangan STOP dengan jenis kartu saat ini. Urutan kartu yang sudah berada pada dek yang benar dipertahankan; kartu salah tempat dipindahkan ke dek tujuan tanpa dibuang atau digandakan. Cadangan STOP tetap menunggu aktivasi. Kartu yang sedang dipegang, kartu aktif, saldo, giliran dan keputusan yang sedang diselesaikan tidak dimulai ulang. Kartu yang sudah terlanjur ditarik sebelum pembaruan tetap diselesaikan; penarikan berikutnya mengikuti pembagian yang benar.

## Verifikasi

Lolos **517 tes unit/SQL pada 44 file**, **23 skenario browser terkait**, build web/TypeScript dan pemeriksaan Deno untuk empat fungsi. Regresi baru membuktikan hadiah yang salah masuk tumpukan Musibah tidak diterbitkan sebagai kartu Musibah, tetap tersedia di Takdir, dan menghasilkan satu pop-up kartu yang benar. Pengambilan hadiah dari Takdir tetap menambah Rp750.000; contoh Musibah mengurangi Rp300.000. Cabang efek dan teks dibandingkan dengan baseline sebelum perubahan dan tetap identik.

Backend game **21** dan admin **10** sudah diterbitkan dengan verifikasi JWT; accounts 5 dan social 1 tidak diperbarui. Sumber runtime yang diunduh cocok dengan kode yang diuji. Tidak ada migration database. Frontend [42590787](https://42590787.wni-simulator-1ne.pages.dev) melayani [aurvy.ai.id](https://aurvy.ai.id) dan [domain Pages](https://wni-simulator-1ne.pages.dev); sepuluh aset JavaScript/CSS tiap domain cocok dengan build. Seluruh 12 pemeriksaan CORS lolos.

Pemeriksaan Chrome pada kedua domain memakai state permainan simulasi dengan engine yang sama dengan sumber backend terbitan. Katalog 140/140, nol kartu positif Musibah, hadiah Takdir, perbaikan tumpukan lama, satu pop-up serta perubahan saldo benar. Tidak ada akun Auth baru atau pertandingan nyata yang diubah oleh pengujian. Bukti privat tersimpan pada `.tmp/deck-final-verification.json`.

## Daftar 84 perubahan jenis

| ID | Judul | Dari | Ke | Dampak |
| --- | --- | --- | --- | --- |
| berita-stempel-pindah | Laporan Pelayanan Naik | takdir | musibah | Merugikan |
| berita-unggah-ulang | Prosedur Masih Dikeluhkan | takdir | musibah | Merugikan |
| berita-rapat-koordinasi | Penundaan Berlarut | takdir | musibah | Merugikan |
| berita-loket-tutup | Layanan Tidak Diberikan | takdir | musibah | Merugikan |
| berita-portal-pengaduan | Pengaduan Masyarakat Bertambah | takdir | musibah | Merugikan |
| berita-syarat-tambahan | Aduan Pertanahan Terbanyak | takdir | musibah | Merugikan |
| berita-papan-anggaran | Transparansi BUMN Didorong | takdir | musibah | Merugikan |
| berita-tender-kopi | Risiko Pengadaan Disorot | takdir | musibah | Merugikan |
| berita-pita-peresmian | Pengendalian Gratifikasi Diperkuat | takdir | musibah | Merugikan |
| berita-validasi-tertunda | Aduan Melalui WhatsApp | takdir | musibah | Merugikan |
| berita-izin-dua-jalur | Aduan Tidak Dilayani | takdir | musibah | Merugikan |
| berita-audit-gerai | Whistleblowing BUMN Diperkuat | takdir | musibah | Merugikan |
| berita-kontrak-menggantung | Pengangguran November 2025 | takdir | musibah | Merugikan |
| berita-wawancara-maraton | Rata-Rata Upah Buruh | takdir | musibah | Merugikan |
| berita-pabrik-relokasi | Penyesuaian Industri Garmen | takdir | musibah | Merugikan |
| berita-shift-dipangkas | Isu 178 Pekerja Garmen | takdir | musibah | Merugikan |
| berita-sertifikat-loker | Periksa Lowongan Resmi | takdir | musibah | Merugikan |
| berita-upah-nyangkut | Gambaran Upah Nasional | takdir | musibah | Merugikan |
| berita-order-dibatalkan | Pasar Kerja Tetap Dinamis | takdir | musibah | Merugikan |
| berita-alat-kerja-pensiun | Syarat Lowongan Perlu Dicek | takdir | musibah | Merugikan |
| berita-ongkos-cari-kerja | Waspadai Biaya Rekrutmen | takdir | musibah | Merugikan |
| berita-pesangon-antre | Survei Ketenagakerjaan Nasional | takdir | musibah | Merugikan |
| berita-deposit-tugas | Modus Kerja dengan Deposit | takdir | musibah | Merugikan |
| berita-cs-tiruan | Situs IASC Palsu | takdir | musibah | Merugikan |
| berita-investasi-tetangga | Investasi Ilegal Dihentikan | takdir | musibah | Merugikan |
| berita-aplikasi-ganda | Aplikasi Keuangan Perlu Diverifikasi | takdir | musibah | Merugikan |
| berita-data-bocor-lagi | Data Pribadi Perlu Dijaga | takdir | musibah | Merugikan |
| berita-backup-terakhir | Pemulihan PDNS Dipercepat | takdir | musibah | Merugikan |
| berita-sinyal-putus | Layanan PDNS Dipulihkan | takdir | musibah | Merugikan |
| berita-akun-palsu-atasan | Penipu Meniru Atasan | takdir | musibah | Merugikan |
| berita-komisi-naik-level | Setoran Berulang Perlu Diwaspadai | takdir | musibah | Merugikan |
| berita-server-minta-waktu | Server Pengganti Beroperasi | takdir | musibah | Merugikan |
| berita-beras-geser-budget | Inflasi Tahunan Januari 2026 | takdir | musibah | Merugikan |
| berita-telur-perbutir | Harga Konsumen Berubah | takdir | musibah | Merugikan |
| berita-token-cepat-habis | Komponen Harga Beragam | takdir | musibah | Merugikan |
| berita-air-ada-tagihan | Pengeluaran Rumah Tangga Dipantau | takdir | musibah | Merugikan |
| berita-sewa-ruko-ulang | Daya Beli dalam Sorotan | takdir | musibah | Merugikan |
| berita-bahan-impor-seret | Impor Juli 2026 | takdir | musibah | Merugikan |
| berita-kurs-pesanan | Ekspor Juli 2026 | takdir | musibah | Merugikan |
| berita-paket-kemasan | Inflasi Memengaruhi Banyak Kelompok | takdir | musibah | Merugikan |
| berita-ongkos-gudang | Perdagangan Januari-Juli 2026 | takdir | musibah | Merugikan |
| berita-stok-salah-baca | Perubahan Harga Perlu Dicermati | takdir | musibah | Merugikan |
| berita-dana-kembali | IASC Pulihkan Rp161 Miliar | musibah | takdir | Menguntungkan |
| berita-tautan-diblokir | Alamat Resmi IASC | musibah | takdir | Menguntungkan |
| berita-invoice-diperiksa | Laporan Scam Terpusat | musibah | takdir | Menguntungkan |
| berita-pengaduan-ditangani | Seribu Korban Menerima Pemulihan | musibah | takdir | Menguntungkan |
| berita-belanja-transparan | Transparansi Memperkuat Tata Kelola | musibah | takdir | Menguntungkan |
| berita-pelatihan-keuangan | Kenali Modus Keuangan Ilegal | musibah | takdir | Menguntungkan |
| berita-bayar-tanpa-kembalian | QRIS Jelajah Indonesia 2025 | musibah | takdir | Menguntungkan |
| berita-pameran-dagang | Ekspor Indonesia Juli 2026 | musibah | takdir | Menguntungkan |
| berita-kemasan-lolos | Impor Indonesia Juli 2026 | musibah | takdir | Menguntungkan |
| berita-jahit-kolektif | Penyesuaian Usaha Garmen Cimahi | musibah | takdir | Menguntungkan |
| berita-keahlian-diterima | Upah Buruh November 2025 | musibah | takdir | Menguntungkan |
| berita-pemasok-lokal | Perdagangan Nasional Tetap Besar | musibah | takdir | Menguntungkan |
| berita-kelas-produk | Laporan Dagang Juli 2026 | musibah | takdir | Menguntungkan |
| berita-saluran-bersih | Akses Darat Mulai Dibuka | musibah | takdir | Menguntungkan |
| berita-tandon-patungan | Kesiapan Air Diperkuat | musibah | takdir | Menguntungkan |
| berita-posko-cepat | Distribusi Bantuan Dioptimalkan | musibah | takdir | Menguntungkan |
| berita-rumah-pulih | Pemulihan Infrastruktur Berjalan | musibah | takdir | Menguntungkan |
| berita-peta-rute-aman | Jalur Alternatif Dipetakan | musibah | takdir | Menguntungkan |
| berita-kebun-tahan-kering | Adaptasi Kemarau Didorong | musibah | takdir | Menguntungkan |
| berita-arsip-warga-rapi | Pengaduan Mendukung Perbaikan | musibah | takdir | Menguntungkan |
| berita-skrining-dekat | CKG Memperluas Skrining | musibah | takdir | Menguntungkan |
| berita-tindak-lanjut-jelas | CKG Memberi Arahan Lanjutan | musibah | takdir | Menguntungkan |
| berita-beasiswa-terverifikasi | Akun KIP Kuliah Tersedia | musibah | takdir | Menguntungkan |
| berita-operator-membantu | Informasi KIP Kuliah Diumumkan | musibah | takdir | Menguntungkan |
| berita-dapur-aman | Dapur Memenuhi Standar Higiene | musibah | takdir | Menguntungkan |
| berita-alat-belajar-bersama | Akses Pendaftaran KIP Terbuka | musibah | takdir | Menguntungkan |
| berita-keluarga-berdaya | Layanan Kesehatan Lebih Terarah | musibah | takdir | Menguntungkan |
| berita-mudik-kebagian | Mudik Gratis Lebaran 2026 | musibah | takdir | Menguntungkan |
| berita-diskon-kereta | Tiket Gratis Disiapkan | musibah | takdir | Menguntungkan |
| berita-angkutan-terhubung | Mudik Kereta 28 Ribu Penumpang | musibah | takdir | Menguntungkan |
| berita-tap-transport | QRIS Tap Mulai Diterapkan | musibah | takdir | Menguntungkan |
| berita-kurir-komunitas | Angkutan Darat Mendukung Mudik | musibah | takdir | Menguntungkan |
| berita-pulang-sampai | Mobilitas Lebaran Difasilitasi | musibah | takdir | Menguntungkan |
| berita-qris-haneda | QRIS Jepang Diluncurkan Agustus | musibah | takdir | Menguntungkan |
| berita-patroli-terumbu | Konservasi Raja Ampat Ditegaskan | musibah | takdir | Menguntungkan |
| berita-komunitas-padel | Padel Menjadi Gaya Hidup | musibah | takdir | Menguntungkan |
| berita-program-kopdes-belanja | KOPDES: Distribusi Kebutuhan Pokok | musibah | takdir | Menguntungkan |
| berita-program-kopdes-kemasan | KOPDES: Pemberdayaan Produsen Desa | musibah | takdir | Menguntungkan |
| berita-program-mbg-telur | MBG: Peternak dalam Rantai Pasok | musibah | takdir | Menguntungkan |
| berita-program-ckg-rutin | CKG: Fokus Tindak Lanjut 2026 | musibah | takdir | Menguntungkan |
| berita-program-sr-buku | Sekolah Rakyat: Konsep Berasrama | musibah | takdir | Menguntungkan |
| berita-karhutla-data-siaga | Karhutla: Pemantauan Cuaca OMC | musibah | takdir | Menguntungkan |
