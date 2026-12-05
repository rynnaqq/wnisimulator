# Pertemanan, chat room, dan pembaruan permainan

Permintaan pemilik, 22 Oktober 2026: tambah pertemanan dan undangan langsung, chat khusus room, modal awal Rp20 juta, minimal dua pemain, konfirmasi pembayaran sewa, kartu hanya dari petak Takdir/Musibah, informasi tujuan setelah roll, dan komputer yang lebih konservatif. Pemilik menjelaskan bahwa “mendarat” adalah pemberitahuan lokasi, tanpa menambahkan tahap gerak baru.

## Alur pemain

- Buka **Teman**, masukkan username akun teman, dan kirim permintaan. Penerima dapat menerima atau menolak. Pertemanan baru aktif setelah diterima.
- Saat berada di lobi dengan kursi kosong, pilih **Undang** pada teman. Undangan berlaku sepuluh menit. Penerima menekan **Gabung room**; server tetap memeriksa room, kursi, dan akun. Pemain harus keluar dari room sebelumnya sendiri sebelum bergabung ke room lain.
- **Chat room** tersedia di panel room sejak lobi. Pesan hanya terlihat bagi anggota room, berisi maksimal 500 karakter, dan menampilkan 50 pesan terbaru. Teks pesan ditampilkan sebagai teks biasa. Chat tidak mengubah versi permainan atau mengambil kunci tindakan giliran.
- Daftar pertemanan dan pesan tersimpan di Supabase. Pembaruan dipantau saat tab terlihat, setiap dua detik di room atau lima detik di luar room. Permintaan masuk dan undangan ditandai pada tombol Teman.

## Aturan pertandingan

Pertandingan baru menerima 2–5 kursi manusia/komputer. Setiap pemain mulai dengan Rp20.000.000. Tombol bermain sendiri membuat satu kursi komputer; pemilik dapat menambah komputer sampai lima kursi. Pertandingan tersimpan mempertahankan saldo yang sudah dimainkan.

Komputer menyisakan cadangan tunai Rp5.000.000 ketika mempertimbangkan pembelian dan pembangunan, menggantikan Rp1.500.000. Komputer memilih dari aksi legal di proyeksinya sendiri dan tidak membaca urutan dek, tangan pemain lain, atau kunci jawaban kuis.

Popup dadu menampilkan tujuan berdasarkan jumlah dadu dan arah pemain, nama kota dari snapshot pertandingan, serta pemilik/sewa atau efek petak. Sesudah pion berjalan, kabar mendarat tetap terbaca walaupun server sudah meneruskan giliran. Jurnal mendarat terpisah dari antrean kartu dan putusan Pengadilan.

Mendarat di properti pemain lain membuka tagihan sewa. Uang belum berpindah sebelum **Konfirmasi bayar sewa**. Menutup popup tidak membatalkan tagihan; tombol tindakan membuka kembali rinciannya. Nominal, penerima, dan versi divalidasi server. Jika uang kurang, konfirmasi membuka alur likuidasi/bangkrut. Jika pemilik dipenjara atau sudah tidak aktif, penerima sewa adalah Negara. Menyerah tidak membiarkan tagihan menggantung.

Kartu baru hanya ditarik ketika pion mendarat pada Takdir atau Musibah. Dadu kembar tidak memberi kartu tambahan pada petak biasa. Kartu simpanan yang sudah diperoleh tetap dapat digunakan, dan efek kartu yang secara eksplisit memindahkan pion serta menjalankan petak tujuan tetap berlaku.

## Penyimpanan dan pemasangan

Terapkan migration `20261022221511_social_features.sql` setelah migration yang sudah ada, lalu terbitkan Edge Function `social` dengan autentikasi pengguna. Gunakan import map `supabase/functions/game/deno.json` dan daftar `ALLOWED_ORIGINS` yang sama seperti fungsi `game`. Fungsi `game` dan `admin` juga harus diterbitkan ulang untuk menyertakan aturan baru. Frontend dibangun dengan `npm run build:web` dan diterbitkan sebagai berkas statis di Cloudflare Pages.

Semua tabel sosial berada di `wni_private`, menggunakan RLS, dan tidak diberi akses browser. RPC sosial hanya dapat dipanggil service role, memeriksa managed session aktif dan keanggotaan room, serta mendeduplikasi ID permintaan. Riwayat chat tidak berisi informasi privat permainan. Penghapusan akun/room membersihkan data terkait melalui foreign key; fitur ini tidak mengubah role admin atau kredensial akun yang ada.

## Verifikasi

Pengujian mencakup saldo awal dan dua kursi, undangan dan penerimaan teman, privasi chat dan teks berbahaya, duplikasi aksi, konfirmasi sewa sebelum pembayaran, likuidasi, pemilik keluar, kartu petak tanpa bonus kembar, arah gerak, sambung ulang, serta alur HP/laptop.

Verifikasi lokal selesai: 501 pengujian aturan/SQL dalam 41 berkas lulus. Semua 76 skenario browser terverifikasi: 70 lulus pada run lengkap, lalu enam pemeriksaan saldo lama disesuaikan dengan modal baru dan lulus saat dijalankan ulang. TypeScript, build web, dan empat entrypoint Deno lulus. Berkas statis diperiksa agar tidak memuat environment privat atau bank jawaban kuis.

Review independen menemukan dan memperbaiki kasus membership tertinggal: pembacaan chat kini mensyaratkan kursi manusia yang masih tercatat di room, selain baris membership. Regresi membuktikan pemain yang sudah dikeluarkan tidak bisa membaca atau mengirim pesan; replay permintaan lama juga menghitung ulang akses saat ini. Bukti lokal ada di `.tmp/social-local-verification.json`.

## Rilis produksi — 23 Oktober 2026

Migration `20261022221511_social_features` sudah diterapkan. Backend aktif: `game` 19, `admin` 8, `accounts` 5, dan `social` 1. Function game/admin/social memerlukan JWT; pendaftaran tetap tersedia sebelum login. Pemeriksaan hosted memastikan enam tabel sosial memakai forced RLS, tidak memiliki grant browser, serta RPC hanya dapat dijalankan service role. Advisor tidak menambah peringatan keamanan; pemberitahuan INFO tentang tabel privat tanpa policy memang mempertahankan akses browser yang ditolak.

Cloudflare Pages deployment **https://f3e84947.wni-simulator-1ne.pages.dev** diterbitkan ke **https://aurvy.ai.id** dan **https://wni-simulator-1ne.pages.dev**. Entry `/assets/index-D_urM3vb.js` dan sepuluh aset JavaScript/CSS pada masing-masing domain cocok byte demi byte dengan build teruji. Dua belas pemeriksaan CORS mencakup kedua origin untuk empat function serta penolakan domain tiruan.

Chrome hosted pada 360×740 dan 1366×768 memverifikasi permintaan/terima teman, undangan lalu gabung, chat teks biasa tanpa eksekusi HTML, deduplikasi pesan, penolakan baca/kirim bagi teman yang belum masuk room, pertandingan dua manusia dengan saldo Rp20 juta, tujuan dadu sesuai snapshot kota, serta sewa yang belum berpindah sebelum konfirmasi. Muat ulang mempertahankan tagihan; replay pembayaran hanya mengurangi/mengredit uang sekali. Dadu kembar di tanah biasa tidak menarik kartu, snapshot kota/harga tetap sama, dan pemilik keluar membatalkan pertandingan serta menutup akses chat. Tidak ada error browser atau overflow horizontal.

Percobaan hosted pertama mencapai pemeriksaan sewa lalu terhenti pada pembaca pembungkus respons SQL alat uji; pembaca diperbaiki dan seluruh alur diulang sampai lulus. Lima identitas sementara dan dua room dari kedua percobaan dihapus setelah logout global dan pemeriksaan UUID/email/pemilik yang tepat. Tidak ada sesi atau data sosial pengujian tersisa. Sepuluh profil asli dan satu admin tetap ada. Bukti privat disimpan di `.tmp/social-release.json`, `.tmp/social-live-smoke.json`, dan `.tmp/social-cleanup.json`.
