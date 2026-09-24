// FIXTURE katalis (24 Sep 2026): kunciKatalis/klasterKatalis/pilihPemimpin (fungsi murni) + katalisTick dengan rank & deps palsu.
//   LOG_LEVEL=error npx tsx src2/alat/uji-katalis.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji, getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import {
  kunciKatalis, ekstrakUrlStatusX, klasterKatalis, poolAnomali, pilihPemimpin, nilaiPemicuNpKatalis, katalisTick, ringkasKatalis,
  type DepsKatalis,
} from "../belajar/katalis.js";
import { kertasNpTick, type BarisRank } from "../belajar/risetNp.js";
import type { DepsNoid } from "../belajar/noidKertas.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const baru = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };

getConfig().risetNp.aktif = true; // katalisTick gate — sama seperti uji-riset-np.ts

const T0S = 1_790_000_000; // detik
const MNT = 60;

const tok = (over: Partial<BarisRank> & { address: string }): BarisRank => ({
  symbol: "X", creation_timestamp: T0S, market_cap: 10_000, volume: 5_000, holder_count: 50, ...over,
});

console.log("== kunciKatalis: normalisasi simbol ==");
{
  uji("simbol $K2! → sym:K2 (buang $, non-alnum, uppercase)", kunciKatalis(tok({ address: "A", symbol: "$K2!" })).includes("sym:K2"));
  uji("simbol umum SOL diabaikan", !kunciKatalis(tok({ address: "A", symbol: "sol" })).some((k) => k.startsWith("sym:")));
  uji("simbol umum PUMP diabaikan", !kunciKatalis(tok({ address: "A", symbol: "pump" })).some((k) => k.startsWith("sym:")));
  uji("simbol 1 huruf diabaikan", !kunciKatalis(tok({ address: "A", symbol: "k" })).some((k) => k.startsWith("sym:")));
  uji("simbol kosong diabaikan", !kunciKatalis(tok({ address: "A", symbol: "" })).some((k) => k.startsWith("sym:")));
  uji("simbol 2 huruf lolos (bukan umum)", kunciKatalis(tok({ address: "A", symbol: "K9" })).includes("sym:K9"));
}

console.log("== kunciKatalis: URL status X ==");
{
  uji("x.com/handle/status/id", ekstrakUrlStatusX("https://x.com/elonmusk/status/1234567890")?.handle === "elonmusk");
  uji("twitter.com juga cocok", ekstrakUrlStatusX("https://twitter.com/elonmusk/status/1234567890")?.handle === "elonmusk");
  uji("query ?s=46 diabaikan", ekstrakUrlStatusX("https://x.com/elonmusk/status/1234567890?s=46")?.statusId === "1234567890");
  uji("trailing slash diabaikan", ekstrakUrlStatusX("https://x.com/elonmusk/status/1234567890/")?.statusId === "1234567890");
  uji("handle dinormalisasi huruf kecil", ekstrakUrlStatusX("https://x.com/ElonMusk/status/1234567890")?.handle === "elonmusk");
  uji("bukan URL status → null", ekstrakUrlStatusX("https://x.com/elonmusk") === null);
  uji("kosong/undefined → null", ekstrakUrlStatusX(undefined) === null && ekstrakUrlStatusX("") === null);
  const kunci = kunciKatalis(tok({ address: "A", symbol: "K2", twitter_username: "https://x.com/elonmusk/status/999" }));
  uji("token dengan simbol + URL status → 2 kunci", kunci.length === 2 && kunci.includes("sym:K2") && kunci.includes("x:elonmusk/999"), kunci);
  const kunciWebsite = kunciKatalis(tok({ address: "A", symbol: "zz", website: "https://x.com/elonmusk/status/777" }));
  uji("URL status di website (bukan twitter_username) juga terdeteksi", kunciWebsite.includes("x:elonmusk/777"), kunciWebsite);
}

console.log("== klasterKatalis: minimal 3 token, jendela 30 mnt ==");
{
  const tiga = [
    tok({ address: "A1", symbol: "K2", creation_timestamp: T0S }),
    tok({ address: "A2", symbol: "K2", creation_timestamp: T0S + 10 * MNT }),
    tok({ address: "A3", symbol: "K2", creation_timestamp: T0S + 20 * MNT }),
  ];
  const kl3 = klasterKatalis(tiga, T0S + 20 * MNT);
  uji("3 token simbol sama dalam 30 mnt → 1 klaster n=3", kl3.length === 1 && kl3[0]!.n === 3, kl3);
  uji("klaster urut lahir", kl3[0]!.token.map((t) => t.address).join(",") === "A1,A2,A3", kl3[0]);

  const dua = tiga.slice(0, 2);
  uji("hanya 2 token → tidak ada klaster (< minToken)", klasterKatalis(dua, T0S + 20 * MNT).length === 0);

  const luarJendela = [...tiga, tok({ address: "A4", symbol: "K2", creation_timestamp: T0S + 35 * MNT })];
  const klLuar = klasterKatalis(luarJendela, T0S + 35 * MNT);
  uji("token ke-4 di luar jendela (anchor A1) → tetap n=3, bukan 4", klLuar.length === 1 && klLuar[0]!.n === 3, klLuar);

  const dupAlamat = [tiga[0]!, tiga[0]!, tiga[1]!, tiga[2]!];
  uji("alamat duplikat tidak dihitung dua kali", klasterKatalis(dupAlamat, T0S + 20 * MNT)[0]!.n === 3);

  const custom = klasterKatalis(tiga, T0S + 20 * MNT, 1800, 4);
  uji("minToken=4 → 3 token tidak cukup", custom.length === 0);
}

console.log("== klasterKatalis: kunci x: + tokoh ==");
{
  const xTiga = [
    tok({ address: "B1", symbol: "zz1", twitter_username: "https://x.com/elonmusk/status/555" }),
    tok({ address: "B2", symbol: "zz2", creation_timestamp: T0S + 5 * MNT, twitter_username: "https://x.com/elonmusk/status/555" }),
    tok({ address: "B3", symbol: "zz3", creation_timestamp: T0S + 8 * MNT, twitter_username: "https://x.com/elonmusk/status/555" }),
  ];
  const klX = klasterKatalis(xTiga, T0S + 8 * MNT);
  const klaster = klX.find((k) => k.kunci === "x:elonmusk/555");
  uji("klaster x: terbentuk dari URL status sama", !!klaster && klaster.n === 3, klX);
  uji("tokoh terisi untuk elonmusk", klaster?.tokoh === "elonmusk", klaster);

  const nonTokoh = [
    tok({ address: "C1", symbol: "aa1", twitter_username: "https://x.com/randomguy123/status/1" }),
    tok({ address: "C2", symbol: "aa2", creation_timestamp: T0S + 5 * MNT, twitter_username: "https://x.com/randomguy123/status/1" }),
    tok({ address: "C3", symbol: "aa3", creation_timestamp: T0S + 8 * MNT, twitter_username: "https://x.com/randomguy123/status/1" }),
  ];
  const klNon = klasterKatalis(nonTokoh, T0S + 8 * MNT).find((k) => k.kunci === "x:randomguy123/1");
  uji("handle di luar daftar TOKOH → tokoh undefined", klNon !== undefined && klNon.tokoh === undefined, klNon);
}

console.log("== poolAnomali & pilihPemimpin (studi 24 Sep) ==");
{
  uji("holder < 20 → anomali", poolAnomali({ holder: 5 }) === true);
  uji("holder >= 20 → bukan anomali", poolAnomali({ holder: 20 }) === false);
  uji("holder null → dianggap 0 → anomali", poolAnomali({ holder: null }) === true);

  const kandidat = [
    { ca: "P1", launchpad: "meteora_virtual_curve", holder: 2, lajuHolderPerMenit: 500, volume: 999_999 }, // anomali walau laju/volume tinggi
    { ca: "P2", launchpad: "pump.fun", holder: 40, lajuHolderPerMenit: 3, volume: 1_000 },
    { ca: "P3", launchpad: "pump.fun", holder: 60, lajuHolderPerMenit: 8, volume: 500 }, // laju tertinggi di antara non-anomali
  ];
  uji("anomali (holder sangat rendah) KALAH walau laju/volume tertinggi", pilihPemimpin(kandidat).ca === "P3", pilihPemimpin(kandidat));

  const seriLaju = [
    { ca: "Q1", launchpad: "pump.fun", holder: 30, lajuHolderPerMenit: 5, volume: 100 },
    { ca: "Q2", launchpad: "pump.fun", holder: 30, lajuHolderPerMenit: 5, volume: 500 },
  ];
  uji("laju sama → tiebreak volume tertinggi", pilihPemimpin(seriLaju).ca === "Q2");

  const semuaAnomali = [
    { ca: "R1", launchpad: null, holder: 1, lajuHolderPerMenit: null, volume: 10 },
    { ca: "R2", launchpad: null, holder: 3, lajuHolderPerMenit: null, volume: 50 },
  ];
  uji("semua anomali → tetap pilih satu (volume tertinggi)", pilihPemimpin(semuaAnomali).ca === "R2");
}

console.log("== katalisTick: laju pertumbuhan holder/menit menentukan pemimpin lintas tick (volume & launchpad sama) ==");
{
  const d = baru();
  const now0 = T0S * 1000;
  const deps: DepsKatalis = { ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null, bukaNpKatalis: async () => "quote_gagal" };
  const rankA: BarisRank[] = [
    tok({ address: "L1", symbol: "LAJU", creation_timestamp: T0S, holder_count: 30, volume: 100, launchpad_platform: "pump.fun" }),
    tok({ address: "L2", symbol: "LAJU", creation_timestamp: T0S + 1 * MNT, holder_count: 30, volume: 100, launchpad_platform: "pump.fun" }),
    tok({ address: "L3", symbol: "LAJU", creation_timestamp: T0S + 2 * MNT, holder_count: 30, volume: 100, launchpad_platform: "pump.fun" }),
  ];
  await katalisTick(now0, deps, rankA);
  // tick kedua, 5 menit kemudian: L3 holder melonjak (laju tinggi), L1 & L2 nyaris stagnan — volume & launchpad tetap sama
  const now1 = now0 + 5 * 60_000;
  const rankB: BarisRank[] = [
    tok({ address: "L1", symbol: "LAJU", creation_timestamp: T0S, holder_count: 31, volume: 100, launchpad_platform: "pump.fun" }),
    tok({ address: "L2", symbol: "LAJU", creation_timestamp: T0S + 1 * MNT, holder_count: 31, volume: 100, launchpad_platform: "pump.fun" }),
    tok({ address: "L3", symbol: "LAJU", creation_timestamp: T0S + 2 * MNT, holder_count: 80, volume: 100, launchpad_platform: "pump.fun" }),
  ];
  await katalisTick(now1, deps, rankB);
  const row1 = getDb().prepare("SELECT pemimpin_ca FROM katalis_klaster WHERE kunci = 'sym:LAJU'").get() as { pemimpin_ca: string };
  uji("tick kedua: L3 laju pertumbuhan holder tertinggi (50 holder/5 mnt) → jadi pemimpin", row1.pemimpin_ca === "L3", row1);
}

console.log("== katalisTick: klaster baru → kartu + tambah riset (pemimpin dipilih via pilihPemimpin) ==");
{
  const d = baru();
  const now = (T0S + 10 * MNT) * 1000; // setelah semua token klaster lahir (hindari filter clock-skew klasterKatalis)
  const kartu: string[] = [];
  const riset: string[] = [];
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }),
    kirimKartu: (t) => kartu.push(t),
    tambahRiset: async (ca) => { riset.push(ca); return { ok: true, pesan: "ok" }; },
    infoToken: async () => null,
    bukaNpKatalis: async () => "quote_gagal",
  };
  // Tick pertama: belum ada riwayat holder → laju selalu null (0) untuk semua, tiebreak jatuh ke volume.
  // P1 volume TERTINGGI tapi holder sangat rendah (pool anomali) → HARUS kalah dari P2/P3 walau volumenya kecil.
  // Di antara P2/P3 yang bukan anomali, P3 punya volume lebih tinggi → P3 pemimpin.
  const rankUji: BarisRank[] = [
    tok({ address: "P1", symbol: "K2", creation_timestamp: T0S, market_cap: 3_000, volume: 999_999, holder_count: 2, launchpad_platform: "meteora_virtual_curve" }),
    tok({ address: "P2", symbol: "K2", creation_timestamp: T0S + 3 * MNT, market_cap: 3_000, volume: 50, holder_count: 40, launchpad_platform: "pump.fun" }),
    tok({ address: "P3", symbol: "K2", creation_timestamp: T0S + 6 * MNT, market_cap: 3_000, volume: 100, holder_count: 60, launchpad_platform: "pump.fun" }),
  ];
  const hasil = await katalisTick(now, deps, rankUji);
  uji("1 klaster baru terdeteksi", hasil.klasterBaru === 1 && hasil.kartu === 1, hasil);
  uji("kartu terkirim menyebut KATALIS & sym:K2", kartu.length === 1 && kartu[0]!.includes("KATALIS") && kartu[0]!.includes("sym:K2"), kartu);
  const barisMahkota = kartu[0]!.split("\n").find((l) => l.includes("👑"));
  uji("pemimpin P3 ditandai 👑 di kartu (bukan P1 walau volume tertinggi)", !!barisMahkota && barisMahkota.includes("<code>P3</code>"), barisMahkota);
  uji("tambahRiset dipanggil 1x untuk pemimpin P3", riset.length === 1 && riset[0] === "P3", riset);

  const row = getDb().prepare("SELECT * FROM katalis_klaster WHERE kunci = 'sym:K2'").get() as { pemimpin_ca: string; n_token: number; kartu_terkirim: number };
  uji("DB: pemimpin_ca = P3, n_token = 3, kartu_terkirim = 3", row.pemimpin_ca === "P3" && row.n_token === 3 && row.kartu_terkirim === 3, row);

  console.log("== katalisTick: tick berikutnya, klaster sama tanpa perubahan → tidak kirim kartu lagi ==");
  const hasil2 = await katalisTick(now + 60_000, deps, rankUji);
  uji("tanpa token baru → 0 kartu baru", hasil2.kartu === 0, hasil2);
  uji("tambahRiset tidak dipanggil lagi (sudah pernah)", riset.length === 1);

  console.log("== katalisTick: n naik +1 (belum >= 2) → belum kirim kartu lagi ==");
  const rank4 = [...rankUji, tok({ address: "P4", symbol: "K2", creation_timestamp: T0S + 9 * MNT, holder_count: 45, launchpad_platform: "pump.fun" })];
  const hasil3 = await katalisTick(now + 120_000, deps, rank4);
  uji("naik +1 saja → belum kirim ulang", hasil3.kartu === 0, hasil3);

  console.log("== katalisTick: n naik +2 dari kartu terakhir → kirim kartu lagi (klasterNaik) ==");
  const rank5 = [...rank4, tok({ address: "P5", symbol: "K2", creation_timestamp: T0S + 10 * MNT, holder_count: 45, launchpad_platform: "pump.fun" })];
  const hasil4 = await katalisTick(now + 180_000, deps, rank5);
  uji("naik +2 (3→5) → kirim kartu lagi, klasterNaik", hasil4.kartu === 1 && hasil4.klasterNaik === 1 && hasil4.klasterBaru === 0, hasil4);
  uji("riset TIDAK ditambah lagi (guard riset_ditambah_pada)", riset.length === 1);
}

console.log("== katalisTick: batas tambah riset 3/jam lintas beberapa klaster baru ==");
{
  const d = baru();
  const now = (T0S + 10 * MNT) * 1000; // setelah semua token klaster lahir
  const risetCa: string[] = [];
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }),
    kirimKartu: () => {},
    tambahRiset: async (ca) => { risetCa.push(ca); return { ok: true, pesan: "ok" }; },
    infoToken: async () => null,
    bukaNpKatalis: async () => "quote_gagal",
  };
  const klaster3 = (prefix: string, sym: string): BarisRank[] => [
    tok({ address: `${prefix}1`, symbol: sym, creation_timestamp: T0S, holder_count: 30, launchpad_platform: "pump.fun" }),
    tok({ address: `${prefix}2`, symbol: sym, creation_timestamp: T0S + 1 * MNT, holder_count: 30, launchpad_platform: "pump.fun" }),
    tok({ address: `${prefix}3`, symbol: sym, creation_timestamp: T0S + 2 * MNT, holder_count: 30, launchpad_platform: "pump.fun" }),
  ];
  const rankSemua = [...klaster3("A", "KAA"), ...klaster3("B", "KBB"), ...klaster3("C", "KCC"), ...klaster3("D", "KDD")];
  const hasil = await katalisTick(now, deps, rankSemua);
  uji("4 klaster baru terdeteksi", hasil.klasterBaru === 4, hasil);
  uji("hanya 3 kartu yang memicu tambah riset (batas 3/jam)", risetCa.length === 3, risetCa);
  uji("klaster ke-4 tidak dapat jatah riset (riset_ditambah_pada NULL)", (getDb().prepare("SELECT count(*) n FROM katalis_klaster WHERE riset_ditambah_pada IS NULL").get() as { n: number }).n === 1);
}

console.log("== katalisTick: label hasil klaster berumur >= 6 jam (ATH× dari rank & fallback infoToken, hindari pool anomali) ==");
{
  const d = baru();
  const now = T0S * 1000;
  const dulu = now - 7 * 3_600_000; // klaster terdeteksi 7 jam lalu → cukup umur untuk dilabel
  const tokenJson = JSON.stringify([
    { ca: "L1", symbol: "LAB", mc: 3_000, volume: 10, holder: 3, lahir: dulu, launchpad: "meteora_virtual_curve" }, // pool anomali, ATH tinggi tapi palsu
    { ca: "L2", symbol: "LAB", mc: 3_000, volume: 10, holder: 40, lahir: dulu, launchpad: "pump.fun" }, // pemenang asli (non-anomali)
    { ca: "L3", symbol: "LAB", mc: 3_000, volume: 10, holder: 35, lahir: dulu, launchpad: "pump.fun" },
  ]);
  d.prepare(`INSERT INTO katalis_klaster (kunci, pertama_pada, terdeteksi_pada, diperbarui_pada, n_token, pemimpin_ca, pemimpin_mc, token_json, kartu_terkirim)
    VALUES ('sym:LAB', ?, ?, ?, 3, 'L2', 3000, ?, 3)`).run(dulu, dulu, dulu, tokenJson);
  // cache holder_terakhir supaya pemeriksaan anomali di label hasil punya data
  for (const [ca, holder, lp] of [["L1", 3, "meteora_virtual_curve"], ["L2", 40, "pump.fun"], ["L3", 35, "pump.fun"]] as const) {
    d.prepare(`INSERT INTO katalis_token (ca, kunci, simbol, lahir, pertama_terlihat, holder_awal, holder_terakhir, dicek_pada, launchpad) VALUES (?, 'sym:LAB', 'LAB', ?, ?, ?, ?, ?, ?)`)
      .run(ca, dulu, dulu, holder, holder, dulu, lp);
  }
  const infoByCa: Record<string, { price: number; mcap: number; athPrice: number }> = {
    L1: { price: 1, mcap: 3_000, athPrice: 500 }, // athMc = 500/1*3000 = 1_500_000 → x=500 (angka pool anomali, harus dihindari sbg pemenang)
    L2: { price: 1, mcap: 3_000, athPrice: 30 }, // athMc = 90_000 → x=30
    L3: { price: 1, mcap: 3_000, athPrice: 10 }, // athMc = 30_000 → x=10
  };
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }),
    kirimKartu: () => {},
    tambahRiset: async () => ({ ok: true, pesan: "" }),
    infoToken: async (ca) => infoByCa[ca] ?? null,
    bukaNpKatalis: async () => "quote_gagal",
  };
  const hasil = await katalisTick(now, deps, []);
  uji("1 klaster dilabel", hasil.dilabel === 1, hasil);
  const row = getDb().prepare("SELECT hasil_json FROM katalis_klaster WHERE kunci = 'sym:LAB'").get() as { hasil_json: string };
  const h = JSON.parse(row.hasil_json);
  uji("pemenang = L1 dihindari (pool anomali) → pemenang L2 (ATH× tertinggi non-anomali)", h.pemenangCa === "L2", h);
  uji("pemimpinMenang = true (pemimpin_ca=L2 = pemenang)", h.pemimpinMenang === true, h);
  uji("athX L1 tetap tercatat (30 → 500x) walau bukan pemenang", Math.abs(h.athX.L1 - 500) < 1e-6, h);

  console.log("== ringkasKatalis merangkum klaster & label ==");
  const ring = ringkasKatalis(now);
  uji("ringkas menyebut 1 klaster 24 jam & median ATH×", ring.includes("1 klaster 24 jam") && ring.includes("median ATH×"), ring);
}

console.log("== katalisTick: label hasil dibatasi budget (<=20 permintaan infoToken/tick), sisa dicoba tick berikut ==");
{
  const d = baru();
  const now = T0S * 1000;
  const dulu = now - 7 * 3_600_000;
  // 25 token dalam SATU klaster (semua butuh infoToken karena rank kosong & tidak ada history_highest_market_cap)
  const tokens = Array.from({ length: 25 }, (_, i) => ({ ca: `M${i}`, symbol: "BIG", mc: 1_000, volume: 1, holder: 30, lahir: dulu, launchpad: "pump.fun" }));
  d.prepare(`INSERT INTO katalis_klaster (kunci, pertama_pada, terdeteksi_pada, diperbarui_pada, n_token, pemimpin_ca, pemimpin_mc, token_json, kartu_terkirim)
    VALUES ('sym:BIG', ?, ?, ?, 25, 'M0', 1000, ?, 25)`).run(dulu, dulu, dulu, JSON.stringify(tokens));
  let panggilan = 0;
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }),
    kirimKartu: () => {},
    tambahRiset: async () => ({ ok: true, pesan: "" }),
    infoToken: async () => { panggilan++; return { price: 1, mcap: 1_000, athPrice: 2 }; },
    bukaNpKatalis: async () => "quote_gagal",
  };
  const hasil = await katalisTick(now, deps, []);
  uji("budget infoToken dibatasi <= 20/tick", panggilan <= 20, panggilan);
  uji("klaster BELUM dilabel (budget habis di tengah) → dicoba lagi tick berikut", hasil.dilabel === 0, hasil);
  const row = getDb().prepare("SELECT hasil_json FROM katalis_klaster WHERE kunci = 'sym:BIG'").get() as { hasil_json: string | null };
  uji("hasil_json masih NULL (belum difinalisasi)", row.hasil_json === null, row);
}

console.log("== katalisTick: gate risetNp.aktif — mati → tidak melakukan apa pun ==");
{
  const d = baru();
  getConfig().risetNp.aktif = false;
  let dipanggil = false;
  const deps: DepsKatalis = {
    ambilRank: async () => { dipanggil = true; return { rank: [], galat: null }; },
    kirimKartu: () => {},
    tambahRiset: async () => ({ ok: true, pesan: "" }),
    infoToken: async () => null,
    bukaNpKatalis: async () => "quote_gagal",
  };
  const hasil = await katalisTick(T0S * 1000, deps, [tok({ address: "Z1", symbol: "ZZ" })]);
  uji("risetNp.aktif=false → tidak ada aktivitas", !dipanggil && hasil.klasterBaru === 0 && hasil.kartu === 0, hasil);
  getConfig().risetNp.aktif = true;
}

console.log("== nilaiPemicuNpKatalis: fungsi murni (gerbang otomatis np_katalis) ==");
{
  const sehat: BarisRank = { address: "S1", symbol: "S", creation_timestamp: T0S, price: 0.0001, is_honeypot: 0, renounced_mint: 1,
    renounced_freeze_account: 1, is_wash_trading: false, twitter_username: "tes" };
  uji("pemimpin sehat, holder 30 → masuk", nilaiPemicuNpKatalis({ ca: "S1", launchpad: "pump.fun", holder: 30, lajuHolderPerMenit: 1, volume: 10 }, sehat, T0S).masuk);
  const putusAnom = nilaiPemicuNpKatalis({ ca: "S1", launchpad: null, holder: 5, lajuHolderPerMenit: 1, volume: 10 }, sehat, T0S);
  uji("holder 5 (< 20) → lewat, alasan pool anomali", !putusAnom.masuk && putusAnom.alasan.includes("anomali"), putusAnom);
  const putusHp = nilaiPemicuNpKatalis({ ca: "S1", launchpad: "pump.fun", holder: 30, lajuHolderPerMenit: 1, volume: 10 }, { ...sehat, is_honeypot: 1 }, T0S);
  uji("honeypot → lewat, alasan gerbang riset", !putusHp.masuk && putusHp.alasan.includes("honeypot"), putusHp);
  const tanpaHarga: BarisRank = { address: "S2", symbol: "S" }; // data keamanan/harga UNKNOWN
  const putusUnk = nilaiPemicuNpKatalis({ ca: "S2", launchpad: null, holder: 30, lajuHolderPerMenit: 1, volume: 10 }, tanpaHarga, T0S);
  uji("data UNKNOWN (tanpa harga) → lewat, TIDAK dianggap lolos", !putusUnk.masuk, putusUnk);
}

console.log("== np_katalis: klaster baru, pemimpin lolos gerbang → SATU posisi otomatis; kedua kali TIDAK dievaluasi ulang ==");
{
  const d = baru();
  const now = (T0S + 5 * MNT) * 1000; // klaster masih segar (< 30 mnt)
  const dibuka: string[] = [];
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null,
    bukaNpKatalis: async (ca) => { dibuka.push(ca); return "masuk"; },
  };
  const sehat = (o: Partial<BarisRank> & { address: string }): BarisRank => tok({
    price: 0.0001, is_honeypot: 0, renounced_mint: 1, renounced_freeze_account: 1, is_wash_trading: false, twitter_username: "tes", ...o,
  });
  const rankUji: BarisRank[] = [
    sehat({ address: "N1", symbol: "NPK", creation_timestamp: T0S, holder_count: 30, volume: 10, launchpad_platform: "pump.fun" }),
    sehat({ address: "N2", symbol: "NPK", creation_timestamp: T0S + 1 * MNT, holder_count: 30, volume: 10, launchpad_platform: "pump.fun" }),
    sehat({ address: "N3", symbol: "NPK", creation_timestamp: T0S + 2 * MNT, holder_count: 60, volume: 999_999, launchpad_platform: "pump.fun" }), // pemimpin: volume tertinggi
  ];
  const hasil = await katalisTick(now, deps, rankUji);
  uji("1 posisi np_katalis dibuka pada pemimpin N3", hasil.npKatalisMasuk === 1 && dibuka.length === 1 && dibuka[0] === "N3", { hasil, dibuka });
  const row = getDb().prepare("SELECT np_katalis_status, np_katalis_alasan FROM katalis_klaster WHERE kunci = 'sym:NPK'").get() as { np_katalis_status: string; np_katalis_alasan: string };
  uji("DB: np_katalis_status = masuk", row.np_katalis_status === "masuk", row);

  const hasil2 = await katalisTick(now + 60_000, deps, rankUji);
  uji("tick berikutnya, klaster sama → TIDAK ada posisi/evaluasi baru (keputusan sekali per klaster)", hasil2.npKatalisMasuk === 0 && hasil2.npKatalisLewat === 0 && dibuka.length === 1, { hasil2, dibuka });
}

console.log("== np_katalis: pemimpin pool anomali (holder < 20) → lewat, TIDAK buka posisi ==");
{
  const d = baru();
  const now = (T0S + 5 * MNT) * 1000;
  let dipanggil = false;
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null,
    bukaNpKatalis: async () => { dipanggil = true; return "masuk"; },
  };
  const rankUji: BarisRank[] = [
    tok({ address: "H1", symbol: "HLD", creation_timestamp: T0S, holder_count: 5, launchpad_platform: "meteora_virtual_curve" }),
    tok({ address: "H2", symbol: "HLD", creation_timestamp: T0S + 1 * MNT, holder_count: 3, launchpad_platform: "meteora_virtual_curve" }),
    tok({ address: "H3", symbol: "HLD", creation_timestamp: T0S + 2 * MNT, holder_count: 8, launchpad_platform: "meteora_virtual_curve" }),
  ];
  const hasil = await katalisTick(now, deps, rankUji);
  uji("semua anomali → np_katalis LEWAT, quote TIDAK dipanggil", hasil.npKatalisMasuk === 0 && hasil.npKatalisLewat === 1 && !dipanggil, hasil);
  const row = getDb().prepare("SELECT np_katalis_status, np_katalis_alasan FROM katalis_klaster WHERE kunci = 'sym:HLD'").get() as { np_katalis_status: string; np_katalis_alasan: string };
  uji("alasan menyebut pool anomali", row.np_katalis_status === "lewat" && row.np_katalis_alasan.includes("anomali"), row);
}

console.log("== np_katalis: holder cukup tapi gerbang keamanan keras gagal (honeypot) → lewat ==");
{
  const d = baru();
  const now = (T0S + 5 * MNT) * 1000;
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null,
    bukaNpKatalis: async () => "masuk",
  };
  const rankUji: BarisRank[] = [
    tok({ address: "G1", symbol: "GRB", creation_timestamp: T0S, holder_count: 30, price: 0.0001, is_honeypot: 1, launchpad_platform: "pump.fun" }),
    tok({ address: "G2", symbol: "GRB", creation_timestamp: T0S + 1 * MNT, holder_count: 30, price: 0.0001, is_honeypot: 1, launchpad_platform: "pump.fun" }),
    tok({ address: "G3", symbol: "GRB", creation_timestamp: T0S + 2 * MNT, holder_count: 60, volume: 100, price: 0.0001, is_honeypot: 1, launchpad_platform: "pump.fun" }),
  ];
  const hasil = await katalisTick(now, deps, rankUji);
  uji("honeypot → lewat", hasil.npKatalisMasuk === 0 && hasil.npKatalisLewat === 1, hasil);
  const row = getDb().prepare("SELECT np_katalis_alasan FROM katalis_klaster WHERE kunci = 'sym:GRB'").get() as { np_katalis_alasan: string };
  uji("alasan menyebut honeypot", row.np_katalis_alasan.includes("honeypot"), row);
}

console.log("== np_katalis: data keamanan/harga UNKNOWN → TIDAK dianggap lolos, alasan tercatat ==");
{
  const d = baru();
  const now = (T0S + 5 * MNT) * 1000;
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null,
    bukaNpKatalis: async () => "masuk",
  };
  const rankUji: BarisRank[] = [
    tok({ address: "U1", symbol: "UNK", creation_timestamp: T0S, holder_count: 30, launchpad_platform: "pump.fun" }), // tok() tanpa price → UNKNOWN
    tok({ address: "U2", symbol: "UNK", creation_timestamp: T0S + 1 * MNT, holder_count: 30, launchpad_platform: "pump.fun" }),
    tok({ address: "U3", symbol: "UNK", creation_timestamp: T0S + 2 * MNT, holder_count: 60, volume: 100, launchpad_platform: "pump.fun" }),
  ];
  const hasil = await katalisTick(now, deps, rankUji);
  uji("tanpa harga (UNKNOWN) → tidak masuk", hasil.npKatalisMasuk === 0 && hasil.npKatalisLewat === 1, hasil);
  const row = getDb().prepare("SELECT np_katalis_alasan FROM katalis_klaster WHERE kunci = 'sym:UNK'").get() as { np_katalis_alasan: string };
  uji("alasan menyebut tanpa harga", row.np_katalis_alasan.includes("tanpa harga"), row);
}

console.log("== np_katalis: klaster pertama_pada > 30 mnt lalu → lewat, tidak buka posisi ==");
{
  const d = baru();
  const dulu = T0S - 40 * 60; // detik: 40 mnt sebelum "now"
  const now = T0S * 1000;
  let dipanggil = false;
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null,
    bukaNpKatalis: async () => { dipanggil = true; return "masuk"; },
  };
  const sehat = (o: Partial<BarisRank> & { address: string }): BarisRank => tok({
    price: 0.0001, is_honeypot: 0, renounced_mint: 1, renounced_freeze_account: 1, is_wash_trading: false, twitter_username: "tes", ...o,
  });
  const rankUji: BarisRank[] = [
    sehat({ address: "T1", symbol: "TUA", creation_timestamp: dulu, holder_count: 30, launchpad_platform: "pump.fun" }),
    sehat({ address: "T2", symbol: "TUA", creation_timestamp: dulu + 1 * MNT, holder_count: 30, launchpad_platform: "pump.fun" }),
    sehat({ address: "T3", symbol: "TUA", creation_timestamp: dulu + 2 * MNT, holder_count: 60, volume: 100, launchpad_platform: "pump.fun" }),
  ];
  const hasil = await katalisTick(now, deps, rankUji);
  uji("klaster > 30 mnt → lewat, quote TIDAK dipanggil", hasil.npKatalisMasuk === 0 && hasil.npKatalisLewat === 1 && !dipanggil, hasil);
  const row = getDb().prepare("SELECT np_katalis_alasan FROM katalis_klaster WHERE kunci = 'sym:TUA'").get() as { np_katalis_alasan: string };
  uji("alasan menyebut '30 mnt'", row.np_katalis_alasan.includes("30 mnt"), row);
}

console.log("== np_katalis: batas 4 posisi baru per jam lintas beberapa klaster ==");
{
  const d = baru();
  const now = (T0S + 5 * MNT) * 1000;
  const dibuka: string[] = [];
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null,
    bukaNpKatalis: async (ca) => { dibuka.push(ca); return "masuk"; },
  };
  const sehat = (o: Partial<BarisRank> & { address: string }): BarisRank => tok({
    price: 0.0001, is_honeypot: 0, renounced_mint: 1, renounced_freeze_account: 1, is_wash_trading: false, twitter_username: "tes", ...o,
  });
  const klaster3 = (prefix: string, sym: string): BarisRank[] => [
    sehat({ address: `${prefix}1`, symbol: sym, creation_timestamp: T0S, holder_count: 30, launchpad_platform: "pump.fun" }),
    sehat({ address: `${prefix}2`, symbol: sym, creation_timestamp: T0S + 1 * MNT, holder_count: 30, launchpad_platform: "pump.fun" }),
    sehat({ address: `${prefix}3`, symbol: sym, creation_timestamp: T0S + 2 * MNT, holder_count: 60, volume: 100, launchpad_platform: "pump.fun" }),
  ];
  const rankSemua = [...klaster3("E", "KEE"), ...klaster3("F", "KFF"), ...klaster3("G", "KGG"), ...klaster3("H", "KHH"), ...klaster3("I", "KII")];
  const hasil = await katalisTick(now, deps, rankSemua);
  uji("5 klaster lolos gerbang, hanya 4 posisi dibuka (batas 4/jam)", hasil.npKatalisMasuk === 4 && dibuka.length === 4, { hasil, dibuka });
  uji("klaster ke-5 tercatat lewat, alasan batas", hasil.npKatalisLewat === 1, hasil);
  const rows = getDb().prepare("SELECT np_katalis_alasan FROM katalis_klaster WHERE np_katalis_status = 'lewat'").all() as Array<{ np_katalis_alasan: string }>;
  uji("alasan menyebut 'batas'", rows.length === 1 && rows[0]!.np_katalis_alasan.includes("batas"), rows);
}

console.log("== np_katalis: posisi dikelola exit langkahKeluarNp yang sama (kertasNpTick, tanpa filter arm) — TP 2× ==");
{
  const d = baru();
  const now0 = T0S * 1000;
  // Simulasikan posisi np_katalis yang sudah sukses dibuka (setara hasil bukaPosisiKatalis) — kertasNpTick memproses
  // SEMUA arm berstatus 'aktif' tanpa filter arm, jadi exit-nya otomatis sama dengan np_mek/np_bayang/np_riset.
  d.prepare(`INSERT INTO riset_np_kertas (arm, ca, pada, status, harga_masuk, q_token_raw, raw_awal, raw_sisa, masuk_pada, puncak_x, harga_terakhir, terakhir_pada, sukses_pada, modal_usd)
    VALUES ('np_katalis', 'EXIT1', ?, 'aktif', 1, '1000', '1000', '1000', ?, 1, 1, ?, ?, 5)`).run(now0, now0, now0, now0);
  const depsExit: DepsNoid = {
    beli: async () => ({ harga: null, raw: null, gagal: "tidak dipakai" }),
    jual: async () => ({ harga: 2.2, gagal: null }),
    tidur: async () => {},
    now: () => now0 + 60_000,
  };
  await kertasNpTick(now0 + 60_000, depsExit);
  const row = d.prepare("SELECT tahap, sisa, raw_sisa, status FROM riset_np_kertas WHERE arm = 'np_katalis' AND ca = 'EXIT1'").get() as { tahap: number; sisa: number; raw_sisa: string; status: string };
  uji("x = 2,2 → TP 2× jual 50%, tahap 1, sisa 0,5, tetap aktif", row.tahap === 1 && row.sisa === 0.5 && row.raw_sisa === "500" && row.status === "aktif", row);
}

_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
