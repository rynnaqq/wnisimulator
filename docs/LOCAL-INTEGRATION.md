# Website dan game di localhost

Dari PowerShell, jalankan:

```powershell
cd "C:\Users\M S I\Documents\WNI Simulator"
npm.cmd run dev:integrated
```

Buka **http://127.0.0.1:8788** setelah pesan `Website + game siap` muncul. Biarkan terminal berjalan. Tekan **Ctrl+C** untuk menghentikan ketiga layanan. Gunakan Node.js 24 atau lebih baru; dependensi kedua folder harus sudah terpasang.

Website tampil terlebih dahulu. Selesaikan atau lewati story untuk menampilkan tombol **WNI SIMULATOR** di kanan bawah. Tombol membuka pemberitahuan beta dan input kode. Gunakan kode yang sudah disepakati; nilainya hanya dibaca server dari konfigurasi privat, tidak ditulis dalam dokumentasi atau bundle browser. Link `/game/` tanpa sesi mengarahkan kembali ke website.

Mode bawaan menjalankan server game lokal dengan nama pemain tamu, ruang privat, komputer, multiplayer, dan pemulihan kursi. Tidak diperlukan akun cloud untuk mode ini. Admin website tetap memakai autentikasi website yang sudah tersedia.

## Data dan layanan

| Layanan | Alamat |
| --- | --- |
| Pintu masuk website dan game | `http://127.0.0.1:8788` |
| Next.js internal | `http://127.0.0.1:3000` |
| Server game internal | `http://127.0.0.1:3001` |

Semua layanan hanya mendengarkan loopback. Gunakan pintu masuk port 8788 agar cookie, origin form, dan koneksi game konsisten. Socket.IO polling dan WebSocket melewati pemeriksaan beta.

Saat pertama dijalankan, SQLite website disalin secara konsisten ke `.data/integration/website.sqlite`. Database lokal gabungan yang sudah ada tidak ditimpa pada proses berikutnya. Ruang game disimpan dalam `.data/integration/rooms.json`; pembatasan percobaan beta dalam `.data/integration/beta.sqlite`. File upload website tetap memakai `../Website/public/uploads`.

CMS, pengaturan, brief, inbox, role, dan upload memakai implementasi lokal website. Turnstile, email Resend, serta analytics eksternal dinonaktifkan hanya pada proses lokal ini; brief tetap tersimpan dan notifikasi menunggu konfigurasi. Beberapa gambar/media website yang berasal dari host eksternal tetap memerlukan internet.

Secret dibaca dari environment proses atau `.dev.vars` yang diabaikan Git. Konfigurasi integrasi privat yang sudah tersedia dapat dipakai sebagai fallback. Jangan memindahkan `.env*`, `.dev.vars*`, `.tmp`, atau `.data` ke asset publik.

## Pilihan perintah

Setelah build game pertama, startup berikutnya dapat melewati build:

```powershell
npm.cmd run dev:integrated -- --skip-game-build
```

Next.js mendukung perubahan langsung saat pengembangan. Game disajikan dari build statis yang dilindungi beta; jalankan ulang tanpa `--skip-game-build` setelah mengubah source game.

Jika port dipakai aplikasi lain, pilih ketiga port yang berbeda:

```powershell
npm.cmd run dev:integrated -- --port=8789 --website-port=3100 --game-port=3101
```

Mode opsional `--game-backend=supabase` memakai konfigurasi akun cloud game yang sudah tersedia dan membutuhkan internet. Mode ini membangun ulang frontend game untuk backend tersebut. Mode bawaan `socket` tetap sepenuhnya lokal untuk server dan penyimpanan game.

## Verifikasi

Dengan aplikasi gabungan berjalan pada port bawaan:

```powershell
node scripts/verify-local.mjs
npx.cmd vitest run tests/local-gateway.test.ts
```

Verifikasi lokal menggunakan database salinan dan membersihkan record CMS, akun editor, brief, serta file upload yang dibuatnya sendiri. Screenshot dibuat sebelum input kode diisi. Nilai kredensial tidak dicetak. Laporan privat berada di `.tmp/local-verification.json`.

Jika pemeriksaan terputus setelah sebagian kelompok lulus dan record ujinya sudah dibersihkan, `node scripts/verify-local.mjs --resume` melanjutkan kelompok yang belum selesai tanpa mengulang seluruh pengujian form.

Pada 19 Oktober 2026, ketujuh kelompok verifikasi lokal lulus: route website, CMS/peran, brief/idempotensi, upload tepat 5 MiB, gerbang beta, dua pemain dengan komputer serta reconnect, dan pemindaian nilai privat pada file publik. Tes browser launcher lulus 3/3; unit test website 96/96 dan game/tooling 212/212; TypeScript kedua proyek lulus. Pengalihan form native juga diperiksa tetap memakai origin gateway.

Deploy gabungan Cloudflare belum selesai karena batas CPU Workers Free pada SSR Next.js. Produksi sementara dikembalikan ke game lama; riwayat deployment tetap dipertahankan. Lihat [status Cloudflare](CLOUDFLARE-INTEGRATION.md).
