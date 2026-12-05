import type { CityProfile } from '../../game/src/types.ts';

type WageReference = Pick<CityProfile, 'wage' | 'wageType' | 'sourceUrl' | 'sourceTitle' | 'referenceNote'>;
/** Published general minimum wages, excluding sector-specific wages and proposals. */
export const CITY_WAGES_2026: Record<string, WageReference> = {};
function add(sourceTitle: string, sourceUrl: string, entries: Record<string, number>, wageType: 'UMK' | 'UMP' = 'UMK') {
  for (const [regionCode, wage] of Object.entries(entries)) {
    CITY_WAGES_2026[regionCode] = { wage, wageType, sourceUrl, sourceTitle };
  }
}

add('Kepgub Jawa Barat 561.7/Kep.862-Kesra/2025', 'https://jdih.jabarprov.go.id/page/eksekusi_download/32/2025kg00320862.pdf', {
  '32.71': 5_437_203, '32.72': 3_192_807, '32.73': 4_737_678, '32.74': 2_878_646,
  '32.75': 5_999_443, '32.76': 5_522_662, '32.77': 4_090_568, '32.78': 2_980_336, '32.79': 2_361_241,
});
add('Kepgub Jawa Tengah 100.3.3.1/505 Tahun 2025', 'https://jdih.jatengprov.go.id/inventarisasi-hukum/unduh/eyJpdiI6IjFyNDhFT3R5TjVFTnoyank3QnBoYlE9PSIsInZhbHVlIjoiTW13OHNGODRLTEZBa2M1MHQzdTFlUT09IiwibWFjIjoiYTBkYTAwOTA0ZmYwZjNmY2M5NGUyMzdhZTc0ZmQzNWUwMzUyN2VmMWI1M2JjNjZiMGI1OGU5M2M5MjBmYzRjYyIsInRhZyI6IiJ9/KEPGUB', {
  '33.71': 2_429_285, '33.72': 2_570_000, '33.73': 2_698_273.24,
  '33.74': 3_701_709, '33.75': 2_700_926, '33.76': 2_526_510,
});
add('Kepgub Jawa Timur 100.3.3.1/937/013/2025', 'https://files.jdih.jatimprov.go.id/jdih-prod/uploads/topics/2025kg00350937.pdf', {
  '35.71': 2_742_806, '35.72': 2_639_518, '35.73': 3_736_101, '35.74': 3_045_172,
  '35.75': 3_555_301, '35.76': 3_208_556, '35.77': 2_588_794, '35.78': 5_288_796, '35.79': 3_562_484,
});
add('Pemkot Yogyakarta — Kepgub DIY 443/2025', 'https://warta.jogjakota.go.id/detail/index/45552/pemkot-yogya-umumkan-umk-2026-rp-282-juta-alami-kenaikan-65-persen-2025-12-24', { '34.71': 2_827_593 });
add('Media Center Riau — penetapan UMK 2026', 'https://mediacenter.riau.go.id/arsip/94797', { '14.71': 3_998_179.46, '14.72': 4_431_174.69 });
add('Kepgub Sulawesi Selatan — UMK Makassar 2026', 'https://admin.ppid.makassarkota.go.id/uploads/file/1767325024_402174e1e1b2a2a9c0b9.pdf', { '73.71': 4_148_179 });
add('Pemprov Papua — Kepgub 100.3.3.1/KEP.409/2025', 'https://papua.go.id/view-detail-produkhukum-549/upah-minimum-provinsi-papua-tahun-2026.html', { '91.71': 4_436_283 }, 'UMP');
add('RRI / Disnaker Baubau — UMP Sultra 2026', 'https://rri.co.id/baubau/regional/2105703/disnaker-baubau-tegaskan-ump-dipatuhi-buat-kontrak-tertulis', { '74.72': 3_306_496.18 }, 'UMP');
add('Pemprov Gorontalo — UMP 2026', 'https://berita.gorontaloprov.go.id/2025/12/22/pemprov-tetapkan-besaran-ump-tahun-2026-di-provinsi-gorontalo/', { '75.71': 3_405_144 }, 'UMP');
add('ANTARA / Pemprov Papua Barat Daya — UMP 2026', 'https://www.antaranews.com/berita/5320234/pemprov-papua-barat-daya-tetapkan-kenaikan-ump-2026-jadi-rp37-juta', { '96.71': 3_766_000 }, 'UMP');
add('Kepgub Kalimantan Barat 1355/NAKERTRAN/2025', 'https://jdih.pontianak.go.id/media/peraturan/2025/2025kepgub1355.pdf', { '61.71': 3_205_220, '61.72': 3_247_387 });
add('Kepgub Kalimantan Selatan 100.3.3.1/01107/KUM/2025', 'https://ppidutama.kalselprov.go.id/wp-content/uploads/2025/12/KEPGUB-UMK-DAN-UMSK-TAHUN-2026.pdf', { '63.71': 3_855_894, '63.72': 3_843_037.66 });
add('BPS Kalimantan Timur / Disnakertrans — Upah Minimum Regional 2026', 'https://kaltim.bps.go.id/id/statistics-table/2/MzEwIzI%3D/upah-minimum-.html', { '64.71': 3_856_694.43, '64.72': 3_983_882, '64.74': 3_799_480 });
add('Kepgub Bali 1021/03-M/HK/2025', 'https://disnakeresdm.baliprov.go.id/wp-content/uploads/2025/12/PENGUMUMAN-DAN-SK-UMK-UMSK-TAHUN-2026.pdf', { '51.71': 3_499_878.78 });
add('Kepgub Kalimantan Tengah 188.44/492/2025 — salinan dokumen', 'https://drive.usercontent.google.com/download?export=download&id=14epIlxAcjLvspZvIaYU5gTeHuwztWGNc', { '62.71': 3_724_677.99 });
add('Disnakertrans Kalimantan Utara — LKjIP, Tabel 3.8', 'https://e-sakip.kaltaraprov.go.id/storage/file/sakip/115-lkjip-2026%2820260201224408%29.pdf', { '65.71': 4_742_169 });
add('Disnaker Kota Bima — UMK 2026', 'https://naker.bimakota.go.id/web/detail-pengumuman/113/umk-kota-bima-tahun-2026', { '52.72': 2_831_163 });
add('Detik / Kepala Disnakertrans Kota Kupang — UMK 2026', 'https://www.detik.com/bali/nusra/d-8274265/naik-rp-136-156-umk-kota-kupang-2026-jadi-rp-2-532-852', { '53.71': 2_532_852.79 });
add('Kepgub Sulawesi Utara 407/2025 — salinan dokumen', 'https://www.scribd.com/document/983434319/UMK-MANADO-2026', { '71.71': 4_022_017 });
add('Kepgub Sulawesi Tengah 500.15.14.1/486/DIS.NAKERTRANS-G.ST/2025', 'https://jdih.sultengprov.go.id/produk-hukum/detailperaturan/1175', { '72.71': 3_619_466.72 });
add('RRI / Pemprov Sultra — penetapan upah minimum 2026', 'https://rri.co.id/kendari/regional/2073075/contact.html', { '74.71': 3_516_070.42 });
add('RRI / DPRD Ambon — penerapan UMK 2026', 'https://rri.co.id/ambon/regional/2146887/faq.html', { '81.71': 3_381_225 });
add('SK UMK Kota Ternate Tahun 2026 — salinan dokumen', 'https://fr.scribd.com/document/990909338/Sk-Umk-Kota-Ternate-Tahun-2026', { '82.71': 3_599_562 });
add('Kepgub Banten 703/2025', 'https://ppid.bantenprov.go.id/storage/document/kepgub-banten-upah-minimum-kabupaten-dan-kota-tahun-2026-202512241557.pdf', {
  '36.71': 5_399_405.69, '36.72': 5_469_922.59, '36.73': 4_665_927.94, '36.74': 5_247_870,
});
add('Kepgub Kepulauan Riau 1331/2025', 'https://disnaker.batam.go.id/wp-content/uploads/sites/36/2025/12/SK-UMK-BATAM-TAHUN-2026.pdf', { '21.71': 5_357_982 });
add('Diskominfo Kepri — penetapan UMK Tanjungpinang 2026', 'https://www.kepriprov.go.id/siaran-pers/832-rilis-diskominfo-xii-2025', { '21.72': 3_879_520 });
add('ANTARA / Gubernur Jambi — UMK 2026', 'https://jambi.antaranews.com/berita/642679/gubernur-jambi-umumkan-ump-umk-tahun-2026', { '15.71': 3_868_963 });
add('Kepgub Sumatera Utara 188.44/908/KPTS/2025 — salinan dokumen', 'https://www.scribd.com/document/980228275/Sk-Umk-Sumatera-Utara-2026-compressed', {
  '12.71': 4_335_198, '12.73': 3_668_667.50, '12.74': 3_496_856.58, '12.75': 3_367_913.55,
  '12.76': 3_229_957.70, '12.77': 3_416_803,
});
add('Kepgub Bengkulu K.647.DKKTRANS Tahun 2025', 'https://data.bengkuluprov.go.id/dataset/upah-minimum-kabupaten-tahun-2026', { '17.71': 3_089_218.66 });
add('Kepgub Lampung G/881/V.08/HK/2025', 'https://jdih.lampungprov.go.id/product-hukum/provinsi/11562/pdf/penetapan-upah-minimum-kota-bandar-lampung-tahun-2026', { '18.71': 3_491_889 });
add('Kepgub Lampung G/880/V.08/HK/2025', 'https://jdih.lampungprov.go.id/product-hukum/provinsi/11566/pdf/penetapan-upah-minimum-kota-metro-tahun-2026?req-download=file', { '18.72': 3_050_498 });
add('ANTARA NTB — UMK Kota Mataram 2026', 'https://mataram.antaranews.com/tag/umk-kota-mataram/1', { '52.71': 3_019_015 });
add('Detik / Disnaker Kota Palembang — penetapan UMK 2026', 'https://www.detik.com/sumbagsel/berita/d-8276889/umk-dan-umsk-palembang-tahun-2026-naik-7-05-persen', { '16.71': 4_192_837 });
add('Satu Data Kemnaker — UMP DKI Jakarta 2026', 'https://satudata.kemnaker.go.id/data/kumpulan-data/3005', {
  '31.71': 5_729_876, '31.72': 5_729_876, '31.73': 5_729_876, '31.74': 5_729_876, '31.75': 5_729_876,
}, 'UMP');
