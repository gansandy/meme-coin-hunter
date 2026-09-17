// RISET U-1 — "WALLET FOLLOWER PnL": ranking ROLLING harian dari PnL yang bisa KITA raih, bukan ROI wallet.
//
// Rancangan lengkap & pra-registrasi: docs/riset/RANCANGAN-FOLLOWER.md (ditulis & di-commit SEBELUM uji ini
// dijalankan). Skrip ini menjalankan rancangan itu apa adanya — tidak ada parameter yang dipilih sesudah
// melihat hasil. Simulator: lib-sim-u.ts (mandiri, bebas 5 cacat lib-bt lama; lib-bt TIDAK disentuh).
//
// Jalankan (git bash):
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
//     npx tsx src2/alat/bt-follower.ts --out docs/riset/hasil-u-follower
//
// EXIT BEKU (satu, dipilih sebelum uji): SL −30 % / TP +60 % jual 100 % / hard stop 60 menit.
// ENTRY: snapshot pertama ≥ sinyal + 45 dtk, TTL 120 dtk; lewat TTL = no-fill dan TETAP masuk penyebut.
import fs from "node:fs";
import path from "node:path";
import {
  bukaDb, FEE_NYATA, lantaiBiaya, loadJalur, pilihMasuk, ringkas, rng, simulasiLengkap, spearman,
  f1, f3, type ExitU, type Ledger, type Snap, type TradeU,
} from "./lib-sim-u.js";

const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };
const OUT = argS("out", "docs/riset/hasil-u-follower");
const SEEDS = argN("seed", 200);

// ── parameter BEKU (RANCANGAN-FOLLOWER.md) ──
const EXIT: ExitU = { sl: 30, tp: 60, porsi: 1, hardMenit: 60 };
const JEDA_MS = 45_000;
const TTL_DTK = 120;
const MODALS = [40, 8];
const BOT_TX_PER_JAM = 25;       // ≥ 25 tx dalam jendela 60 menit mana pun → wallet dibuang
const DEDUP_MS = 120_000;
const MIN_SINYAL_SKOR = 5;
const MIN_TOKEN_UNTUNG = 2;
const MIN_HARI_AKTIF = 3;
const TOP_N = 20;
const BURN_IN_HARI = 2;

const db = bukaDb();
const q = <T,>(s: string, ...a: unknown[]): T[] => db.prepare(s).all(...a) as T[];

// ── peta token ──
interface Tok { id: number; chain: string; lahir: number | null }
const tokMap = new Map<string, Tok>();
for (const t of q<{ id: number; chain: string; a: string; pc: number | null; fs: number | null }>(
  "SELECT id, chain, lower(address) a, pair_created_at pc, first_seen_at fs FROM tokens WHERE chain IN ('solana','robinhood')",
)) tokMap.set(`${t.chain}|${t.a}`, { id: t.id, chain: t.chain, lahir: t.pc ?? t.fs });

// jalur harga penuh per token (sekali per token, kunci cache eksak → [C4])
const jalurCache = new Map<number, Snap[]>();
const jalur = (id: number): Snap[] => {
  let s = jalurCache.get(id);
  if (!s) { s = loadJalur(id, 0, 9e15); jalurCache.set(id, s); }
  return s;
};

// ── tape → sinyal ──
interface Baris { ts: number; wallet: string; tokenAddr: string; side: "beli" | "jual"; usd: number; chain: string }
const tape: Baris[] = [
  ...q<{ ts: number; w: string; a: string; s: string; u: number }>(
    "SELECT ts_ms ts, wallet w, token_address a, side s, usd u FROM wb_tape WHERE wallet IS NOT NULL AND token_address IS NOT NULL",
  ).map((r) => ({ ts: r.ts, wallet: r.w, tokenAddr: String(r.a).toLowerCase(), side: (String(r.s).toLowerCase() === "buy" ? "beli" : "jual") as "beli" | "jual", usd: r.u ?? 0, chain: "solana" })),
  ...q<{ ts: number; w: string; a: string; s: string; u: number }>(
    "SELECT ts_ms ts, wallet w, token a, side s, usd u FROM rh_tape WHERE wallet IS NOT NULL AND token IS NOT NULL AND (is_stock IS NULL OR is_stock = 0)",
  ).map((r) => ({ ts: r.ts, wallet: r.w, tokenAddr: String(r.a).toLowerCase(), side: (String(r.s).toLowerCase() === "buy" ? "beli" : "jual") as "beli" | "jual", usd: r.u ?? 0, chain: "robinhood" })),
].sort((a, b) => a.ts - b.ts);

const T0 = tape[0]!.ts, T1 = tape[tape.length - 1]!.ts;   // tape sudah urut waktu

// ── saringan bot: ≥ 25 tx dalam jendela 60 menit mana pun ──
const txPerWallet = new Map<string, number[]>();
for (const b of tape) { const k = `${b.chain}|${b.wallet}`; (txPerWallet.get(k) ?? txPerWallet.set(k, []).get(k)!).push(b.ts); }
const bot = new Set<string>();
for (const [k, ts] of txPerWallet) {
  let j = 0;
  for (let i = 0; i < ts.length; i++) { while (ts[i]! - ts[j]! > 3600e3) j++; if (i - j + 1 >= BOT_TX_PER_JAM) { bot.add(k); break; } }
}

// ── sinyal beli (non-bot, dedup 120 dtk per wallet-token) ──
interface Sinyal {
  idx: number; ts: number; wallet: string; kunciW: string; chain: string; tokenId: number | null; tokenAddr: string;
  usd: number; firstEntry: boolean; umurMs: number | null; hari: string;
}
const terlihatWT = new Map<string, number>();     // wallet|token → ts beli pertama (untuk firstEntry)
const dedup = new Map<string, number>();
const sinyal: Sinyal[] = [];
for (const b of tape) {
  if (b.side !== "beli") continue;
  const kunciW = `${b.chain}|${b.wallet}`;
  if (bot.has(kunciW)) continue;
  const kwt = `${kunciW}|${b.tokenAddr}`;
  const d = dedup.get(kwt);
  const pertama = !terlihatWT.has(kwt);
  if (pertama) terlihatWT.set(kwt, b.ts);
  if (d !== undefined && b.ts - d < DEDUP_MS) continue;
  dedup.set(kwt, b.ts);
  const tok = tokMap.get(`${b.chain}|${b.tokenAddr}`) ?? null;
  sinyal.push({
    idx: sinyal.length, ts: b.ts, wallet: b.wallet, kunciW, chain: b.chain, tokenId: tok?.id ?? null,
    tokenAddr: b.tokenAddr, usd: b.usd, firstEntry: pertama, umurMs: tok?.lahir ? b.ts - tok.lahir : null,
    hari: new Date(b.ts).toISOString().slice(0, 10),
  });
}

// ── simulasi tiap sinyal SEKALI (per modal) → cache ──
interface HasilSinyal { status: "masuk" | "tanpa_quote" | "data_hilang"; jeda: number | null; trade: Record<number, TradeU | null> }
const hasil: HasilSinyal[] = sinyal.map((s) => {
  if (s.tokenId === null) return { status: "data_hilang", jeda: null, trade: {} };
  const j = jalur(s.tokenId);
  const m = pilihMasuk(j, s.ts + JEDA_MS, TTL_DTK);
  if (m.i < 0) return { status: m.status, jeda: null, trade: {} };
  const tr: Record<number, TradeU | null> = {};
  for (const modal of MODALS) tr[modal] = simulasiLengkap(j, m.i, EXIT, modal, FEE_NYATA[s.chain] ?? FEE_NYATA.solana!);
  return { status: "masuk", jeda: m.jedaFillDtk, trade: tr };
});

const ledgerDari = (idxs: number[], modal: number): Ledger[] => idxs.map((i) => ({
  status: hasil[i]!.status, trade: hasil[i]!.trade[modal] ?? null, jedaFillDtk: hasil[i]!.jeda,
  tokenId: sinyal[i]!.tokenId ?? -1, waktu: sinyal[i]!.ts, label: sinyal[i]!.kunciW,
}));

// ── hari uji ──
const hariSemua = [...new Set(sinyal.map((s) => s.hari))].sort();
const hariUji = hariSemua.slice(BURN_IN_HARI);
const awalHari = (h: string) => Date.parse(`${h}T00:00:00Z`);

// ── skor rolling: skor(W, D) = median net/modal atas sinyal terisi W dengan ts < awal hari D ──
const idxPerWallet = new Map<string, number[]>();
for (const s of sinyal) (idxPerWallet.get(s.kunciW) ?? idxPerWallet.set(s.kunciW, []).get(s.kunciW)!).push(s.idx);

interface Skor { wallet: string; chain: string; skor: number; nTerisi: number; nSinyal: number; tokenUntung: number; hariAktif: number; beliPerHari: number; medUsd: number; medUmurJam: number | null }
const median = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]! : 0);

function skorHari(D: string, modal: number): Skor[] {
  const batas = awalHari(D);
  const out: Skor[] = [];
  for (const [w, idxs] of idxPerWallet) {
    const pakai = idxs.filter((i) => sinyal[i]!.ts < batas);
    if (pakai.length === 0) continue;
    const terisi = pakai.filter((i) => hasil[i]!.status === "masuk");
    if (terisi.length < MIN_SINYAL_SKOR) continue;
    const hariAktif = new Set(pakai.map((i) => sinyal[i]!.hari)).size;
    if (hariAktif < MIN_HARI_AKTIF) continue;
    const perToken = new Map<string, number>();
    for (const i of terisi) { const t = sinyal[i]!.tokenAddr; perToken.set(t, (perToken.get(t) ?? 0) + (hasil[i]!.trade[modal]!.net)); }
    const tokenUntung = [...perToken.values()].filter((v) => v > 0).length;
    if (tokenUntung < MIN_TOKEN_UNTUNG) continue;
    const perDolar = terisi.map((i) => hasil[i]!.trade[modal]!.net / modal);
    const hariSpan = Math.max(1, (batas - Math.min(...pakai.map((i) => sinyal[i]!.ts))) / 86400e3);
    const umur = pakai.map((i) => sinyal[i]!.umurMs).filter((v): v is number => v !== null && v > 0);
    out.push({
      wallet: w, chain: w.split("|")[0]!, skor: median(perDolar), nTerisi: terisi.length, nSinyal: pakai.length,
      tokenUntung, hariAktif, beliPerHari: pakai.length / hariSpan, medUsd: median(pakai.map((i) => sinyal[i]!.usd)),
      medUmurJam: umur.length ? median(umur) / 3600e3 : null,
    });
  }
  return out.sort((a, b) => b.skor - a.skor);
}

// ── uji utama + kontrol ──
interface BarisHasil { modal: number; chain: string; kelompok: string; r: ReturnType<typeof ringkas> }
const baris: BarisHasil[] = [];
// indeks bantu (kecepatan): hari|chain → idx[], hari|wallet → idx[], tokenAddr → idx[] urut waktu
const idxHC = new Map<string, number[]>(), idxHW = new Map<string, number[]>(), idxTok = new Map<string, number[]>();
const tambahKe = (m: Map<string, number[]>, k: string, v: number) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
for (const s of sinyal) {
  tambahKe(idxHC, `${s.hari}|${s.chain}`, s.idx);
  tambahKe(idxHW, `${s.hari}|${s.kunciW}`, s.idx);
  tambahKe(idxTok, s.tokenAddr, s.idx);
}
const idxHariChain = (D: string, chain: string) => idxHC.get(`${D}|${chain}`) ?? [];

const CHAINS = ["solana", "robinhood"];
const tengahUji = (awalHari(hariUji[0] ?? hariSemua[0]!) + T1) / 2;

const kontrolRingkas: Record<string, unknown> = {};
const stabilitas: Record<string, unknown> = {};

for (const modal of MODALS) {
  // skor per hari (dipakai ulang oleh uji & kontrol & stabilitas)
  const skorD = new Map<string, Skor[]>();
  for (const D of hariUji) skorD.set(D, skorHari(D, modal));

  for (const chain of CHAINS) {
    const terpilihPerHari = new Map<string, Set<string>>();
    for (const D of hariUji) terpilihPerHari.set(D, new Set(skorD.get(D)!.filter((s) => s.chain === chain).slice(0, TOP_N).map((s) => s.wallet)));

    const idxTerpilih: number[] = [], idxFirst: number[] = [], idxTambah: number[] = [];
    for (const D of hariUji) {
      const set = terpilihPerHari.get(D)!;
      for (const i of idxHariChain(D, chain)) {
        if (!set.has(sinyal[i]!.kunciW)) continue;
        idxTerpilih.push(i); (sinyal[i]!.firstEntry ? idxFirst : idxTambah).push(i);
      }
    }
    baris.push({ modal, chain, kelompok: "TERPILIH top20", r: ringkas(ledgerDari(idxTerpilih, modal), modal, tengahUji) });
    baris.push({ modal, chain, kelompok: "TERPILIH first-entry", r: ringkas(ledgerDari(idxFirst, modal), modal, tengahUji) });
    baris.push({ modal, chain, kelompok: "TERPILIH tambah posisi", r: ringkas(ledgerDari(idxTambah, modal), modal, tengahUji) });

    // K3 — seluruh wallet non-bot pada hari uji
    const idxSemua = hariUji.flatMap((D) => idxHariChain(D, chain));
    baris.push({ modal, chain, kelompok: "K3 semua non-bot", r: ringkas(ledgerDari(idxSemua, modal), modal, tengahUji) });

    // K2 — "flow saja": token & jam yang sama (±5 menit), wallet mana pun (hanya hari uji & chain ini)
    const hariUjiSet = new Set(hariUji);
    const idxFlow: number[] = [];
    const sudah = new Set<number>();
    for (const i of idxTerpilih) {
      for (const jdx of idxTok.get(sinyal[i]!.tokenAddr) ?? []) {
        if (sudah.has(jdx)) continue;
        const sj = sinyal[jdx]!;
        if (sj.chain !== chain || !hariUjiSet.has(sj.hari)) continue;
        if (Math.abs(sj.ts - sinyal[i]!.ts) <= 300e3) { sudah.add(jdx); idxFlow.push(jdx); }
      }
    }
    baris.push({ modal, chain, kelompok: "K2 flow saja (token+jam sama)", r: ringkas(ledgerDari(idxFlow, modal), modal, tengahUji) });

    // K1 — wallet acak sepadan, 200 seed
    const netSeed: number[] = []; let nLonggar = 0;
    for (let s = 0; s < SEEDS; s++) {
      const r = rng(1000 + s);
      const idxK1: number[] = [];
      for (const D of hariUji) {
        const kandidatSemua = skorD.get(D)!.filter((x) => x.chain === chain);
        const terpilih = new Set(kandidatSemua.slice(0, TOP_N).map((x) => x.wallet));
        const pool = kandidatSemua.filter((x) => !terpilih.has(x.wallet));
        for (const w of kandidatSemua.slice(0, TOP_N)) {
          const dekat = (a: number, b: number) => b > 0 && a / b >= 0.5 && a / b <= 2;
          let cand = pool.filter((c) => dekat(c.beliPerHari, w.beliPerHari) && dekat(c.medUsd, w.medUsd)
            && (w.medUmurJam === null || c.medUmurJam === null || dekat(c.medUmurJam, w.medUmurJam)));
          if (cand.length === 0) {
            nLonggar++;
            const jarak = (c: Skor) => Math.abs(Math.log((c.beliPerHari + 1e-9) / (w.beliPerHari + 1e-9))) + Math.abs(Math.log((c.medUsd + 1e-9) / (w.medUsd + 1e-9)));
            cand = [...pool].sort((a, b) => jarak(a) - jarak(b)).slice(0, 5);
          }
          if (cand.length === 0) continue;
          const pick = cand[Math.floor(r() * cand.length)]!;
          for (const i of idxHW.get(`${D}|${pick.wallet}`) ?? []) idxK1.push(i);
        }
      }
      netSeed.push(ringkas(ledgerDari(idxK1, modal), modal, tengahUji).netPer$Tersedia);
    }
    const terpilihNet = baris[baris.length - 5]!.r.netPer$Tersedia;
    const persentil = netSeed.length ? (100 * netSeed.filter((v) => v < terpilihNet).length) / netSeed.length : NaN;
    netSeed.sort((a, b) => a - b);
    kontrolRingkas[`${chain}|$${modal}`] = {
      terpilihNetPer$: terpilihNet, seeds: SEEDS, pasanganLonggar: nLonggar,
      kontrolMedian: netSeed[Math.floor(netSeed.length / 2)] ?? null,
      kontrolP10: netSeed[Math.floor(netSeed.length * 0.1)] ?? null, kontrolP90: netSeed[Math.floor(netSeed.length * 0.9)] ?? null,
      liftVsK1Median: terpilihNet - (netSeed[Math.floor(netSeed.length / 2)] ?? 0), persentilTerpilih: persentil,
    };
  }

  // stabilitas ranking: Spearman skor(D) vs skor(D+1) pada wallet yang muncul di keduanya
  const rho: Array<{ dari: string; ke: string; n: number; rho: number }> = [];
  for (let i = 0; i + 1 < hariUji.length; i++) {
    const a = new Map(skorD.get(hariUji[i]!)!.map((x) => [x.wallet, x.skor]));
    const b = new Map(skorD.get(hariUji[i + 1]!)!.map((x) => [x.wallet, x.skor]));
    const w = [...a.keys()].filter((k) => b.has(k));
    rho.push({ dari: hariUji[i]!, ke: hariUji[i + 1]!, n: w.length, rho: spearman(w.map((k) => a.get(k)!), w.map((k) => b.get(k)!)) });
  }
  stabilitas[`$${modal}`] = rho;
}

// ── lantai biaya (dicetak, sudah ditulis di rancangan) ──
const lantai = Object.fromEntries(CHAINS.map((c) => [c, Object.fromEntries(MODALS.map((m) => [`$${m}`, lantaiBiaya(EXIT, m, FEE_NYATA[c]!)]))]));

// ── cetak ──
console.log(`\n═══ RISET U-1 — WALLET FOLLOWER PnL ═══`);
console.log(`tape ${new Date(T0).toISOString().slice(0, 16)} → ${new Date(T1).toISOString().slice(0, 16)} (${((T1 - T0) / 86400e3).toFixed(1)} hari)`);
console.log(`hari data ${hariSemua.length} (${hariSemua.join(", ")}) | burn-in ${BURN_IN_HARI} → hari uji ${hariUji.length}: ${hariUji.join(", ")}`);
console.log(`tape ${tape.length} baris | wallet bot dibuang ${bot.size} | sinyal beli non-bot (dedup 120 dtk) ${sinyal.length}`);
console.log(`exit BEKU: SL −${EXIT.sl} / TP +${EXIT.tp} jual 100 % / hard ${EXIT.hardMenit} mnt | jeda +${JEDA_MS / 1000} dtk TTL ${TTL_DTK} dtk`);
for (const c of CHAINS) console.log(`  lantai biaya ${c} $40: break-even ${lantai[c]!["$40"]!.breakEvenPct.toFixed(2)} % | netTP ${f1(lantai[c]!["$40"]!.netTp)} netSL ${f1(lantai[c]!["$40"]!.netSl)} | win impas ${lantai[c]!["$40"]!.winImpasPct.toFixed(1)} %`);

for (const b of baris) {
  const r = b.r;
  console.log(`\n$${b.modal} ${b.chain} — ${b.kelompok}`);
  console.log(`  kesempatan ${r.nKesempatan} | terisi ${r.nTerisi} (${r.fillPct.toFixed(1)} %) tanpaQuote ${r.nTanpaQuote} dataHilang ${r.nDataHilang} unresolved ${r.nUnresolved} (eksposur ${r.eksposurUnresolved.toFixed(1)})`);
  console.log(`  net ${f1(r.net)} (stres ${f1(r.netStres)}, tanpaFee ${f1(r.netTanpaFee)}) tanpaTerbaik ${f1(r.netTanpaTerbaik)} | net/pemicu ${f3(r.netPerPemicu)} net/$tersedia ${f3(r.netPer$Tersedia)}`);
  console.log(`  menang ${r.menangPct.toFixed(1)} % median ${f1(r.median)} | paruh ${f1(r.paruh1.tanpaTerbaik)}(${r.paruh1.n})/${f1(r.paruh2.tanpaTerbaik)}(${r.paruh2.n}) | token ${r.tokenUnik} hariTerbesar ${r.hariTerbesarPct.toFixed(0)} %`);
  console.log(`  alasan ${JSON.stringify(r.alasan)} bucketJeda ${JSON.stringify(r.bucketJeda)}`);
}
console.log(`\n── kontrol K1 (wallet acak sepadan, ${SEEDS} seed) ──`);
console.log(JSON.stringify(kontrolRingkas, null, 1));
console.log(`\n── stabilitas ranking (Spearman skor D vs D+1) ──`);
console.log(JSON.stringify(stabilitas, null, 1));

const out = {
  dibuat: new Date().toISOString(), rancangan: "docs/riset/RANCANGAN-FOLLOWER.md", simulator: "src2/alat/lib-sim-u.ts",
  parameterBeku: { EXIT, JEDA_MS, TTL_DTK, MODALS, BOT_TX_PER_JAM, DEDUP_MS, MIN_SINYAL_SKOR, MIN_TOKEN_UNTUNG, MIN_HARI_AKTIF, TOP_N, BURN_IN_HARI, SEEDS },
  fee: FEE_NYATA, lantaiBiaya: lantai,
  periode: { T0, T1, hariSemua, hariUji }, tape: { baris: tape.length, walletBot: bot.size, sinyal: sinyal.length },
  keterbatasan: [
    "tape hanya ±6,5 hari (bukan 15) → hari uji sedikit; Spearman hanya punya sedikit pasang hari",
    "wb_tape tidak punya jumlah token → harga masuk/keluar SELALU dari token_snapshots (terdekat ≥ waktu, TTL 120 dtk)",
    "hanya 321/3538 token wb_tape & 425/1099 token rh_tape punya snapshot → sisanya data_hilang, TETAP di penyebut",
    "first-entry = beli pertama yang TERLIHAT di dataset 6,5 hari, bukan pertama seumur hidup wallet",
    "saringan bot memakai seluruh periode (sifat wallet, bukan outcome) — dicatat sebagai keputusan yang tidak point-in-time",
    "price impact diabaikan; tidak ada quote roundtrip historis di dataset",
  ],
  baris, kontrolK1: kontrolRingkas, stabilitasSpearman: stabilitas,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(out, null, 1));
console.log(`\nditulis: ${OUT}.json`);
