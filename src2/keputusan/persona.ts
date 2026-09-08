import type { StrategiConfig } from "../dagang/strategi.js";

// PERSONA — diadaptasi dari konsep Maverick (MIT), tapi diterapkan pada data yang
// benar-benar kita punya. Persona mengubah TIGA hal:
//   1. bobot: komponen skor mana yang diperbesar/diperkecil
//   2. syarat: gerbang wajib sebelum sebuah token boleh jadi sinyal
//   3. strategi: gaya entry (agresif vs sabar), SL, TP
// Jadi persona benar-benar mengubah perilaku, bukan sekadar label.

export type PersonaId = "PEMBURU_ROKET" | "PEMBURU_META" | "PENGINTAI_WHALE" | "SEIMBANG" | "RH_FOMO";

export interface Bobot {
  likuiditas: number;
  volume: number;
  mcap: number;
  keamanan: number;
  holder: number;
  pertumbuhanHolder: number;
  struktur: number;
  floor: number;
  tekananBeli: number;
  narasi: number;
  // Berapa banyak wallet pintar/terkenal masuk BERSAMAAN. Komponen terbesar di
  // formula RH-FOMO; sebelumnya tidak ada sebagai komponen tersendiri.
  konvergensi: number;
}

export interface SyaratPersona {
  minSmartMoney?: number; // wajib ada N smart money (data GMGN)
  minKol?: number; // wajib ada N KOL
  wajibNarasiCocok?: boolean; // wajib cocok narasi/meta panas
  wajibStrukturBullish?: boolean;
  minHolder?: number;
  maksUmurJam?: number; // hanya token lebih muda dari ini
}

export interface Persona {
  id: PersonaId;
  nama: string;
  penjelasan: string;
  bobot: Bobot;
  syarat: SyaratPersona;
  strategi: Partial<StrategiConfig>;
  // Ambang skor khusus persona (menimpa screener.skorMinimum). RH-FOMO memakai 75
  // sesuai rumus aslinya (`score >= 0.75`).
  ambangSkor?: number;
}

// Bobot dasar mengikuti PERINGKAT KEPENTINGAN EMPIRIS (MELT, 41.470 launch,
// Random Forest + ablasi): aktivitas pasar > statistik bundle > konsentrasi
// kepemilikan > faktor kontekstual.
//   • aliran/pertumbuhan holder & volume dinaikkan (kelompok peringkat #1)
//   • band MCAP diturunkan (kontekstual, peringkat terendah)
//   • narasi diturunkan — sesuai prinsip user sendiri: attention itu KONFIRMASI,
//     bukan tesis utama
const BOBOT_NETRAL: Bobot = {
  likuiditas: 1, volume: 1.3, mcap: 0.6, keamanan: 1, holder: 1,
  pertumbuhanHolder: 1.4, struktur: 0.9, floor: 0.8, tekananBeli: 1.2, narasi: 0.7,
  // Komponen konvergensi bernilai maksimum 20 poin — dua kali lipat komponen lain.
  // Bobot 1,0 di sini sudah setara ~13% dari skor; jangan tertipu angka kecilnya.
  konvergensi: 1.0,
};

export const PERSONAS: Record<PersonaId, Persona> = {
  SEIMBANG: {
    id: "SEIMBANG",
    nama: "Seimbang",
    penjelasan: "Semua kriteria dinilai setara. Cocok untuk mengumpulkan data awal sebelum memilih gaya.",
    bobot: { ...BOBOT_NETRAL },
    syarat: {},
    strategi: {},
  },

  PEMBURU_ROKET: {
    id: "PEMBURU_ROKET",
    nama: "Pemburu Roket",
    penjelasan:
      "Kejar momentum & volatilitas tinggi pada token yang masih sangat muda. Masuk lebih agresif, target profit lebih tinggi, tapi risiko rug jauh lebih besar.",
    bobot: {
      ...BOBOT_NETRAL,
      volume: 1.6,        // ledakan volume = sinyal utama
      struktur: 1.3,
      tekananBeli: 1.4,
      narasi: 1.2,
      likuiditas: 0.7,    // rela likuiditas lebih tipis
      mcap: 0.8,
      pertumbuhanHolder: 1.2,
    },
    syarat: { maksUmurJam: 24, minHolder: 30 },
    strategi: {
      antiKejarNaikPct: 80,      // lebih toleran mengejar
      offsetSupportLevel: 0,      // masuk di support pertama, tidak menunggu lebih dalam
      undercutSupportPct: 1,
      stopLossPct: 45,            // ruang gerak lebih lebar
      takeProfit: [
        { naikPct: 100, jualPorsi: 0.4 },
        { naikPct: 300, jualPorsi: 0.4 },
      ],
      trailingStopPct: 35,        // sisa 20% jadi moon bag
      kedaluwarsaLadderJam: 8,
    },
  },

  PEMBURU_META: {
    id: "PEMBURU_META",
    nama: "Pemburu Meta",
    penjelasan:
      "Fokus pada narasi/meta yang sedang panas (cat, dog, AI, atau peniru coin pemenang) dan pertumbuhan komunitas. Hanya masuk kalau narasinya cocok.",
    bobot: {
      ...BOBOT_NETRAL,
      narasi: 2.0,             // narasi jadi penentu utama
      pertumbuhanHolder: 1.8,  // komunitas tumbuh = meta hidup
      holder: 1.2,
      tekananBeli: 1.2,
      mcap: 1.2,               // sweet spot MCAP penting agar masih ada ruang naik
      volume: 0.9,
      floor: 0.8,
    },
    syarat: { wajibNarasiCocok: true, minHolder: 60 },
    strategi: {
      antiKejarNaikPct: 50,
      kedaluwarsaLadderJam: 36,  // meta bergerak lebih lambat, sabar menunggu
      takeProfit: [
        { naikPct: 80, jualPorsi: 0.5 },
        { naikPct: 200, jualPorsi: 0.5 },
      ],
    },
  },

  PENGINTAI_WHALE: {
    id: "PENGINTAI_WHALE",
    nama: "Pengintai Whale",
    penjelasan:
      "Hanya ikut kalau smart money / KOL sudah masuk dan top trader masih hold. Paling selektif — sinyal jarang, tapi kualitas holder paling terjamin.",
    bobot: {
      ...BOBOT_NETRAL,
      holder: 2.0,        // kualitas holder & smart money jadi penentu
      konvergensi: 2.0,   // persona ini memang berburu wallet pintar yang masuk barengan
      keamanan: 1.3,
      likuiditas: 1.2,
      floor: 1.2,
      narasi: 0.7,
      volume: 0.8,
    },
    syarat: { minSmartMoney: 3, minHolder: 80, wajibStrukturBullish: false },
    strategi: {
      antiKejarNaikPct: 30,       // sangat anti mengejar
      offsetSupportLevel: 1,
      undercutSupportPct: 3,
      stopLossPct: 30,
      kedaluwarsaLadderJam: 24,
    },
  },

  // ---------------------------------------------------------------------------
  // RH-FOMO — bobot persis dari formula yang dibagikan @magersih:
  //   25% Smart Wallet Convergence
  //   20% Early Flow Acceleration
  //   15% Liquidity Absorption
  //   15% Volume Expansion
  //   10% Liquidity Quality
  //   10% Structure
  //    5% Social Confirmation
  //
  // Inti gagasannya: aliran wallet dulu, sosial belakangan sebagai KONFIRMASI —
  // bukan sumber sinyal. Keamanan/holder/MCAP sengaja berbobot 0 di SKOR karena
  // di formula aslinya hal itu ditangani lewat aturan TOLAK, bukan lewat nilai.
  // Gerbang penolakan bot (honeypot, LP, bundle, rat, dsb.) tetap berjalan penuh.
  //
  // Angka bobot di bawah = persen_target ÷ poin_maks_komponen × 10, karena porsi
  // efektif tiap komponen = bobot × poin maksimumnya (lihat `tambah` di scorer).
  //   konvergensi 25/20×10=12.5 · pertumbuhanHolder 20/15×10=13.3
  //   tekananBeli 15/5×10=30    · volume 15/15×10=10
  //   likuiditas  10/15×10=6.7  · struktur 10/15×10=6.7 · narasi 5/15×10=3.3
  RH_FOMO: {
    id: "RH_FOMO",
    nama: "RH-FOMO",
    penjelasan:
      "Bobot dari formula RH-FOMO: konvergensi smart wallet paling berat (25%), sosial cuma 5% karena sosial itu konfirmasi bukan sumber sinyal. Keamanan tidak dinilai di skor — ditangani gerbang penolakan.",
    bobot: {
      konvergensi: 12.5,        // 25% — smart wallet convergence
      pertumbuhanHolder: 13.3,  // 20% — early flow acceleration
      tekananBeli: 30,          // 15% — liquidity absorption (beli menyerap jual)
      volume: 10,               // 15% — volume expansion
      likuiditas: 6.7,          // 10% — liquidity quality
      struktur: 6.7,            // 10% — structure
      narasi: 3.3,              //  5% — social confirmation
      mcap: 0,
      keamanan: 0,
      holder: 0,
      floor: 0,
    },
    syarat: {},
    strategi: {
      antiKejarNaikPct: 35,
      offsetSupportLevel: 1,
      undercutSupportPct: 2,
    },
    ambangSkor: 75,
  },
};

export function getPersona(id: string | undefined): Persona {
  return PERSONAS[(id as PersonaId) ?? "SEIMBANG"] ?? PERSONAS.SEIMBANG;
}
