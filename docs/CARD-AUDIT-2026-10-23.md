# Audit seluruh kartu — 23 Oktober 2026

**280 kartu diperiksa: 235 direvisi dan 45 dipertahankan.** Jumlah tetap 140 Takdir dan 140 Musibah. Setelah koreksi penempatan dek, Takdir berisi 84 kartu menguntungkan dan 56 merugikan; Musibah berisi 140 kartu merugikan. Rasio keseluruhan tetap 70% merugikan dan 30% menguntungkan. Rasio ini menggambarkan konsekuensi permainan, bukan penilaian keberhasilan program atau frekuensi peristiwa nyata. Lihat [aturan pembagian dek terbaru](DECK-ASSIGNMENT.md).

Seluruh 217 kartu berita kini memakai konteks pendek yang didukung sumber yang ditautkan. Transaksi pribadi, pekerjaan berbayar, pesanan, pungutan, atau kejadian individu yang tidak dilaporkan sumber dihapus. Bagian **Efek permainan** terpisah menjelaskan pembayaran, penerimaan, pilihan, perpindahan dan hasil dadu. Nominal serta konsekuensi itu merupakan aturan papan, bukan biaya resmi, bantuan program, atau akibat yang diberitakan.

Enam puluh tiga kartu dasar diperiksa terhadap judul dan efeknya; 18 diperbaiki. Empat puluh lima skenario keseharian/aturan papan yang sudah sesuai dipertahankan dan tidak dipromosikan sebagai kejadian berita. Pada audit teks ini, ID, jenis, polaritas, STOP, nilai uang, tujuan, penerima dan semua cabang efek dipertahankan. Koreksi dek berikutnya memindahkan 42 kartu bermanfaat ke Takdir dan 42 kartu merugikan ke Musibah tanpa mengubah efek, nominal, teks atau referensinya. Ledger berikut tetap menjadi catatan audit teks; hash di bawah merekam kondisi sebelum koreksi penempatan dek tersebut.

## Koreksi yang dapat diperiksa

- Keluhan pelayanan memakai laporan Ombudsman yang memang membahas pelayanan, bukan mengarang stempel atau berkas pindah meja dari indikator umum KPK.
- QRIS TAP memakai pengumuman peluncuran Bank Indonesia; penerapan awal tidak digambarkan tersedia di semua tempat.
- Konteks banjir/longsor Sumatera Barat memakai laporan pemulihan akses BNPB. Nama lokasi dalam berita tetap asli ketika kota tujuan pion diacak.
- KOPDES memakai arah program dan tantangan yang diakui penerbit; MBG memakai standar keamanan serta rantai pasok, tanpa mengarang pesanan pemain atau kepastian penyebab insiden.
- Kapasitas Sekolah Rakyat Kendal dijelaskan sebagai proyeksi dalam sumber, bukan fasilitas yang pasti sudah beroperasi. CKG membedakan skrining dan tindak lanjut.
- Sound horeg mempertahankan kondisi yang disebut sumber; One Piece mempertahankan prioritas Merah Putih; pengembalian dana penipuan tidak dijadikan jaminan untuk tiap korban.
- Tanggal Kemenkop mitigasi risiko diperbaiki menjadi 14 Mei 2025, verifikasi Sekolah Rakyat menjadi 6 Mei 2025, dan rilis OJK pemulihan menjadi 21 Januari 2026. Tautan lowongan Kemnaker memakai domain utama yang dapat dibuka.

## Pemeriksaan

Review sumber mencakup seluruh 217 konteks berita. Pemeriksaan independen menandai 15 konteks yang masih terlalu umum; semuanya diperketat dan pemeriksaan ulang tidak menyisakan temuan. Ledger di bawah mencakup seluruh 280 kartu. Metadata sumber yang dipakai tersedia di [daftar referensi](CARD-NEWS-SOURCES.md).

Hash SHA-256 definisi mekanik sebelum dan sesudah: `e5db210df14e1e3291660243a81e1e8159852449b35163427a30d8b7a5d279c1`. Tes regresi memeriksa hash lengkap, pemisahan konteks/efek, sumber spesifik, serta pelestarian nama tempat faktual saat kota papan diganti.

## Ledger 280 kartu

| ID | Judul saat ini | Hasil audit | Referensi | Alasan |
| --- | --- | --- | --- | --- |
| arisan | Arisan | Dipertahankan | Aturan/skenario papan | Transfer Rp300.000 dari setiap lawan yang masih bermain sudah sesuai efek from:each dan penerimanya jelas. |
| reshuffle-kabinet | Reshuffle Kabinet | Dipertahankan | Aturan/skenario papan | Pertukaran posisi seluruh pion aktif, pengecualian Planet Bekasi, serta larangan efek petak dan gaji sudah dijelaskan sebagai aturan papan. |
| doa-orang-tua | Doa Orang Tua | Dipertahankan | Aturan/skenario papan | Instruksi simpan dan pembatalan satu Musibah sesuai kartu hold shield. |
| main-dukun | Main Dukun | Dipertahankan | Aturan/skenario papan | Instruksi simpan membatasi perubahan pada dadu gerak dan sesuai kartu hold dukun. |
| arus-balik | Arus Balik | Dipertahankan | Aturan/skenario papan | Arah, durasi satu putaran meja, urutan pemain, dan aturan Gajian sudah eksplisit. |
| baterai-sekarat | Baterai Sekarat | Dipertahankan | Aturan/skenario papan | Dua pilihan, ambang baterai, pembayaran Rp250.000 ke Negara, dan catatan adaptasi sudah selaras dengan mekanik. |
| pewaris | Pewaris | Direvisi | Aturan/skenario papan | Menghapus aturan kembar yang sudah tidak berlaku dan mempertahankan instruksi dadu ketiga serta jumlah langkah. |
| psn | Proyek Strategis Papan | Direvisi | Aturan/skenario papan | Mengubah judul dan copy agar pertukaran posisi serta pengambilalihan tanah tegas sebagai aturan papan, bukan klaim program atau hukum nyata. |
| sengketa | Sengketa | Direvisi | Aturan/skenario papan | Menandai perpindahan sertifikat dan bangunan sebagai efek permainan tanpa mengubah sasaran atau kepemilikan. |
| gubernur-foya | Renovasi Angka Empat | Direvisi | Aturan/skenario papan | Mengganti sindiran gubernur dengan renovasi berbasis hasil dadu yang langsung sesuai efek free_build level 2. |
| bedah-rumah | Bedah Rumah | Direvisi | Aturan/skenario papan | Memperjelas peningkatan Rumah Subsidi ke Rumah OKB sebagai efek permainan tanpa biaya. |
| tambang-ilegal | Tanah Menjadi Tol | Direvisi | Aturan/skenario papan | Mengganti klaim tambang dengan judul dan copy perubahan properti termahal menjadi tol permanen milik Negara di papan. |
| tanah-kosong | Tanah Kosong | Direvisi | Aturan/skenario papan | Menegaskan pengambilalihan seluruh tanah kosong sebagai aturan kartu di papan, bukan pernyataan hukum pertanahan. |
| sbmptn | Biaya Kuliah Mendadak | Direvisi | Aturan/skenario papan | Mengganti kaitan ujian masuk dengan biaya kuliah generik dan menjelaskan penurunan bangunan sebagai abstraksi simulasi. |
| baru-fotokopi | Fotokopi Cadangan | Dipertahankan | Aturan/skenario papan | Penghematan fotokopi dan penerimaan Rp300.000 dari Negara sudah merupakan flavor sehari-hari yang jelas. |
| baru-antrean | Nomor Antrean Sakti | Dipertahankan | Aturan/skenario papan | Flavor antrean dan penerimaan Rp250.000 dari Negara sudah jelas sebagai hasil permainan. |
| baru-loket | Loket Terbuka | Dipertahankan | Aturan/skenario papan | Penghematan sekali datang dan penerimaan Rp400.000 dari Negara sudah selaras dengan efek gain. |
| baru-kwitansi | Kwitansi Bicara | Dipertahankan | Aturan/skenario papan | Pengembalian kelebihan biaya dan penerimaan Rp500.000 dari Negara sudah selaras dengan efek gain. |
| baru-thr | THR Mendarat | Dipertahankan | Aturan/skenario papan | Copy menyebut THR permainan dan penerimaan Rp1.000.000 dari Negara secara eksplisit. |
| baru-pesanan | Pesanan Beruntun | Dipertahankan | Aturan/skenario papan | Kedua pilihan, rentang dadu, pembayaran, dan penerimaan sudah cocok dengan seluruh cabang mekanik. |
| baru-qris | Warung Punya QRIS | Direvisi | Aturan/skenario papan | Memperjelas Rp500.000 sebagai hasil dagang yang dibayar Negara selaku bank permainan, bukan klaim insentif QRIS nyata. |
| baru-viral | Lapak Viral | Dipertahankan | Aturan/skenario papan | Penerimaan Rp100.000 dari setiap lawan yang masih bermain sudah tepat untuk efek from:each. |
| baru-payung | Patungan Payung | Dipertahankan | Aturan/skenario papan | Urutan bayar Rp100.000 kepada setiap lawan lalu terima Rp500.000 dari Negara sudah sesuai dua efek. |
| baru-kerja-bakti | Kerja Bakti | Dipertahankan | Aturan/skenario papan | Penerimaan Rp300.000 dan penyimpanan pembatal Musibah sekali pakai sudah lengkap dan logis. |
| baru-dompet | Dompet Aman | Dipertahankan | Aturan/skenario papan | Penyimpanan kartu sebagai pembatal Musibah sekali pakai sudah cocok dengan hold shield. |
| baru-loker-valid | Info Loker Valid | Dipertahankan | Aturan/skenario papan | Pendapatan pertama Rp600.000 dari Negara dinyatakan jelas tanpa klaim sumber eksternal. |
| baru-rekomendasi | Teman Rekomendasi | Dipertahankan | Aturan/skenario papan | Pendapatan pertama Rp500.000 dari Negara dinyatakan jelas dan sesuai efek gain. |
| baru-stasiun | Bareng ke Stasiun | Dipertahankan | Aturan/skenario papan | Penghematan tumpangan dan penerimaan Rp300.000 dari Negara sudah jelas sebagai flavor permainan. |
| baru-kos-dekat | Kos Dekat Kantor | Dipertahankan | Aturan/skenario papan | Penghematan perjalanan dan penerimaan Rp500.000 dari Negara sudah selaras dengan efek gain. |
| baru-hujan-reda | Hujan Reda | Dipertahankan | Aturan/skenario papan | Bantuan tetangga mendukung fungsi kartu simpan untuk membatalkan satu Musibah. |
| baru-ongkir | Promo Ongkir | Dipertahankan | Aturan/skenario papan | Penghematan ongkir dan penerimaan Rp200.000 dari Negara sudah jelas sebagai mekanik permainan. |
| baru-pasar-kaget | Pasar Kaget | Dipertahankan | Aturan/skenario papan | Pilihan aman dan berisiko, rentang dadu, modal, serta pendapatan cocok dengan seluruh cabang. |
| baru-warga-sigap | Grup Warga Sigap | Dipertahankan | Aturan/skenario papan | Flavor grup warga mendukung fungsi simpan dan pembatalan satu Musibah tanpa klaim berita. |
| baru-nasi-bungkus | Nasi Bungkus Rapat | Dipertahankan | Aturan/skenario papan | Penghematan makan dan penerimaan Rp150.000 dari Negara sudah merupakan situasi sehari-hari yang masuk akal. |
| baru-tumpangan | Tumpangan Pulang | Direvisi | Aturan/skenario papan | Menghapus aturan kembar yang sudah tidak berlaku serta mempertahankan gain Rp200.000 dan kartu dadu ketiga. |
| baru-kembalian | Kembalian Pas | Dipertahankan | Aturan/skenario papan | Penerimaan Rp100.000 dari setiap lawan yang masih bermain sudah tepat untuk efek from:each. |
| baru-lembur | Insentif Lembur | Dipertahankan | Aturan/skenario papan | Insentif Rp750.000 dari Negara dinyatakan jelas dan sesuai efek gain. |
| baru-pompa | Patungan Pompa | Dipertahankan | Aturan/skenario papan | Copy menjelaskan kartu disimpan sejak ditarik, pembayaran Rp200.000, lalu penerimaan Rp500.000 sesuai perilaku engine. |
| baru-naik-kelas | Usaha Naik Kelas | Dipertahankan | Aturan/skenario papan | Pendapatan usaha Rp800.000 dari Negara sudah sesuai efek gain dan tidak membuat klaim eksternal. |
| baru-jalur-sepi | Jalur Sepi | Direvisi | Aturan/skenario papan | Menghapus aturan kembar yang sudah tidak berlaku dan mempertahankan fungsi kartu dadu ketiga. |
| rupiah-melemah | Rupiah Melemah | Dipertahankan | Aturan/skenario papan | Seluruh rentang dadu, perpindahan ke Pajak tanpa efek petak atau gaji, dan nominal ke Negara sudah lengkap. |
| digoreng-netizen | Digoreng Netizen | Dipertahankan | Aturan/skenario papan | Planet Bekasi, lewati satu giliran, dan kembali tanpa efek petak jelas merupakan mekanik fiksi permainan. |
| pemilu | Pemilu | Dipertahankan | Aturan/skenario papan | Copy sudah menyebut kampanye rekaan dan satire serta membatasi pembayaran Rp150.000 pada lawan yang masih bermain. |
| kena-hoaks | Kena Hoaks | Dipertahankan | Aturan/skenario papan | Pesan palsu dinyatakan sebagai cerita dan cabang angka 1 dengan kerugian Rp2.500.000 ke Negara sudah terdokumentasi. |
| awas-boomers | Moratorium Pembangunan | Direvisi | Aturan/skenario papan | Menghapus stereotip usia dan menggantinya dengan moratorium pembangunan yang langsung menjelaskan build_ban satu putaran. |
| groundbreaking | Groundbreaking di Papan | Direvisi | Aturan/skenario papan | Menegaskan pengambilalihan tanah kosong sebagai efek papan, bukan gambaran program atau hukum nyata. |
| macet-total | Macet Total | Dipertahankan | Aturan/skenario papan | Hasil angka 5, tol berikutnya searah jarum jam, pembayaran Rp500.000, dan lompatan tol kedua sudah akurat. |
| salah-masuk-tol | Salah Masuk Tol | Dipertahankan | Aturan/skenario papan | Hasil angka 3, tambahan Rp1.000.000, tarif Rp500.000, dan perpindahan dua tahap sudah cocok dengan mekanik. |
| baru-berkas | Berkas Kurang Satu | Dipertahankan | Aturan/skenario papan | Ongkos dokumen Rp300.000 ke Negara merupakan flavor sehari-hari yang jelas dan sesuai efek pay. |
| baru-sistem | Sistem Sedang Gangguan | Dipertahankan | Aturan/skenario papan | Gangguan sistem dan lewati satu giliran berikutnya sudah cocok dengan efek skip. |
| baru-biaya | Denda Bank Permainan | Direvisi | Aturan/skenario papan | Mengganti biaya samar dengan penalti bank permainan dan menegaskan bahwa Rp500.000 bukan tarif atau biaya resmi. |
| baru-kurir | Tautan Kurir Palsu | Dipertahankan | Aturan/skenario papan | Pesan kurir palsu disebut sebagai cerita dan kerugian Rp750.000 ke Negara dinyatakan jelas. |
| baru-otp | OTP Diminta | Direvisi | Aturan/skenario papan | Mengganti biaya keamanan semu dengan pilihan penalti bank permainan; label dan hasil dadu kini cocok dengan nominal mekanik. |
| baru-pinjol | Pinjol Palsu: Penalti Permainan | Direvisi | Aturan/skenario papan | Menegaskan Rp1.000.000 sebagai penalti bank permainan, bukan tagihan pinjaman atau biaya pemulihan resmi. |
| baru-loker | Loker Berbayar | Dipertahankan | Aturan/skenario papan | Perekrut palsu dan kerugian pendaftaran rekaan Rp500.000 ke Negara sudah jelas sebagai cerita permainan. |
| baru-order | Order Sepi | Dipertahankan | Aturan/skenario papan | Ongkos operasional Rp250.000 ke Negara sesuai dengan efek pay dan situasi lapak sepi. |
| baru-bengkel | Motor Masuk Bengkel | Dipertahankan | Aturan/skenario papan | Pilihan servis Rp600.000 atau lewati satu giliran sudah tepat untuk kedua cabang mekanik. |
| baru-terendam | Lapak Terendam | Dipertahankan | Aturan/skenario papan | Kerusakan stok dan pembersihan Rp1.000.000 ke Negara merupakan skenario sehari-hari yang sesuai efek pay. |
| baru-bocor | Atap Bocor | Dipertahankan | Aturan/skenario papan | Perbaikan atap Rp400.000 ke Negara sudah jelas dan sesuai efek pay. |
| baru-macet-harian | Komuter Tiga Jam | Dipertahankan | Aturan/skenario papan | Perjalanan panjang dan lewati satu giliran berikutnya sudah cocok dengan efek skip. |
| baru-kos-naik | Kos Naik Harga | Dipertahankan | Aturan/skenario papan | Selisih perpanjangan kos Rp750.000 ke Negara dinyatakan sebagai pembayaran satu kali. |
| baru-darurat | Patungan Darurat | Direvisi | Aturan/skenario papan | Memperbaiki kontradiksi flavor agar pemain jelas membayar Rp150.000 kepada setiap lawan yang masih bermain. |
| baru-salah-scan | Salah Pindai: Simulasi | Direvisi | Aturan/skenario papan | Mengganti biaya pembatalan atau refund semu dengan penalti bank permainan; kedua pilihan dan hasil dadu tetap memakai nominal asli. |
| berita-stempel-pindah | Laporan Pelayanan Naik | Direvisi | ombudsman-laporan-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Laporan Pelayanan Naik dan memisahkan aturan permainan dari konteks. |
| berita-unggah-ulang | Prosedur Masih Dikeluhkan | Direvisi | ombudsman-laporan-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Prosedur Masih Dikeluhkan dan memisahkan aturan permainan dari konteks. |
| berita-rapat-koordinasi | Penundaan Berlarut | Direvisi | ombudsman-laporan-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Penundaan Berlarut dan memisahkan aturan permainan dari konteks. |
| berita-loket-tutup | Layanan Tidak Diberikan | Direvisi | ombudsman-laporan-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Layanan Tidak Diberikan dan memisahkan aturan permainan dari konteks. |
| berita-portal-pengaduan | Pengaduan Masyarakat Bertambah | Direvisi | ombudsman-laporan-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pengaduan Masyarakat Bertambah dan memisahkan aturan permainan dari konteks. |
| berita-syarat-tambahan | Aduan Pertanahan Terbanyak | Direvisi | ombudsman-laporan-2024 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-papan-anggaran | Transparansi BUMN Didorong | Direvisi | kpk-tata-kelola-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Transparansi BUMN Didorong dan memisahkan aturan permainan dari konteks. |
| berita-tender-kopi | Risiko Pengadaan Disorot | Direvisi | kpk-tata-kelola-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Risiko Pengadaan Disorot dan memisahkan aturan permainan dari konteks. |
| berita-pita-peresmian | Pengendalian Gratifikasi Diperkuat | Direvisi | kpk-tata-kelola-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pengendalian Gratifikasi Diperkuat dan memisahkan aturan permainan dari konteks. |
| berita-validasi-tertunda | Aduan Melalui WhatsApp | Direvisi | ombudsman-laporan-2024 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-izin-dua-jalur | Aduan Tidak Dilayani | Direvisi | ombudsman-laporan-2024 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-audit-gerai | Whistleblowing BUMN Diperkuat | Direvisi | kpk-tata-kelola-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Whistleblowing BUMN Diperkuat dan memisahkan aturan permainan dari konteks. |
| berita-kontrak-menggantung | Pengangguran November 2025 | Direvisi | bps-kerja-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pengangguran November 2025 dan memisahkan aturan permainan dari konteks. |
| berita-wawancara-maraton | Rata-Rata Upah Buruh | Direvisi | bps-kerja-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Rata-Rata Upah Buruh dan memisahkan aturan permainan dari konteks. |
| berita-pabrik-relokasi | Penyesuaian Industri Garmen | Direvisi | antara-garmen-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Penyesuaian Industri Garmen dan memisahkan aturan permainan dari konteks. |
| berita-shift-dipangkas | Isu 178 Pekerja Garmen | Direvisi | antara-garmen-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Isu 178 Pekerja Garmen dan memisahkan aturan permainan dari konteks. |
| berita-sertifikat-loker | Periksa Lowongan Resmi | Direvisi | kemnaker-loker-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Periksa Lowongan Resmi dan memisahkan aturan permainan dari konteks. |
| berita-upah-nyangkut | Gambaran Upah Nasional | Direvisi | bps-kerja-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Gambaran Upah Nasional dan memisahkan aturan permainan dari konteks. |
| berita-order-dibatalkan | Pasar Kerja Tetap Dinamis | Direvisi | bps-kerja-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pasar Kerja Tetap Dinamis dan memisahkan aturan permainan dari konteks. |
| berita-alat-kerja-pensiun | Syarat Lowongan Perlu Dicek | Direvisi | kemnaker-loker-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Syarat Lowongan Perlu Dicek dan memisahkan aturan permainan dari konteks. |
| berita-ongkos-cari-kerja | Waspadai Biaya Rekrutmen | Direvisi | kemnaker-loker-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Waspadai Biaya Rekrutmen dan memisahkan aturan permainan dari konteks. |
| berita-pesangon-antre | Survei Ketenagakerjaan Nasional | Direvisi | bps-kerja-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Survei Ketenagakerjaan Nasional dan memisahkan aturan permainan dari konteks. |
| berita-deposit-tugas | Modus Kerja dengan Deposit | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Modus Kerja dengan Deposit dan memisahkan aturan permainan dari konteks. |
| berita-cs-tiruan | Situs IASC Palsu | Direvisi | ojk-situs-palsu-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Situs IASC Palsu dan memisahkan aturan permainan dari konteks. |
| berita-investasi-tetangga | Investasi Ilegal Dihentikan | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Investasi Ilegal Dihentikan dan memisahkan aturan permainan dari konteks. |
| berita-aplikasi-ganda | Aplikasi Keuangan Perlu Diverifikasi | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Aplikasi Keuangan Perlu Diverifikasi dan memisahkan aturan permainan dari konteks. |
| berita-data-bocor-lagi | Data Pribadi Perlu Dijaga | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Data Pribadi Perlu Dijaga dan memisahkan aturan permainan dari konteks. |
| berita-backup-terakhir | Pemulihan PDNS Dipercepat | Direvisi | komdigi-pdns-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pemulihan PDNS Dipercepat dan memisahkan aturan permainan dari konteks. |
| berita-sinyal-putus | Layanan PDNS Dipulihkan | Direvisi | komdigi-pdns-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Layanan PDNS Dipulihkan dan memisahkan aturan permainan dari konteks. |
| berita-akun-palsu-atasan | Penipu Meniru Atasan | Direvisi | ojk-ai-scam-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Penipu Meniru Atasan dan memisahkan aturan permainan dari konteks. |
| berita-komisi-naik-level | Setoran Berulang Perlu Diwaspadai | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Setoran Berulang Perlu Diwaspadai dan memisahkan aturan permainan dari konteks. |
| berita-server-minta-waktu | Server Pengganti Beroperasi | Direvisi | komdigi-pdns-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Server Pengganti Beroperasi dan memisahkan aturan permainan dari konteks. |
| berita-beras-geser-budget | Inflasi Tahunan Januari 2026 | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Inflasi Tahunan Januari 2026 dan memisahkan aturan permainan dari konteks. |
| berita-telur-perbutir | Harga Konsumen Berubah | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Harga Konsumen Berubah dan memisahkan aturan permainan dari konteks. |
| berita-token-cepat-habis | Komponen Harga Beragam | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Komponen Harga Beragam dan memisahkan aturan permainan dari konteks. |
| berita-air-ada-tagihan | Pengeluaran Rumah Tangga Dipantau | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pengeluaran Rumah Tangga Dipantau dan memisahkan aturan permainan dari konteks. |
| berita-sewa-ruko-ulang | Daya Beli dalam Sorotan | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Daya Beli dalam Sorotan dan memisahkan aturan permainan dari konteks. |
| berita-bahan-impor-seret | Impor Juli 2026 | Direvisi | bps-perdagangan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Impor Juli 2026 dan memisahkan aturan permainan dari konteks. |
| berita-kurs-pesanan | Ekspor Juli 2026 | Direvisi | bps-perdagangan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Ekspor Juli 2026 dan memisahkan aturan permainan dari konteks. |
| berita-paket-kemasan | Inflasi Memengaruhi Banyak Kelompok | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Inflasi Memengaruhi Banyak Kelompok dan memisahkan aturan permainan dari konteks. |
| berita-ongkos-gudang | Perdagangan Januari-Juli 2026 | Direvisi | bps-perdagangan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Perdagangan Januari-Juli 2026 dan memisahkan aturan permainan dari konteks. |
| berita-stok-salah-baca | Perubahan Harga Perlu Dicermati | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Perubahan Harga Perlu Dicermati dan memisahkan aturan permainan dari konteks. |
| berita-sumur-pelan | Puncak Kemarau Diprakirakan | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Puncak Kemarau Diprakirakan dan memisahkan aturan permainan dari konteks. |
| berita-panen-menunggu | Sektor Pertanian Perlu Bersiap | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Sektor Pertanian Perlu Bersiap dan memisahkan aturan permainan dari konteks. |
| berita-asap-masuk-rumah | Risiko Kekeringan Meningkat | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Risiko Kekeringan Meningkat dan memisahkan aturan permainan dari konteks. |
| berita-banjir-arsip | Akses Darat Sumbar | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Akses Darat Sumbar dan memisahkan aturan permainan dari konteks. |
| berita-saluran-tersumbat | Material Bencana Dibersihkan | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Material Bencana Dibersihkan dan memisahkan aturan permainan dari konteks. |
| berita-longsor-jalur | Longsor Menghambat Jalur | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Longsor Menghambat Jalur dan memisahkan aturan permainan dari konteks. |
| berita-atap-kepanasan | Kemarau Perlu Kesiapsiagaan | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kemarau Perlu Kesiapsiagaan dan memisahkan aturan permainan dari konteks. |
| berita-stok-air-usaha | Ketersediaan Air Diantisipasi | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Ketersediaan Air Diantisipasi dan memisahkan aturan permainan dari konteks. |
| berita-kayu-menutup-akses | Kayu Menutup Akses | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kayu Menutup Akses dan memisahkan aturan permainan dari konteks. |
| berita-kebun-kering | Dampak El Nino Diwaspadai | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Dampak El Nino Diwaspadai dan memisahkan aturan permainan dari konteks. |
| berita-rantai-dingin | Keamanan Pangan Diperkuat | Direvisi | bgn-keamanan-pangan-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Keamanan Pangan Diperkuat dan memisahkan aturan permainan dari konteks. |
| berita-dapur-periksa | Higiene Dapur Dinilai | Direvisi | bgn-slhs-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Higiene Dapur Dinilai dan memisahkan aturan permainan dari konteks. |
| berita-hasil-skrining | Skrining Memerlukan Tindak Lanjut | Direvisi | kemkes-ckg-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Skrining Memerlukan Tindak Lanjut dan memisahkan aturan permainan dari konteks. |
| berita-alat-kesehatan-rumah | Hasil Skrining Perlu Dipahami | Direvisi | kemkes-ckg-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Hasil Skrining Perlu Dipahami dan memisahkan aturan permainan dari konteks. |
| berita-nik-beasiswa | Pendaftaran KIP Kuliah Dibuka | Direvisi | isbi-kip-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pendaftaran KIP Kuliah Dibuka dan memisahkan aturan permainan dari konteks. |
| berita-ongkos-kuliah | Jadwal KIP Kuliah 2026 | Direvisi | isbi-kip-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Jadwal KIP Kuliah 2026 dan memisahkan aturan permainan dari konteks. |
| berita-kantin-ganti-stok | Bahan Pangan Harus Aman | Direvisi | bgn-keamanan-pangan-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Bahan Pangan Harus Aman dan memisahkan aturan permainan dari konteks. |
| berita-pindah-kos-belajar | Akun KIP Lewat Kanal Resmi | Direvisi | isbi-kip-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Akun KIP Lewat Kanal Resmi dan memisahkan aturan permainan dari konteks. |
| berita-tiket-akhir | Puluhan Ribu Tiket Mudik | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Puluhan Ribu Tiket Mudik dan memisahkan aturan permainan dari konteks. |
| berita-koper-mutasi | Mudik Gratis Moda Darat | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Mudik Gratis Moda Darat dan memisahkan aturan permainan dari konteks. |
| berita-jadwal-bergeser | Pendaftaran Mudik Resmi | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pendaftaran Mudik Resmi dan memisahkan aturan permainan dari konteks. |
| berita-bensin-memutar | Inflasi Transportasi Dipantau | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Inflasi Transportasi Dipantau dan memisahkan aturan permainan dari konteks. |
| berita-rem-minta-servis | Kesiapan Angkutan Lebaran | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kesiapan Angkutan Lebaran dan memisahkan aturan permainan dari konteks. |
| berita-parkir-berlapis | Harga Transportasi Tercatat | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Harga Transportasi Tercatat dan memisahkan aturan permainan dari konteks. |
| berita-gerbang-terlewat | Perjalanan Darat Lebaran | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Perjalanan Darat Lebaran dan memisahkan aturan permainan dari konteks. |
| berita-terminal-menunggu | Kursi Mudik Disiapkan | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kursi Mudik Disiapkan dan memisahkan aturan permainan dari konteks. |
| berita-titipan-terlalu-banyak | Tujuan Mudik 34 Provinsi | Direvisi | antara-mudik-2026 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-kendaraan-muat-ulang | Sasaran 50 Ribu Penumpang | Direvisi | antara-mudik-2026 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-map-hilang | Administrasi Pelayanan Dilaporkan | Direvisi | ombudsman-laporan-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Administrasi Pelayanan Dilaporkan dan memisahkan aturan permainan dari konteks. |
| berita-proyek-galian | Tata Kelola BUMN Dievaluasi | Direvisi | kpk-tata-kelola-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Tata Kelola BUMN Dievaluasi dan memisahkan aturan permainan dari konteks. |
| berita-papan-layanan | Pengaduan Jemput Bola | Direvisi | ombudsman-laporan-2024 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-surat-silang | Koordinasi Layanan Diperlukan | Direvisi | ombudsman-laporan-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Koordinasi Layanan Diperlukan dan memisahkan aturan permainan dari konteks. |
| berita-mutu-pekerjaan | Pengadaan Rawan Penyimpangan | Direvisi | kpk-tata-kelola-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pengadaan Rawan Penyimpangan dan memisahkan aturan permainan dari konteks. |
| berita-pelayanan-dipindah | Laporan Kepegawaian | Direvisi | ombudsman-laporan-2024 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-bantuan-salah-data | Laporan Pendidikan | Direvisi | ombudsman-laporan-2024 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-revisi-sepihak | Transparansi Pengadaan Ditekankan | Direvisi | kpk-tata-kelola-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Transparansi Pengadaan Ditekankan dan memisahkan aturan permainan dari konteks. |
| berita-pengadaan-dibekukan | Pengawasan Pengadaan BUMN | Direvisi | kpk-tata-kelola-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pengawasan Pengadaan BUMN dan memisahkan aturan permainan dari konteks. |
| berita-hadiah-administrasi | Modus Hadiah Palsu | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Modus Hadiah Palsu dan memisahkan aturan permainan dari konteks. |
| berita-pemulihan-palsu | Pemulihan Dana Tiruan | Direvisi | ojk-situs-palsu-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pemulihan Dana Tiruan dan memisahkan aturan permainan dari konteks. |
| berita-invoice-ditukar | Dana Korban Scam Dipulihkan | Direvisi | ojk-pemulihan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Dana Korban Scam Dipulihkan dan memisahkan aturan permainan dari konteks. |
| berita-investasi-logo | Penawaran Ilegal Bermodus Baru | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Penawaran Ilegal Bermodus Baru dan memisahkan aturan permainan dari konteks. |
| berita-utang-bukan-milikmu | Pinjaman Daring Ilegal Ditindak | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pinjaman Daring Ilegal Ditindak dan memisahkan aturan permainan dari konteks. |
| berita-toko-cermin | Laporan Scam Lewat IASC | Direvisi | ojk-pemulihan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Laporan Scam Lewat IASC dan memisahkan aturan permainan dari konteks. |
| berita-akun-usaha-terkunci | Tawaran Kerja Palsu | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Tawaran Kerja Palsu dan memisahkan aturan permainan dari konteks. |
| berita-afiliasi-piramida | Legalitas Penawaran Wajib Dicek | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Legalitas Penawaran Wajib Dicek dan memisahkan aturan permainan dari konteks. |
| berita-arsip-terkunci | Gangguan Pusat Data Nasional | Direvisi | komdigi-pdns-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Gangguan Pusat Data Nasional dan memisahkan aturan permainan dari konteks. |
| berita-barang-lembap | Banjir Ganggu Mobilitas Sumbar | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Banjir Ganggu Mobilitas Sumbar dan memisahkan aturan permainan dari konteks. |
| berita-jembatan-darurat | Jembatan Bailey Dibutuhkan | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Jembatan Bailey Dibutuhkan dan memisahkan aturan permainan dari konteks. |
| berita-tandon-retak | Cadangan Air Saat Kemarau | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Cadangan Air Saat Kemarau dan memisahkan aturan permainan dari konteks. |
| berita-pompa-kewalahan | Perbaikan Akses Dioptimalkan | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Perbaikan Akses Dioptimalkan dan memisahkan aturan permainan dari konteks. |
| berita-cuaca-tunda-kirim | Bantuan Lewat Udara | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Bantuan Lewat Udara dan memisahkan aturan permainan dari konteks. |
| berita-pembersihan-lumpur | Lumpur dan Batu Disingkirkan | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Lumpur dan Batu Disingkirkan dan memisahkan aturan permainan dari konteks. |
| berita-air-usaha-dijatah | Pengelolaan Air Diperkuat | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pengelolaan Air Diperkuat dan memisahkan aturan permainan dari konteks. |
| berita-panas-rusak-stok | Puncak Kemarau Juli-September | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Puncak Kemarau Juli-September dan memisahkan aturan permainan dari konteks. |
| berita-atap-lepas | Bangunan Terdampak Bencana | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Bangunan Terdampak Bencana dan memisahkan aturan permainan dari konteks. |
| berita-tabungan-terkikis | Inflasi Mengubah Nilai Belanja | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Inflasi Mengubah Nilai Belanja dan memisahkan aturan permainan dari konteks. |
| berita-pelanggan-nunda | Upah Rata-Rata Rp3,33 Juta | Direvisi | bps-kerja-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Upah Rata-Rata Rp3,33 Juta dan memisahkan aturan permainan dari konteks. |
| berita-bahan-naik-tiba | Indeks Harga Konsumen Bergerak | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Indeks Harga Konsumen Bergerak dan memisahkan aturan permainan dari konteks. |
| berita-alat-produksi | IHK Mengukur Inflasi | Direvisi | antara-biaya-2026 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-ekspor-balik | Neraca Perdagangan Juli 2026 | Direvisi | bps-perdagangan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Neraca Perdagangan Juli 2026 dan memisahkan aturan permainan dari konteks. |
| berita-stok-grosir | Catatan Inflasi Januari 2026 | Direvisi | antara-biaya-2026 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-pindah-industri | Fasilitas Garmen Dinonaktifkan | Direvisi | antara-garmen-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Fasilitas Garmen Dinonaktifkan dan memisahkan aturan permainan dari konteks. |
| berita-jam-kerja-turun | Kondisi Pekerja Cimahi Dibahas | Direvisi | antara-garmen-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kondisi Pekerja Cimahi Dibahas dan memisahkan aturan permainan dari konteks. |
| berita-kontrakan-revisi | Biaya Hunian Masuk Pengeluaran | Direvisi | antara-biaya-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Biaya Hunian Masuk Pengeluaran dan memisahkan aturan permainan dari konteks. |
| berita-stok-dapur-ditarik | Pengawasan Bahan Makanan | Direvisi | bgn-keamanan-pangan-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pengawasan Bahan Makanan dan memisahkan aturan permainan dari konteks. |
| berita-suhu-penyimpanan | Penyimpanan Pangan Harus Aman | Direvisi | bgn-keamanan-pangan-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Penyimpanan Pangan Harus Aman dan memisahkan aturan permainan dari konteks. |
| berita-kunjungan-lanjutan | Temuan Skrining Ditindaklanjuti | Direvisi | kemkes-ckg-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Temuan Skrining Ditindaklanjuti dan memisahkan aturan permainan dari konteks. |
| berita-jadwal-pendamping | Arahan Setelah Pemeriksaan | Direvisi | kemkes-ckg-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Arahan Setelah Pemeriksaan dan memisahkan aturan permainan dari konteks. |
| berita-data-sekolah-ulang | Pendaftaran Akun KIP Dibuka | Direvisi | isbi-kip-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pendaftaran Akun KIP Dibuka dan memisahkan aturan permainan dari konteks. |
| berita-peralatan-belajar | KIP Kuliah Lewat Situs Resmi | Direvisi | isbi-kip-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang KIP Kuliah Lewat Situs Resmi dan memisahkan aturan permainan dari konteks. |
| berita-biaya-kos-mahasiswa | Periode Pendaftaran Berlangsung | Direvisi | isbi-kip-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Periode Pendaftaran Berlangsung dan memisahkan aturan permainan dari konteks. |
| berita-dapur-disinfeksi | Sanitasi Dapur Diperiksa | Direvisi | bgn-slhs-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Sanitasi Dapur Diperiksa dan memisahkan aturan permainan dari konteks. |
| berita-uang-buku-tiba | Jadwal Akun KIP Diumumkan | Direvisi | isbi-kip-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Jadwal Akun KIP Diumumkan dan memisahkan aturan permainan dari konteks. |
| berita-salah-peron | Kapasitas Mudik Gratis | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kapasitas Mudik Gratis dan memisahkan aturan permainan dari konteks. |
| berita-kapal-menunggu | Arus Mudik Perlu Disiapkan | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Arus Mudik Perlu Disiapkan dan memisahkan aturan permainan dari konteks. |
| berita-ban-bocor-jauh | Kelaikan Angkutan Penting | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kelaikan Angkutan Penting dan memisahkan aturan permainan dari konteks. |
| berita-rute-putar-kota | Tiga Lintasan Kereta Mudik | Direvisi | antara-mudik-2026 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-bagasi-berlebih | Batas Waktu Diskon Kereta | Direvisi | antara-mudik-2026 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-pendingin-bus | Armada 401 Bus | Direvisi | antara-mudik-2026 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-tiket-terpisah | Jadwal Angkutan Perlu Dicocokkan | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Jadwal Angkutan Perlu Dicocokkan dan memisahkan aturan permainan dari konteks. |
| berita-parkir-menutup-jalan | Kelancaran Akses Terminal | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kelancaran Akses Terminal dan memisahkan aturan permainan dari konteks. |
| berita-ongkos-kirim-balik | Logistik Ikut Bergerak | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Logistik Ikut Bergerak dan memisahkan aturan permainan dari konteks. |
| berita-dana-kembali | IASC Pulihkan Rp161 Miliar | Direvisi | ojk-pemulihan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang IASC Pulihkan Rp161 Miliar dan memisahkan aturan permainan dari konteks. |
| berita-tautan-diblokir | Alamat Resmi IASC | Direvisi | ojk-situs-palsu-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Alamat Resmi IASC dan memisahkan aturan permainan dari konteks. |
| berita-invoice-diperiksa | Laporan Scam Terpusat | Direvisi | ojk-pemulihan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Laporan Scam Terpusat dan memisahkan aturan permainan dari konteks. |
| berita-pengaduan-ditangani | Seribu Korban Menerima Pemulihan | Direvisi | ojk-pemulihan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Seribu Korban Menerima Pemulihan dan memisahkan aturan permainan dari konteks. |
| berita-belanja-transparan | Transparansi Memperkuat Tata Kelola | Direvisi | kpk-tata-kelola-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Transparansi Memperkuat Tata Kelola dan memisahkan aturan permainan dari konteks. |
| berita-pelatihan-keuangan | Kenali Modus Keuangan Ilegal | Direvisi | ojk-modus-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kenali Modus Keuangan Ilegal dan memisahkan aturan permainan dari konteks. |
| berita-bayar-tanpa-kembalian | QRIS Jelajah Indonesia 2025 | Direvisi | bi-qris-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang QRIS Jelajah Indonesia 2025 dan memisahkan aturan permainan dari konteks. |
| berita-pameran-dagang | Ekspor Indonesia Juli 2026 | Direvisi | bps-perdagangan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Ekspor Indonesia Juli 2026 dan memisahkan aturan permainan dari konteks. |
| berita-kemasan-lolos | Impor Indonesia Juli 2026 | Direvisi | bps-perdagangan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Impor Indonesia Juli 2026 dan memisahkan aturan permainan dari konteks. |
| berita-jahit-kolektif | Penyesuaian Usaha Garmen Cimahi | Direvisi | antara-garmen-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Penyesuaian Usaha Garmen Cimahi dan memisahkan aturan permainan dari konteks. |
| berita-keahlian-diterima | Upah Buruh November 2025 | Direvisi | bps-kerja-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Upah Buruh November 2025 dan memisahkan aturan permainan dari konteks. |
| berita-pemasok-lokal | Perdagangan Nasional Tetap Besar | Direvisi | bps-perdagangan-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Perdagangan Nasional Tetap Besar dan memisahkan aturan permainan dari konteks. |
| berita-kelas-produk | Laporan Dagang Juli 2026 | Direvisi | bps-perdagangan-2026 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-saluran-bersih | Akses Darat Mulai Dibuka | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Akses Darat Mulai Dibuka dan memisahkan aturan permainan dari konteks. |
| berita-tandon-patungan | Kesiapan Air Diperkuat | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kesiapan Air Diperkuat dan memisahkan aturan permainan dari konteks. |
| berita-posko-cepat | Distribusi Bantuan Dioptimalkan | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Distribusi Bantuan Dioptimalkan dan memisahkan aturan permainan dari konteks. |
| berita-rumah-pulih | Pemulihan Infrastruktur Berjalan | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pemulihan Infrastruktur Berjalan dan memisahkan aturan permainan dari konteks. |
| berita-peta-rute-aman | Jalur Alternatif Dipetakan | Direvisi | bnpb-banjir-sumbar-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Jalur Alternatif Dipetakan dan memisahkan aturan permainan dari konteks. |
| berita-kebun-tahan-kering | Adaptasi Kemarau Didorong | Direvisi | bmkg-kemarau-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Adaptasi Kemarau Didorong dan memisahkan aturan permainan dari konteks. |
| berita-arsip-warga-rapi | Pengaduan Mendukung Perbaikan | Direvisi | ombudsman-laporan-2024 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pengaduan Mendukung Perbaikan dan memisahkan aturan permainan dari konteks. |
| berita-skrining-dekat | CKG Memperluas Skrining | Direvisi | kemkes-ckg-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang CKG Memperluas Skrining dan memisahkan aturan permainan dari konteks. |
| berita-tindak-lanjut-jelas | CKG Memberi Arahan Lanjutan | Direvisi | kemkes-ckg-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang CKG Memberi Arahan Lanjutan dan memisahkan aturan permainan dari konteks. |
| berita-beasiswa-terverifikasi | Akun KIP Kuliah Tersedia | Direvisi | isbi-kip-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Akun KIP Kuliah Tersedia dan memisahkan aturan permainan dari konteks. |
| berita-operator-membantu | Informasi KIP Kuliah Diumumkan | Direvisi | isbi-kip-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Informasi KIP Kuliah Diumumkan dan memisahkan aturan permainan dari konteks. |
| berita-dapur-aman | Dapur Memenuhi Standar Higiene | Direvisi | bgn-slhs-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Dapur Memenuhi Standar Higiene dan memisahkan aturan permainan dari konteks. |
| berita-alat-belajar-bersama | Akses Pendaftaran KIP Terbuka | Direvisi | isbi-kip-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Akses Pendaftaran KIP Terbuka dan memisahkan aturan permainan dari konteks. |
| berita-keluarga-berdaya | Layanan Kesehatan Lebih Terarah | Direvisi | kemkes-ckg-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Layanan Kesehatan Lebih Terarah dan memisahkan aturan permainan dari konteks. |
| berita-mudik-kebagian | Mudik Gratis Lebaran 2026 | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Mudik Gratis Lebaran 2026 dan memisahkan aturan permainan dari konteks. |
| berita-diskon-kereta | Tiket Gratis Disiapkan | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Tiket Gratis Disiapkan dan memisahkan aturan permainan dari konteks. |
| berita-angkutan-terhubung | Mudik Kereta 28 Ribu Penumpang | Direvisi | antara-mudik-2026 | Konteks dan judul dipersempit ke fakta eksplisit dalam sumber setelah review independen. |
| berita-tap-transport | QRIS Tap Mulai Diterapkan | Direvisi | bi-qris-tap-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang QRIS Tap Mulai Diterapkan dan memisahkan aturan permainan dari konteks. |
| berita-kurir-komunitas | Angkutan Darat Mendukung Mudik | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Angkutan Darat Mendukung Mudik dan memisahkan aturan permainan dari konteks. |
| berita-pulang-sampai | Mobilitas Lebaran Difasilitasi | Direvisi | antara-mudik-2026 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Mobilitas Lebaran Difasilitasi dan memisahkan aturan permainan dari konteks. |
| berita-pagar-jalur-perahu | Pagar Laut Tangerang Dibongkar | Direvisi | kkp-pagar-laut-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pagar Laut Tangerang Dibongkar dan memisahkan aturan permainan dari konteks. |
| berita-minyak-label-penuh | MinyaKita Satu Liter Ditarik | Direvisi | kemendag-minyakita-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang MinyaKita Satu Liter Ditarik dan memisahkan aturan permainan dari konteks. |
| berita-coretax-putar | Coretax Mulai Januari 2025 | Direvisi | djp-coretax-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Coretax Mulai Januari 2025 dan memisahkan aturan permainan dari konteks. |
| berita-lpg-antrian-sore | Pengecer LPG Jadi Subpangkalan | Direvisi | esdm-lpg-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pengecer LPG Jadi Subpangkalan dan memisahkan aturan permainan dari konteks. |
| berita-horeg-kaca-getar | Fatwa Sound Horeg Terbit | Direvisi | mui-sound-horeg-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Fatwa Sound Horeg Terbit dan memisahkan aturan permainan dari konteks. |
| berita-bendera-komplek | Tren Bendera One Piece | Direvisi | antara-one-piece-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Tren Bendera One Piece dan memisahkan aturan permainan dari konteks. |
| berita-video-panggilan | Deepfake Dipakai untuk Penipuan | Direvisi | ojk-ai-scam-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Deepfake Dipakai untuk Penipuan dan memisahkan aturan permainan dari konteks. |
| berita-qris-jepang | QRIS Berlaku di Jepang | Direvisi | bi-qris-jepang-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang QRIS Berlaku di Jepang dan memisahkan aturan permainan dari konteks. |
| berita-terumbu-dijaga | Empat Izin Raja Ampat Dicabut | Direvisi | setkab-raja-ampat-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Empat Izin Raja Ampat Dicabut dan memisahkan aturan permainan dari konteks. |
| berita-padel-komunitas | Komunitas Padel Jakarta Tumbuh | Direvisi | rri-padel-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Komunitas Padel Jakarta Tumbuh dan memisahkan aturan permainan dari konteks. |
| berita-pagar-ombak | Pembongkaran Pagar Laut Berlanjut | Direvisi | kkp-pagar-laut-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Pembongkaran Pagar Laut Berlanjut dan memisahkan aturan permainan dari konteks. |
| berita-belanja-ulang-minyak | Kemasan MinyaKita Ditertibkan | Direvisi | kemendag-minyakita-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kemasan MinyaKita Ditertibkan dan memisahkan aturan permainan dari konteks. |
| berita-kode-otorisasi | Coretax Alami Kendala Awal | Direvisi | djp-coretax-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Coretax Alami Kendala Awal dan memisahkan aturan permainan dari konteks. |
| berita-subpangkalan-jauh | Tata Kelola LPG 3 Kg Berubah | Direvisi | esdm-lpg-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Tata Kelola LPG 3 Kg Berubah dan memisahkan aturan permainan dari konteks. |
| berita-volume-kampung | MUI Jatim Bahas Sound Horeg | Direvisi | mui-sound-horeg-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang MUI Jatim Bahas Sound Horeg dan memisahkan aturan permainan dari konteks. |
| berita-stiker-bajak-laut | One Piece: Merah Putih Utama | Direvisi | antara-one-piece-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Merah Putih Tetap Utama dan memisahkan aturan permainan dari konteks. |
| berita-suara-ibu-palsu | Kloning Suara Perlu Diwaspadai | Direvisi | ojk-ai-scam-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Kloning Suara Perlu Diwaspadai dan memisahkan aturan permainan dari konteks. |
| berita-qris-haneda | QRIS Jepang Diluncurkan Agustus | Direvisi | bi-qris-jepang-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang QRIS Jepang Diluncurkan Agustus dan memisahkan aturan permainan dari konteks. |
| berita-patroli-terumbu | Konservasi Raja Ampat Ditegaskan | Direvisi | setkab-raja-ampat-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Konservasi Raja Ampat Ditegaskan dan memisahkan aturan permainan dari konteks. |
| berita-komunitas-padel | Padel Menjadi Gaya Hidup | Direvisi | rri-padel-2025 | Mengganti adegan rekaan dengan konteks faktual singkat tentang Padel Menjadi Gaya Hidup dan memisahkan aturan permainan dari konteks. |
| berita-program-kopdes-nota | KOPDES: Mitigasi Tata Kelola | Direvisi | kemenkop-risiko-2025 | Mengganti cerita nota pribadi dengan konteks mitigasi tata kelola Kopdes. |
| berita-program-kopdes-ruko | KOPDES: Usaha Sesuai Potensi | Direvisi | kemenkop-risiko-2025 | Mengganti klaim ruko dan pembeli dengan kebutuhan penyesuaian usaha pada potensi desa. |
| berita-program-kopdes-rapat | KOPDES: Partisipasi Anggota | Direvisi | kemenkop-risiko-2025 | Mengganti rapat kosong rekaan dengan tantangan partisipasi anggota yang disebut Kemenkop. |
| berita-program-kopdes-modal | KOPDES: Kapasitas Pengelola | Direvisi | kemenkop-risiko-2025 | Mengganti stok dan biaya sampel rekaan dengan pelatihan serta pendampingan pengelola. |
| berita-program-mbg-jam | MBG: Waktu Pengolahan Pangan | Direvisi | bgn-keamanan-pangan-2025 | Mengganti kejadian sekolah rekaan dengan risiko pengolahan pangan yang terlalu lama. |
| berita-program-mbg-pemasok | MBG: Kehati-hatian Pemasok | Direvisi | bgn-keamanan-pangan-2025 | Membatasi narasi pada kehati-hatian dan pengawasan saat pemasok MBG berganti. |
| berita-program-mbg-suhu | MBG: Pengawasan Mutu | Direvisi | bgn-keamanan-pangan-2025 | Menghapus batch dan catatan suhu rekaan lalu memakai konteks pengawasan mutu. |
| berita-program-mbg-sanitasi | MBG: SLHS Sebelum Beroperasi | Direvisi | bgn-slhs-2025 | Mengganti kegagalan inspeksi dapur rekaan dengan kewajiban SLHS sebelum operasi. |
| berita-program-ckg-lanjutan | CKG: Edukasi dan Rujukan | Direvisi | kemkes-ckg-2026 | Menghapus hasil pribadi dan biaya perjalanan lalu menjelaskan bentuk tindak lanjut CKG. |
| berita-program-sr-gedung | Sekolah Rakyat: Kesiapan Lokasi | Direvisi | kemensos-sr-kesiapan-2025 | Mengganti hambatan keluarga rekaan dengan data resmi kesiapan 45 lokasi. |
| berita-karhutla-warung-asap | Karhutla: Operasi Terpadu 2025 | Direvisi | bnpb-karhutla-evaluasi-2025 | Menghapus kerugian warung rekaan lalu merangkum unsur operasi pengendalian karhutla. |
| berita-karhutla-kiriman-putar | Karhutla: Evaluasi Operasi 2025 | Direvisi | bnpb-karhutla-evaluasi-2025 | Mengganti gangguan kiriman rekaan dengan evaluasi operasi karhutla 2025. |
| berita-karhutla-awan-tiada | Karhutla: Syarat Awan OMC | Direvisi | bmkg-karhutla-awan-2025 | Membatasi konteks pada syarat awan potensial bagi operasi modifikasi cuaca. |
| berita-karhutla-gambut-kering | Karhutla: Penjagaan Titik Rawan | Direvisi | bmkg-karhutla-awan-2025 | Menghapus ancaman lahan pemain dan biaya pompa lalu menjelaskan penjagaan titik rawan. |
| berita-program-kopdes-panen | KOPDES: Peluncuran Nasional | Direvisi | kemenkop-peluncuran-2025 | Mengganti pembeli dan hasil penjualan rekaan dengan fakta peluncuran 80.081 Kopdes. |
| berita-program-kopdes-ikan | KOPDES: Tahap Pengoperasian | Direvisi | kemenkop-peluncuran-2025 | Menghapus fasilitas dan transaksi ikan rekaan lalu menjelaskan tahap pengoperasian program. |
| berita-program-mbg-sayur | MBG: Petani dalam Rantai Pasok | Direvisi | bgn-pasok-lokal-2025 | Menghapus pesanan sayur pribadi dan mempertahankan fakta pelibatan petani lokal. |
| berita-program-ckg-anggaran | CKG: 73,8 Juta Peserta | Direvisi | kemkes-ckg-2026 | Menghapus penghematan pribadi dan memakai capaian 73,8 juta peserta CKG. |
| berita-program-sr-asrama | Sekolah Rakyat: Rencana Kendal | Direvisi | kemensos-sr-asrama-2025 | Mengubah penerimaan siswa yang tidak terbukti menjadi proyeksi kapasitas Kendal setelah pembangunan. |
| berita-karhutla-patroli-peta | Karhutla: Pemetaan Wilayah Rentan | Direvisi | bmkg-karhutla-omc-2025, bmkg-karhutla-awan-2025 | Menghapus pekerjaan pemetaan berbayar rekaan dan mempertahankan anjuran pemetaan wilayah rentan. |
| berita-program-kopdes-kas | KOPDES: Pemantauan Risiko | Direvisi | kemenkop-risiko-2025 | Menghapus catatan kas rekaan dan memakai pemantauan teknologi sebagai mitigasi risiko. |
| berita-program-kopdes-potensi | KOPDES: Potensi Antardesa | Direvisi | kemenkop-risiko-2025 | Mengganti proposal pemasok rekaan dengan perbedaan potensi antardesa. |
| berita-program-kopdes-grup | KOPDES: Keterlibatan Warga | Direvisi | kemenkop-risiko-2025 | Menghapus grup dan rapat kosong rekaan lalu memakai tantangan partisipasi warga. |
| berita-program-kopdes-stok | KOPDES: Keberlanjutan Usaha | Direvisi | kemenkop-risiko-2025 | Menghapus stok dan pencatatan rekaan lalu memakai risiko keberlanjutan usaha. |
| berita-program-mbg-bekal | MBG: Pengawasan Pasokan | Direvisi | bgn-keamanan-pangan-2025 | Menghapus batch dan bekal keluarga rekaan lalu menjelaskan pengawasan pasokan. |
| berita-program-mbg-rute | MBG: Pengolahan Tepat Waktu | Direvisi | bgn-keamanan-pangan-2025 | Menghapus rute dapur dan biaya pengiriman rekaan lalu menekankan pengolahan tepat waktu. |
| berita-program-mbg-cuci | MBG: Pemeriksaan SLHS | Direvisi | bgn-slhs-2025 | Mengganti pembenahan alat rekaan dengan pihak pemerintah daerah yang memeriksa SLHS. |
| berita-program-mbg-sertifikat | MBG: Masa Perbaikan SPPG | Direvisi | bgn-slhs-2025 | Menghapus urusan dokumen pribadi dan memakai pendampingan serta masa perbaikan SPPG. |
| berita-program-ckg-gigi | CKG: Temuan Kesehatan Gigi | Direvisi | kemkes-ckg-temuan-2025 | Menghapus hasil pemeriksaan pemain dan mempertahankan temuan agregat kesehatan gigi. |
| berita-program-sr-berkas | Sekolah Rakyat: Tahap Verifikasi | Direvisi | kemensos-sr-verifikasi-2025 | Menghapus kepastian kursi keluarga rekaan dan menjelaskan tahapan verifikasi seleksi. |
| berita-karhutla-rak-abu | Karhutla: Operasi Darat | Direvisi | bnpb-karhutla-evaluasi-2025 | Menghapus abu di toko rekaan dan memakai operasi darat sebagai konteks resmi. |
| berita-karhutla-tutup-lapak | Karhutla: Penegakan Hukum | Direvisi | bnpb-karhutla-evaluasi-2025 | Menghapus penutupan lapak rekaan dan memakai penegakan hukum dalam penanganan karhutla. |
| berita-karhutla-pompa | Karhutla: Operasi Udara | Direvisi | bnpb-karhutla-evaluasi-2025 | Menghapus biaya pompa warga rekaan dan memakai operasi udara sebagai konteks resmi. |
| berita-karhutla-ronda-kering | Karhutla: Patroli Saat OMC Terhambat | Direvisi | bmkg-karhutla-awan-2025 | Menghapus ronda pemain dan mempertahankan kebutuhan patroli ketika awan potensial tidak ada. |
| berita-program-kopdes-belanja | KOPDES: Distribusi Kebutuhan Pokok | Direvisi | kemenkop-peluncuran-2025 | Menghapus transaksi kolektif rekaan dan memakai arah distribusi kebutuhan pokok. |
| berita-program-kopdes-kemasan | KOPDES: Pemberdayaan Produsen Desa | Direvisi | kemenkop-peluncuran-2025 | Menghapus pesanan kemasan rekaan dan memakai arah pemberdayaan petani serta nelayan. |
| berita-program-mbg-telur | MBG: Peternak dalam Rantai Pasok | Direvisi | bgn-pasok-lokal-2025 | Menghapus pesanan telur pribadi dan mempertahankan pelibatan peternak secara akuntabel. |
| berita-program-ckg-rutin | CKG: Fokus Tindak Lanjut 2026 | Direvisi | kemkes-ckg-2026 | Menghapus pemeriksaan dan penghematan pemain lalu menjelaskan fokus tindak lanjut 2026. |
| berita-program-sr-buku | Sekolah Rakyat: Konsep Berasrama | Direvisi | kemensos-sr-asrama-2025 | Menghapus buku yang sudah diterima dan memakai konsep berasrama dengan kebutuhan ditanggung negara. |
| berita-karhutla-data-siaga | Karhutla: Pemantauan Cuaca OMC | Direvisi | bmkg-karhutla-omc-2025, bmkg-karhutla-awan-2025 | Menghapus pekerjaan dokumentasi berbayar rekaan dan menjelaskan peran pemantauan cuaca bagi OMC. |

## Verifikasi penerbitan

Lolos 505 tes unit/SQL, 24 skenario browser yang terkait, build web/TypeScript dan empat entrypoint Deno. Pengujian langsung membuka 14 dialog pada kedua domain produksi di laptop dan HP, tanpa error runtime atau overflow horizontal. Seluruh sepuluh aset JavaScript/CSS pada tiap domain cocok dengan build yang diuji. Backend game 20/admin 9 memuat sumber runtime yang sama. Tidak ada migrasi database atau akun uji baru untuk penerbitan ini.

Tayang di [aurvy.ai.id](https://aurvy.ai.id) dan [Cloudflare Pages](https://wni-simulator-1ne.pages.dev), deployment [1497c6f8](https://1497c6f8.wni-simulator-1ne.pages.dev).
