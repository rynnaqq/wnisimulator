# Papan lebih besar dengan petak persegi 1:1

Pada 23 Oktober 2026, pengguna memilih memperbesar keseluruhan papan. Ukuran dasar tampilan laptop kini sekitar 20% lebih lebar dan tinggi. Seluruh 40 petak, termasuk sudut, tetap persegi 1:1 dan sama besar. Susunan seluruh papan tetap tersedia tanpa panning pada mode ringkasan; papan yang lebih tinggi dari layar dapat dilihat dengan scroll halaman.

| Tampilan uji | Ukuran luar papan | Ukuran setiap petak |
| --- | --- | --- |
| Laptop 1366 × 768, skala 100% | 844,8 × 844,8 px | sekitar 75,53 × 75,53 px |
| Laptop 1280 × 720, skala 80% | 629,75 × 629,75 px | sekitar 55,98 × 55,98 px |
| HP 390 × 844, detail | 960 × 960 px | 86 × 86 px |
| HP 390 × 844, ringkasan | 354 × 354 px | sekitar 30,91 × 30,91 px |

Area bermain laptop dapat memakai lebar hingga 1440 px. Lebar papan dibatasi ruang layar setelah menyediakan panel pemain 300 px dan jarak 24 px. Kontrol 80–120% serta preferensi tersimpan tetap berlaku terhadap ukuran dasar baru. Mode HP dan tombol cepat tetap memakai perilaku sebelumnya.

Semua 40 petak diukur pada keempat tampilan. Selisih ukuran maksimum 0,016 piksel CSS berasal dari pembulatan grid. Enam tes gerakan/geometri, 12 skenario browser terkait papan/HP, serta build web/TypeScript lolos. Ukuran pada frontend terbitan cocok dengan hasil lokal, tanpa overflow horizontal atau isi tengah yang melampaui ruangnya.

Tayang di [aurvy.ai.id](https://aurvy.ai.id) dan [domain Pages](https://wni-simulator-1ne.pages.dev), deployment [ca82a055](https://ca82a055.wni-simulator-1ne.pages.dev).

## Riwayat

Pendekatan bobot tepi 2,5 sebelumnya menghasilkan petak memanjang dan diganti dengan grid seragam. Pembesaran saat ini mempertahankan grid seragam tersebut dan memperbesar ukuran keseluruhan sesuai pilihan terbaru pengguna.
