# Menonton pertandingan teman

Di tab **Teman**, teman yang berada dalam pertandingan aktif ditandai **Sedang bermain**. Tombol **Tonton** membuka papan pertandingan, daftar pemain beserta uang dan aset, giliran, dadu, dan kabar dari papan. Tombol **Kembali ke teman** menutup siaran. Jika teman berada di room yang sama dengan pengguna, gunakan tab Meja bermain untuk melihat pertandingan tersebut.

Tampilan penonton menggunakan papan dan animasi yang sama, termasuk zoom, geser pada HP, dan Ikuti pion. Pengaturan kurangi animasi tetap berlaku. Pembaruan diambil setiap dua detik setelah permintaan sebelumnya selesai. Tab browser yang tidak terlihat berhenti mengambil pembaruan; saat kembali terlihat atau koneksi pulih, pembaruan diminta kembali. Kegagalan sementara mempertahankan papan terakhir dengan label menyambung ulang dan tombol coba lagi.

Menonton tidak menambah pemain, mengambil kursi, mengirim heartbeat untuk teman, mengubah giliran, atau keluar dari room sendiri. Chat room dan tindakan pemain tidak tersedia di tampilan penonton. Kartu simpanan, soal/jawaban kuis pribadi, data Admin Abuse, urutan tumpukan kartu, kode room, dan token sesi tidak dikirim kepada penonton. Badge admin hanya muncul mengikuti preferensi publik pemiliknya.

## Akses dan siklus pertandingan

Endpoint `social` menerima perintah `spectate` dengan `friendId` dan, setelah siaran dibuka, `matchId`. Identitas pengguna dan sesi berasal dari klaim JWT yang diverifikasi. Server memvalidasi sesi akun yang masih aktif, hubungan pertemanan yang disetujui, keanggotaan teman, kursi manusia, masa berlaku room, status pertandingan, dan pemilik room yang masih dalam batas koneksi 90 detik pada setiap pembaruan.

RPC `wni_spectate_friend` hanya dapat dipanggil `service_role`, memakai `SECURITY INVOKER` dan `search_path` kosong. Tabel privat dan proyeksi khusus pemain tetap memakai akses sebelumnya. RPC mengembalikan record privat hanya ke Edge Function; `getSpectatorGameView` membuat proyeksi publik tanpa meminjam identitas salah satu pemain. Pilihan tindakan dan tangan penonton selalu kosong.

Penonton terikat ke satu pertandingan. Ketika pertandingan tersebut selesai, penonton yang sudah terhubung menerima hasil terakhir dan nama pemenang, lalu pembaruan berhenti. Rematch tidak diam-diam mengganti siaran; pengguna memilih Tonton lagi dari daftar teman. Teman yang ditonton keluar, room dibatalkan/kedaluwarsa, atau pertemanan dihapus menyebabkan papan ditutup dengan pesan tidak tersedia. Pemilik yang keluar atau melewati batas koneksi sekarang menyerahkan room ke pemain manusia lain; penonton teman yang masih bermain tetap mengikuti pertandingan yang sama setelah pergantian pemilik. Sesi yang tidak valid juga menghapus papan terakhir. Respons yang datang sesudah penonton kembali, mengganti teman, atau mengganti akun diabaikan.

## Implementasi dan verifikasi

- Backend: `packages/social/src/index.ts`, `packages/social/src/types.ts`, proyeksi netral di `packages/game/src/index.ts`, dan migration berakhiran `_friend_spectating.sql`.
- Frontend: `apps/web/src/Spectator.tsx`, `spectator.css`, integrasi `Social.tsx`, validasi protokol di `social-api.ts`, dan label papan untuk penonton.
- SQL/PGlite menguji hak akses, sesi, pertemanan, keanggotaan, kedaluwarsa, koneksi pemilik, pin pertandingan, dan tidak adanya perubahan record/kursi/receipt.
- Pengujian proyeksi memeriksa kartu simpanan, kuis, preferensi badge dan seluruh data admin yang disembunyikan.
- Pengujian browser mencakup desktop/HP, pembaruan papan, koneksi putus, respons terlambat, tab tersembunyi, rematch, hasil akhir, dan room sendiri yang tetap tersimpan.

Bukti rilis dan hasil pengujian tersimpan secara lokal di `.tmp/spectator-final-verification.json`; file ini tidak diterbitkan ke website.
