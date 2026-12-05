# Giliran terlewati otomatis dan kartu program Indonesia

Diterbitkan 21 Oktober 2026 ke [aurvy.ai.id](https://aurvy.ai.id) dan [Cloudflare Pages](https://wni-simulator-1ne.pages.dev). Deployment: https://3d30ff31.wni-simulator-1ne.pages.dev. Entry: /assets/index-8fPvwkT2.js.

- Server langsung melewati pemain yang mendapat efek skip saat jatah gilirannya tiba, termasuk beberapa pemain berurutan dan Planet Bekasi. Kembali dari Bekasi tidak memicu petak, gaji atau kartu baru. Setiap skip tetap menghitung durasi efek global dan perpindahan ronde.
- Checkpoint skip pertandingan lama dipulihkan sekali dalam jalur commit CAS yang sama. Keputusan kartu, pilihan, pembelian, Lapas dan utang yang sedang berjalan tetap diselesaikan. Admin skip tetap berlaku untuk jatah berikutnya dan tidak menambah pengumuman publik.
- Tambahan 40 kartu: 20 per dek, masing-masing 14 negatif dan enam positif. Total 280: 140 Takdir dan 140 Musibah, masing-masing 98 negatif/42 positif. Semua 240 mekanik kartu lama dipertahankan.
- KOPDES, MBG, Cek Kesehatan Gratis, Sekolah Rakyat, serta karhutla mendapat skenario positif dan negatif pada kedua dek. Dua belas sumber resmi ditambahkan; katalog kini memuat 39 referensi. Rincian tanggal dan batas konteks tersedia di [catatan sumber](CARD-NEWS-SOURCES.md). Kejadian pribadi dan nominal adalah fiksi permainan.
- Kartu tambahan masuk saat pertandingan baru dibuat. Susunan dek tersimpan tidak disisipi kartu di tengah permainan.
- Backend game 17, admin 6, accounts 5. Tidak diperlukan migrasi database.

Validasi: **453/453 pengujian unit/SQL** dalam 36 berkas, **64/64 pengujian browser** tanpa kegagalan/flaky/skip, TypeScript, build web, dan pemeriksaan ketiga Deno Edge Function lulus. Seluruh sepuluh aset JS/CSS cocok byte demi byte pada kedua domain. Kedua domain lolos preflight; origin tiruan ditolak.

Pemeriksaan produksi memakai akun sementara pada laptop dan HP, dengan dua manusia dan satu komputer: login, katalog 280 kartu, resume legacy skip sekali, kembalinya Bekasi, popup/pilihan kartu KOPDES dengan pembayaran Rp400.000, satu tarikan kartu, perpindahan melewati dua pemain tanpa klik, snapshot kota dan harga UMK/UMP yang sama, reload, kemenangan komputer, rematch, serta host keluar membatalkan permainan berhasil. Empat akun dan dua room dari dua percobaan uji sudah dibersihkan setelah logout global. Sembilan profil asli dan satu role admin tetap ada.

Percobaan produksi pertama berhenti karena skrip uji menekan kontrol di belakang popup dadu. Selector skrip diperbaiki agar menekan konfirmasi pada popup; tidak diperlukan perubahan aplikasi. Timeout jaringan saat verifikasi publikasi ditangani dengan mengulang verifikasi, tanpa publikasi ulang. Hasil akhir diperiksa pada deployment yang sama.
