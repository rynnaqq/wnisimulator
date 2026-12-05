# Kota acak dan akun tanpa pemulihan

Diterbitkan 21 Oktober 2026 ke [aurvy.ai.id](https://aurvy.ai.id) dan [Cloudflare Pages](https://wni-simulator-1ne.pages.dev). Deployment: https://b7bba3a2.wni-simulator-1ne.pages.dev. Entry: /assets/index-CKVHlW-l.js.

- Pertandingan baru memilih 25 kota unik dari 98 kota; kabupaten dikeluarkan.
- Ekonomi mengikuti acuan UMK/UMP 2026 yang disimpan bersama identitas kota dan sumber. Sumber/rumus tersedia pada detail petak. Lihat [katalog upah](CITY-WAGES.md) untuk cakupan UMK dan acuan UMP.
- Nama tujuan fiksi pada kartu, sertifikat, warna provinsi, dan pengecualian Pungli mengikuti papan pertandingan.
- Pendaftaran hanya username/password. Tiga pertanyaan, UI reset, hashing jawaban, RPC recovery, dan aksi reset-password dihapus. Sembilan identitas yang sudah ada serta satu role admin dipertahankan.
- Backend game 16, accounts 5, admin 5. Migration 20261021112628_remove_account_recovery.

Validasi: 406/406 unit/SQL, 61/61 browser (tanpa kegagalan, flaky, atau skip), TypeScript/build web, dan ketiga Deno Edge checks lulus. Sepuluh aset JS/CSS cocok byte demi byte pada kedua domain. CORS kedua domain berhasil; origin tiruan ditolak.

Pemeriksaan produksi memakai dua akun sementara, dua domain, dan satu komputer: daftar tanpa jawaban, reset ditolak, login beda kapitalisasi, 25 kota unik dengan rumus upah, sinkronisasi pemain, refresh, kota baru saat rematch, kemenangan komputer, dan penghentian invalid saat host keluar berhasil. Pembandingan snapshot memperhitungkan pengurutan ulang kunci JSONB. Empat akun/dua room sementara dari kedua percobaan telah dibersihkan dengan pemeriksaan UUID/email/kepemilikan; namespace QA tersisa nol.
