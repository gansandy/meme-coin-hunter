// Daftar wallet KANDIDAT (mode pantau-saja) beserta bukti & strike, per chain. Hanya membaca.
//   npx tsx src2/alat/kandidat-wallet.ts                 → DB lokal (data/hunter.db)
//   npx tsx src2/alat/kandidat-wallet.ts --dump f.json   → dari dump JSON DB server (skrip baca readonly:
//                                                          {rows, tokens{"chain:alamat":simbol}, kv[{key,value}], handleBlokir, walletBlokir})
//   --semua  → tampilkan juga wallet lemah/diblokir (bukan hanya kandidat & dipercaya on-chain)
import { loadConfig } from "../config.js";
import fs from "node:fs";
import {
  konteksBuktiDb, nilaiBukti, nilaiWallet, parseBukti, pilihKandidat, saringWalletDb,
  type FomoWalletRow, type KonteksBukti, type SaringWallet,
} from "../db/fomoWallet.js";

const cfg = loadConfig();
const iDump = process.argv.indexOf("--dump");
const semua = process.argv.includes("--semua");

interface Dump { rows: FomoWalletRow[]; tokens: Record<string, string | null>; kv: Array<{ key: string; value: string }>; handleBlokir: string[]; walletBlokir: string[] }

let rows: FomoWalletRow[];
let ctx: KonteksBukti;
let saring: SaringWallet;
let dicoret: Array<{ key: string; value: string }> = [];
if (iDump > 0) {
  const d = JSON.parse(fs.readFileSync(process.argv[iDump + 1]!, "utf8")) as Dump;
  const kv = new Map(d.kv.map((k) => [k.key, k.value]));
  rows = d.rows;
  ctx = {
    simbolToken: (chain, token) => d.tokens[`${chain}:${token.toLowerCase()}`],
    tokenKuota: (token) => kv.has(`ca_kuota_${token.toLowerCase()}`),
  };
  saring = {
    handleBlokir: new Set(d.handleBlokir.map((h) => h.toLowerCase())),
    walletBlokir: new Set(d.walletBlokir.map((w) => w.toLowerCase())),
    strikePengikut: (chain, w) => Number(kv.get(`fw_pengikut_${chain}_${w.toLowerCase()}`) ?? 0),
    strikeKandidat: (chain, w) => Number(kv.get(`fw_kandidat_strike_${chain}_${w.toLowerCase()}`) ?? 0),
    maksStrike: cfg.fomoWallet.kandidat.maksStrike,
  };
  dicoret = d.kv.filter((k) => k.key.startsWith("fw_kandidat_dicoret_"));
} else {
  const { getDb } = await import("../db/database.js");
  rows = getDb().prepare("SELECT * FROM fomo_wallet ORDER BY chain, handle").all() as FomoWalletRow[];
  ctx = konteksBuktiDb();
  saring = saringWalletDb();
  dicoret = getDb().prepare("SELECT key, value FROM kv WHERE key LIKE 'fw_kandidat_dicoret_%'").all() as Array<{ key: string; value: string }>;
}

const wib = (ms: number) => new Date(ms + 7 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const perChain = new Map<string, FomoWalletRow[]>();
for (const r of rows) perChain.set(r.chain, [...(perChain.get(r.chain) ?? []), r]);
const ringkas: string[] = [];
for (const [chain, list] of [...perChain.entries()].sort()) {
  const nilai = list.map((r) => ({ r, n: nilaiWallet(r, ctx, saring) }));
  const kandidat = nilai.filter((x) => x.n.tingkat === "kandidat");
  const dipercayaOnchain = nilai.filter((x) => x.n.tingkat === "dipercaya" && !x.n.fomoscan);
  const fomoscan = nilai.filter((x) => x.n.fomoscan).length;
  const diblokir = nilai.filter((x) => x.n.tingkat === "diblokir");
  // 3 Okt 2026: tingkat "cocok" (≥ 3 bukti cocok-ukuran, belum pasti) — tidak dipantau, tidak dinilai; dicetak supaya terlihat
  const cocok = nilai.filter((x) => x.n.tingkat === "cocok");
  // ▶ = benar-benar masuk peta pantau (pilihan yang sama dengan walletFomoKandidat: umur, prioritas, batas per chain);
  // chain di luar fomoWallet.chains tidak dipantau sama sekali
  const dipantau = new Set((cfg.fomoWallet.chains as string[]).includes(chain) && cfg.fomoWallet.kandidat.aktif ? pilihKandidat(list, ctx, saring, cfg.fomoWallet.kandidat).map((r) => r.id) : []);
  const aktif = kandidat.filter((x) => dipantau.has(x.r.id)).length;
  ringkas.push(`${chain}: ${kandidat.length} kandidat (${aktif} dipantau), ${cocok.length} cocok ukuran (belum pasti), ${dipercayaOnchain.length} dipercaya on-chain, ${fomoscan} resmi fomoscan, ${diblokir.length} diblokir, ${list.length} baris`);
  console.log(`\n=== ${chain.toUpperCase()} — ${ringkas[ringkas.length - 1]} ===`);
  const cetak = (x: { r: FomoWalletRow; n: ReturnType<typeof nilaiWallet> }) => {
    const tanda = dipantau.has(x.r.id) ? "▶" : "·";
    console.log(`${tanda} ${x.n.tingkat.toUpperCase().padEnd(9)} ${x.r.handle.padEnd(16)} ${x.r.wallet}  ${x.n.alasan}  (terlihat ${wib(x.r.last_seen)} WIB)`);
    for (const b of parseBukti(x.r.bukti)) {
      const v = nilaiBukti(b, x.r.chain, ctx);
      const rasio = b.ukuranAlert > 0 ? (b.ukuranTx / b.ukuranAlert).toFixed(2) : "?";
      console.log(`     ${v.kuat ? "KUAT " : "lemah"} ${String(b.simbol ?? "?").padEnd(12)} ${b.token.slice(0, 12)}… alert $${Math.round(b.ukuranAlert)} tx $${Math.round(b.ukuranTx)} rasio ${rasio} dt ${((b.alertPada - b.txPada) / 1000).toFixed(0)} dtk ${b.verifikasi ?? "-"}${v.kuat ? "" : ` — ${v.alasan}`}`);
    }
  };
  for (const x of [...dipercayaOnchain, ...cocok, ...kandidat]) cetak(x);
  if (semua) for (const x of nilai.filter((y) => y.n.tingkat === "lemah" || y.n.tingkat === "diblokir")) cetak(x);
}
if (dicoret.length) {
  console.log("\n=== DICORET (strike penuh) ===");
  for (const k of dicoret) {
    let j: { pada: number; handles: string[]; strike: number } | null = null;
    try { j = JSON.parse(k.value) as { pada: number; handles: string[]; strike: number }; } catch { j = null; }
    console.log(`  ${k.key.slice("fw_kandidat_dicoret_".length)}  ${j ? `${j.handles.join("/")} ${j.strike} strike ${wib(j.pada)} WIB` : k.value}`);
  }
}
console.log("\nRINGKASAN: " + ringkas.join(" | "));
console.log(`Aturan: kandidat = tepat 1 bukti kuat (onchain, rasio 0,7–1,3, tx 0–3 mnt sebelum alert, simbol == tabel tokens, bukan CA kuota); batas ${cfg.fomoWallet.kandidat.maksPerChain}/chain, umur ≤ ${cfg.fomoWallet.kandidat.umurMaksHari} hari; ${cfg.fomoWallet.kandidat.maksStrike} strike → dicoret.`);
