// FIXTURE katalis (24 Sep 2026): kunciKatalis/klasterKatalis/pilihPemimpin (fungsi murni) + katalisTick dengan rank & deps palsu.
//   LOG_LEVEL=error npx tsx src2/alat/uji-katalis.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji, getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import {
  kunciKatalis, ekstrakUrlStatusX, klasterKatalis, poolAnomali, pilihPemimpin, pilihPemimpinStabil, nilaiPemicuNpKatalis, katalisTick, ringkasKatalis,
  anomaliTerbukti, barisRankDariGeckoPoolBaru, athXSesudahDeteksi, type JawabanGeckoPoolBaru,
  type DepsKatalis, type KandidatPemimpin,
} from "../belajar/katalis.js";
import { kertasNpTick, type BarisRank } from "../belajar/risetNp.js";
import type { DepsNoid } from "../belajar/noidKertas.js";
import { rankDitahan, tahanRank, catatRankSukses, lepasRankUntukUji } from "../collectors/gmgnOpen.js";
import { getJson } from "../util/http.js";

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

  console.log("== katalisTick: v2 — naik +2 saja (belum >= 3 sejak kartu terakhir) → belum kirim ulang ==");
  const rank5 = [...rank4, tok({ address: "P5", symbol: "K2", creation_timestamp: T0S + 10 * MNT, holder_count: 45, launchpad_platform: "pump.fun" })];
  const hasil4 = await katalisTick(now + 180_000, deps, rank5);
  uji("naik +2 (3→5, < NAIK_MIN_KARTU=3) → belum kirim ulang", hasil4.kartu === 0, hasil4);

  console.log("== katalisTick: v2 — naik >= 3 TAPI jeda < 30 mnt sejak kartu terakhir → belum kirim ulang ==");
  const rank6 = [...rank5, tok({ address: "P6", symbol: "K2", creation_timestamp: T0S + 10 * MNT, holder_count: 45, launchpad_platform: "pump.fun" })];
  const hasil5 = await katalisTick(now + 5 * 60_000, deps, rank6); // 5 mnt sejak kartu pertama, < 30 mnt
  uji("naik >= 3 (3→6) tapi jeda < 30 mnt → belum kirim ulang", hasil5.kartu === 0, hasil5);

  console.log("== katalisTick: v2 — naik >= 3 DAN jeda >= 30 mnt → kirim kartu lagi (klasterNaik) ==");
  const hasil6 = await katalisTick(now + 31 * 60_000, deps, rank6);
  uji("naik >= 3 (3→6) & jeda >= 30 mnt → kirim kartu lagi, klasterNaik", hasil6.kartu === 1 && hasil6.klasterNaik === 1 && hasil6.klasterBaru === 0, hasil6);
  uji("riset TIDAK ditambah lagi (guard riset_ditambah_pada)", riset.length === 1);

  const rowAkhir = getDb().prepare("SELECT n_token, kartu_terkirim FROM katalis_klaster WHERE kunci = 'sym:K2'").get() as { n_token: number; kartu_terkirim: number };
  uji("DB: n_token = 6, kartu_terkirim = 6 (gabungan, bukan cuma jendela cache terakhir)", rowAkhir.n_token === 6 && rowAkhir.kartu_terkirim === 6, rowAkhir);
  const nBarisKunci = (getDb().prepare("SELECT count(*) n FROM katalis_klaster WHERE kunci = 'sym:K2'").get() as { n: number }).n;
  uji("DB: TETAP satu baris untuk kunci sym:K2 (tidak duplikat lintas tick)", nBarisKunci === 1, nBarisKunci);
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
  // P1 Astra 20260924-1510/1711: harga & sosial ada, kolom keamanan KOSONG → dulu lolos; kontrak: UNKNOWN tidak lolos
  const tanpaKeamanan: BarisRank = { address: "S3", symbol: "S", creation_timestamp: T0S, price: 0.0001, twitter_username: "tes" };
  const putusKeam = nilaiPemicuNpKatalis({ ca: "S3", launchpad: "pump.fun", holder: 30, lajuHolderPerMenit: 1, volume: 10 }, tanpaKeamanan, T0S);
  uji("P1: keamanan UNKNOWN (honeypot/mint/freeze/wash kosong) → lewat, alasan tercatat", !putusKeam.masuk && putusKeam.alasan.includes("keamanan UNKNOWN")
    && putusKeam.alasan.includes("is_honeypot") && putusKeam.alasan.includes("renounced_mint"), putusKeam);
  const satuKosong = nilaiPemicuNpKatalis({ ca: "S1", launchpad: "pump.fun", holder: 30, lajuHolderPerMenit: 1, volume: 10 }, { ...sehat, is_wash_trading: undefined }, T0S);
  uji("P1: satu kolom keamanan kosong (wash) → lewat", !satuKosong.masuk && satuKosong.alasan.includes("is_wash_trading"), satuKosong);
}

console.log("== athXSesudahDeteksi: ATH pra-deteksi tidak dihitung sebagai hasil (P1 Astra 20260924-1711) ==");
{
  uji("ATH baru sesudah deteksi (90k > athAwal 20k) → 90k / MC 10k = 9×", athXSesudahDeteksi(90_000, 20_000, 10_000) === 9);
  uji("ATH pra-deteksi 500k, tidak bertambah → UNKNOWN (dulu 50×)", athXSesudahDeteksi(500_000, 500_000, 10_000) === null);
  uji("di puncak saat deteksi & tidak naik lagi → 1×", athXSesudahDeteksi(10_000, 10_000, 10_000) === 1);
  uji("athAwal tidak diketahui → UNKNOWN", athXSesudahDeteksi(90_000, null, 10_000) === null);
  uji("baris lama tanpa snapshot (undefined) → perilaku lama", athXSesudahDeteksi(90_000, undefined, 10_000) === 9);
}

console.log("== label beku: pemimpin & MC saat deteksi, bukan pemimpin_ca/token_json terkini (P1 Astra 20260924-1711) ==");
{
  const d = baru();
  const now = T0S * 1000;
  const dulu = now - 7 * 3_600_000;
  // saat deteksi: pemimpin B1 (MC 10k, ATH 10k); sesudahnya pemimpin_ca berganti B2 & token_json memuat MC baru 100k untuk B1
  const awal = JSON.stringify([
    { ca: "B1", symbol: "BKU", mc: 10_000, volume: 10, holder: 40, lahir: dulu, launchpad: "pump.fun", athAwal: 10_000 },
    { ca: "B2", symbol: "BKU", mc: 5_000, volume: 10, holder: 40, lahir: dulu, launchpad: "pump.fun", athAwal: 400_000 }, // ATH pra-deteksi
  ]);
  const kini = JSON.stringify([
    { ca: "B1", symbol: "BKU", mc: 100_000, volume: 10, holder: 40, lahir: dulu, launchpad: "pump.fun" },
    { ca: "B2", symbol: "BKU", mc: 5_000, volume: 10, holder: 40, lahir: dulu, launchpad: "pump.fun" },
    { ca: "B3", symbol: "BKU", mc: 1_000, volume: 10, holder: 40, lahir: now - 3_600_000, launchpad: "pump.fun" }, // lahir sesudah deteksi
  ]);
  d.prepare(`INSERT INTO katalis_klaster (kunci, pertama_pada, terdeteksi_pada, diperbarui_pada, n_token, pemimpin_ca, pemimpin_mc, token_json, kartu_terkirim,
      pemimpin_awal_ca, pemimpin_awal_mc, token_awal_json) VALUES ('sym:BKU', ?, ?, ?, 3, 'B2', 5000, ?, 3, 'B1', 10000, ?)`).run(dulu, dulu, dulu, kini, awal);
  for (const ca of ["B1", "B2", "B3"]) d.prepare(`INSERT INTO katalis_token (ca, kunci, simbol, lahir, pertama_terlihat, holder_awal, holder_terakhir, dicek_pada, launchpad) VALUES (?, 'sym:BKU', 'BKU', ?, ?, 40, 40, ?, 'pump.fun')`).run(ca, dulu, dulu, dulu);
  const info: Record<string, { price: number; mcap: number; athPrice: number }> = {
    B1: { price: 1, mcap: 100_000, athPrice: 3 },  // ATH kini 300k > athAwal 10k → 300k / MC deteksi 10k = 30×
    B2: { price: 1, mcap: 5_000, athPrice: 80 },   // ATH kini 400k = athAwal (pra-deteksi) → UNKNOWN (dulu 80×, "pemenang")
    B3: { price: 1, mcap: 1_000, athPrice: 1000 }, // tidak ada saat deteksi → di luar semesta label
  };
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }),
    infoToken: async (ca) => info[ca] ?? null, bukaNpKatalis: async () => "quote_gagal",
  };
  const hasil = await katalisTick(now, deps, []);
  const h = JSON.parse((getDb().prepare("SELECT hasil_json FROM katalis_klaster WHERE kunci = 'sym:BKU'").get() as { hasil_json: string }).hasil_json);
  uji("dilabel dengan snapshot beku (beku:true, pemimpinCa = B1 saat deteksi, bukan B2 terkini)", hasil.dilabel === 1 && h.beku === true && h.pemimpinCa === "B1", h);
  uji("penyebut = MC saat deteksi (B1 30×, bukan 3× dari MC terkini)", Math.abs(h.athX.B1 - 30) < 1e-9, h);
  uji("ATH pra-deteksi B2 → UNKNOWN; B3 (lahir sesudah deteksi) di luar semesta", h.athX.B2 === null && !("B3" in h.athX), h);
  uji("pemenang B1 = pemimpin saat deteksi → pemimpinMenang", h.pemenangCa === "B1" && h.pemimpinMenang === true, h);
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
  uji("v2: np_katalis_alasan diawali 'v2:' (pisahkan dari keputusan pra-v2)", row.np_katalis_alasan.startsWith("v2:"), row);
  const beku = getDb().prepare("SELECT np_katalis_ca, pemimpin_awal_ca, pemimpin_awal_mc, token_awal_json FROM katalis_klaster WHERE kunci = 'sym:NPK'").get() as
    { np_katalis_ca: string; pemimpin_awal_ca: string; pemimpin_awal_mc: number; token_awal_json: string };
  uji("P1: np_katalis_ca = N3 (atribusi immutable) & snapshot deteksi tersimpan (pemimpin_awal N3, token_awal_json dengan athAwal)",
    beku.np_katalis_ca === "N3" && beku.pemimpin_awal_ca === "N3" && beku.pemimpin_awal_mc === 10_000
    && (JSON.parse(beku.token_awal_json) as Array<{ ca: string; athAwal: unknown }>).length === 3 && "athAwal" in JSON.parse(beku.token_awal_json)[0], beku);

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

console.log("== pilihPemimpin v2: HOLDER terbanyak menang, laju hanya pemecah seri (fakta JIRACHI 24 Sep) ==");
{
  // token ASLI: sudah besar saat pertama terlihat → laju holder/menit RENDAH (sudah bertumbuh sebelum terpantau).
  // tiruan: kecil, holder baru bertambah cepat → laju TINGGI. v1 (laju sbg pemecah seri utama) salah pilih tiruan.
  const asli: KandidatPemimpin = { ca: "ASLI_JIRACHI", launchpad: "pump.fun", holder: 2000, lajuHolderPerMenit: 0.5, volume: 400_000 };
  const tiruan: KandidatPemimpin = { ca: "TIRUAN", launchpad: "pump.fun", holder: 60, lajuHolderPerMenit: 40, volume: 10_000 };
  uji("holder 2000 (asli) menang atas holder 60 berlaju tinggi (tiruan)", pilihPemimpin([tiruan, asli]).ca === "ASLI_JIRACHI", pilihPemimpin([tiruan, asli]));
  uji("urutan input tidak berpengaruh", pilihPemimpin([asli, tiruan]).ca === "ASLI_JIRACHI");
}

console.log("== pilihPemimpinStabil v2: wiring dasar — tanpa pemimpin lama = sama dengan pilihPemimpin; lama tetap menang bila masih unggul ==");
{
  const kandidat: KandidatPemimpin[] = [
    { ca: "LAMA", launchpad: "pump.fun", holder: 1000, lajuHolderPerMenit: 0, volume: 500 },
    { ca: "BARU", launchpad: "pump.fun", holder: 400, lajuHolderPerMenit: 50, volume: 999_999 },
  ];
  uji("tanpa pemimpin lama (klaster baru) → sama dengan pilihPemimpin biasa", pilihPemimpinStabil(kandidat, null).ca === pilihPemimpin(kandidat).ca);
  uji("pemimpin lama (holder tetap tertinggi) → tidak berganti", pilihPemimpinStabil(kandidat, "LAMA").ca === "LAMA");
  uji("pemimpin lama tidak ada di kandidat (keluar dari cache) → ikuti pilihan baru", pilihPemimpinStabil(kandidat, "TAK_ADA").ca === pilihPemimpin(kandidat).ca);
}

console.log("== v2: simbol umum tambahan (USD dkk) diabaikan — tidak membentuk klaster ==");
{
  uji("simbol USD diabaikan dari kunciKatalis", !kunciKatalis(tok({ address: "U1", symbol: "usd" })).some((k) => k.startsWith("sym:")));
  uji("simbol WSOL diabaikan", !kunciKatalis(tok({ address: "U2", symbol: "wsol" })).some((k) => k.startsWith("sym:")));
  uji("simbol BNB diabaikan", !kunciKatalis(tok({ address: "U3", symbol: "bnb" })).some((k) => k.startsWith("sym:")));
  const tigaUsd = [
    tok({ address: "U1", symbol: "USD", creation_timestamp: T0S }),
    tok({ address: "U2", symbol: "USD", creation_timestamp: T0S + 5 * MNT }),
    tok({ address: "U3", symbol: "USD", creation_timestamp: T0S + 10 * MNT }),
  ];
  uji("3 token simbol USD → TIDAK membentuk klaster", klasterKatalis(tigaUsd, T0S + 10 * MNT).length === 0, klasterKatalis(tigaUsd, T0S + 10 * MNT));
}

console.log("== katalisTick v2: np_katalis masuk klaster sym:USD DIHINDARI (simbol umum, bukan katalis) ==");
{
  const d = baru();
  const now = (T0S + 10 * MNT) * 1000;
  let dipanggil = false;
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null,
    bukaNpKatalis: async () => { dipanggil = true; return "masuk"; },
  };
  const rankUji: BarisRank[] = [
    tok({ address: "D1", symbol: "usd", creation_timestamp: T0S, holder_count: 40 }),
    tok({ address: "D2", symbol: "usd", creation_timestamp: T0S + 3 * MNT, holder_count: 40 }),
    tok({ address: "D3", symbol: "usd", creation_timestamp: T0S + 6 * MNT, holder_count: 40 }),
  ];
  const hasil = await katalisTick(now, deps, rankUji);
  uji("simbol usd → tidak ada klaster terdeteksi sama sekali, np_katalis tidak dipanggil", hasil.klasterBaru === 0 && hasil.npKatalisMasuk === 0 && !dipanggil, hasil);
  const nBaris = (getDb().prepare("SELECT count(*) n FROM katalis_klaster").get() as { n: number }).n;
  uji("tidak ada baris katalis_klaster tercatat", nBaris === 0, nBaris);
}

console.log("== katalisTick v2: tiruan terus lahir 90 mnt → TETAP 1 baris klaster & kartu katalis dibatasi ==");
{
  const d = baru();
  const kartu: string[] = [];
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }),
    kirimKartu: (t) => kartu.push(t),
    tambahRiset: async () => ({ ok: true, pesan: "" }),
    infoToken: async () => null,
    bukaNpKatalis: async () => "quote_gagal",
  };
  const awal = T0S * 1000;
  await katalisTick(awal, deps, [
    tok({ address: "FL1", symbol: "FLOOD", creation_timestamp: T0S, holder_count: 30, launchpad_platform: "pump.fun" }),
    tok({ address: "FL2", symbol: "FLOOD", creation_timestamp: T0S, holder_count: 30, launchpad_platform: "pump.fun" }),
    tok({ address: "FL3", symbol: "FLOOD", creation_timestamp: T0S, holder_count: 30, launchpad_platform: "pump.fun" }),
  ]);
  // tiap 10 mnt selama 90 mnt, SATU tiruan baru "lahir" (simbol sama) — reuse cache 60 mnt (langkah 2 katalisTick)
  // menjaga tiruan lama tetap terlihat tanpa perlu dikirim ulang di rankUji tiap tick.
  for (let mnt = 10; mnt <= 90; mnt += 10) {
    await katalisTick(awal + mnt * 60_000, deps, [
      tok({ address: `FL${mnt}`, symbol: "FLOOD", creation_timestamp: T0S + mnt * MNT, holder_count: 30, launchpad_platform: "pump.fun" }),
    ]);
  }
  const baris = getDb().prepare("SELECT id, n_token, kartu_terkirim FROM katalis_klaster WHERE kunci = 'sym:FLOOD'").all() as Array<{ id: number; n_token: number; kartu_terkirim: number }>;
  uji("TETAP 1 baris untuk kunci sym:FLOOD walau tiruan lahir terus 90 mnt (10 tick)", baris.length === 1, baris);
  uji("n_token menggabungkan tiruan lintas tick (bukan cuma jendela 30 mnt terakhir)", (baris[0]?.n_token ?? 0) >= 8, baris);
  uji("kartu katalis dibatasi (bukan 1x tiap tick — 10 tick tapi kartu jauh lebih sedikit)", kartu.length >= 1 && kartu.length <= 6, kartu.length);
}

console.log("== katalisTick v2: batas 8 kartu katalis/jam lintas banyak klaster baru sekaligus ==");
{
  const d = baru();
  const now = (T0S + 10 * MNT) * 1000;
  const kartu: string[] = [];
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }),
    kirimKartu: (t) => kartu.push(t),
    tambahRiset: async () => ({ ok: true, pesan: "" }),
    infoToken: async () => null,
    bukaNpKatalis: async () => "quote_gagal",
  };
  const klaster3 = (prefix: string, sym: string): BarisRank[] => [
    tok({ address: `${prefix}1`, symbol: sym, creation_timestamp: T0S, holder_count: 30, launchpad_platform: "pump.fun" }),
    tok({ address: `${prefix}2`, symbol: sym, creation_timestamp: T0S + 1 * MNT, holder_count: 30, launchpad_platform: "pump.fun" }),
    tok({ address: `${prefix}3`, symbol: sym, creation_timestamp: T0S + 2 * MNT, holder_count: 30, launchpad_platform: "pump.fun" }),
  ];
  const semua = Array.from({ length: 10 }, (_, i) => klaster3(String.fromCharCode(65 + i), `KART${i}`)).flat();
  const hasil = await katalisTick(now, deps, semua);
  uji("10 klaster baru terdeteksi tapi kartu dibatasi 8/jam", hasil.klasterBaru === 8 && hasil.kartu === 8 && kartu.length === 8, hasil);
  const nBaris = (getDb().prepare("SELECT count(*) n FROM katalis_klaster").get() as { n: number }).n;
  uji("tetap 10 baris klaster tercatat di DB (kartu yang dibatasi, bukan deteksi klaster)", nBaris === 10, nBaris);
}

console.log("== np_katalis v2: kunci sama tumbuh lintas tick → TETAP 1 keputusan & 1 posisi (tidak dievaluasi ulang) ==");
{
  const d = baru();
  const now0 = (T0S + 5 * MNT) * 1000;
  const dibuka: string[] = [];
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null,
    bukaNpKatalis: async (ca) => { dibuka.push(ca); return "masuk"; },
  };
  const sehat = (o: Partial<BarisRank> & { address: string }): BarisRank => tok({
    price: 0.0001, is_honeypot: 0, renounced_mint: 1, renounced_freeze_account: 1, is_wash_trading: false, twitter_username: "tes", ...o,
  });
  const rank3: BarisRank[] = [
    sehat({ address: "Z1", symbol: "ZKU", creation_timestamp: T0S, holder_count: 30, volume: 10, launchpad_platform: "pump.fun" }),
    sehat({ address: "Z2", symbol: "ZKU", creation_timestamp: T0S + 1 * MNT, holder_count: 30, volume: 10, launchpad_platform: "pump.fun" }),
    sehat({ address: "Z3", symbol: "ZKU", creation_timestamp: T0S + 2 * MNT, holder_count: 60, volume: 999_999, launchpad_platform: "pump.fun" }),
  ];
  const hasil1 = await katalisTick(now0, deps, rank3);
  uji("tick 1: 1 posisi np_katalis dibuka (pemimpin Z3)", hasil1.npKatalisMasuk === 1 && dibuka.length === 1, { hasil1, dibuka });

  const rank4 = [...rank3, sehat({ address: "Z4", symbol: "ZKU", creation_timestamp: T0S + 3 * MNT, holder_count: 60, launchpad_platform: "pump.fun" })];
  const hasil2 = await katalisTick(now0 + 60_000, deps, rank4);
  uji("tick 2: kunci sama tumbuh (n_token naik), TIDAK ada posisi/evaluasi kedua", hasil2.npKatalisMasuk === 0 && hasil2.npKatalisLewat === 0 && dibuka.length === 1, { hasil2, dibuka });

  // catatan: bukaNpKatalis di sini adalah deps palsu (hanya mencatat ke `dibuka`, tidak menulis riset_np_kertas
  // sungguhan seperti bukaPosisiKatalis asli) — "1 posisi" sudah dibuktikan lewat dibuka.length === 1 di atas.
  const barisNpk = getDb().prepare("SELECT np_katalis_status, np_katalis_alasan FROM katalis_klaster WHERE kunci = 'sym:ZKU'").all() as Array<{ np_katalis_status: string; np_katalis_alasan: string }>;
  uji("hanya 1 baris klaster untuk kunci sym:ZKU, status masuk, alasan v2:", barisNpk.length === 1 && barisNpk[0]!.np_katalis_status === "masuk" && barisNpk[0]!.np_katalis_alasan.startsWith("v2:"), barisNpk);
}

console.log("== REM rank 401/403 (24 Sep malam): tahan 10 mnt, kedua beruntun 30 mnt, sukses memutus rentetan ==");
{
  lepasRankUntukUji();
  uji("belum ada 401 → rank tidak ditahan", !rankDitahan());

  tahanRank(Date.now() - 9 * 60_000); // simulasikan 401 PERTAMA terjadi 9 mnt lalu (virtual "now" via param nowMs)
  uji("401 pertama, 9 mnt lalu (< 10 mnt) → masih tertahan", rankDitahan());
  lepasRankUntukUji();
  tahanRank(Date.now() - 11 * 60_000); // 401 pertama 11 mnt lalu (> 10 mnt)
  uji("401 pertama, 11 mnt lalu (> 10 mnt) → sudah lepas", !rankDitahan());

  lepasRankUntukUji();
  tahanRank(Date.now() - 25 * 60_000); // 401 pertama (10 mnt) — andai hanya 10 mnt sudah lepas di titik ini
  tahanRank(Date.now() - 25 * 60_000); // 401 KEDUA beruntun (tanpa sukses di antara) → jadi 30 mnt dari titik yang sama
  uji("401 kedua beruntun, 25 mnt lalu → TETAP tertahan (30 mnt, bukan 10)", rankDitahan());
  lepasRankUntukUji();
  tahanRank(Date.now() - 31 * 60_000);
  tahanRank(Date.now() - 31 * 60_000);
  uji("401 kedua beruntun, 31 mnt lalu (> 30 mnt) → sudah lepas", !rankDitahan());

  lepasRankUntukUji();
  const dulu = Date.now() - 25 * 60_000; // titik waktu virtual sama dipakai di kedua panggilan tahanRank di bawah
  tahanRank(dulu); // 401 PERTAMA (beruntun=1) — jendela 10 mnt dari `dulu` sudah lewat (25 > 10), rankTahanSampai di masa lalu
  catatRankSukses(); // panggilan BERHASIL (di titik waktu sesudah jendela 10 mnt itu lewat) memutus rentetan
  tahanRank(dulu); // 401 BERIKUTNYA — beruntun sudah direset ke 1 oleh sukses → tetap 10 mnt (BUKAN 30 mnt beruntun-2)
  uji("401, sukses, lalu 401 lagi (titik waktu sama) → dianggap PERTAMA lagi (10 mnt, bukan 30) → sudah lepas", !rankDitahan());

  lepasRankUntukUji();
  tahanRank(dulu); // TANPA sukses di antara
  tahanRank(dulu); // 401 KEDUA beruntun di titik waktu sama → 30 mnt dari `dulu` (25 mnt lalu) → BELUM lewat
  uji("kontras: tanpa sukses di antara, dua 401 di titik sama → 30 mnt, MASIH tertahan", rankDitahan());
  lepasRankUntukUji();
}

console.log("== getJson: cacheKey eksplisit → URL berparameter auth berbeda tetap cache hit ==");
{
  let panggilan = 0;
  const asliFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    panggilan++;
    return { ok: true, status: 200, json: async () => ({ n: panggilan }) } as unknown as Response;
  }) as typeof fetch;
  try {
    const r1 = await getJson<{ n: number }>("https://contoh-uji.test/rank?timestamp=1&client_id=aaa", { cacheTtlMs: 60_000, cacheKey: "rank:sama" });
    const r2 = await getJson<{ n: number }>("https://contoh-uji.test/rank?timestamp=2&client_id=bbb", { cacheTtlMs: 60_000, cacheKey: "rank:sama" });
    uji("URL beda (timestamp/client_id) tapi cacheKey sama → 1 panggilan fetch (cache hit)", panggilan === 1 && r1.n === r2.n, { panggilan, r1, r2 });
    const r3 = await getJson<{ n: number }>("https://contoh-uji.test/rank?timestamp=3&client_id=ccc", { cacheTtlMs: 60_000, cacheKey: "rank:beda" });
    uji("cacheKey beda → panggilan fetch baru", panggilan === 2 && r3.n === 2, { panggilan, r3 });
  } finally {
    globalThis.fetch = asliFetch;
  }
}

console.log("== kunciKatalis: simbol Unicode non-Latin (China) tetap membentuk kunci — \\p{L}\\p{N}, bukan buang non-ASCII ==");
{
  const kunci = kunciKatalis(tok({ address: "ZH1", symbol: "友谊熊猫" }));
  uji("simbol China 友谊熊猫 → sym:友谊熊猫 (bukan kosong)", kunci.includes("sym:友谊熊猫"), kunci);
  const tiga = [
    tok({ address: "ZH1", symbol: "友谊熊猫", creation_timestamp: T0S, chain: "bsc" }),
    tok({ address: "ZH2", symbol: "友谊熊猫", creation_timestamp: T0S + 5 * MNT, chain: "bsc" }),
    tok({ address: "ZH3", symbol: "友谊熊猫", creation_timestamp: T0S + 10 * MNT, chain: "bsc" }),
  ];
  const kl = klasterKatalis(tiga, T0S + 10 * MNT);
  const klaster = kl.find((k) => k.kunci === "sym:友谊熊猫");
  uji("3 token simbol China sama → 1 klaster n=3 (chain bsc)", !!klaster && klaster.n === 3 && klaster.chain === "bsc", kl);
}

console.log("== klasterKatalis: chain sol & bsc dengan KUNCI SAMA tidak pernah bercampur ==");
{
  const sol = [
    tok({ address: "S1", symbol: "ZVOK", creation_timestamp: T0S }),
    tok({ address: "S2", symbol: "ZVOK", creation_timestamp: T0S + 5 * MNT }),
    tok({ address: "S3", symbol: "ZVOK", creation_timestamp: T0S + 10 * MNT }),
  ]; // tanpa chain → default solana
  const bsc = [
    tok({ address: "B1", symbol: "ZVOK", creation_timestamp: T0S, chain: "bsc" }),
    tok({ address: "B2", symbol: "ZVOK", creation_timestamp: T0S + 5 * MNT, chain: "bsc" }),
    tok({ address: "B3", symbol: "ZVOK", creation_timestamp: T0S + 10 * MNT, chain: "bsc" }),
    tok({ address: "B4", symbol: "ZVOK", creation_timestamp: T0S + 15 * MNT, chain: "bsc" }),
  ];
  const kl = klasterKatalis([...sol, ...bsc], T0S + 15 * MNT);
  const klSol = kl.filter((k) => k.kunci === "sym:ZVOK" && k.chain === "solana");
  const klBsc = kl.filter((k) => k.kunci === "sym:ZVOK" && k.chain === "bsc");
  uji("2 klaster terpisah untuk kunci sym:PEPE sama (1 sol, 1 bsc)", klSol.length === 1 && klBsc.length === 1, kl);
  uji("klaster sol n=3 (tidak ketambahan token bsc)", klSol[0]?.n === 3, klSol);
  uji("klaster bsc n=4 (tidak ketambahan token sol)", klBsc[0]?.n === 4, klBsc);
}

console.log("== katalisTick: klaster BSC terdeteksi terpisah dari SOL di DB (chain tersimpan, tidak digabung) ==");
{
  const d = baru();
  const now = (T0S + 10 * MNT) * 1000;
  const deps: DepsKatalis = { ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null, bukaNpKatalis: async () => "quote_gagal" };
  const rankUji: BarisRank[] = [
    tok({ address: "MS1", symbol: "GLXY", creation_timestamp: T0S, holder_count: 30 }),
    tok({ address: "MS2", symbol: "GLXY", creation_timestamp: T0S + 3 * MNT, holder_count: 30 }),
    tok({ address: "MS3", symbol: "GLXY", creation_timestamp: T0S + 6 * MNT, holder_count: 30 }),
    tok({ address: "MB1", symbol: "GLXY", creation_timestamp: T0S + 7, holder_count: 30, chain: "bsc" }),
    tok({ address: "MB2", symbol: "GLXY", creation_timestamp: T0S + 3 * MNT + 7, holder_count: 30, chain: "bsc" }),
    tok({ address: "MB3", symbol: "GLXY", creation_timestamp: T0S + 6 * MNT + 7, holder_count: 30, chain: "bsc" }),
  ];
  const hasil = await katalisTick(now, deps, rankUji);
  uji("2 klaster baru terdeteksi (sol & bsc, kunci sama tidak digabung)", hasil.klasterBaru === 2, hasil);
  const rows = getDb().prepare("SELECT chain, n_token FROM katalis_klaster WHERE kunci = 'sym:GLXY' ORDER BY chain").all() as Array<{ chain: string; n_token: number }>;
  uji("DB: 2 baris terpisah, chain bsc & solana, masing n_token=3", rows.length === 2 && rows[0]!.chain === "bsc" && rows[0]!.n_token === 3 && rows[1]!.chain === "solana" && rows[1]!.n_token === 3, rows);
  const tokenChain = getDb().prepare("SELECT chain FROM katalis_token WHERE ca = 'MB1'").get() as { chain: string };
  uji("katalis_token: token bsc tersimpan dengan chain='bsc'", tokenChain.chain === "bsc", tokenChain);
}

console.log("== np_katalis: chain bsc TIDAK masuk (belum ada paper) — dicatat lewat, penyebut tetap terukur ==");
{
  const d = baru();
  const now = (T0S + 5 * MNT) * 1000;
  let dipanggil = false;
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }), kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null,
    bukaNpKatalis: async () => { dipanggil = true; return "masuk"; },
  };
  // token BSC sehat (lolos semua gerbang keamanan & holder) — HANYA chain yang menghalangi.
  const sehat = (o: Partial<BarisRank> & { address: string }): BarisRank => tok({
    price: 0.0001, is_honeypot: 0, renounced_mint: 1, renounced_freeze_account: 1, is_wash_trading: false, twitter_username: "tes", chain: "bsc", ...o,
  });
  const rankUji: BarisRank[] = [
    sehat({ address: "BK1", symbol: "BNPK", creation_timestamp: T0S, holder_count: 30, volume: 10, launchpad_platform: "pancakeswap" }),
    sehat({ address: "BK2", symbol: "BNPK", creation_timestamp: T0S + 1 * MNT, holder_count: 30, volume: 10, launchpad_platform: "pancakeswap" }),
    sehat({ address: "BK3", symbol: "BNPK", creation_timestamp: T0S + 2 * MNT, holder_count: 60, volume: 999_999, launchpad_platform: "pancakeswap" }),
  ];
  const hasil = await katalisTick(now, deps, rankUji);
  uji("np_katalis TIDAK masuk untuk klaster bsc, quote TIDAK dipanggil", hasil.npKatalisMasuk === 0 && hasil.npKatalisLewat === 1 && !dipanggil, hasil);
  const row = getDb().prepare("SELECT chain, np_katalis_status, np_katalis_alasan FROM katalis_klaster WHERE kunci = 'sym:BNPK'").get() as { chain: string; np_katalis_status: string; np_katalis_alasan: string };
  uji("DB: chain=bsc, status=lewat, alasan 'belum ada paper'", row.chain === "bsc" && row.np_katalis_status === "lewat" && row.np_katalis_alasan.includes("belum ada paper"), row);
}

// ---------- cadangan GeckoTerminal new_pools (25 Sep: rank GMGN ditahan 222× → radar buta, Jev Agents lolos) ----------

/** Jawaban sintetis GeckoTerminal /networks/solana/new_pools?include=base_token (bentuk dicek dari jawaban nyata 25 Sep). */
const iso = (s: number): string => new Date(s * 1000).toISOString().replace(".000Z", "Z");
const poolGecko = (id: string, baseId: string, namaPool: string, lahirS: number, o: { fdv?: string | null; mc?: string | null; h1?: string | null; h24?: string | null; dex?: string } = {}) => ({
  id: `solana_${id}`, type: "pool",
  attributes: {
    name: namaPool, pool_created_at: iso(lahirS), base_token_price_usd: "0.0004", fdv_usd: o.fdv === undefined ? "40000" : o.fdv,
    market_cap_usd: o.mc === undefined ? null : o.mc, volume_usd: { h1: o.h1 === undefined ? "1000" : o.h1, h24: o.h24 === undefined ? "1000" : o.h24 },
  },
  relationships: { base_token: { data: { id: `solana_${baseId}`, type: "token" } }, quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112", type: "token" } }, dex: { data: { id: o.dex ?? "pump-fun", type: "dex" } } },
});
const tokenGecko = (addr: string, name: string, symbol: string) => ({ id: `solana_${addr}`, type: "token", attributes: { address: addr, name, symbol, decimals: 6 } });
const jawabanJev = (t0: number): JawabanGeckoPoolBaru => ({
  data: [
    poolGecko("POOL_J1", "JEV1pump", "JEV / SOL", t0, { h1: "400000", dex: "meteora-dbc" }),
    poolGecko("POOL_J2", "JEV2pump", "JEV / SOL", t0 + 1 * MNT, { h1: "5000", mc: "12000" }),
    poolGecko("POOL_J3", "JEV3pump", "JEV / SOL", t0 + 2 * MNT, { h1: null, h24: "700" }),
    poolGecko("POOL_J1b", "JEV1pump", "JEV / SOL", t0 + 5 * MNT, { h1: "1" }), // pool ke-2 token sama (lebih muda) → diabaikan
    poolGecko("POOL_SOL", "So11111111111111111111111111111111111111112", "SOL / USDC", t0), // aset quote sebagai base → dibuang
    poolGecko("POOL_X", "XTANPAINCL", "ZORB / SOL", t0, { fdv: null, h1: null, h24: null }), // tanpa entri included → simbol dari nama pool
    { id: "solana_RUSAK", type: "pool", attributes: { name: "RUSAK / SOL" }, relationships: {} }, // tanpa base_token → dibuang
  ],
  included: [tokenGecko("JEV1pump", "Jev Agents", "JEV"), tokenGecko("JEV2pump", "Jev Agents", "JEV"), tokenGecko("JEV3pump", "Jev Agent", "JEV")],
});

console.log("== cadangan Gecko: pemetaan new_pools → BarisRank (fungsi murni) ==");
{
  const baris = barisRankDariGeckoPoolBaru(jawabanJev(T0S), "solana");
  const by = new Map(baris.map((b) => [b.address, b]));
  uji("4 token unik (dup alamat digabung, pool quote & rusak dibuang)", baris.length === 4 && !by.has("So11111111111111111111111111111111111111112"), baris.map((b) => b.address));
  const j1 = by.get("JEV1pump")!;
  uji("address/symbol/name dari token base (included)", j1.symbol === "JEV" && j1.name === "Jev Agents", j1);
  uji("creation_timestamp = pool_created_at (pool TERTUA untuk token dengan 2 pool)", j1.creation_timestamp === T0S, j1);
  uji("volume = h1 dari pool tertua (bukan pool muda)", j1.volume === 400_000, j1);
  uji("market_cap: market_cap_usd null → fdv_usd", j1.market_cap === 40_000, j1);
  uji("market_cap: market_cap_usd ada → dipakai", by.get("JEV2pump")!.market_cap === 12_000, by.get("JEV2pump"));
  uji("volume h1 null → h24", by.get("JEV3pump")!.volume === 700, by.get("JEV3pump"));
  uji("launchpad_platform = gecko:<dex> & sumber gecko & chain solana", j1.launchpad_platform === "gecko:meteora-dbc" && j1.sumber === "gecko" && j1.chain === "solana", j1);
  uji("holder/twitter/website TIDAK dikarang (undefined)", j1.holder_count === undefined && j1.twitter_username === undefined && j1.website === undefined, j1);
  const x = by.get("XTANPAINCL")!;
  uji("tanpa included: alamat dari id relasi, simbol dari nama pool, mc/volume kosong (bukan 0)", x?.symbol === "ZORB" && x.name === undefined && x.market_cap === undefined && x.volume === undefined, x);
  uji("jawaban kosong → []", barisRankDariGeckoPoolBaru({}, "bsc").length === 0);
}

console.log("== anomaliTerbukti & pilihPemimpin: holder null = TIDAK DIKETAHUI, bukan 0 ==");
{
  uji("anomaliTerbukti(null) = false; poolAnomali(null) tetap true (gerbang konservatif)", anomaliTerbukti({ holder: null }) === false && poolAnomali({ holder: null }) === true);
  uji("anomaliTerbukti(5) = true, (20) = false", anomaliTerbukti({ holder: 5 }) === true && anomaliTerbukti({ holder: 20 }) === false);
  const gecko = { ca: "GECKO_JEV", launchpad: "gecko:meteora-dbc", holder: null, lajuHolderPerMenit: null, volume: 400_000 };
  const tiruan = { ca: "GMGN_TIRUAN", launchpad: "pump", holder: 25, lajuHolderPerMenit: 3, volume: 5_000 };
  uji("gecko (holder null, vol 400K) menang atas tiruan GMGN holder 25 vol 5K", pilihPemimpin([tiruan, gecko]).ca === "GECKO_JEV", pilihPemimpin([tiruan, gecko]));
  uji("urutan input tidak berpengaruh", pilihPemimpin([gecko, tiruan]).ca === "GECKO_JEV");
  const besarAsli = { ca: "ASLI", launchpad: "pump", holder: 2000, lajuHolderPerMenit: 1, volume: 900_000 };
  uji("holder null TIDAK otomatis menang: vol lebih kecil kalah dari asli ber-holder", pilihPemimpin([gecko, besarAsli]).ca === "ASLI");
  const anomTerbukti = { ca: "ANOM", launchpad: "meteora_virtual_curve", holder: 3, lajuHolderPerMenit: 50, volume: 9_999_999 };
  const kecilNull = { ca: "NULL_KECIL", launchpad: "gecko:pump-fun", holder: null, lajuHolderPerMenit: null, volume: 10_000 };
  uji("anomali TERBUKTI (holder 3) kalah dari holder null walau volume jauh lebih besar", pilihPemimpin([anomTerbukti, kecilNull]).ca === "NULL_KECIL");
  const semuaNull = [
    { ca: "N1", launchpad: null, holder: null, lajuHolderPerMenit: null, volume: 100 },
    { ca: "N2", launchpad: null, holder: null, lajuHolderPerMenit: null, volume: 300 },
    { ca: "N3", launchpad: null, holder: null, lajuHolderPerMenit: null, volume: 200 },
  ];
  uji("semua holder null → volume tertinggi", pilihPemimpin(semuaNull).ca === "N2" && pilihPemimpin([...semuaNull].reverse()).ca === "N2");
  const seriVol = [{ ...kecilNull, ca: "SV_NULL" }, { ca: "SV_40", launchpad: null, holder: 40, lajuHolderPerMenit: null, volume: 10_000 }];
  uji("seri volume: holder diketahui didahulukan dari null", pilihPemimpin(seriVol).ca === "SV_40" && pilihPemimpin([...seriVol].reverse()).ca === "SV_40");
  const lama = { ca: "LAMA", launchpad: "pump", holder: 100, lajuHolderPerMenit: 1, volume: 50_000 };
  uji("stabil: pilihan holder null (vol lebih besar) BOLEH menggantikan pemimpin lama (penjaga 50% butuh holder diketahui)", pilihPemimpinStabil([lama, gecko], "LAMA").ca === "GECKO_JEV");
  uji("stabil: pemimpin lama vol lebih besar tetap bertahan", pilihPemimpinStabil([{ ...lama, volume: 999_999 }, gecko], "LAMA").ca === "LAMA");
  const putus = nilaiPemicuNpKatalis(gecko, tok({ address: "GECKO_JEV", holder_count: undefined }), T0S);
  uji("np_katalis: holder null → TIDAK masuk, alasan 'holder tidak diketahui' (bukan 'holder 0')", !putus.masuk && putus.alasan.includes("tidak diketahui"), putus);
}

console.log("== katalisTick: rank GMGN DITAHAN → cadangan Gecko dipakai, klaster terbentuk dari >= 3 token simbol sama ==");
{
  const d = baru();
  const now = (T0S + 5 * MNT) * 1000;
  const panggilCadangan: string[] = [];
  let kartu = "";
  let npDipanggil = false;
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: "rank ditahan (401/403)" }),
    ambilRankCadangan: async (chain) => { panggilCadangan.push(chain); return { rank: barisRankDariGeckoPoolBaru(jawabanJev(T0S), chain), galat: null }; },
    kirimKartu: (t) => { kartu = t; }, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null,
    bukaNpKatalis: async () => { npDipanggil = true; return "masuk"; },
  };
  const hasil = await katalisTick(now, deps);
  uji("cadangan dipanggil TEPAT 1× untuk solana", panggilCadangan.join(",") === "solana", panggilCadangan);
  uji("1 klaster baru + kartu terkirim", hasil.klasterBaru === 1 && hasil.kartu === 1, hasil);
  const row = getDb().prepare("SELECT n_token, pemimpin_ca, chain, np_katalis_status, np_katalis_alasan FROM katalis_klaster WHERE kunci = 'sym:JEV'").get() as
    { n_token: number; pemimpin_ca: string; chain: string; np_katalis_status: string; np_katalis_alasan: string } | undefined;
  uji("klaster sym:JEV n=3 chain solana", row?.n_token === 3 && row.chain === "solana", row);
  uji("pemimpin = JEV1pump (volume $400K; holder semua null → volume)", row?.pemimpin_ca === "JEV1pump", row);
  uji("np_katalis lewat karena holder tidak diketahui, posisi TIDAK dibuka", row?.np_katalis_status === "lewat" && row.np_katalis_alasan.includes("holder tidak diketahui") && !npDipanggil, row);
  const tk = getDb().prepare("SELECT holder_awal, holder_terakhir, launchpad, twitter, chain FROM katalis_token WHERE ca = 'JEV1pump'").get() as Record<string, unknown>;
  uji("katalis_token: holder NULL (bukan 0), launchpad 'gecko:meteora-dbc' (penanda sumber), twitter NULL", tk.holder_awal === null && tk.holder_terakhir === null && tk.launchpad === "gecko:meteora-dbc" && tk.twitter === null && tk.chain === "solana", tk);
  uji("kartu: holder '?' & sumber gecko tampil, TIDAK ditandai pool anomali", kartu.includes("holder ?") && kartu.includes("gecko:meteora-dbc") && !kartu.includes("pool anomali"), kartu);

  console.log("== katalisTick: GMGN pulih — holder GMGN tidak ditimpa null oleh baris Gecko berikutnya ==");
  const depsGmgn: DepsKatalis = { ...deps, ambilRank: async () => ({ rank: [tok({ address: "JEV2pump", symbol: "JEV", creation_timestamp: T0S + 1 * MNT, holder_count: 80 })], galat: null }) };
  panggilCadangan.length = 0;
  await katalisTick(now + 60_000, depsGmgn);
  uji("GMGN ada isi → cadangan TIDAK dipanggil", panggilCadangan.length === 0, panggilCadangan);
  await katalisTick(now + 120_000, deps); // GMGN ditahan lagi → Gecko memperbarui JEV2pump tanpa holder
  const h2 = getDb().prepare("SELECT holder_terakhir, volume FROM katalis_token WHERE ca = 'JEV2pump'").get() as { holder_terakhir: number | null; volume: number | null };
  uji("holder_terakhir JEV2pump tetap 80 (COALESCE), volume diperbarui", h2.holder_terakhir === 80 && h2.volume === 5_000, h2);
}

console.log("== katalisTick: rank GMGN kosong tanpa galat → cadangan juga dipakai; tanpa deps cadangan → aman ==");
{
  const d = baru();
  const now = (T0S + 5 * MNT) * 1000;
  let n = 0;
  const deps: DepsKatalis = {
    ambilRank: async () => ({ rank: [], galat: null }),
    ambilRankCadangan: async (chain) => { n++; return { rank: barisRankDariGeckoPoolBaru(jawabanJev(T0S), chain), galat: null }; },
    kirimKartu: () => {}, tambahRiset: async () => ({ ok: true, pesan: "" }), infoToken: async () => null, bukaNpKatalis: async () => "quote_gagal",
  };
  const hasil = await katalisTick(now, deps);
  uji("rank kosong → cadangan 1× & klaster terbentuk", n === 1 && hasil.klasterBaru === 1, { n, hasil });
  const gagalCad: DepsKatalis = { ...deps, ambilRank: async () => { throw new Error("jaringan putus"); }, ambilRankCadangan: async () => { throw new Error("gecko 429"); } };
  let ok = true;
  try { await katalisTick(now + 60_000, gagalCad); } catch { ok = false; }
  uji("GMGN melempar + cadangan melempar → tick tidak crash", ok);
  const tanpaCad: DepsKatalis = { ...deps, ambilRankCadangan: undefined, ambilRank: async () => ({ rank: [], galat: "rank ditahan (401/403)" }) };
  try { await katalisTick(now + 120_000, tanpaCad); } catch { ok = false; }
  uji("tanpa deps cadangan → tick tetap jalan (perilaku lama)", ok);
}

_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
