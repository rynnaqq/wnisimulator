# Hosting WNI Simulator: Supabase + Cloudflare Pages

Frontend dan backend sudah dipisahkan. Cloudflare Pages menyajikan file React; Supabase menangani akun, database, Edge Function, dan Realtime. Tidak perlu menjalankan server Node/Socket.IO untuk mode ini.

## Status project yang terhubung — 24 Oktober 2026

Project `psfpkxznjkdjnludhlzr` sudah diaktifkan dari workspace ini melalui MCP yang diotorisasi pemilik:

- URL backend: `https://psfpkxznjkdjnludhlzr.supabase.co`.
- Migration `20261018055212_wni_multiplayer`, `20261018110402_username_accounts`, `20261018111641_accounts_rate_retention`, `20261018162449_computer_players`, `20261019162450_admin_panel`, `20261020231528_secret_admin_preferences`, `20261021112628_remove_account_recovery`, `20261022221511_social_features`, `20261023155225_friend_spectating`, dan `20261024005040_host_continuation` sudah diterapkan. Nama file lokal mengikuti versi migration hosted agar deploy CLI berikutnya tidak menerapkan SQL yang sama dua kali.
- Edge Function `game`, `admin`, dan `social` memakai verifikasi JWT dan pemeriksaan sesi aktif. Function `accounts` menerima pendaftaran sebelum login, dengan validasi dan pembatasan percobaan di server.
- Versi `game` saat ini **22**, `accounts` **5**, `admin` **10**, dan `social` **2**. Migration penghapusan pemulihan diterapkan sebelum endpoint akun diperbarui. Kota/ekonomi diacak di server saat pertandingan baru; snapshot pertandingan lama tetap berlaku. Endpoint sosial kini menyediakan akses penonton khusus teman yang disetujui, tanpa membership atau akses chat; lihat [fitur Tonton](FRIEND-SPECTATING.md).
- Frontend produksi: **https://aurvy.ai.id** dan **https://wni-simulator-1ne.pages.dev**. Project Cloudflare Pages bernama `wni-simulator`, memakai Direct Upload dari `dist/client`.
- `.env.local` sudah berisi URL dan publishable key project. File ini diabaikan Git; tidak berisi key admin.
- RLS tabel permainan dan enam tabel sosial privat, publication Realtime, hak akses RPC, commit ruang, idempotensi, dan isolasi proyeksi antar akun sudah diperiksa pada database hosted. Pengujian SQL awal memakai rollback; pengujian Auth memakai identitas sementara yang dibuat khusus untuk smoke test.
- Akun memakai username/password; pemulihan akun dan tiga pertanyaan pribadi telah dihapus. Identitas internal Supabase dikonfirmasi oleh server; pemain tidak memerlukan alamat email atau SMTP.

Frontend produksi dibangun ke `dist/client` dan diunggah ke Pages. Default origin function mencakup domain produksi di atas dan dua alamat localhost. Jika secret `ALLOWED_ORIGINS` diatur, nilainya menggantikan default ini. Alur username ini tidak memerlukan pengaturan Site URL, Redirect URLs, atau SMTP. Jangan menjalankan ulang migration yang sudah diterapkan secara manual.

Saat daftar, pemain hanya mengisi username dan password. Tidak ada tombol Lupa password, pertanyaan pribadi, atau endpoint reset password aplikasi. Akun dan sesi yang sudah ada tetap memakai UUID serta password yang sama.

## 1. Buat project Supabase

Buat project baru di [Supabase Dashboard](https://supabase.com/dashboard). Simpan password database di pengelola password sendiri. Setelah project siap, salin **Project URL**, **publishable key**, dan **project ref** dari dashboard project.

Hanya URL dan publishable key yang dipakai di frontend. Jangan memasukkan `sb_secret_...`, service-role key, password database, atau personal access token ke variabel `VITE_*`, repository, maupun chat.

## 2. Terapkan database dan Edge Function

Jalankan dari root repository, dengan Node.js 24 dan npm terpasang. CLI di bawah dipin ke versi yang digunakan untuk menyiapkan konfigurasi ini.

```sh
npm ci
npx supabase@2.121.0 login
npx supabase@2.121.0 link --project-ref PROJECT_REF_ANDA
npx supabase@2.121.0 db push --dry-run
npx supabase@2.121.0 db push
npx supabase@2.121.0 db advisors --linked
```

Masukkan kredensial hanya pada terminal lokal jika CLI memintanya. Untuk otomasi, gunakan scoped access token sesuai izin project dan simpan dalam secret CI. Login CLI interaktif menggunakan akses akun pemilik; aplikasi browser tidak memerlukannya.

Migration `supabase/migrations/20261018055212_wni_multiplayer.sql` membuat schema privat `wni_private`, tabel proyeksi `public.wni_room_views`, RLS, lima RPC permainan, dan function cleanup admin. Migration ini tidak mengubah atau menghapus tabel aplikasi lain. Riwayat pertandingan guest pada `.data/rooms.json` atau tabel `wni_rooms` lama tidak otomatis menjadi pertandingan akun; selesaikan pertandingan lama sebelum beralih.

Migration `supabase/migrations/20261018110402_username_accounts.sql` awalnya menambah profil pemulihan privat dan penghitung percobaan. Browser tidak mendapat akses tabel atau RPC akun.

Migration `supabase/migrations/20261021112628_remove_account_recovery.sql` menghapus seluruh hash/salt jawaban dan RPC pemulihan, lalu menambahkan RPC profil username tanpa pertanyaan pribadi. Semua pasangan username/UUID yang sudah terdaftar dipertahankan untuk login, room, role, dan pemeriksaan sesi. Terapkan migration ini sebelum memperbarui function `accounts`.

Migration `supabase/migrations/20261018162449_computer_players.sql` memperbarui commit room agar kursi komputer tidak membuat akun Auth, membership, atau proyeksi Realtime. Jumlah total tetap 3–5 pemain. Perubahan daftar komputer hanya dapat dilakukan pemilik pada lobby; pemilik selalu akun manusia. Terapkan migration ini sebelum memperbarui function `game` untuk mode komputer.

Migration `supabase/migrations/20261020231528_secret_admin_preferences.sql` menyimpan pilihan tampilan badge pada profil privat dan memperbarui proyeksi saat pilihan berubah. Badge tidak menentukan hak admin. Data Admin Abuse hanya diberikan kepada admin manusia yang belum tereliminasi dan masih menjadi anggota pertandingan aktif yang sama; respons biasa dan proyeksi Realtime pemain lain disaring di server. RLS juga menolak proyeksi rahasia yang tertinggal setelah pencabutan hak, perpindahan room, atau eliminasi. Terapkan migration ini sebelum memperbarui `game` dan `admin`.

Migration `supabase/migrations/20261022221511_social_features.sql` menambah enam tabel privat untuk pertemanan, undangan, chat, deduplikasi, dan pembatasan percobaan. Semua memakai forced RLS tanpa grant browser. RPC `wni_social_execute` hanya dapat dijalankan service role dan memeriksa sesi serta kursi manusia yang masih ada di room. Terapkan sebelum menerbitkan function `social`. Chat tidak memerlukan publication Realtime tambahan; frontend memantau pembaruan saat tab terlihat. Lihat [alur sosial dan aturan baru](SOCIAL-AND-GAMEPLAY.md).

Setelah mengetahui alamat produksi frontend, misalnya `https://wni-simulator.pages.dev`, jalankan:

```sh
npx supabase@2.121.0 secrets set "ALLOWED_ORIGINS=https://wni-simulator.pages.dev,http://localhost:5173,http://127.0.0.1:5173"
npx supabase@2.121.0 functions deploy game --use-api
npx supabase@2.121.0 functions deploy accounts --use-api
npx supabase@2.121.0 functions deploy admin --use-api
npx supabase@2.121.0 functions deploy social --use-api
```

Ganti domain contoh dengan domain Anda. `--use-api` melakukan bundling tanpa Docker, termasuk import engine dari `packages/`. `supabase/config.toml` menetapkan **`game.verify_jwt = true`**, **`admin.verify_jwt = true`**, **`social.verify_jwt = true`**, dan **`accounts.verify_jwt = false`**. Pendaftaran harus dapat dimulai sebelum login; endpoint akun memvalidasi permintaan dan membatasi percobaan sebelum memakai admin API. Lingkungan Edge Supabase menyuntikkan project keys secara otomatis; tidak perlu menaruh kunci admin di Cloudflare.

Jika belum mengetahui subdomain Pages, buat project Pages dahulu, catat URL-nya, lalu atur origin dan deploy keempat function sebelum mengajak pemain. Domain tambahan harus ditambahkan secara eksplisit ke `ALLOWED_ORIGINS`; setiap nilai berupa origin, tanpa path. Default function mengizinkan `https://aurvy.ai.id`, `https://wni-simulator-1ne.pages.dev`, dan dua alamat localhost untuk project ini; project lain perlu menetapkan origin sendiri. Jika secret `ALLOWED_ORIGINS` sudah diatur, sertakan seluruh domain yang digunakan karena secret menggantikan default. Periksa preflight `OPTIONS` untuk `game`, `accounts`, `admin`, dan `social`: respons harus 204 dengan `Access-Control-Allow-Origin` yang sama dengan origin permintaan.

Di Supabase Database → Replication/Publications, pastikan `wni_room_views` masuk publication `supabase_realtime`. Migration menambahkannya otomatis bila publication sudah tersedia. Hanya tabel proyeksi ini yang perlu diaktifkan untuk Realtime; jangan publikasikan tabel `wni_private`.

## 3. Akun username tanpa SMTP

Pertahankan provider password Supabase aktif. Aplikasi tidak memanggil signup email, tautan konfirmasi, atau reset email. Endpoint `accounts` memakai admin API untuk membuat identitas internal terkonfirmasi; setelah itu browser masuk memakai Supabase Auth dan menerima sesi pengguna biasa.

- Username: 3–24 huruf, angka, atau garis bawah. Kapitalisasi pendaftaran disimpan untuk tampilan; login dan keunikan akun tidak membedakan huruf besar/kecil. Nama pemain saat membuat atau bergabung ke ruang otomatis memakai username akun, tanpa kolom nama panggilan terpisah.
- Password: 8–128 karakter; Supabase menangani penyimpanan password dan sesi.
- Pendaftaran dibatasi tiga percobaan per username dan lima per alamat jaringan dalam 15 menit. Batas jaringan memakai header alamat yang diteruskan provider; pertahankan proteksi penyalahgunaan pada gateway produksi.
- Batas global 100 percobaan pendaftaran per jam mencegah alokasi bucket tanpa batas saat alamat jaringan dipalsukan atau diganti. Batas global diperiksa sebelum membuat bucket IP dan username. Header IP hanya pembatas tambahan, bukan bukti identitas.
- Setiap pemeriksaan batas membersihkan maksimal 100 bucket berumur lebih dari 24 jam, dengan penguncian yang melewati baris yang sedang dipakai request lain. Tidak perlu menyiapkan jadwal cleanup agar retensi ini berjalan saat ada request.
- Bila pendaftaran terputus setelah identitas Auth dibuat, percobaan ulang hanya boleh melengkapi profil yang hilang setelah password akun lama dibuktikan melalui client Auth publik yang terpisah. Profil yang sudah ada tidak ditimpa.

Migration penghapusan pemulihan menghapus RPC recovery, salt/hash jawaban, iterasi, dan generation. Tabel privat account_recovery dipertahankan namanya hanya sebagai penanda identitas username/UUID untuk menjaga kompatibilitas sesi, role, RLS, dan room lama. RPC profil penggantinya hanya dapat dipanggil service_role. Pendaftaran lama yang masih mengirim field answers mengabaikan field itu; aksi reset-password selalu ditolak. Tidak ada jawaban atau password yang ditulis ke log aplikasi.

Undangan `?room=ABC234` tetap tersedia setelah login. Untuk preview deployment, tambahkan origin preview yang spesifik ke allow-list keempat function. Namespace email internal adalah detail adapter Auth dan tidak ditampilkan pada halaman akun.

Untuk akun yang dibuat sebelum pembaruan kapitalisasi, keluar lalu login sekali dengan penulisan username yang diinginkan. Aplikasi menyimpan tampilan itu jika metadata tampilan belum ada, kemudian memperbarui token sesi. UUID akun dan kursi permainan tetap sama. Penulisan awal akun lama tidak dapat dipulihkan otomatis karena versi sebelumnya hanya menyimpan huruf kecil.

## 4. Jalankan frontend lokal

Salin `.env.example` menjadi `.env.local` dan isi:

```dotenv
VITE_GAME_BACKEND=supabase
VITE_SUPABASE_URL=https://PROJECT_REF_ANDA.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_KUNCI_PUBLIK_ANDA
```

```sh
npm run dev
```

Buka `http://localhost:5173`. Tanpa konfigurasi Supabase, halaman login tetap tampil dengan status penyiapan dan tombol submit nonaktif. Restart Vite setelah mengubah file environment. File `.env.local` diabaikan Git.

Untuk menjalankan seluruh stack Supabase lokal dengan Docker, gunakan `npx supabase@2.121.0 start`, `npx supabase@2.121.0 db reset --local`, dan `npx supabase@2.121.0 functions serve --env-file supabase/functions/.env` setelah menyalin `supabase/functions/.env.example`. Perintah reset tersebut hanya untuk database development lokal. Docker diperlukan untuk stack lokal ini; tidak diperlukan untuk pengujian SQL PGlite atau deploy function melalui API.

## 5. Cloudflare Pages

Hubungkan repository Git di Cloudflare → Workers & Pages → Create application → Pages. Gunakan konfigurasi berikut:

| Pengaturan | Nilai |
| --- | --- |
| Root directory | Root repository, kosong atau `/` |
| Build command | `npm run build:web` |
| Build output directory | `dist/client` |
| Node | `NODE_VERSION=24` (juga tersedia `.node-version`) |
| `VITE_GAME_BACKEND` | `supabase` |
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key |

Set environment untuk production dan preview yang digunakan. Nilai `VITE_*` masuk ke bundle browser saat build, sehingga perubahan memerlukan rebuild/deploy. Jangan gunakan output `dist/server`, dan jangan menjalankan `npm start` pada Pages.

`_redirects` mendukung fallback SPA dan `_headers` mengatur header dasar. Deployment lewat dashboard tidak memerlukan Wrangler terpasang di mesin lokal. Untuk Direct Upload melalui Wrangler, gunakan folder staging berisi hanya salinan `dist/client` dan konfigurasi Pages minimal. Konfigurasi root masih memuat binding integrasi Worker; jangan memakainya untuk merilis game statis ini.

Sesudah URL produksi aktif, cocokkan **ALLOWED_ORIGINS** untuk `game`, `accounts`, dan `admin`. Jika memakai custom domain, tambahkan domain tersebut secara eksplisit.

Alternatif Netlify: file `netlify.toml` sudah memakai build dan output yang sama. Isi tiga environment variable di atas, lalu gunakan URL Netlify sebagai origin function. Host statis lain juga dapat menyajikan `dist/client` selama mendukung fallback `index.html`.

Jika belum memakai Git, isi `.env.local`, jalankan `npm run build:web`, lalu pilih [Direct Upload / drag and drop](https://developers.cloudflare.com/pages/get-started/direct-upload/) di Pages dan unggah folder `dist/client`. Nilai environment sudah dimasukkan oleh build lokal; perubahan konfigurasi membutuhkan build dan upload ulang. Project Direct Upload perlu dibuat ulang sebagai project Git bila nanti ingin deployment otomatis dari repository.

## 6. Uji peluncuran

1. Daftar username/password dan ketiga jawaban; pastikan langsung masuk tanpa email. Coba satu jawaban salah untuk tiap pertanyaan, lalu pulihkan dengan ketiganya benar. Password lama harus ditolak dan password baru dapat dipakai.
2. Coba **Main dengan 2 komputer** untuk solo, lalu dua akun pada perangkat/profil browser terpisah. Pemilik dapat **Tambah komputer**, hapus lagi, dan mulai ketika total kursi 3–5. Manusia memilih Siap main; komputer otomatis siap. Coba mulai dari giliran komputer dan pastikan tindakannya berjalan sendiri.
3. Lempar dadu dan periksa popup hasil yang sama pada pemain lain. Konfirmasi untuk menjalankan pion melalui jalur papan. Setiap pemain hanya dapat membaca proyeksi/hand akunnya; komputer tidak mendapat proyeksi terpisah. Uji pengaturan Kurangi animasi.
4. Refresh saat ada keputusan, putuskan internet sesaat, lalu sambungkan ulang. Logout dan login lagi harus memulihkan kursi yang masih aktif.
5. Uji keluar ruang, hasil akhir, dan buka meja lagi. Satu akun tidak dapat memiliki dua kursi aktif.

Jika sinkronisasi langsung terganggu, klien mengambil ulang kondisi permainan secara berkala. Presence diperbarui lewat permintaan terautentikasi. Pemilik yang menekan **Keluar ruang** atau **Keluar akun** dianggap menyerah; room berpindah ke pemain manusia yang masih ada dan pertandingan terus berjalan sampai ada pemenang. Pemilik yang terputus mendapat tenggang 90 detik untuk kembali; setelah itu permintaan berikutnya memproses penyerahan dan pergantian pemilik secara atomik. Pemain lain yang keluar saat permainan aktif juga dianggap menyerah. Jika tidak ada pemain manusia yang tersisa, room dibersihkan. Lihat [kelanjutan room](HOST-CONTINUATION.md).

Penutupan melepas semua kursi dan proyeksi privat. Heartbeat menyertakan kode room sebelumnya agar server bisa mengembalikan alasan pembatalan walaupun keanggotaan sudah dilepas. Klien mengecek room aktif setiap lima detik, atau sekitar satu detik ketika komputer mengambil keputusan, sebagai pelengkap Realtime. Pembatalan menampilkan dialog **Pertandingan tidak valid**. Klien tidak berlangganan event DELETE yang tidak terlindungi RLS. Pergerakan pion memakai animasi visual dari state server, mengikuti jalur dan tikungan papan; pengaturan Kurangi animasi serta preferensi sistem tetap dihormati.

Komputer memilih satu tindakan sah per langkah server, dengan jeda sekitar 900 ms. Klien manusia yang terhubung memicu langkah ini melalui heartbeat; tidak diperlukan Cron atau worker tambahan. Jika semua browser ditutup, komputer tidak melanjutkan permainan sendiri. Pada mode Socket.IO lokal, server memakai timer serial dan menghentikannya saat pemilik offline atau room ditutup.

Setelah semua akibat lokasi, kartu, pilihan, dan utang selesai, server langsung meneruskan giliran tanpa tombol **Akhiri giliran**. Simpanan versi sebelumnya yang berhenti pada konfirmasi akhir dipulihkan otomatis dalam commit server yang sama. Pemulihan ini tetap memakai pemeriksaan versi, CAS, dan receipt idempoten; tidak memerlukan migration database baru.

Pada HP, kontrol cepat tetap berada di bawah layar dengan inset area aman. Dadu gerak, kartu, Pengadilan, dan Lapas bisa ditekan dari sana; pilihan panjang serta Main Dukun tersedia melalui **Pilihan**, dan saldo/kartu simpanan melalui tombol detail meja. **Pion aktif** memperbesar papan dan mengikuti pion di dalam viewport papan, sehingga halaman tidak ikut bergerak. Konfirmasi hasil dadu tetap tersedia untuk memberi kesempatan memakai Main Dukun sebelum gerak.

Katalog berisi 280 kartu: 140 Takdir dan 140 Musibah, masing-masing 98 negatif dan 42 positif. Empat puluh tambahan terbaru memakai tema KOPDES, MBG, CKG, Sekolah Rakyat, dan karhutla; kartu berita menyertakan tautan inspirasi dengan tanggal. Rasio 70/30 adalah komposisi desain katalog, bukan statistik Indonesia atau jaminan setiap sepuluh tarikan. Konten ditinjau saat rilis dan tidak mengambil berita otomatis; lihat [catatan sumber kartu](CARD-NEWS-SOURCES.md).

Server otomatis mengonsumsi giliran terlewati saat jatah pemain tiba. Checkpoint lama `skip_turn` dipulihkan melalui `resumeGameFlow` dan commit CAS yang sudah ada, sekali kenaikan versi untuk seluruh rantai skip. Permintaan serentak/idempoten tidak mengulang konsumsi efek. Tidak diperlukan migrasi database. Publikasikan backend `game` dan `admin` dengan katalog/engine yang sama sebelum frontend; fungsi akun tetap memakai versi yang tidak berubah.

## Penyimpanan dan perawatan

Room snapshot, keputusan tertunda, hand privat, receipt idempotensi, dan membership tersimpan di Postgres. Proyeksi publik memakai RLS hanya untuk `auth.uid()` pemilik; klien tidak mendapat izin menulis state atau memanggil RPC backend.

Ruang tidak aktif selama 24 jam kedaluwarsa dan dibersihkan saat dicari kembali. Receipt lebih dari 24 jam diabaikan dan dibersihkan saat akun berikutnya melakukan commit. Untuk project aktif jangka panjang, jadwalkan function pembersihan melalui tugas admin/Cron Supabase sesuai kebutuhan, dengan SQL berikut dijalankan hanya sebagai admin:

```sql
select public.wni_cleanup();
```

Penghapusan ruang kedaluwarsa ikut melepas membership dan proyeksinya. Jangan menghapus state ruang aktif. Penghitung akun yang tidak aktif lebih dari 24 jam dapat dibersihkan oleh tugas admin dengan `delete from wni_private.account_rate_limits where window_started_at < now() - interval '24 hours';`; jangan menghapus profil pemulihan akun. Jalankan advisors setelah migrasi dan pantau quota database, Auth, function, dan Realtime sesuai plan akun Anda.

## Bukti pengujian dan batasnya

`npm test` memeriksa engine, lifecycle cloud, SQL/RLS/privileges menggunakan PostgreSQL PGlite, dan adapter Edge. `npm run check:edge` memeriksa import serta tipe Deno dengan dependency lock. `npm run test:cloud-ui` menguji browser dengan Auth eksternal yang disimulasikan dan backend SQL asli untuk alur multiplayer. `npm run test:e2e` tetap menguji mode Socket.IO lokal.

Pemeriksaan hosted sudah mencakup tiga akun username asli, login langsung tanpa email, ruang tiga pemain, mulai permainan, dadu, state yang sama antar akun, penolakan setiap jawaban salah, reset dengan normalisasi kapital/spasi, password lama ditolak, sesi game/refresh lama dicabut, dan login baru memulihkan kursi yang sama. Endpoint game tetap menolak JWT yang tidak valid; kedua function menerima origin produksi/localhost dan menolak origin lain. Browser test lokal memakai Auth simulasi dan SQL asli; smoke test hosted memakai Auth/function/database Supabase sesungguhnya. Delivery Realtime hosted diuji terpisah dari fallback polling bila dicatat pada implementation log.

Referensi: [Cloudflare React](https://developers.cloudflare.com/pages/framework-guides/deploy-a-react-site/), [build Pages](https://developers.cloudflare.com/pages/configuration/build-configuration/), [Supabase Auth](https://supabase.com/docs/guides/auth/passwords), [Edge authentication](https://supabase.com/docs/guides/functions/auth), [Realtime dan RLS](https://supabase.com/docs/guides/realtime/postgres-changes).
