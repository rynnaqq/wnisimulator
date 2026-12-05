# Analisis integrasi Website dan WNI Simulator

Tanggal: 19 Oktober 2026. Catatan ini merekam analisis awal. **Integrasi kini sudah diterapkan dan diterbitkan** pada https://wni-simulator-1ne.pages.dev; hasil aktual, perintah operasi, dan batas akses riwayat deployment dijelaskan dalam [CLOUDFLARE-INTEGRATION.md](CLOUDFLARE-INTEGRATION.md). Pernyataan “belum dilakukan” di bagian analisis berikut adalah kondisi saat pemeriksaan awal.

## Kebutuhan yang sudah ditetapkan

- Website berasal dari folder saudara `../Website`; konfigurasi integrasi Cloudflare dikelola dari folder `WNI Simulator`.
- Semua fitur website harus tetap berfungsi online, termasuk admin, proyek/karya, pengaturan situs, form brief, leads, autentikasi, upload, dan notifikasi yang sudah dikonfigurasi. Ini telah dikonfirmasi pengguna.
- Setelah pengalaman story selesai, muncul tombol game mengambang di kanan bawah seperti launcher asisten.
- Tombol membuka dialog pemberitahuan beta dan meminta kode tester. Kode yang diberikan pengguna hanya disimpan sebagai secret server; nilainya sengaja tidak disalin ke dokumen ini.
- Pengunjung dengan akses valid dapat membuka game pada `/game/` di origin yang sama.
- Kode beta, password admin, token deployment, dan key backend yang berprivilege tidak boleh masuk bundle browser, URL, log, source map publik, atau direktori deployment.

## Temuan kedua proyek

| Bagian | Kondisi saat diperiksa | Dampak integrasi |
| --- | --- | --- |
| Website | Next.js 16.4.0 dan React 19.3.0, dengan App Router | Memerlukan runtime untuk halaman dan API dinamis |
| Data website | `lib/db.ts` memakai `node:sqlite` dan database lokal `data/ruang.sqlite` | Perlu adapter penyimpanan persisten untuk Cloudflare |
| Upload website | `app/api/admin/upload/route.ts` menulis ke `public/uploads` | Perlu object storage persisten dan route penyajian upload |
| Admin website | Akun, hash password, session, pembatasan request, CRUD proyek/pengaturan/leads | Seluruh operasi ini harus ikut dimigrasikan dan diuji |
| Game | Vite 8.3.4, React, produksi memakai Supabase | Frontend cocok untuk Pages; backend produksi tetap terpisah |
| Cloudflare game | `wrangler.toml` menunjuk `dist/client`, tanpa Pages Functions | Belum ada validasi kode beta di server |
| Asset game | Vite belum memiliki konfigurasi base `/game/` | Build perlu memindahkan seluruh referensi asset ke bawah `/game/` |
| Kontrol versi | Kedua folder tidak terdeteksi sebagai repository Git | Belum tersedia baseline diff/rollback Git untuk perubahan berikutnya |

Project Pages yang tercatat di konfigurasi/riwayat adalah `wni-simulator`, dengan origin `https://wni-simulator-1ne.pages.dev`. Status deployment tersebut tidak diperiksa secara langsung melalui akun Cloudflare pada tahap ini.

Referensi lokal utama: `../Website/components/HomeJourney.tsx`, `../Website/lib/db.ts`, `../Website/lib/auth.ts`, `../Website/app/api/admin/upload/route.ts`, `../Website/lib/notifications.ts`, `vite.config.ts`, `wrangler.toml`, `apps/web/src/supabaseConnection.ts`, dan `docs/IMPLEMENTATION-LOG.md`.

## Titik pemasangan launcher

`HomeJourney` mengelola fase `room` dan `portfolio`. Fungsi `finish()` adalah transisi terpusat untuk selesai atau melewati story, dan kunjungan yang masih diingat dapat langsung masuk fase portfolio.

Launcher dipasang ketika komponen sudah siap dan fase menjadi `portfolio`. Saat replay story, launcher disembunyikan dan dialog ditutup. Hook ini mencakup story selesai, skip, kunjungan ulang, dan intro yang dinonaktifkan, mengikuti perilaku website yang sudah ada. Akses beta tetap ditentukan server, bukan localStorage story.

Dialog menggunakan pola aksesibel: judul dan penjelasan beta, input kode bertipe password, status validasi, pesan gagal tanpa mengulang kode, fokus awal, tombol tutup, Escape, dan pengembalian fokus ke launcher. Tampilan mengikuti bahasa website, pengaturan reduced motion, dan safe area HP. Setelah validasi, navigasi menuju `/game/` pada tab yang sama; game tidak diunduh sebelum diizinkan.

## Pilihan arsitektur

| Pilihan | Mempertahankan semua fitur | Hubungan dengan kebutuhan Pages |
| --- | --- | --- |
| Pages sebagai pintu masuk + Worker website + D1/R2 | Ya, setelah adapter data/storage dan runtime diverifikasi | Paling sesuai untuk tetap menggunakan origin/project Pages yang ada |
| Satu Worker untuk website, frontend game, dan akses beta + D1/R2 | Ya, setelah migrasi yang sama | Routing lebih ringkas, tetapi pintu masuk berubah menjadi Workers |
| Ekspor website statis + frontend game di Pages | Tidak dengan implementasi saat ini | Tidak memenuhi konfirmasi pengguna tentang seluruh fitur website |

Rekomendasi awal adalah pilihan pertama. Pages Functions mengarahkan `/game/*` ke asset game setelah pemeriksaan akses beta, dan meneruskan route website ke Worker melalui service binding. Worker menangani Next.js dinamis, API, database D1, dan upload R2. Backend game produksi tetap memakai Supabase.

```mermaid
flowchart LR
    B[Browser] --> P[Pages Functions]
    P -->|Route website dan API website| W[Worker website]
    W --> D[D1: data website]
    W --> R[R2: upload]
    P -->|POST akses beta| G[Validasi secret dan sesi]
    P -->|/game/* dengan sesi valid| A[Asset game Pages]
    B -->|Permintaan game terautentikasi| S[Supabase game backend]
```

Ini masih rekomendasi arsitektur, bukan konfigurasi yang sudah terpasang. Dokumentasi Cloudflare saat pemeriksaan merekomendasikan vinext untuk Next.js full stack di Workers, dan menyebutnya beta. Kompatibilitas Next.js 16.4, React, proxy, image optimization, autentikasi, dan dependensi website harus diuji sebelum memilih adapter produksi. OpenNext tetap merupakan alternatif yang perlu diverifikasi terhadap versi proyek. Tidak ada adapter yang diinstal pada tahap analisis.

Migrasi website harus mengubah akses database sinkron menjadi adapter async yang sesuai dengan D1, menjaga perilaku transaksi/idempotensi/rate limit, dan mempertahankan autentikasi serta role admin. Upload harus menggunakan R2 dengan pemeriksaan tipe/ukuran file yang sudah ada. Notifikasi, retry, retensi leads, backup, metadata, locale, dan analytics juga masuk cakupan verifikasi.

Data SQLite yang sudah ada tidak boleh digantikan seed kosong. Backup konsisten harus memperhitungkan WAL, lalu data dan upload dimigrasikan melalui jalur privat, di luar asset Pages. Import data akun/leads tidak boleh ditulis ke dokumen publik atau keluaran log.

## Kontrak akses beta dan perlindungan kredensial

- Endpoint server menerima kode lewat body POST dengan pemeriksaan origin, batas ukuran, dan pembatasan percobaan persisten. Tidak ada logging body.
- Secret server yang direncanakan: `BETA_ACCESS_CODE` dan `BETA_SESSION_SECRET`. Nama ini bukan konfigurasi yang sudah tersedia.
- Setelah valid, server memberikan cookie berumur terbatas dengan `HttpOnly`, `Secure`, `SameSite`, tanda tangan server, dan path yang dibutuhkan. Kode beta tidak disimpan dalam cookie.
- Seluruh `/game/`, HTML, JS, CSS, favicon, dan asset terkait dilindungi middleware. Aturan routing tidak boleh mengecualikan asset game dari pemeriksaan.
- Respons akses/sesi tidak boleh dicache bersama. Endpoint dan asset menolak akses ketika secret belum dikonfigurasi atau sesi rusak/kedaluwarsa.
- Redirect kembali harus dibatasi ke path lokal `/game/`; query undangan room tetap dapat dipertahankan tanpa memasukkan kode beta ke URL.
- Deployment lama dan URL preview/hash harus diperiksa: menambahkan gate pada deployment baru tidak mengubah asset deployment lama. Preview perlu dibatasi dengan Cloudflare Access, dan origin produksi menggunakan gate aplikasi. Penanganan deployment lama harus diputuskan setelah inventaris akun tersedia.
- Cookie Pages tidak otomatis mengamankan API Supabase yang dipanggil langsung. Bila beta harus membatasi pemakaian backend juga, server perlu memberi entitlement tester yang diperiksa di endpoint game/accounts. CORS dan publishable key bukan pengganti otorisasi.
- Hanya konfigurasi publik yang boleh memakai awalan `VITE_` atau `NEXT_PUBLIC_`. Cloudflare API token, key berprivilege, password admin, dan secret beta tetap pada server/secret store.
- `.dev.vars*`/file secret lokal dan artefak migrasi privat perlu dikecualikan dari publikasi ketika tooling integrasi dibuat. Deployment hanya mengambil output build yang ditentukan, bukan seluruh folder proyek.

## Perintah resume dan hasil pemeriksaan

Sesi game lama ditemukan dengan ID `01a14a33-d695-7120-aa0b-6bb1fe4fcfbc`. Riwayat terbaru dapat dibaca melalui tool aplikasi Codex tanpa mencetak output perintah atau nilai kredensial.

Perintah berikut telah dijalankan dari folder `WNI Simulator`:

```powershell
codex resume 01a14a33-d695-7120-aa0b-6bb1fe4fcfbc -C 'C:\Users\M S I\Documents\WNI Simulator' --no-alt-screen
```

Hasil: exit code 1, `Error finding codex home: Could not find home directory`. Karena itu sesi interaktif belum berhasil dilanjutkan. Percobaan mengaktifkan sesi lama lewat tool aplikasi juga ditolak karena tool membutuhkan persetujuan dan kebijakan lingkungan tidak mengizinkannya. Tidak ada perubahan konfigurasi home, kredensial, atau sandbox untuk melewati pembatasan.

| Pemeriksaan yang benar-benar dijalankan | Hasil |
| --- | --- |
| `npm run typecheck` di Website | Lolos, exit code 0 |
| `npm run typecheck` di WNI Simulator | Lolos, exit code 0 |
| Pemindaian pola key privat pada 291 file website dan 114 file game/dokumen/output terpilih | Tidak ada kandidat key privat di website; satu kandidat di fixture tes negatif validasi konfigurasi game |
| Perbandingan nilai password admin dari env lokal dengan 42 file asset publik/output build yang ada | Tidak ditemukan kecocokan; nilai password tidak ditampilkan |
| Lookup dokumentasi melalui Context7 CLI | Gagal mengakses npm registry dengan EACCES; dokumentasi Cloudflare diverifikasi melalui tool web |

Pemindaian di atas terbatas pada pola dan file yang diperiksa; ini bukan audit keamanan menyeluruh dan bukan bukti konfigurasi cloud saat ini. Unit test, browser test, build integrasi, akses akun cloud, migrasi database, dan deployment belum dijalankan pada tahap ini.

## Verifikasi yang diperlukan setelah implementasi

- Launcher hanya muncul sesuai fase website, termasuk complete/skip/replay/kunjungan ulang, di desktop dan HP.
- Kode salah, kosong, terlalu panjang, origin asing, percobaan berlebihan, sesi kedaluwarsa, dan cookie diubah ditolak; kode valid memberi akses.
- URL langsung `/game/` dan asset JS/CSS ditolak tanpa sesi. URL lama/preview juga diuji setelah kebijakannya dikonfigurasi.
- Admin login/logout dan role, CRUD proyek/settings/leads, form brief dengan anti-spam/idempotensi, upload dan penyajian gambar, notifikasi, retry, retensi, serta backup tetap berfungsi.
- Game solo/multiplayer, login, room link, reconnect, dan kontrol HP tetap berfungsi setelah perubahan base path.
- Hasil migrasi diuji di preview dengan data yang dipisah dari produksi sebelum perubahan origin produksi.

## Sumber resmi yang diperiksa

- [Next.js pada Pages dan kebutuhan runtime full stack](https://developers.cloudflare.com/pages/framework-guides/nextjs/)
- [Next.js/vinext pada Workers dan pemeriksaan kompatibilitas](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)
- [OpenNext adapter](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/)
- [Pages Functions: service binding, D1, R2, dan secrets](https://developers.cloudflare.com/pages/functions/bindings/)
- [Middleware di depan asset statis Pages](https://developers.cloudflare.com/pages/functions/middleware/)
- [Akses preview dan persistensi URL deployment lama](https://developers.cloudflare.com/pages/configuration/preview-deployments/)
