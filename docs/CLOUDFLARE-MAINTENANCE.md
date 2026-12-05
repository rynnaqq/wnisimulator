# Pemeliharaan Cloudflare

Semua perintah dijalankan dari folder `WNI Simulator`. Perintah wajib menyebut
`--target=preview` atau `--target=production`; tidak ada environment bawaan. CLI
memakai autentikasi Wrangler yang sudah aktif dan tidak mencetak token, nilai query,
isi lead, atau alamat penerima notifikasi.

## Backup D1

```powershell
node scripts/cloud-maintenance.mjs backup --target=preview
node scripts/cloud-maintenance.mjs backup --target=production
```

Lokasi bawaan adalah `.data/backups/cloudflare/<target>/`. Folder `.data` diabaikan
oleh Git. Nama file berisi timestamp dan CLI menolak menimpa file yang sudah ada.
Lokasi khusus dapat diberikan sekali:

```powershell
node scripts/cloud-maintenance.mjs backup --target=production --output="D:\backup-terenkripsi\ruang-production.sql"
```

File SQL memuat data pribadi, hash akun, dan kemungkinan sesi aktif. Salin hasilnya
ke penyimpanan terenkripsi dengan kebijakan retensi yang sesuai. Pada sistem POSIX,
file diberi mode `0600`; pada Windows, file mengikuti ACL folder tujuan. Jangan
menaruh backup di repository atau mengirimnya melalui kanal publik.

Backup dibuat dengan `wrangler d1 export --remote`, sesuai dokumentasi resmi
[impor dan ekspor D1](https://developers.cloudflare.com/d1/best-practices/import-export-data/).
Pemulihan sengaja tidak diotomatisasi karena dapat mengubah data produksi. Tinjau
file, buat database tujuan baru bila memungkinkan, lalu ikuti prosedur import resmi.

## Retensi lead

Mode bawaan hanya menghitung data dan tidak menghapus apa pun:

```powershell
node scripts/cloud-maintenance.mjs purge-leads --target=preview --days=365
node scripts/cloud-maintenance.mjs purge-leads --target=production --days=365
```

Setelah jumlah dan target diperiksa, tambahkan `--apply` untuk penghapusan:

```powershell
node scripts/cloud-maintenance.mjs purge-leads --target=production --days=365 --apply
```

Nilai `--days` harus 1 sampai 36500. Output hanya berisi jumlah record yang cocok
atau terhapus, tanpa isi lead.

## Retry notifikasi

Retry hanya berjalan melalui perintah khusus dan tetap memerlukan `--apply`:

```powershell
node scripts/cloud-maintenance.mjs retry-notifications --target=preview --limit=25 --apply
node scripts/cloud-maintenance.mjs retry-notifications --target=production --limit=50 --apply
```

Sediakan `RESEND_API_KEY`, `NOTIFICATION_FROM`, dan `NOTIFICATION_TO` melalui
environment proses yang aman. Jangan tulis nilainya di command line, repository,
atau dokumentasi. Jika salah satu tidak tersedia, CLI berhenti sebelum mengirim.
Nilai `--limit` harus 1 sampai 100. Implementasi memakai API
`retryPendingNotifications` milik website, termasuk claim lock dan idempotency key
yang sudah digunakan aplikasi. Tidak ada jadwal atau pengiriman otomatis yang
ditambahkan oleh CLI ini.

## Migrasi snapshot yang aman untuk diulang

```powershell
node scripts/migrate-website.mjs --target=preview
node scripts/migrate-website.mjs --target=production
```

Migrasi menggunakan `INSERT OR IGNORE`, lalu membaca kembali setiap row sumber
dengan parameter terikat dan membandingkan seluruh kolom. Jika primary key yang sama
memiliki isi berbeda, proses berhenti dengan pesan umum dan tidak menimpa perubahan
cloud. Row yang hanya ada di cloud diperbolehkan, sehingga migrasi bisa dijalankan
ulang setelah aplikasi menerima data baru. Query terikat dikirim melalui endpoint
resmi [D1 Database Query API](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/).

Jalankan migrasi ulang sebelum pengujian yang sengaja mengubah settings, rate limit,
atau data seed. Konflik setelah perubahan yang disengaja harus ditinjau; jangan
menyamakan database dengan menghapus atau menimpa row secara otomatis.
