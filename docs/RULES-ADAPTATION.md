# Register Adaptasi Aturan WNI Simulator

Versi aturan digital: `adaptasi-2026.10`. Dokumen sumber utama adalah *Analisis Lengkap WNI Simulator Hecticholic*, bukan buku aturan atau pindai seluruh komponen. Label `pdf` pada data berarti nama atau efek pokok disebut dalam analisis; label itu tidak menyatakan seluruh angka pada entri tersebut terlihat di komponen asli. Label `original` dan `reconstruction` menandai isi baru agar permainan digital lengkap dan dapat berakhir.

## Papan dan ekonomi

Papan adalah loop 40 petak dengan 25 properti dan 15 petak khusus. Empat sudut adalah Gajian (0), Lapas (10), Pungli (20), dan Pengadilan (30). Planet Bekasi berada di luar loop. Papan referensi lama tetap tersedia untuk pertandingan tersimpan. Pertandingan baru memilih 25 kota dari katalog 98 kota Indonesia (93 kota otonom dan lima kota administrasi Jakarta), tanpa kabupaten. Pilihan dan posisi berbeda tiap pertandingan.

Nilai sumber yang dipertahankan sebagai nilai referensi: Medan Rp850.000; Padang dan Lampung Rp1.500.000; Pontianak Rp2.000.000, Rumah Subsidi Rp350.000, Rumah OKB Rp500.000, dan sewa level 1 Rp1.000.000; Palangkaraya Rp2.000.000; Manado dan Makassar Rp2.500.000; biaya Rumah Subsidi Manado dan Gorontalo Rp500.000; sewa kosong Makassar Rp700.000; Jakarta dan Surabaya Rp4.000.000; Yogyakarta Rp3.000.000 dan sewa kosong Rp1.200.000. Semua harga, sewa, dan biaya bangunan lain dalam `packages/content/src/index.ts` adalah rekonstruksi. Pembacaan Pontianak Rp350.000 dipilih dari rentang Rp350.000–390.000 yang dicatat analisis.

Sejak 21 Oktober 2026, server mengambil 25 kota berbeda dari katalog nasional dengan partial Fisher–Yates setelah pengocokan dek. Identitas, UMK/UMP 2026, sumber, dan harga disimpan saat mulai pertandingan. Harga tanah = 75% acuan upah, dibulatkan ke Rp50.000 terdekat; sewa kosong/Subsidi/OKB = 25%/50%/80% harga tanah, biaya Subsidi = 25% dan upgrade OKB = 35%, masing-masing dibulatkan ke Rp10.000 terdekat. UMP dipakai dan diberi label sebagai acuan provinsi jika UMK kota belum tersedia pada katalog. Pembelian, sewa, bangunan, likuidasi, penyitaan, komputer, dan seluruh tampilan menggunakan snapshot yang sama. Refresh/sambung ulang tidak mengacak ulang; pertandingan lama tanpa data kota memakai nama dan ekonomi tersimpannya. Nama tujuan fiksi kartu dan petak bebas Pungli mengikuti identitas yang dipilih; sitasi berita tidak diganti. Ini adaptasi permainan, bukan harga properti dunia nyata. Detail sumber: CITY-WAGES.md.

Semua nominal adalah rupiah bilangan bulat aman. Pertandingan baru dimulai dengan Rp20.000.000 per warga dan menerima 2–5 kursi manusia/komputer. Negara mempunyai buku kas tanpa batas kredit; saldo `stateCash` dapat negatif saat membayar hadiah dan hanya berfungsi sebagai audit neto.

## Urutan giliran

Satu giliran berjalan sebagai: pembatas awal → pilihan dadu tersimpan → lempar dadu server dan informasi tujuan → konfirmasi atau Main Dukun → gerak dan kabar mendarat → Gajian dan jendela bangun → akibat lokasi → konfirmasi sewa jika ada → rangkaian kartu/utang → otomatis pindah ke pemain berikutnya. Tidak ada tombol konfirmasi Akhiri giliran. Semua keputusan nyata dan tagihan tetap diselesaikan dahulu. Setiap aksi yang diterima menaikkan `version` tepat satu.

Pewaris harus dipakai sebelum lemparan dan menambah dadu ketiga. Main Dukun dipakai sesudah hasil terlihat dan mengubah satu dadu satu kali. Seluruh dadu menambah gerak. Dadu kembar tidak memberi giliran atau kartu ekstra. Setelah bebas dari Lapas lewat kuis sejarah, pemain mendapat pilihan lemparan gerak biasa pada giliran yang sama.

Atas pilihan pemilik pada 22 Oktober 2026, kartu baru hanya ditarik saat mendarat pada Takdir atau Musibah. Bonus Takdir dari dadu kembar pada petak biasa dihapus. Perlindungan atau pembatalan kartu tidak menghasilkan tarikan pengganti. Kartu simpanan yang sudah diperoleh tetap dapat digunakan; perpindahan yang secara eksplisit menjalankan petak lain tetap mengikuti efek kartunya.

Sewa tanah pemain lain harus dikonfirmasi melalui tagihan yang menampilkan kota, pemilik, nominal, dan penerima sebelum uang berpindah. Menutup popup tidak menghapus kewajiban. Uang tidak cukup mengikuti likuidasi/bangkrut yang biasa, dan pembayaran tetap divalidasi serta dideduplikasi server. Lihat [fitur sosial dan aturan baru](SOCIAL-AND-GAMEPLAY.md).

Gaji Rp1.000.000 dan kenaikan hitungan putaran hanya terjadi saat pion secara fisik melintasi indeks 0 searah jarum jam. Gerak mundur, perpindahan kartu, pertukaran posisi, dan tol tidak memberi gaji. Jendela bangun terjadi sebelum akibat lokasi. Adaptasi digital membatasi satu kenaikan tingkat per properti pada setiap jendela, tetapi beberapa properti berbeda boleh dibangun bila uang cukup.

Arus Balik dan Awas Ada Boomers berlangsung selama sejumlah akhir giliran pemain aktif saat efek dimulai, yaitu satu putaran meja penuh. Urutan pemain tidak berbalik; hanya arah gerak pion yang berubah. Durasi tetap berkurang bila giliran dilewati.

## Lokasi khusus

Tol memungut Rp500.000 lalu memindahkan pion ke gerbang tol berikutnya searah urutan papan. Ini adalah “satu hop”: gerbang tujuan tidak memungut lagi, tidak memindahkan lagi, dan tidak memberi gaji. Properti yang berubah permanen menjadi tol memakai aturan sama.

Pajak adalah Rp500.000 per sertifikat, tanpa menghitung tingkat bangunan. Pungli Rp1.000.000 dan gratis bagi pemilik sertifikat petak 27 (Bandung pada papan referensi; nama kota acak pada pertandingan baru). Pengadilan memakai satu dadu: 5–6 menerima Rp1.000.000; 3–4 membayar Rp1.500.000 dan masuk Lapas; 1–2 kehilangan setengah uang tunai (dibulatkan turun) dan masuk Lapas.

Di Lapas pemain menjalani kuis sejarah Indonesia: satu jawaban benar langsung membebaskan dan memberi lemparan gerak pada giliran yang sama. Server memilih soal dan mengacak empat pilihannya dari bank 50 soal singkat. Satu pemain tidak mendapat soal yang sama sebelum seluruh bank terpakai. Maksimal tiga kesempatan; jawaban salah atau batas sepuluh detik menghabiskan satu kesempatan. Waktu mulai saat pemain membuka soal, berhenti pada hasil, dan baru dimulai lagi saat soal berikutnya dibuka. Batas waktu disimpan server; refresh atau sambung ulang tidak mengulangnya. Setelah tiga kegagalan, pemain wajib membayar Rp1.500.000, dibebaskan, dan mengakhiri giliran tanpa gerak. Jika uang kurang, berlaku proses likuidasi biasa. Jawaban benar dan sumber baru ditampilkan sesudah percobaan. Soal aktif dan hasil hanya diproyeksikan ke pemain yang bersangkutan; bank jawaban tetap di server. Komputer memilih dari opsi legal tanpa kunci jawaban. Sewa properti pemain yang sedang dipenjara dibayar kepada Negara. Menu dadu Lapas dari pertandingan tersimpan ditingkatkan menjadi menu kuis saat disambungkan ulang.

Planet Bekasi menyimpan posisi terakhir, menaruh pion di posisi luar papan `-1`, melewatkan tepat satu giliran secara otomatis, lalu mengembalikannya tanpa memicu lokasi. Semua efek lewati giliran dikonsumsi server saat jatah giliran berikutnya tiba. Pemain tidak perlu menekan tombol lewati; pemain terlewati berturut-turut langsung diteruskan hingga ada keputusan yang bisa dimainkan. Setiap giliran terlewati tetap mengurangi durasi efek global. Pilihan/utang yang sedang berjalan diselesaikan dahulu.

## Kartu, STOP, dan dek

Tersedia 120 Takdir dan 120 Musibah, masing-masing 84 negatif dan 36 positif. Seluruh 63 kartu awal dipertahankan: 14 Takdir dan delapan Musibah dari deskripsi PDF, serta 26 Takdir dan 15 Musibah orisinal dalam `docs/CARD-RESEARCH.md`. Sebanyak 177 skenario tambahan mengikuti tema berita dengan referensi bertanggal di `docs/CARD-NEWS-SOURCES.md`. Semua efek lempar dadu mencakup hasil 1–6; hasil yang tidak disebut sumber menjadi “tidak ada efek”.

Kartu STOP dipisahkan secara privat. Setelah setiap pemain yang masih aktif menyelesaikan dua lintasan fisik searah jarum jam, sisa dek biasa, buangan, dan kartu STOP dikocok bersama. Pemain bangkrut tidak menahan aktivasi. Kartu simpan non-STOP tidak berada dalam buangan sampai dipakai, sehingga tidak dapat tergandakan saat dek didaur ulang. Saat dek habis, buangan dikocok menjadi dek baru.

Penyesuaian kartu yang datanya tidak lengkap:

- Baterai Sekarat menjadi pilihan deklaratif. Di atas 50% tetap aman sesuai sumber; 50% atau kurang membayar Rp250.000 sebagai penalti rekonstruksi.
- Gubernur Foya-Foya, Tambang Ilegal, SBMPTN, Digoreng Netizen, Pemilu, Kena Hoaks, Pejabat Groundbreaking, Macet Total, dan Salah Masuk Tol mempertahankan angka pemicu yang diketahui. Hasil lain tidak berefek.
- Awas Ada Boomers memakai semua hasil ganjil (1, 3, 5), mengikuti teks “hasil ganjil” pada analisis; angka 5 adalah contoh yang terlihat.
- Kena Hoaks memakai kerugian maksimum Rp2.500.000 pada hasil 1. Besaran cabang lain tidak tersedia, sehingga cabang lain aman.
- Bedah Rumah hanya menaikkan Rumah Subsidi ke Rumah OKB. Gubernur Foya-Foya memberikan Rumah OKB langsung pada properti kosong atau meng-upgrade Rumah Subsidi, mengikuti contoh PDF. SBMPTN menurunkan satu tingkat bangunan.
- “Bonus dadu” pada Tumpangan Pulang dan Jalur Sepi memakai mekanik Pewaris (dadu gerak ketiga), bukan membuat tipe simpanan baru.
- Teman Rekomendasi, Bareng ke Stasiun, dan Grup Warga Sigap tidak memberi hadiah ke target lain. Hadiah diri/perisai dipertahankan. Ini menghindari pilihan target sosial tambahan yang tidak ada dalam DSL sumber; teks kartu menandai perubahan.
- Konsep baru bernama Macet Total diganti menjadi **Komuter Tiga Jam** agar tidak bertabrakan dengan Musibah PDF.
- Reshuffle Kabinet hanya merotasi pion aktif di papan utama; pion di Planet Bekasi tetap di sana. Audit 220 kartu lama memperjelas 127 naskah serta mengoreksi referensi tanpa mengubah nominal atau data mekanisnya. Dua puluh kartu viral dan 40 kartu program/karhutla melengkapi katalog menjadi 280. Lihat [tinjauan makna kartu](CARD-MEANING-REVIEW.md).

## Kepemilikan, utang, dan akhir permainan

Properti Negara tidak dapat dibeli. Sewa tetap memakai tingkat bangunan terakhir, kecuali penyitaan kartu meratakan tingkat menjadi 0. Penyitaan bertanda tol bersifat permanen. Tidak ada perdagangan sukarela.

Saat kas kurang, akibat berikutnya tetap berada dalam antrean dan debitur mendapat keputusan likuidasi. Semua bangunan harus dijual lebih dahulu, satu tingkat per aksi, senilai 50% biaya tingkat tersebut. Setelah tidak ada bangunan, tanah dapat dijual 50% harga beli dan menjadi milik Negara. Pembayaran baru dituntaskan setelah kas cukup, sehingga sisa kas tetap benar. Pemain boleh memilih bangkrut kapan saja dalam keputusan utang; sisa kas dibayar kepada kreditur yang masih aktif atau Negara, semua aset menjadi milik Negara, dan efek milik pemain itu dibuang dari antrean.

Pemain aktif juga boleh mengundurkan diri di luar gilirannya. Pengunduran diri memakai penyelesaian aset yang sama dan tidak mengambil alih keputusan pemain yang sedang berjalan. Saat hanya satu pemain aktif tersisa, permainan selesai. Negara dicatat sebagai peringkat pertama dalam lelucon hasil; penyintas adalah pemenang mesin dan tampil sebagai peringkat kedua. Urutan eliminasi disimpan untuk peringkat lainnya.

## Privasi dan keputusan daring

`getGameView` tidak mengirim urutan dek, kartu STOP, buangan, antrean efek, konteks internal, atau tangan lawan. Pemain melihat tangan sendiri dan jumlah kartu lawan. Opsi keputusan hanya dikirim kepada `decision.playerId`; pemain lain tetap melihat judul, deskripsi, dan informasi giliran. Semua target dan pilihan tersimpan sebagai opsi `GameAction`, sehingga klien dapat menggambar kontrol generik dan tidak dapat memilih atas nama pemain lain.

