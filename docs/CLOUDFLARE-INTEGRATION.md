# Integrasi website dan WNI Simulator

Pembaruan game 20 Oktober 2026 tetap memakai frontend Pages mandiri dan backend Supabase, tersedia di **https://aurvy.ai.id** dan **https://wni-simulator-1ne.pages.dev**. Ketiga Edge Function mengizinkan kedua origin tersebut secara eksplisit. Petak yang lebih luas, ikon baru, serta panel admin Aurvy sudah diterbitkan tanpa mengaktifkan kembali Worker website. Panduan admin ada di [ADMIN-PANEL.md](ADMIN-PANEL.md).

Status 19 Oktober 2026: deployment gabungan sempat diuji, tetapi SSR Next.js melampaui batas CPU Workers Free. Produksi **https://wni-simulator-1ne.pages.dev** sementara dikembalikan ke game lama. Pengguna memilih tetap gratis dan meminta integrasi berjalan di localhost terlebih dahulu. Deployment gabungan cloud menunggu perubahan arsitektur dan verifikasi ulang. Source tetap berada di `../Website` dan folder game ini; konfigurasi operasi dikelola dari `WNI Simulator`.

Untuk menjalankan website dan game bersama di komputer ini, ikuti [LOCAL-INTEGRATION.md](LOCAL-INTEGRATION.md). Bagian cloud berikut mencatat implementasi dan hasil pemeriksaan saat percobaan deployment; bukan pernyataan bahwa produksi gabungan sudah stabil.

## Alur pengunjung

Website dan pengalaman story tetap menjadi halaman awal. Setelah story selesai atau dilewati, tombol **WNI SIMULATOR / Mainkan beta** muncul di kanan bawah. Tombol membuka dialog yang menjelaskan tahap beta dan meminta kode akses. Kode yang benar diverifikasi di server; browser menerima cookie bertanda tangan, bukan nilai kode, lalu membuka `/game/`.

Direct URL `/game/` mengembalikan pengunjung tanpa sesi ke website. HTML, JavaScript, CSS, font, dan favicon di bawah `/game/` memerlukan sesi valid. Cookie berlaku delapan jam, memakai HttpOnly, Secure, dan SameSite; respons game memakai cache privat/no-store. Tautan undangan dapat diteruskan melalui `returnTo` yang dibatasi ke path lokal game.

## Runtime dan data

| Bagian | Implementasi |
| --- | --- |
| Pintu masuk | Project Pages `wni-simulator`, branch produksi `main` |
| Website | Next.js 16.4.1 melalui OpenNext 1.20.12; service binding `WEBSITE` ke Worker privat `ruang-website` |
| Preview | Worker dan D1 terpisah, branch Pages `website-game-integration` |
| Data website | D1 `ruang-website`; adapter SQLite tetap tersedia untuk pengembangan lokal |
| Upload gambar | D1 dengan chunk terbatas, maksimum 5 MiB, digest, dan penulisan atomik |
| Backend game | Supabase yang sudah digunakan game |

R2 belum diaktifkan pada akun. Integrasi memakai penyimpanan upload D1 agar kontrak upload tetap berjalan tanpa perubahan billing. Adapter R2 tetap didukung jika binding `UPLOADS` diaktifkan secara terencana.

Database dimigrasikan dari snapshot SQLite konsisten, termasuk hash akun yang sudah ada. Setiap kolom sumber dibandingkan kembali. Snapshot awal berisi delapan proyek, satu pengaturan situs, satu akun, nol lead/sesi, dan nol file upload. Snapshot source dan database asli berada di folder privat saudara `.integration-private/2026-10-19`.

Admin, role administrator/editor, draft/preview/publikasi/arsip proyek, pengaturan, inbox/status/penghapusan lead, autentikasi sesi, pembatasan request, metadata, locale, dan upload tetap menggunakan kontrak website. Gateway menimpa header alamat IP dari `CF-Connecting-IP` agar limiter tidak mempercayai header pengunjung.

## Secrets dan anti-spam

Pages menggunakan secrets `BETA_ACCESS_CODE` dan `BETA_SESSION_SECRET` yang berbeda antara preview dan produksi. Nilainya tidak ditulis dalam source, dokumen, URL, atau bundle publik. Worker tidak memiliki route publik `workers.dev` maupun version preview URL.

Turnstile produksi menggunakan widget nyata untuk hostname produksi. Public site key diberikan server ke form melalui prop; secret hanya di binding Worker. Preview memakai pasangan kunci uji resmi agar pengujian otomatis terpisah dari produksi. Produksi telah diuji menolak token uji publik.

OpenNext mengompilasi dotenv lokal ke artefak privat secara bawaan. `Website/scripts/build-cloudflare.mjs` mengosongkan modul dotenv hasil build, sehingga konfigurasi runtime berasal dari binding Worker. Pemindaian `verify-build-safety.mjs` membandingkan nilai privat tanpa mencetaknya, memeriksa hasil aplikasi di luar dependensi pihak ketiga, serta menolak file privat/source map di asset publik. Pemindaian terakhir memeriksa 357 file hasil aplikasi dan 79 file publik, tanpa kecocokan nilai privat.

File `.env*`, `.dev.vars*`, `.tmp`, `.wrangler`, `.open-next`, data, dan backup tidak boleh dipublikasikan sebagai direktori source. Tool deployment mengambil output asset yang ditentukan saja. File operasional privat di `.tmp` disimpan untuk deployment ulang; jangan menyalinnya ke dokumen atau chat.

Notifikasi email mempertahankan perilaku awal: tanpa konfigurasi Resend, brief tersimpan dengan status notifikasi `pending`. Pengiriman email nyata belum dikonfigurasi atau diklaim berhasil. Panduan backup D1, retensi lead, dan retry notifikasi tersedia di [CLOUDFLARE-MAINTENANCE.md](CLOUDFLARE-MAINTENANCE.md).

## Hasil verifikasi

- TypeScript pada kedua proyek lolos.
- Unit test website: 88/88; game dan tooling: 202/202.
- Tes browser launcher mencakup fase story, replay, fokus/Escape, kode salah, penolakan redirect asing, undangan, mobile, dan reduced motion. Pengujian protokol undangan memakai reduced motion agar render WebGL software tidak menunda pemeriksaan respons.
- Preview Cloudflare: tujuh kelompok pemeriksaan lolos, termasuk CRUD karya, role editor, settings, brief/Turnstile/idempotensi, lead, upload kecil dan tepat 5 MiB, byte hasil unduh, kode beta, cookie diubah, serta perlindungan asset. Record pengujian dibersihkan dari preview.
- Alur browser nyata pada preview dan produksi membuka dialog, memvalidasi kode privat, lalu memuat login game; widget Turnstile preview berhasil menghasilkan token.
- Produksi: lima kelompok pemeriksaan lolos untuk route/metadata/header website, login admin dan data migrasi, penolakan token Turnstile uji, sesi beta dan asset, serta penolakan path env/database/source privat. Pemeriksaan tambahan byte upload produksi sedang diverifikasi.
- Backup D1 produksi berhasil diekspor secara privat dan perintah retensi dry-run mengembalikan nol lead yang perlu dihapus.

Pengujian tidak mengklaim permainan solo/multiplayer lengkap di backend Supabase telah diulang. Source gameplay/backend tersebut tetap digunakan, sementara base path dan akses frontend telah diverifikasi. Gate Pages mengatur distribusi frontend; API Supabase tetap memakai otorisasi game yang sudah ada. Cookie beta Pages bukan entitlement baru pada API Supabase.

## Riwayat deployment yang dipertahankan

Pengguna meminta **jangan menghapus riwayat deployment**. Ketujuh deployment game lama tanggal 18 Oktober tetap dipertahankan. URL hash lama masih dapat menyajikan versi game sebelum gerbang beta; memperbarui produksi tidak mengubah artefak lama.

Pembatasan tanpa menghapus riwayat memerlukan Cloudflare Access: project **wni-simulator → Settings → General → Enable access policy**. API OAuth yang tersedia menolak akses Access (403), sehingga pengaktifan ini diminta melalui dashboard pengguna. Pengguna memilih mengaturnya nanti; pengaktifan belum dilakukan. Sampai pemeriksaan ulang menunjukkan URL lama meminta autentikasi, jangan menganggap gerbang beta berlaku pada URL historis.

Dokumentasi resmi: [akses preview Pages](https://developers.cloudflare.com/pages/configuration/preview-deployments/#customize-preview-deployments-access). Pengaturan ini ditujukan untuk hostname hash/preview; alamat produksi utama tetap memakai gerbang aplikasi.

## Perintah operasi

Jalankan dari `WNI Simulator`, memakai Node.js 24 untuk website:

```powershell
npm run build:integrated
npm run deploy:integrated -- --target=preview
npm run verify:preview
npm run deploy:integrated -- --target=production
node scripts/verify-production.mjs
```

`build:integrated` membangun kedua proyek dan menjalankan pemeriksaan hasil build. Deployment produksi memerlukan laporan preview yang sudah lengkap. `verify-preview.mjs --resume` dapat melanjutkan kelompok yang belum lolos tanpa mengulang mutasi dan menghabiskan limiter form pada kelompok yang sudah diverifikasi.

Untuk memeriksa UI browser tanpa mencetak kode privat:

```powershell
node ../Website/scripts/verify-integrated-browser.mjs
node ../Website/scripts/verify-integrated-browser.mjs --production
```

Screenshot pemeriksaan berada di `.tmp/integration-browser` milik Website; kode input belum diisi saat screenshot dialog dibuat. Laporan dan inventaris deployment berada di `.tmp` milik game, di luar asset.

Konfigurasi/binding dihasilkan oleh `scripts/cloudflare-prepare.mjs`; secrets beta disetel melalui `scripts/configure-pages-secrets.mjs`; Turnstile dikelola oleh `scripts/configure-turnstile.mjs`. State privat akun dan konfigurasi lokal yang sudah disiapkan diperlukan untuk operasi tersebut. Jangan menjalankan migrasi snapshot untuk menimpa perubahan cloud setelah situs aktif; CLI menolak isi row yang berbeda.
