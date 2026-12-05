# Notifikasi undangan room

Undangan room muncul otomatis di dalam website ketika penerima sudah login. Nama pengundang dan kode room ditampilkan bersama tombol **Gabung room** dan **Tolak**. Notifikasi tersedia saat membuka meja, katalog kartu, panduan, atau halaman Teman; fokus keyboard tetap pada kontrol yang sedang dipakai.

- **Gabung room:** memakai username akun untuk bergabung. Setelah berhasil, tampilan kembali ke meja dan undangan dibersihkan. Kegagalan membersihkan undangan tidak membatalkan keberhasilan masuk room.
- **Tolak:** menghapus undangan melalui layanan sosial yang sudah ada.
- **Tutup:** hanya menyembunyikan notifikasi pada sesi browser tersebut. Undangan tetap tersedia di halaman Teman beserta indikator jumlahnya. Pembaruan data dan reload tidak memunculkan kembali undangan yang sama; undangan berbeda tetap dapat muncul.

Satu notifikasi ditampilkan pada satu waktu. Notifikasi bertahan sampai ditutup, ditanggapi, kedaluwarsa atau tidak lagi tersedia. Dialog yang sedang terbuka didahulukan; undangan ditampilkan sesudah dialog ditutup. Pemain yang sudah berada di room tidak otomatis dikeluarkan atau dipindahkan.

Daftar berasal dari snapshot sosial terotorisasi yang sudah tersedia. Pemeriksaan berjalan tiap lima detik saat tidak berada di room, tiap dua detik ketika berada di room, dan saat tab kembali aktif/tersambung. Undangan server berlaku sepuluh menit serta mengikuti validitas pertemanan, lobby, kapasitas dan host yang sudah ada. Perubahan ini hanya pada frontend; tidak memerlukan migration atau layanan notifikasi tambahan.

## Verifikasi dan penerbitan

Lolos 10 tes sosial/SQL, 10 skenario browser, build web dan TypeScript. Pemeriksaan frontend terbitan pada kedua domain memakai state simulasi, tanpa membuat akun Auth atau mengubah pertandingan nyata. Seluruh aset JavaScript/CSS cocok dengan build yang diuji.

Tayang di [aurvy.ai.id](https://aurvy.ai.id) dan [domain Pages](https://wni-simulator-1ne.pages.dev), deployment [4cbfc752](https://4cbfc752.wni-simulator-1ne.pages.dev).
