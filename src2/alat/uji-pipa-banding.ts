// UJI BANDING MEMEBADI vs PIPA (PIPA-BANDING-1, 19 Sep 2026) — murni + SQLite in-memory, TANPA jaringan.
//   npx tsx src2/alat/uji-pipa-banding.ts
// 1 parser vonis/alasan/data-kosong pada teks NYATA · 2 klasifikasi beda utama tiap jenis · 3 hook: dedup, kanal, chain, tempel vonis
// 4 tick: tidak menyentuh corong/antre paper, klaim A/B, kuota banding & kartu · 5 kuota deep TERPISAH · 6 label hasil & definisi "benar" · 7 /banding
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import type { ObjekCek } from "../belajar/cekToken.js";
import { deepUntukToken, type KlienDeep } from "../pipa/deepAnalysis.js";
import { angkaMereka, bandingkan, bandingTick, cekKita, hasil24, hookPesanBanding, kartuBanding, klaimBanding, labelKali, selesaikanBanding, siapaBenar, teksBanding, uraiSisiMereka, vonisBerbeda,
  type AlatBanding, type SisiMereka, type Titik } from "../pipa/bandingBadi.js";
import { TEKS_NYATA as T } from "./uji-pipa-banding-teks.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const KINI = 1_789_820_000_000;
const PEMILIK = ["anggota#ba34f5", "mrbadidoyo"]; const PERAN = { memebadi_bot: "TEMON", "anggota#72dfd2": "TEMON", badidogbot: "BADIDOG" };
const urai = (teks: string, pengirim: string, kanal: string, ca: string | null = null): SisiMereka => uraiSisiMereka(teks, { pengirim, kanal, pada: KINI, ca, pemilikGrup: PEMILIK, peran: PERAN });
const nyata = (k: string, ca: string | null = null): SisiMereka => urai(T[k]!.teks, T[k]!.pengirim, T[k]!.kanal, ca);

// Kasus pemicu. Teks msg 3875 TIDAK ada di arsip lokal → DIREKONSTRUKSI dari kutipan perintah pemilik (19 Sep 19:15 WIB), format TEMON.
const CA_JUICE = "DsqWokHaPHi6p9TtkEFryf6qBQFxYkUiGss2sFnBpump";
const TEKS_JUICE = [
  "juicelee — 19 Sep 19:15 WIB: HINDARI / PANTAU DULU.", "",
  "- Harga $0,00015, mcap $150k, likuiditas $35,5k (di bawah $40k).", "- Pair umur ~4,7 jam.", "- Holder 0, topHolders null — tidak bisa verifikasi distribusi.",
  "- Pool kedua IME likuiditas $51 — tidak bermakna.", "- Momentum melambat: naik 12% 1 jam, turun 8% 5 menit.", "",
  "Syarat pantau: usia ≥ 24 jam + likuiditas ≥ $50k, top-10 < 30%, konsolidasi 2+ jam + breakout-retest.",
  "Verdict: HINDARI / PANTAU DULU. Likuiditas tipis, holder tidak transparan.",
].join("\n");

console.log("\n1. Parser sisi MEREKA — teks nyata");
{
  harap(angkaMereka("35,5", "k") === 35_500 && angkaMereka("200,612", null) === 200_612 && angkaMereka("7.200", null) === 7200 && angkaMereka("143.0", "K") === 143_000 && angkaMereka("389", "ribu") === 389_000 && angkaMereka("1,1", "M") === 1_100_000, "angka: 35,5k · 200,612 · 7.200 · 143.0K · 389 ribu · 1,1M");
  const j = urai(TEKS_JUICE, "memebadi_bot", "CA DARI MEMBER");
  harap(j.peran === "TEMON" && j.vonis === "HINDARI", `juicelee: TEMON, "HINDARI / PANTAU DULU" → HINDARI (${j.vonis})`);
  harap(j.angka.liq === 35_500 && j.angka.mc === 150_000 && j.angka.holder === 0 && Math.abs((j.angka.umurJam ?? 0) - 4.7) < 0.01, `juicelee angka: liq ${j.angka.liq} · mc ${j.angka.mc} · holder ${j.angka.holder} · umur ${j.angka.umurJam} j`);
  harap(j.dataKosong.includes("Holder 0") && j.dataKosong.includes("topHolders kosong/null") && j.dataKosong.includes("tidak bisa verifikasi"), `juicelee DATA KOSONG: ${j.dataKosong.join(" | ")}`);
  harap(j.ambang.liqMinUsd === 40_000 && j.ambang.top10MaksPct === 30 && j.ambang.umurMinJam === 24, `juicelee ambang mereka: liq ${j.ambang.liqMinUsd} · top-10 < ${j.ambang.top10MaksPct} · usia ≥ ${j.ambang.umurMinJam} j`);
  const kat = j.alasan.map((x) => x.kategori);
  harap(kat.includes("POOL_ANEH") && kat.includes("MOMENTUM") && kat.includes("HOLDER_KOSONG") && kat.includes("LIKUIDITAS"), `juicelee alasan: ${kat.join(", ")}`);

  const i = nyata("m3596");
  harap(i.peran === "TEMON" && i.vonis === "HINDARI" && i.angka.liq === 21_700 && i.dataKosong.includes("Holder 0") && i.ambang.liqMinUsd === 40_000, `msg 3596 INTENTS (TEMON): ${i.vonis} · liq ${i.angka.liq} · kosong [${i.dataKosong.join("|")}] · umur ${i.angka.umurJam} j`);
  harap(i.alasan.some((x) => x.kategori === "QUOTE_TOKEN") && i.alasan.some((x) => x.kategori === "POOL_ANEH"), `msg 3596: alasan QUOTE_TOKEN & POOL_ANEH terbaca (${i.alasan.map((x) => x.kategori).join(",")})`);
  const b = nyata("m3624");
  harap(b.vonis === "HINDARI" && b.angka.liq === 27_700 && b.angka.holder === 0, `msg 3624 BONKCAT: ${b.vonis} · liq ${b.angka.liq} · holder ${b.angka.holder}`);
  const y = nyata("m2229");
  harap(y.peran === "BADIDOG" && y.vonis === "AMATI" && y.angka.mc === 200_612 && y.angka.liq === 38_176 && y.angka.holder === 1629 && y.angka.top10Pct === 19.01 && Math.abs((y.angka.umurJam ?? 0) - 29 / 60) < 0.01 && y.angka.freshPct === 5 && y.angka.feeDevPct === 227 && y.angka.skor === 81,
    `msg 2229 kartu 🟡 CMDT: ${y.vonis} · mc ${y.angka.mc} liq ${y.angka.liq} holder ${y.angka.holder} top10 ${y.angka.top10Pct} umur ${y.angka.umurJam?.toFixed(2)} fresh ${y.angka.freshPct} fee ${y.angka.feeDevPct} skor ${y.angka.skor} ticker ${y.ticker}`);
  const g = nyata("m1884");
  harap(g.vonis === "LAYAK" && g.ticker === "DDOS" && g.dataKosong.length === 0, `msg 1884 kartu 🟢 DDOS: "LAYAK BELI" mengalahkan "deep: WATCH" → ${g.vonis} (ticker ${g.ticker}, kosong [${g.dataKosong.join("|")}])`);
  const f = nyata("m3667");
  harap(f.vonis === "HINDARI" && f.ticker === "BONKCAT" && f.angka.skor === 5 && f.angka.bundler === 2, `msg 3667 forensik: SPAM_FACTORY · AVOID → ${f.vonis} (ticker ${f.ticker}, skor ${f.angka.skor}, bundler ${f.angka.bundler})`);
  const xs = nyata("m3354", "4i5FqkfYDAPcEVcXyuVyaaBcz3bpwJPqDkmaF36kpump"); const xa = nyata("m3354", "B8pR169GuJG3tncFTxu6U48H1fBur4j8FgaxsEevaM4M");
  harap(xs.ticker === "AIDEN" && xs.vonis === "HINDARI" && xs.angka.mc === 105_300 && xs.angka.bundler === 7 && xs.dataKosong.some((d) => /audit/.test(d)), `msg 3354 multi-CA: segmen $AIDEN → ${xs.vonis} (mc ${xs.angka.mc}, bundler ${xs.angka.bundler}, kosong: ${xs.dataKosong.join("|")})`);
  harap(xa.ticker === "STOPAI" && xa.vonis === "HINDARI" && xa.angka.mc === 19_200, `msg 3354 multi-CA: segmen $STOPAI terpisah (mc ${xa.angka.mc})`);
  const kv = nyata("m2768");
  harap((kv.vonis === "HINDARI" || kv.vonis === "AMATI") && kv.angka.mc === 416_000 && kv.angka.liq === 57_700 && Math.abs((kv.angka.umurJam ?? 0) - 0.6) < 0.01 && kv.dataKosong.includes("data holder tidak tersedia"), `msg 2768 KEVIN prosa ("hindari mengejar… belum layak" → tidak meloloskan): ${kv.vonis} · mc ${kv.angka.mc} · liq ${kv.angka.liq} · umur ${kv.angka.umurJam} j · kosong [${kv.dataKosong.join("|")}]`);
  const st = nyata("m2376");
  harap(st.vonis === "AMATI" && st.angka.liq === 19_000 && st.ambang.liqMinUsd === 40_000, `msg 2376 StonkFund (Inggris): "HATI-HATI" → ${st.vonis} · liq ${st.angka.liq} · ambang ${st.ambang.liqMinUsd}`);
  const gas = urai("Gas,,, high risk", "anggota#ba34f5", "CA grade A"); const skip = urai("CMDT skip.", "anggota#ba34f5", "CA grade A");
  const syarat = urai("ZEREBLAST kalau dia bisa reclaim 260k dan bertahan di atas itu, baru layak untuk entri. Kalau gak bisa, SKIP aja", "anggota#ba34f5", "CA grade A");
  harap(gas.vonis === "LAYAK" && gas.peran === "PEMILIK_GRUP" && skip.vonis === "HINDARI" && syarat.vonis === "AMATI", `pemilik grup: "Gas" → ${gas.vonis} · "skip" → ${skip.vonis} · bersyarat reclaim/SKIP → ${syarat.vonis}`);
  const polos = urai(CA_JUICE, "anggota#abc123", "CA DARI MEMBER");
  harap(polos.vonis === "TANPA_VONIS" && polos.peran === "ANGGOTA", "anggota menempel CA polos → TANPA_VONIS, peran ANGGOTA");
}

// ── sisi kita tiruan
const cekTiruan = (o: { liq?: number; mc?: number; holder?: number | null; top10?: number | null; umurMenit?: number; honeypot?: boolean; harga?: number } = {}): ObjekCek => ({
  ca: CA_JUICE, chain: "solana", simbol: "juicelee", nama: null, pada: KINI, tokenId: null,
  pasar: { harga: o.harga ?? 0.00015, mc: o.mc ?? 150_000, liq: o.liq ?? 33_000, umurMenit: o.umurMenit ?? 37 * 60, pairCreatedAt: KINI - (o.umurMenit ?? 37 * 60) * 60_000, vol24: 300_000, vol1: 20_000, turnover: null, volPerHolder: null, beli1: 100, jual1: 90, hargaH1Pct: 5, hargaH24Pct: 40, sumberHarga: "dexscreener" },
  keamanan: { adaData: true, honeypot: o.honeypot ?? false, pajakBeliPct: 0, pajakJualPct: 0, mintable: false, openSource: null, lpLockedPct: null, lpLockedOrBurned: true, freezeAuthority: false, mintAuthority: false, creatorPct: null, lockedRatio: null },
  distribusi: { holderCount: o.holder === undefined ? 329 : o.holder, top10Pct: o.top10 === undefined ? 24.6 : o.top10, bundlePct: 3, sniperPct: null, devPct: null, freshPct: 12, ratWalletPct: null, botDegenPct: null, smartMoney: null, kol: null, launchpad: "pump", launchpadProgress: null, holdersTop: [], txIn: { total: 10, nDidebu: 0, pctDidebu: 0, nKol: 0, nKolDidebu: 0, nKolBeli: 0, kolDidebu: [], scam: null } },
} as unknown as ObjekCek);
let nCek = 0; let nDeep = 0; const kartuTerkirim: string[] = [];
const alat = (cek: ObjekCek | null, deepRek: "MONITOR" | "AVOID" | null = "MONITOR"): AlatBanding => ({
  cekPenuh: async () => { nCek++; return { cek, ds: cek ? { marketCap: cek.pasar.mc, fdv: (cek.pasar.mc ?? 0) + 5000 } : null, gmgnMcap: null,
    sec: cek ? { isHoneypot: cek.keamanan.honeypot === true, buyTaxPct: 0, sellTaxPct: 0, mintAuthority: false, freezeAuthority: false } : null,
    segar: cek ? { top10Pct: (cek.distribusi.top10Pct ?? 0) / 100, bundleRatio: 0.03, devHoldRatio: 0, liquidity: cek.pasar.liq, mcap: cek.pasar.mc } : null }; },
  deep: async () => { nDeep++; return { hasil: deepRek ? { versi: "x", komponen: [], risikoInsider: 21, rincianSkor: [], rekomendasi: deepRek, alasanRekomendasi: "tiruan", cakupanPct: 80, dalamSemesta: true, label: "tiruan", mcUsd: 150_000, nGagal: 0, nWarn: 0 } : null, dariCache: false, sebabKosong: deepRek ? null : "kuota 4 token/jam habis (banding)", nPanggilan: 5, durasiMs: 10, catatan: [] }; },
  kartu: (t) => { kartuTerkirim.push(t); },
});

console.log("\n2. Pembanding — klasifikasi BEDA UTAMA tiap jenis");
{
  const d = new Database(":memory:"); jalankanMigrasiKe(d);
  const j = urai(TEKS_JUICE, "memebadi_bot", "CA DARI MEMBER");
  const k = await cekKita(d, "solana", CA_JUICE, KINI, alat(cekTiruan()));
  harap(k.vonis === "LOLOS" && k.t0.vonis === "LOLOS" && k.t1.vonis === "LOLOS" && k.deep.risikoInsider === 21, `juicelee sisi kita: T0 ${k.t0.vonis} · T1 ${k.t1.vonis} (${k.t1.ringkasGerbang}) · deep ${k.deep.rekomendasi} → ${k.vonis} [${k.t1.alasan}]`);
  const b = bandingkan(j, k);
  harap(b.utama === "DATA_MEREKA_KOSONG" && b.vonisBeda === true, `juicelee BEDA UTAMA = ${b.utama}: ${b.detailUtama.slice(0, 110)}`);
  const jenis = b.semua.map((x) => x.jenis);
  harap(jenis.includes("AMBANG_BEDA") && jenis.includes("FAKTA_BEDA") && jenis.includes("CEK_MEREKA_TAK_KITA_PUNYA"), `juicelee beda lain: ${jenis.join(", ")}`);
  const fb = b.semua.find((x) => x.jenis === "FAKTA_BEDA")?.detail ?? ""; const ab = b.semua.find((x) => x.jenis === "AMBANG_BEDA")?.detail ?? "";
  harap(/umur pool 4\.7 j vs 37\.0 j/.test(fb) && /TEMON/.test(fb) && /as-of/.test(fb), `FAKTA_BEDA menyebut umur 4,7 j vs 37 j + sumber & waktu: ${fb.slice(0, 130)}`);
  harap(/\$40\.0k/.test(ab) && /kita keras/.test(ab), `AMBANG_BEDA menyebut ambang siapa berapa: ${ab.slice(0, 130)}`);
  harap(b.cekMerekaTakKitaPunya.includes("POOL_ANEH") && b.cekMerekaTakKitaPunya.includes("MOMENTUM") && b.cekMerekaTakKitaPunya.includes("SYARAT_PANTAU"), `cek mereka yang tidak kita punya: ${b.cekMerekaTakKitaPunya.join(", ")}`);
  const kartu = kartuBanding(CA_JUICE, "solana", j, k, b);
  harap(kartu.startsWith("⚖️ BANDING — $juicelee") && kartu.includes(`\`${CA_JUICE}\``) && kartu.includes("BEDA UTAMA: DATA_MEREKA_KOSONG") && kartu.includes("holder: 0 (KOSONG) → 329"), "kartu ⚖️: judul, CA dalam backtick, BEDA UTAMA, field berdampingan");

  const kosong = await cekKita(d, "solana", CA_JUICE, KINI, alat(null));
  const mLayak = nyata("m1884");
  harap(kosong.vonis === "UNKNOWN" && bandingkan(mLayak, kosong).semua.some((x) => x.jenis === "DATA_KITA_KOSONG") && bandingkan(mLayak, kosong).vonisBeda === null, "cek kita gagal → DATA_KITA_KOSONG, vonisBeda null (tidak dihitung 'berbeda')");
  const tanpaHolder = await cekKita(d, "solana", CA_JUICE, KINI, alat(cekTiruan({ holder: null, top10: null })));
  harap(bandingkan(nyata("m2229"), tanpaHolder).semua.some((x) => x.jenis === "DATA_KITA_KOSONG" && /holder/.test(x.detail)), "mereka mengukur holder/top-10, kita tidak → DATA_KITA_KOSONG");
  const kTolak = await cekKita(d, "solana", CA_JUICE, KINI, alat(cekTiruan({ honeypot: true, mc: 400_000, liq: 90_000, holder: 1300, top10: 16, umurMenit: 10 })));
  const bf = bandingkan(mLayak, kTolak);
  harap(kTolak.vonis === "TOLAK" && bf.vonisBeda === true && bf.utama === "FAKTA_BEDA" && /MC \$116\.8k vs \$400\.0k/.test(bf.detailUtama), `mereka LAYAK vs kita TOLAK, angka beda → ${bf.utama}: ${bf.detailUtama.slice(0, 90)}`);
  const kSama = await cekKita(d, "solana", CA_JUICE, KINI, alat(cekTiruan({ honeypot: true, mc: 116_752, liq: 27_518, holder: 1334, top10: 15.77, umurMenit: 8 })));
  const bk = bandingkan(mLayak, kSama);
  harap(bk.utama === "CEK_KITA_TAK_MEREKA_PUNYA" && /HONEYPOT/i.test(bk.detailUtama), `angka sama, penolak hanya di kita → ${bk.utama}: ${bk.detailUtama.slice(0, 80)}`);
  const mMom = urai("FOO — HINDARI ENTRY SEKARANG.\n\n- mcap $150k, likuiditas $33k.\n- Turun 26% dalam 5 menit, momentum melambat.\n- Holder: 329 | Top-10: 24,6%", "memebadi_bot", "CA DARI MEMBER");
  const bm = bandingkan(mMom, k);
  harap(bm.utama === "CEK_MEREKA_TAK_KITA_PUNYA" && /MOMENTUM/.test(bm.detailUtama), `mereka menolak karena momentum → ${bm.utama}`);
  const mAmb = urai("BAR: HINDARI.\n- mcap $150k, likuiditas $33k (di bawah $40k).\n- Holder: 329 | Top-10: 24,6%", "memebadi_bot", "CA DARI MEMBER");
  harap(bandingkan(mAmb, k).utama === "AMBANG_BEDA", `data sama, mereka menolak liq < $40k → ${bandingkan(mAmb, k).utama}`);
  harap(bandingkan(j, kTolak).utama === "SEPAKAT" && bandingkan(j, kTolak).vonisBeda === false, "mereka HINDARI & kita TOLAK → SEPAKAT");
  harap(bandingkan(urai(CA_JUICE, "anggota#x", "CA DARI MEMBER"), k).utama === "MEREKA_TANPA_VONIS", "pesan tanpa vonis → MEREKA_TANPA_VONIS (bukan 'berbeda')");
  harap(vonisBerbeda("AMATI", "LOLOS") === true && vonisBerbeda("LAYAK", "LOLOS") === false && vonisBerbeda("HINDARI", "UNKNOWN") === null, "vonisBerbeda: AMATI≠LOLOS · LAYAK=LOLOS · UNKNOWN → null");
}

console.log("\n3. Hook: kanal, chain, dedup 6 jam, tempel vonis susulan");
const db = new Database(":memory:"); jalankanMigrasiKe(db);
const hitung = (sql: string, d: Database.Database = db): number => (d.prepare(sql).get() as { n: number }).n;
const nPipaAwal = { token: hitung("SELECT COUNT(*) n FROM pipa_token"), nilai: hitung("SELECT COUNT(*) n FROM pipa_nilai"), alpha: hitung("SELECT COUNT(*) n FROM pipa_alpha"), kartu: hitung("SELECT COUNT(*) n FROM pipa_kartu") };
const CA_ZED = "So1anaLainAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1";
{
  const p = (msgId: number, teks: string, pengirim: string, kanal: string, menit = 0): number => hookPesanBanding({ pesanId: msgId, padaPesan: KINI + menit * 60_000, msgId, kanal, pengirim, teks }, db, KINI + menit * 60_000);
  harap(p(1, CA_JUICE, "anggota#aaa111", "CA DARI MEMBER") === 1, "anggota menempel CA di CA DARI MEMBER → 1 baris ANTRE");
  harap(p(2, CA_JUICE, "anggota#bbb222", "CA DARI MEMBER", 1) === 0 && hitung("SELECT COUNT(*) n FROM badi_banding") === 1, "CA sama lagi (dedup 6 jam) → tidak ada baris baru");
  harap(p(3, "0x1111111111111111111111111111111111111111", "badidogbot", "BADI ALPHA") === 0, "CA EVM yang chain-nya tidak dikenal / di luar pipa.chains → dilewati");
  harap(p(4, `cek ${CA_ZED}`, "anggota#ccc333", "General") === 0, "General dari ANGGOTA → dilewati");
  harap(p(5, `🟢 🎯 BADIDOYO ALPHA — ZED 🟢\n✅ LAYAK BELI\n${CA_ZED}\n💰 MC: $100,000`, "badidogbot", "General") === 1, "General dari bot BADIDOG → diantre");
  harap(hookPesanBanding({ padaPesan: KINI, msgId: 6, kanal: "CA grade A", pengirim: "badidogbot", teks: "$XP 28.8x · Called at $61.75K So1anaKlaimBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2", jenis: "klaim-hasil" }, db, KINI) === 0, "kartu pamer (klaim-hasil) → bukan banding");
  p(7, TEKS_JUICE, "memebadi_bot", "CA DARI MEMBER", 1);
  const r = db.prepare("SELECT vonis_norm_mereka v, peran_mereka p, data_mereka_kosong k, status FROM badi_banding WHERE ca = ?").get(CA_JUICE) as { v: string; p: string; k: number; status: string };
  harap(r.v === "HINDARI" && r.p === "TEMON" && r.k === 1 && r.status === "ANTRE" && hitung("SELECT COUNT(*) n FROM badi_banding") === 2, `balasan TEMON TANPA CA ditempel ke baris juicelee: ${r.v} · ${r.p} · data kosong ${r.k}`);
}

console.log("\n4. Tick: di luar corong, klaim A/B, kuota, kartu");
{
  nCek = 0; nDeep = 0;
  const r1 = await bandingTick(KINI + 2 * 60_000, undefined, db, alat(cekTiruan()), { tanpaUkur: true });
  harap(r1.diproses === 2 && nCek === 2 && nDeep === 2, `tick memproses ≤ maksPerTick (2): diproses ${r1.diproses}, cek ${nCek}, deep ${nDeep}`);
  const j = db.prepare("SELECT status, vonis_norm_kita vk, vonis_t0, vonis_t1, vonis_deep, beda_utama, vonis_beda, harga_asof, as_of_kita, kartu_pada, deep_baru FROM badi_banding WHERE ca = ?").get(CA_JUICE) as Record<string, unknown>;
  harap(j["status"] === "SELESAI" && j["vk"] === "LOLOS" && j["vonis_t0"] === "LOLOS" && j["vonis_t1"] === "LOLOS" && j["vonis_deep"] === "MONITOR" && j["beda_utama"] === "DATA_MEREKA_KOSONG" && j["vonis_beda"] === 1 && j["harga_asof"] === 0.00015 && j["as_of_kita"] === KINI && j["deep_baru"] === 1,
    `baris juicelee tersimpan: ${j["vk"]} (T0 ${j["vonis_t0"]}/T1 ${j["vonis_t1"]}/deep ${j["vonis_deep"]}) · ${j["beda_utama"]} · as-of & harga as-of tersimpan`);
  harap(r1.kartu === 2 && kartuTerkirim.length === 2 && kartuTerkirim.some((t) => t.includes("$juicelee")) && j["kartu_pada"] !== null, `kartu ⚖️ terkirim ${kartuTerkirim.length} (hanya baris ber-vonis mereka)`);
  const r1b = await bandingTick(KINI + 3 * 60_000, undefined, db, alat(cekTiruan()), { tanpaUkur: true });
  harap(r1b.kartu === 0 && kartuTerkirim.length === 2, "tick berikutnya tidak mengirim ulang kartu yang sama");
  harap(hitung("SELECT COUNT(*) n FROM pipa_token") === nPipaAwal.token && hitung("SELECT COUNT(*) n FROM pipa_nilai") === nPipaAwal.nilai && hitung("SELECT COUNT(*) n FROM pipa_alpha") === nPipaAwal.alpha && hitung("SELECT COUNT(*) n FROM pipa_kartu") === nPipaAwal.kartu,
    "banding TIDAK menyentuh corong: pipa_token / pipa_nilai / pipa_alpha / pipa_kartu tidak berubah");
  const tabelDagang = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND (name LIKE 'pipa_pa%' OR name LIKE 'bp_%' OR name IN ('positions', 'paper_positions', 'uji_posisi'))").all() as Array<{ name: string }>).map((t) => t.name);
  harap(tabelDagang.every((t) => hitung(`SELECT COUNT(*) n FROM ${t}`) === 0), `tidak ada antre paper / posisi dibuat (tabel diperiksa: ${tabelDagang.join(", ") || "—"})`);

  const id = Number(db.prepare("INSERT INTO badi_banding (pesan_id, pada, ca, chain, duluan, dibuat, status, bukan_asof, vonis_norm_mereka, detail_json) VALUES (99, ?, 'So1anaKlaimABCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC3', 'solana', 'tak-terlihat', ?, 'ANTRE', 1, 'HINDARI', ?)").run(KINI + 4 * 60_000, KINI, JSON.stringify({ mereka: urai(TEKS_JUICE, "memebadi_bot", "CA DARI MEMBER") })).lastInsertRowid);
  const A = klaimBanding(db, id, KINI + 4 * 60_000); const B = klaimBanding(db, id, KINI + 4 * 60_000);
  harap(!!A && B === null, "klaim A menang, klaim B kalah (UPDATE … WHERE status = 'ANTRE')");
  // klaim A basi (> 10 mnt) → tick melepasnya ke ANTRE → C mengklaim → A TIDAK boleh menimpa
  db.prepare("UPDATE badi_banding SET status = 'ANTRE', klaim_id = NULL, klaim_pada = NULL WHERE status = 'JALAN' AND klaim_pada < ?").run(KINI + 20 * 60_000);
  const C = klaimBanding(db, id, KINI + 21 * 60_000);
  const k = await cekKita(db, "solana", CA_JUICE, KINI, alat(cekTiruan())); const m = urai(TEKS_JUICE, "memebadi_bot", "CA DARI MEMBER"); const bb = bandingkan(m, k);
  harap(!!C && selesaikanBanding(db, id, A!, KINI + 21 * 60_000, k, bb, m, false) === false && selesaikanBanding(db, id, C!, KINI + 21 * 60_000, k, bb, m, false) === true, "klaim basi A tidak bisa menulis; pemegang klaim C yang menulis");

  const ins = db.prepare("INSERT INTO badi_banding (pesan_id, pada, ca, chain, duluan, dibuat, status, vonis_norm_mereka, detail_json) VALUES (?, ?, ?, 'solana', 'tak-terlihat', ?, 'ANTRE', 'HINDARI', ?)");
  const T2 = KINI + 5 * 3600e3;
  for (let i = 0; i < 14; i++) ins.run(200 + i, T2 - 60_000, `So1anaKuota${String(i).padStart(2, "0")}DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD`, T2, JSON.stringify({ mereka: m }));
  ins.run(300, T2 - 40 * 60_000, "So1anaBasiEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE5", T2, JSON.stringify({ mereka: m }));
  let total = 0; let kedaluwarsa = 0;
  for (let i = 0; i < 9; i++) { const r = await bandingTick(T2 + i * 1000, undefined, db, alat(cekTiruan()), { tanpaUkur: true }); total += r.diproses; kedaluwarsa += r.kedaluwarsa; }
  harap(total === 10, `kuota ≤ 10 banding/jam: 14 antre → ${total} diproses dalam jam yang sama`);
  harap(kedaluwarsa === 1 && (db.prepare("SELECT status s FROM badi_banding WHERE pesan_id = 300").get() as { s: string }).s === "KEDALUWARSA", "antre > 30 mnt (waktu-nyata) → KEDALUWARSA, tidak dicek dengan data yang bukan as-of");
  const kartuJam = hitung(`SELECT COUNT(*) n FROM badi_banding WHERE kartu_pada >= ${T2 - 3600e3}`);
  harap(kartuJam === 6, `kartu ≤ 6/jam: ${kartuJam} kartu dari 10 banding`);
}

console.log("\n5. Kuota deep TERPISAH (pipa_deep.asal)");
{
  const d = new Database(":memory:"); jalankanMigrasiKe(d);
  const klien = new Proxy({}, { get: () => async () => null }) as unknown as KlienDeep;
  const ca = (i: number): string => `So1anaDeep${String(i).padStart(2, "0")}FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF`;
  const opsi = { maksPanggilan: 2, batasMs: 2000, jedaGmgnMs: 0, tidur: async () => undefined };
  const sebab: Array<string | null> = [];
  for (let i = 0; i < 5; i++) sebab.push((await deepUntukToken(d, "solana", ca(i), KINI, undefined, klien, opsi, { asal: "banding", maksPerJam: 4 })).sebabKosong);
  const nBanding = hitung("SELECT COUNT(*) n FROM pipa_deep WHERE asal = 'banding'", d);
  harap(nBanding === 4 && /kuota 4 token\/jam habis \(banding\)/.test(sebab[4] ?? ""), `banding: ${nBanding} deep lalu "${sebab[4]}"`);
  d.prepare("UPDATE pipa_deep SET pada = pada").run();
  const nCorongSebelum = hitung("SELECT COUNT(*) n FROM pipa_deep WHERE asal IS NULL", d);
  const corong = await deepUntukToken(d, "solana", ca(9), KINI, undefined, klien, opsi);
  harap(!/kuota/.test(corong.sebabKosong ?? "") && hitung("SELECT COUNT(*) n FROM pipa_deep WHERE asal IS NULL", d) === nCorongSebelum + 1, "kuota corong TIDAK termakan deep banding (hitungan per asal); baris corong asal NULL");
  const cache = await deepUntukToken(d, "solana", ca(0), KINI + 60_000, undefined, klien, opsi);
  harap(cache.dariCache === true, "hasil deep banding = cache bersama (corong memakainya tanpa panggilan baru)");
}

console.log("\n6. Label hasil 1 j / 6 j / 24 j & definisi 'benar'");
{
  const P = KINI; const t = (menit: number, hi: number, lo = hi): Titik => ({ ts: P + menit * 60_000, hi, lo });
  const naik: Titik[] = [t(10, 1.1), t(50, 1.3), t(200, 1.6), t(600, 0.4)];
  harap(JSON.stringify(labelKali(naik, 1, P, 1)) === JSON.stringify({ maks: 1.3, min: 1.1 }) && labelKali(naik, 1, P, 6)!.maks === 1.6 && labelKali(naik, 1, P, 24)!.min === 0.4, "labelKali 1 j / 6 j / 24 j: maks & min kelipatan dari harga as-of");
  harap(labelKali([], 1, P, 1) === null && labelKali(naik, null, P, 1) === null && hasil24([], 1, P) === null, "data hilang → null (bukan 1,00×)");
  harap(hasil24(naik, 1, P) === "NAIK_1_5X", "1,6× tercapai SEBELUM −60 % → NAIK_1_5X");
  harap(hasil24([t(30, 1.2), t(90, 0.45), t(300, 2)], 1, P) === "TURUN_50", "−55 % lebih dulu, baru 2× → TURUN_50");
  harap(hasil24([t(30, 1.7, 0.4)], 1, P) === "TURUN_50", "satu lilin memuat keduanya → TURUN dulu (konservatif)");
  harap(hasil24([t(30, 1.1), t(900, 0.8)], 1, P) === "DATAR" && hasil24([t(30, 1.35), t(900, 0.8)], 1, P) === "TENGAH", "maks < 1,2× → DATAR · 1,2–1,5× → TENGAH");
  harap(siapaBenar("HINDARI", "LOLOS", "NAIK_1_5X") === "KITA" && siapaBenar("HINDARI", "LOLOS", "TURUN_50") === "MEREKA" && siapaBenar("AMATI", "LOLOS", "DATAR") === "MEREKA", "kita LOLOS vs mereka HINDARI: naik → KITA benar · −50 %/datar → MEREKA benar");
  harap(siapaBenar("LAYAK", "TOLAK", "NAIK_1_5X") === "MEREKA" && siapaBenar("LAYAK", "TOLAK", "DATAR") === "KITA" && siapaBenar("HINDARI", "LOLOS", "TENGAH") === "TAK_ADA", "mereka LAYAK vs kita TOLAK: naik → MEREKA · datar → KITA · TENGAH → TAK_ADA");
  harap(siapaBenar("HINDARI", "TOLAK", "TURUN_50") === null && siapaBenar("TANPA_VONIS", "LOLOS", "NAIK_1_5X") === null && siapaBenar("HINDARI", "LOLOS", null) === null, "sepakat / tanpa vonis / hasil belum ada → null (tidak dihitung)");
  const a: AlatBanding = { ...alat(cekTiruan()), lilin: async () => [{ ts: KINI + 30 * 60_000, high: 0.00018, low: 0.00014 }, { ts: KINI + 5 * 3600e3, high: 0.00026, low: 0.0002 }] };
  db.prepare("UPDATE badi_banding SET status = 'KEDALUWARSA' WHERE status = 'ANTRE'").run();
  for (const jam of [1.1, 6.1, 24.1]) await bandingTick(KINI + jam * 3600e3, undefined, db, a, { tanpaKartu: true });
  const r = db.prepare("SELECT ukur_tahap t, maks_kali_24j a, min_kali_24j i, hasil_24j h, benar_24j b FROM badi_banding WHERE ca = ?").get(CA_JUICE) as { t: number; a: number; i: number; h: string; b: string };
  harap(r.t === 24 && Math.abs(r.a - 0.00026 / 0.00015) < 1e-9 && r.h === "NAIK_1_5X" && r.b === "KITA", `juicelee (harga tiruan) 24 j: tahap ${r.t}, maks ${r.a?.toFixed(2)}× → ${r.h}, benar: ${r.b}`);
}

console.log("\n7. /banding & susulan");
{
  const teks = teksBanding(db, KINI + 25 * 3600e3); if (process.argv.includes("--lihat")) console.log(teks);
  harap(teks.includes("10 terakhir") && teks.includes("$juicelee") && /`So1anaKuota13D+`/.test(teks) && /vonis BERBEDA 11/.test(teks) && /kita benar 1 /.test(teks) && /n kecil/.test(teks) && /cek mereka yang TIDAK kita punya/.test(teks) && /Definisi benar/.test(teks),
    "10 terakhir + rekap (vonis berbeda, siapa benar, n kecil ditulis, cek mereka terbanyak, definisi tertulis)");
  const dS = new Database(":memory:"); jalankanMigrasiKe(dS);
  hookPesanBanding({ padaPesan: KINI - 40 * 3600e3, msgId: 1, kanal: "CA DARI MEMBER", pengirim: "memebadi_bot", teks: `${TEKS_JUICE}\n${CA_JUICE}` }, dS, KINI, { backfill: true });
  const rs = await bandingTick(KINI, undefined, dS, alat(cekTiruan()), { tanpaKartu: true, maks: 1, tanpaUkur: true });
  const s = dS.prepare("SELECT bukan_asof b, harga_asof h, kartu_pada k FROM badi_banding").get() as { b: number; h: number | null; k: number | null };
  const tS = teksBanding(dS, KINI);
  harap(rs.diproses === 1 && rs.kedaluwarsa === 0 && s.b === 1 && s.h === null && s.k === null && /\[bukan as-of pesan\]/.test(tS) && /waktu-nyata saja, n = 0; susulan 1/.test(tS), "susulan 40 jam lalu: tidak kedaluwarsa, berlabel 'bukan as-of pesan', tanpa harga as-of, tanpa kartu, di luar rekap");
}

console.log(gagal === 0 ? "\nSEMUA LULUS" : `\n${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
