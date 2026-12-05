# Kuis sejarah untuk bebas dari Lapas

Aturan yang diminta pemilik pada 21 Oktober 2026 mengganti upaya keluar Lapas dengan kuis sejarah Indonesia. Hukuman Pengadilan ketika masuk Lapas tetap berlaku.

Sebelum melempar dadu Pengadilan, pemain melihat tiga rentang putusan: 1–2 masuk Lapas dan separuh tunai disita; 3–4 masuk Lapas dan denda Rp1,5 juta; 5–6 bebas dan menerima Rp1 juta. Dadu Pengadilan menentukan putusan, bukan banyak langkah pion. Hasil dadu, status bebas/masuk Lapas, jalur perpindahan, dan akibat uang ditampilkan sesudahnya. Hasil Pengadilan harus dibaca sebelum pop-up kuis dibuka, termasuk ketika efek skip langsung mengembalikan giliran ke pemain tersebut. Nominal separuh tunai dihitung server dan dicatat dalam hasil sebelum saldo berubah.

| Kejadian | Hasil |
| --- | --- |
| Mulai soal / Coba soal berikutnya | Server memilih satu dari 50 soal dan mengacak empat pilihan; batas waktu sepuluh detik mulai disimpan. |
| Satu jawaban benar | Langsung bebas; lemparan gerak tersedia pada giliran yang sama. |
| Jawaban salah atau waktu habis | Memakai satu dari tiga kesempatan; hasil, jawaban benar, dan sumber tampil sebelum membuka soal berikutnya. |
| Tiga kegagalan | Wajib bayar Rp1.500.000, lalu bebas dan giliran selesai. Jika uang kurang, likuidasi/bangkrut mengikuti aturan utang biasa. |
| Refresh / sambung ulang | Soal, pilihan, kesempatan, dan batas waktu yang sama dipulihkan. |

Setiap pemain memakai seluruh bank sebelum mendapat soal berulang. Pertanyaan dan pilihan aktif hanya dikirim ke pemain yang menjawab. Kunci jawaban dan pemetaan acak tetap dalam modul server. Referensi fakta dan alasan penyuntingan dicatat di [sumber soal](HISTORY-QUIZ-SOURCES.md).

Komputer menebak satu dari opsi legal tanpa akses kunci jawaban. Pembebasan admin membatalkan kuis dan timer tanpa menambah notifikasi publik. Pemilik yang keluar dianggap menyerah; kuis miliknya dihentikan dan pertandingan diteruskan oleh pemain lain. Lihat [kelanjutan room](HOST-CONTINUATION.md).

Deadline diperiksa oleh mesin pada aksi/resume/heartbeat menggunakan waktu server. Klien Supabase menyinkronkan lebih sering selama soal aktif dan mengirim satu petunjuk timeout; request terlambat tidak dapat memperpanjang waktu. Server lokal juga menjadwalkan timer berdasarkan deadline tersimpan. Jalur CAS dan receipt request yang sama mencegah konsumsi kesempatan atau tebusan ganda.

Hasil terakhir disimpan secara privat per pemain. Hasil pemain sebelumnya tetap tersedia ketika pemain atau komputer berikutnya membuka soal. UI mencatat penutupan hasil pada session storage agar refresh tidak memunculkan hasil yang sudah dibaca lagi. Menu Lapas tersimpan dari versi dadu ditingkatkan ke kuis saat dipulihkan.

Label tengah papan juga membedakan dadu putusan dari langkah gerak. Jika denda belum lunas, angka putusan tetap ditulis sebagai **PUTUSAN PENGADILAN**, sementara pion sudah di Lapas dan pilihan aktif adalah likuidasi. Angka itu tidak dipakai untuk menambah langkah.

## Verifikasi dan publikasi

Diterbitkan 22 Oktober 2026 ke [aurvy.ai.id](https://aurvy.ai.id) dan [Cloudflare Pages](https://wni-simulator-1ne.pages.dev), deployment https://56f01429.wni-simulator-1ne.pages.dev, entry `/assets/index-Df5RqjsH.js`. Backend `game` 18, `admin` 7, `accounts` 5. Tidak diperlukan migrasi database.

Seluruh **480 pengujian unit/SQL** dalam 37 berkas lulus. Run browser lengkap **71/71** lulus; empat pemeriksaan akhir Pengadilan juga lulus setelah perbaikan label papan, sehingga seluruh **72 skenario unik** dalam inventaris saat ini tercakup. TypeScript, build web, dan ketiga pemeriksaan Deno lulus. Sepuluh aset JS/CSS pada masing-masing domain cocok byte demi byte dengan build; pemindaian semua JavaScript memastikan bank/kunci jawaban tidak terkirim. Tujuh berkas konten kartu/kota tetap sama dengan rilis sebelumnya. Kedua origin produksi lolos preflight pada tiga fungsi; origin tiruan ditolak.

Pengujian Pengadilan mencakup ketiga rentang, keenam angka pada mesin, viewport HP 360×740 dan 390×844, penutupan/pembukaan petunjuk, satu dialog aktif, hasil sebelum kuis pada skip beruntun, serta denda yang harus diselesaikan lewat likuidasi di laptop. Regresi terlebih dahulu mereproduksi tombol hasil HP yang terpotong dan label salah `TOTAL 3 LANGKAH`.

Pemeriksaan produksi memakai dua akun sementara pada dua domain, laptop 1366×768, HP 390×844, dan satu komputer. Fixture milik akun uji memaksa putusan 3 untuk menelusuri masuk Lapas, denda, hasil Pengadilan, dan pembebasan melalui jawaban benar pada giliran yang sama. Timeout tetap berlaku setelah refresh; dua jawaban salah berikutnya menghabiskan tiga kesempatan, menagih Rp1,5 juta sekali, lalu memindahkan giliran. Receipt duplikat tidak menagih lagi. Hasil tetap dapat dibaca setelah giliran komputer dan refresh; pertanyaan/kunci tidak bocor lewat respons pemain lain atau REST. Katalog 280 kartu, snapshot kota/UMK, invalidasi ketika host keluar, dan ketiadaan kesalahan runtime juga diperiksa.

Setelah logout global, dua akun dan satu room uji dihapus dengan pemeriksaan UUID/email, kepemilikan, role, dan sesi. Tidak ada akun/sesi uji tersisa; sembilan profil asli dan satu admin tetap ada. Bukti lokal disimpan privat di `.tmp/quiz-release.json`.
