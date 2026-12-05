# Room berlanjut setelah pemilik keluar

Pemilik yang menekan **Keluar ruang** atau **Keluar akun** mengikuti aturan menyerah yang sama dengan pemain lain. Pertandingan tidak dibatalkan. Pemain yang masih ada melanjutkan sampai tersisa satu pemenang; jika sebelumnya hanya dua pemain aktif, penyerahan langsung menentukan pemenang yang tersisa.

Kepemilikan room berpindah ke pemain manusia yang masih duduk di room. Server mengutamakan pemain aktif yang terhubung, kemudian pemain manusia lain menurut urutan kursi. Kepemilikan hanya memberi kontrol room seperti memulai pertandingan, mengatur komputer di lobby, dan membuka rematch; tidak memberi hak admin akun.

Pemilik yang terputus mendapat waktu 90 detik untuk tersambung kembali. Setelah tenggang habis, pemilik dianggap menyerah dan kepemilikan dipindahkan. Putus sementara sebelum batas tersebut tidak menghilangkan kursi. Perpindahan juga berlaku di lobby sehingga pemain lain tetap bisa berkumpul dan memulai permainan.

Menyerah diselesaikan oleh engine permainan, termasuk uang, aset, kartu simpanan, tagihan, keputusan yang sedang menunggu, dan kuis Lapas. Pemain yang keluar dihapus dari membership dan proyeksi room. Sesi atau permintaan lama tidak dapat mengembalikan kursi maupun kontrol pemilik. Giliran komputer dan timer kuis mengikuti kondisi pertandingan setelah perubahan.

Jika semua pemain manusia telah keluar, room dibersihkan. Komputer tidak mendapat kepemilikan atau hak kontrol room. Tombol **Akhiri meja** tetap merupakan tindakan tersendiri yang meminta konfirmasi untuk menutup permainan tanpa pemenang.

Backend online menerapkan pergantian pemilik dalam commit database yang atomik, dengan pengecekan revisi dan izin yang sama. Host baru harus pemain manusia yang sudah berada di room; host lama harus dilepas. Pergantian sembarang host yang masih duduk, host komputer, penambahan akun lain, serta perubahan role manusia/komputer ditolak. Akses chat dan penonton tetap mengikuti membership/pertemanan dan pemilik room yang sekarang.

Server Socket.IO lokal menggunakan aturan kelanjutan yang sama, menyimpan pergantian sebelum menyiarkan kondisi baru dan membatalkan timer pemilik lama. Perubahan tampilan hanya menjelaskan aturan baru; ukuran papan, kartu, dan ekonomi tidak berubah.

Hasil pengujian dan bukti rilis tersedia secara lokal di `.tmp/host-final-verification.json`, bukan bagian website publik.
