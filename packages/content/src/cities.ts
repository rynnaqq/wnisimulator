import type { CityProfile } from '../../game/src/types.ts';
import { CITY_WAGES_2026 } from './city-wages-2026.ts';

/** 93 autonomous cities + five DKI administrative cities; no regencies. Verified 2026-10-21. */
export const CITY_CATALOG_SOURCE = 'https://ditjenbinaadwil.kemendagri.go.id/peraturan/keputusan-menteri-dalam-negeri-nomor-30022-2138-tahun-2025';
export const UMP_2026_SOURCE = 'https://satudata.kemnaker.go.id/data/kumpulan-data/3005';
const PROVINCES: Record<string, { name: string; wage: number; group: string; color: string }> = {
  "11": {
    "name": "Aceh",
    "wage": 3932552,
    "group": "Sumatera",
    "color": "#e8a848"
  },
  "12": {
    "name": "Sumatera Utara",
    "wage": 3228949,
    "group": "Sumatera",
    "color": "#e8a848"
  },
  "13": {
    "name": "Sumatera Barat",
    "wage": 3182955,
    "group": "Sumatera",
    "color": "#e8a848"
  },
  "14": {
    "name": "Riau",
    "wage": 3780495,
    "group": "Sumatera",
    "color": "#e8a848"
  },
  "15": {
    "name": "Jambi",
    "wage": 3471497,
    "group": "Sumatera",
    "color": "#e8a848"
  },
  "16": {
    "name": "Sumatera Selatan",
    "wage": 3942963,
    "group": "Sumatera",
    "color": "#e8a848"
  },
  "17": {
    "name": "Bengkulu",
    "wage": 2827250,
    "group": "Sumatera",
    "color": "#e8a848"
  },
  "18": {
    "name": "Lampung",
    "wage": 3047734,
    "group": "Sumatera",
    "color": "#e8a848"
  },
  "19": {
    "name": "Kepulauan Bangka Belitung",
    "wage": 4035000,
    "group": "Sumatera",
    "color": "#e8a848"
  },
  "21": {
    "name": "Kepulauan Riau",
    "wage": 3879520,
    "group": "Sumatera",
    "color": "#e8a848"
  },
  "31": {
    "name": "DKI Jakarta",
    "wage": 5729876,
    "group": "Jawa",
    "color": "#d96767"
  },
  "32": {
    "name": "Jawa Barat",
    "wage": 2317601,
    "group": "Jawa",
    "color": "#d96767"
  },
  "33": {
    "name": "Jawa Tengah",
    "wage": 2327386.07,
    "group": "Jawa",
    "color": "#d96767"
  },
  "34": {
    "name": "Daerah Istimewa Yogyakarta",
    "wage": 2417495,
    "group": "Jawa",
    "color": "#d96767"
  },
  "35": {
    "name": "Jawa Timur",
    "wage": 2446880,
    "group": "Jawa",
    "color": "#d96767"
  },
  "36": {
    "name": "Banten",
    "wage": 3100881.4,
    "group": "Jawa",
    "color": "#d96767"
  },
  "51": {
    "name": "Bali",
    "wage": 3207459,
    "group": "Bali & Nusa Tenggara",
    "color": "#a77ac4"
  },
  "52": {
    "name": "Nusa Tenggara Barat",
    "wage": 2673861,
    "group": "Bali & Nusa Tenggara",
    "color": "#a77ac4"
  },
  "53": {
    "name": "Nusa Tenggara Timur",
    "wage": 2455898,
    "group": "Bali & Nusa Tenggara",
    "color": "#a77ac4"
  },
  "61": {
    "name": "Kalimantan Barat",
    "wage": 3054552,
    "group": "Kalimantan",
    "color": "#55a878"
  },
  "62": {
    "name": "Kalimantan Tengah",
    "wage": 3686138,
    "group": "Kalimantan",
    "color": "#55a878"
  },
  "63": {
    "name": "Kalimantan Selatan",
    "wage": 3725000,
    "group": "Kalimantan",
    "color": "#55a878"
  },
  "64": {
    "name": "Kalimantan Timur",
    "wage": 3762431,
    "group": "Kalimantan",
    "color": "#55a878"
  },
  "65": {
    "name": "Kalimantan Utara",
    "wage": 3775243,
    "group": "Kalimantan",
    "color": "#55a878"
  },
  "71": {
    "name": "Sulawesi Utara",
    "wage": 4002630,
    "group": "Sulawesi",
    "color": "#4d9bc4"
  },
  "72": {
    "name": "Sulawesi Tengah",
    "wage": 3179565,
    "group": "Sulawesi",
    "color": "#4d9bc4"
  },
  "73": {
    "name": "Sulawesi Selatan",
    "wage": 3921088,
    "group": "Sulawesi",
    "color": "#4d9bc4"
  },
  "74": {
    "name": "Sulawesi Tenggara",
    "wage": 3306496.18,
    "group": "Sulawesi",
    "color": "#4d9bc4"
  },
  "75": {
    "name": "Gorontalo",
    "wage": 3405144,
    "group": "Sulawesi",
    "color": "#4d9bc4"
  },
  "76": {
    "name": "Sulawesi Barat",
    "wage": 3315934,
    "group": "Sulawesi",
    "color": "#4d9bc4"
  },
  "81": {
    "name": "Maluku",
    "wage": 3334490,
    "group": "Maluku",
    "color": "#438788"
  },
  "82": {
    "name": "Maluku Utara",
    "wage": 3510240,
    "group": "Maluku",
    "color": "#438788"
  },
  "91": {
    "name": "Papua",
    "wage": 4436283,
    "group": "Papua",
    "color": "#526f9f"
  },
  "92": {
    "name": "Papua Barat",
    "wage": 3841000,
    "group": "Papua",
    "color": "#526f9f"
  },
  "93": {
    "name": "Papua Selatan",
    "wage": 4508100,
    "group": "Papua",
    "color": "#526f9f"
  },
  "94": {
    "name": "Papua Tengah",
    "wage": 4285848,
    "group": "Papua",
    "color": "#526f9f"
  },
  "95": {
    "name": "Papua Pegunungan",
    "wage": 4508714,
    "group": "Papua",
    "color": "#526f9f"
  },
  "96": {
    "name": "Papua Barat Daya",
    "wage": 3766000,
    "group": "Papua",
    "color": "#526f9f"
  }
};
const CITY_REGIONS: [string, string, string, 'kota' | 'kota-administrasi'][] = [
  ["11.71","Banda Aceh","11","kota"],
  ["11.72","Sabang","11","kota"],
  ["11.73","Lhokseumawe","11","kota"],
  ["11.74","Langsa","11","kota"],
  ["11.75","Subulussalam","11","kota"],
  ["12.71","Medan","12","kota"],
  ["12.72","Pematangsiantar","12","kota"],
  ["12.73","Sibolga","12","kota"],
  ["12.74","Tanjungbalai","12","kota"],
  ["12.75","Binjai","12","kota"],
  ["12.76","Tebing Tinggi","12","kota"],
  ["12.77","Padangsidimpuan","12","kota"],
  ["12.78","Gunungsitoli","12","kota"],
  ["13.71","Padang","13","kota"],
  ["13.72","Solok","13","kota"],
  ["13.73","Sawahlunto","13","kota"],
  ["13.74","Padang Panjang","13","kota"],
  ["13.75","Bukittinggi","13","kota"],
  ["13.76","Payakumbuh","13","kota"],
  ["13.77","Pariaman","13","kota"],
  ["14.71","Pekanbaru","14","kota"],
  ["14.72","Dumai","14","kota"],
  ["15.71","Jambi","15","kota"],
  ["15.72","Sungai Penuh","15","kota"],
  ["16.71","Palembang","16","kota"],
  ["16.72","Pagar Alam","16","kota"],
  ["16.73","Lubuklinggau","16","kota"],
  ["16.74","Prabumulih","16","kota"],
  ["17.71","Bengkulu","17","kota"],
  ["18.71","Bandar Lampung","18","kota"],
  ["18.72","Metro","18","kota"],
  ["19.71","Pangkalpinang","19","kota"],
  ["21.71","Batam","21","kota"],
  ["21.72","Tanjungpinang","21","kota"],
  ["31.71","Jakarta Pusat","31","kota-administrasi"],
  ["31.72","Jakarta Utara","31","kota-administrasi"],
  ["31.73","Jakarta Barat","31","kota-administrasi"],
  ["31.74","Jakarta Selatan","31","kota-administrasi"],
  ["31.75","Jakarta Timur","31","kota-administrasi"],
  ["32.71","Bogor","32","kota"],
  ["32.72","Sukabumi","32","kota"],
  ["32.73","Bandung","32","kota"],
  ["32.74","Cirebon","32","kota"],
  ["32.75","Bekasi","32","kota"],
  ["32.76","Depok","32","kota"],
  ["32.77","Cimahi","32","kota"],
  ["32.78","Tasikmalaya","32","kota"],
  ["32.79","Banjar","32","kota"],
  ["33.71","Magelang","33","kota"],
  ["33.72","Surakarta","33","kota"],
  ["33.73","Salatiga","33","kota"],
  ["33.74","Semarang","33","kota"],
  ["33.75","Pekalongan","33","kota"],
  ["33.76","Tegal","33","kota"],
  ["34.71","Yogyakarta","34","kota"],
  ["35.71","Kediri","35","kota"],
  ["35.72","Blitar","35","kota"],
  ["35.73","Malang","35","kota"],
  ["35.74","Probolinggo","35","kota"],
  ["35.75","Pasuruan","35","kota"],
  ["35.76","Mojokerto","35","kota"],
  ["35.77","Madiun","35","kota"],
  ["35.78","Surabaya","35","kota"],
  ["35.79","Batu","35","kota"],
  ["36.71","Tangerang","36","kota"],
  ["36.72","Cilegon","36","kota"],
  ["36.73","Serang","36","kota"],
  ["36.74","Tangerang Selatan","36","kota"],
  ["51.71","Denpasar","51","kota"],
  ["52.71","Mataram","52","kota"],
  ["52.72","Bima","52","kota"],
  ["53.71","Kupang","53","kota"],
  ["61.71","Pontianak","61","kota"],
  ["61.72","Singkawang","61","kota"],
  ["62.71","Palangka Raya","62","kota"],
  ["63.71","Banjarmasin","63","kota"],
  ["63.72","Banjarbaru","63","kota"],
  ["64.71","Balikpapan","64","kota"],
  ["64.72","Samarinda","64","kota"],
  ["64.74","Bontang","64","kota"],
  ["65.71","Tarakan","65","kota"],
  ["71.71","Manado","71","kota"],
  ["71.72","Bitung","71","kota"],
  ["71.73","Tomohon","71","kota"],
  ["71.74","Kotamobagu","71","kota"],
  ["72.71","Palu","72","kota"],
  ["73.71","Makassar","73","kota"],
  ["73.72","Parepare","73","kota"],
  ["73.73","Palopo","73","kota"],
  ["74.71","Kendari","74","kota"],
  ["74.72","Baubau","74","kota"],
  ["75.71","Gorontalo","75","kota"],
  ["81.71","Ambon","81","kota"],
  ["81.72","Tual","81","kota"],
  ["82.71","Ternate","82","kota"],
  ["82.72","Tidore Kepulauan","82","kota"],
  ["91.71","Jayapura","91","kota"],
  ["96.71","Sorong","96","kota"],
];

export const INDONESIAN_CITIES: CityProfile[] = CITY_REGIONS.map(([regionCode, name, provinceCode, localityType]) => {
  const province = PROVINCES[provinceCode];
  const wage = CITY_WAGES_2026[regionCode];
  return { regionCode, name, provinceCode, provinceName: province.name, localityType, group: province.group, color: province.color, year: 2026,
    ...(wage ?? { wage: province.wage, wageType: 'UMP' as const, sourceUrl: UMP_2026_SOURCE, sourceTitle: 'Satu Data Kemnaker — UMP 2026', referenceNote: 'Acuan provinsi; UMK kota belum tersedia pada katalog ini.' }),
  };
});
