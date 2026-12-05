# Secret Admin Abuse dalam pertandingan

Admin terverifikasi yang masih aktif sebagai pemain dapat membuka kontrol Admin Abuse dari meja permainan. Hak ini diperiksa ulang pada backend menggunakan role privat dan sesi aktif, terpisah dari status pemilik room. Pemain biasa, komputer, admin di room lain, serta admin yang sudah bangkrut tidak dapat menjalankan kontrolnya.

Mode harus diaktifkan terlebih dahulu. Kontrol, label mode, perlindungan/dadu yang disiapkan, dan riwayat tindakan hanya dikirim kepada admin yang berhak. Pemain biasa tidak menerima pengumuman, popup, penanda mode, atau riwayat Admin Abuse. Perubahan uang, posisi, dan hasil dadu tetap disinkronkan sebagai keadaan permainan. Menonaktifkan mode menghapus perlindungan dan pengaturan dadu yang belum terpakai; perubahan uang dan tindakan yang sudah terjadi tetap berlaku. Riwayat privat tetap tersimpan.

Admin dapat membuka ikon akun lalu mengubah **Tampilkan badge admin**. Pilihan ini tersimpan pada akun dan berlaku saat login kembali atau memakai perangkat lain. Menyembunyikan badge menghapus lencana dari profil serta daftar pemain; hak panel admin dan Secret Admin Abuse tetap aktif. Pengaturan tampilan tidak memberi hak admin kepada akun biasa.

| Tindakan | Perilaku |
| --- | --- |
| Tambah uang | Tambahkan Rp1–100.000.000 ke satu pemain aktif. Bank Negara mencatat selisihnya. Bantuan kepada debitur menyelesaikan tagihan jika saldo sudah cukup. |
| Kurangi uang | Kurangi paling banyak sebesar uang tunai pemain; saldo tidak menjadi negatif dan tidak membuat tagihan baru. |
| Bebas pajak | Abaikan pajak petak sampai pemain melewati Gajian lagi secara fisik searah jarum jam. Tidak membebaskan sewa, tol, Pungli, atau denda. |
| Kebal semua kartu | Abaikan efek Takdir dan Musibah, termasuk pengaruh kartu lawan, sampai melewati Gajian lagi. Efek positif juga dilewati. Tidak mengembalikan akibat yang sudah selesai diterapkan. |
| Atur dadu berikutnya | Pilih konteks gerak, kartu, atau Pengadilan dan angka 1–6. Berlaku satu lemparan baru pada konteks tersebut; hasil yang sudah ditampilkan tidak diganti. Pewaris tetap menggunakan dadu ketiga. Lapas memakai kuis sejarah, sehingga tidak menawarkan pengaturan dadu Lapas baru. |
| Bebas Lapas | Lepaskan status dipenjara tanpa mengulang efek petak atau memindahkan giliran pemain lain. |
| Lewati satu giliran | Tambahkan satu giliran terlewat pada pemain yang dipilih. Saat jatahnya tiba, server langsung melewatinya tanpa klik. Tidak mengambil alih keputusan yang sedang berjalan. |
| Hapus efek admin | Hapus perlindungan dan dadu terjadwal pemain yang dipilih. Uang dan akibat yang sudah terjadi tetap berlaku. |

Perpindahan kartu, tol, dan gerak mundur tidak dihitung sebagai melewati Gajian. Menyegarkan halaman atau sambung ulang mempertahankan efek. Pertandingan baru/rematch memulai mode dalam keadaan mati. Aturan pemilik room keluar tetap membatalkan pertandingan tanpa pemenang.

Tagihan kartu baru menyimpan asal kartunya, sehingga perlindungan dapat membatalkan bagian yang belum terselesaikan. Tagihan yang sudah tersimpan sebelum pembaruan dan tidak mempunyai informasi asal tetap dibayar; sistem tidak menebak dari kartu terakhir karena tagihan itu mungkin sewa, pajak, atau denda yang lain.

Setiap perubahan memakai versi pertandingan, commit atomik yang sama dengan permainan, dan receipt idempoten agar pengiriman ulang tidak menggandakan uang. Data privat juga disaring saat membaca simpanan lama, memulihkan sambungan, dan mengambil proyeksi Realtime. Admin Abuse tersedia pada mode akun Supabase; mode tamu lokal tidak menyediakan role admin.
