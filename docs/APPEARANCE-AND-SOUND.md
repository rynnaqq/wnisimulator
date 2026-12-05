# Tampilan dan suara

WNI Simulator menyediakan tema terang yang hangat dan tema gelap hijau hutan. Tombol bulan/matahari ada di header halaman masuk dan permainan. **Pengaturan → Tampilan** menyediakan Terang, Gelap, atau Sistem. Pilihan Sistem mengikuti perubahan tema perangkat, sementara pilihan manual tetap dipertahankan.

Tema diterapkan sebelum React dimuat melalui `theme-init.js`, termasuk `color-scheme` native dan warna browser. Preferensi tersimpan per perangkat dengan key `wni-theme`; tab lain pada origin yang sama mengikuti perubahan. Jika penyimpanan dibatasi, pilihan tetap bekerja di memori. Komponen, form, dialog, kartu, chat, teman, penonton dan admin menggunakan palet bersama. Bagian tengah papan ikut gelap; petak berwarna dan dadu mempertahankan bahan cetak yang mudah dibaca. Ukuran dan geometri 1:1 papan tidak diubah.

Header, formulir, daftar pemain dan panel informasi dibuat lebih tenang dengan jarak yang konsisten, lebih sedikit hiasan, serta pilihan aktif yang jelas. Header perpustakaan kartu lebih ringkas. Chat kosong menggunakan ruang lebih sedikit. Tombol utama dan kontrol tema memiliki area sentuh setidaknya 44px, dengan fokus keyboard yang terlihat. Tiga pilihan tema dapat dipilih memakai panah keyboard, Home/End, atau sentuhan.

## Efek suara

Efek singkat membedakan lemparan dadu, kartu yang dibuka, transaksi, giliranmu, dan hasil kemenangan. Tombol speaker di header membisukan/mengaktifkan suara. **Pengaturan → Suara** menyediakan slider volume dan **Coba suara**. Key `wni-muted` yang sudah ada tetap dihormati; volume memakai `wni-audio-volume` (0–1). Pengguna baru mendapat volume 55% dan suara aktif setelah interaksi yang diizinkan browser. Tidak ada musik latar otomatis.

Satu `AudioContext` yang digunakan ulang membuat efek melalui oscillator dan envelope singkat, tanpa unduhan audio tambahan. Context dibuka melalui input pengguna yang tepercaya. Jumlah suara bersamaan dibatasi, gain diberi headroom, dan node dibersihkan setelah selesai. Mute atau volume nol segera menghentikan suara. Halaman yang disembunyikan menghentikan/suspend audio; isyarat lama tidak ditumpuk untuk diputar saat kembali.

`useGameAudio` hanya membaca perubahan `GameView` publik. Jurnal kartu/dadu, log uang, giliran, dan status akhir dipakai untuk memilih isyarat. Snapshot awal, pindah pertandingan, respons yang sama, serta perubahan saat tampilan permainan tidak aktif dikonsumsi tanpa memutar sejarah. Pilihan suara tidak mengubah dadu, uang, giliran, koneksi room, atau hasil permainan. Data admin privat tidak dijadikan efek suara.

## Implementasi dan pengujian

- Preferensi: `apps/web/src/Preferences.tsx`, `preference-storage.ts`, `public/theme-init.js`, integrasi `main.tsx`, `App.tsx`, dan `Auth.tsx`.
- Gaya bersama: `apps/web/src/appearance.css`.
- Audio: `apps/web/src/audio.ts` dan `useGameAudio.ts`.
- Unit menguji gesture, mute, volume nol, context tunggal, batas voice, dan deduplikasi perubahan authoritative.
- Browser menguji bootstrap sebelum React, reload, preferensi sistem/manual, sinkronisasi tab, navigasi keyboard, preview pada Web Audio native, roll nyata, mute, kontras, area sentuh, serta overflow laptop/HP.

Tidak diperlukan migration atau pembaruan Edge Function. Bukti rilis disimpan secara lokal di `.tmp/clean-ui-final-verification.json` dan tidak diterbitkan sebagai aset website.
