// Uji pengumpul mikrostruktur TANPA menulis DB (kecuali --tulis). Aman dijalankan kapan pun; hanya RPC PUBLIK.
//   Satu token:  npx tsx src2/alat/uji-mikro.ts <chain> <alamat token> [--menit N] [--tulis]
//     (--tulis DITOLAK bila penunjuk chain kv mikro_blok_chain_<chain> sudah ada — 10 Sep 2026 A7; uji murni: uji-mikro-jendela.ts)
//   Multi-alamat (10 Sep 2026): npx tsx src2/alat/uji-mikro.ts <chain> --banyak <alamat,alamat,...> [--blok 300] [--json tokens.json]
//     Membandingkan eth_getLogs MULTI-ALAMAT (1 panggilan) vs PER-ALAMAT (N panggilan) pada rentang blok yang SAMA:
//     beli/jual USD, jumlah tx, transfer, pembeli unik harus IDENTIK. --json: baris tokens (id, chain, address, symbol,
//     pair_address, price_usd) dari dump DB server bila token tidak ada di DB lokal; tanpa keduanya → stub (harga 1 = satuan token).
//     RPC: 1 blockNumber + 1 getLogs multi + N getLogs tunggal + ≤N decimals (cache kv) — ≤ 300 blok agar hemat.
import fs from "node:fs";
import { getConfig, loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import type { TokenRow } from "../db/repos.js";
import { ambilLogMulti, blokKini, desimalToken, hitungBaru, kumpulkanMikroToken, ringkasJendela, type RingkasMikro } from "../belajar/mikroPosisi.js";
loadConfig();
// Uji hanya lewat RPC PUBLIK: kosongkan RPC berkunci (Alchemy) dari config agar tidak pernah jadi cadangan di sini.
(getConfig().fomoWallet as { rpc: Record<string, string[]> }).rpc = {};

const arg = (nama: string): string | null => { const i = process.argv.indexOf(nama); return i > 0 ? process.argv[i + 1] ?? null : null; };
const usd = (x: number) => "$" + x.toFixed(0);

function tokenDari(chain: string, alamat: string, json: TokenRow[] | null): TokenRow {
  const db = getDb().prepare("SELECT * FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, alamat) as TokenRow | undefined;
  if (db) return db;
  const j = json?.find((t) => t.chain === chain && t.address.toLowerCase() === alamat.toLowerCase());
  if (j) return { ...j, id: j.id ?? -1 } as TokenRow;
  return { id: -Math.abs(parseInt(alamat.slice(2, 10), 16) % 1_000_000), chain, address: alamat, pair_address: null, symbol: alamat.slice(0, 8), name: null, first_seen_at: 0, last_updated_at: 0, pair_created_at: null, price_usd: 1, mcap_usd: null, liquidity_usd: null, vol24h_usd: null, vol1h_usd: null, buys1h: null, sells1h: null, buys24h: null, sells24h: null, holder_count: null, source: null, status: "NEW", reject_reason: null, security_json: null, holders_json: null, narrative_tags: null, last_score: null, last_scored_at: null, gmgn_json: null };
}

async function ujiBanyak(chain: string, alamat: string[]): Promise<void> {
  const blok = Math.min(300, Math.max(10, Number(arg("--blok") ?? 300)));
  const jsonPath = arg("--json");
  const json = jsonPath ? (JSON.parse(fs.readFileSync(jsonPath, "utf8")) as { tokens?: TokenRow[] }).tokens ?? (JSON.parse(fs.readFileSync(jsonPath, "utf8")) as TokenRow[]) : null;
  const tokens = alamat.map((a) => tokenDari(chain, a, json));
  const hitung = hitungBaru();
  const t0 = Date.now();
  const kini = await blokKini(chain, hitung);
  const dari = kini - blok + 1;
  console.log(`${chain}: ${tokens.length} token, blok ${dari}–${kini} (${blok} blok)`);
  const multi = await ambilLogMulti(chain, alamat, dari, kini, hitung, { chunk: alamat.length, tulisKv: false });
  const rpcMulti = hitung.rpc;
  const tunggal = new Map<string, Awaited<ReturnType<typeof ambilLogMulti>>>();
  for (const a of alamat) tunggal.set(a.toLowerCase(), await ambilLogMulti(chain, [a], dari, kini, hitung, { chunk: 1, tulisKv: false }));
  const rpcTunggal = hitung.rpc - rpcMulti;
  const kunci = (r: RingkasMikro) => [r.beliUsd.toFixed(6), r.jualUsd.toFixed(6), r.nBeli, r.nJual, r.nTransfer, r.pembeliUnik, r.penjualUnik, r.beliMaksUsd.toFixed(6), r.jualMaksUsd.toFixed(6)].join("|");
  let identik = 0;
  for (const t of tokens) {
    const al = t.address.toLowerCase();
    const dec = await desimalToken(t, hitung);
    const harga = t.price_usd ?? 1;
    const p = { dari, sampai: kini, ts: Date.now(), harga, sumberHarga: json ? "JSON" : "DB", dec, tulis: false };
    const a = ringkasJendela(t, multi.peta.get(al) ?? [], p);
    const b = ringkasJendela(t, tunggal.get(al)?.peta.get(al) ?? [], p);
    const sama = kunci(a) === kunci(b) && !multi.gagal.has(al) && !(tunggal.get(al)?.gagal.has(al) ?? true);
    if (sama) identik++;
    console.log(`$${t.symbol ?? al.slice(0, 10)} ${sama ? "IDENTIK" : "BEDA"} | multi: transfer ${a.nTransfer}, beli ${a.nBeli} tx ${usd(a.beliUsd)}, jual ${a.nJual} tx ${usd(a.jualUsd)}, pembeli ${a.pembeliUnik} | tunggal: transfer ${b.nTransfer}, beli ${b.nBeli} tx ${usd(b.beliUsd)}, jual ${b.nJual} tx ${usd(b.jualUsd)}, pembeli ${b.pembeliUnik} | vault ${a.vault ?? "?"} harga ${harga.toPrecision(4)} dec ${dec}`);
  }
  console.log(`${identik}/${tokens.length} identik | RPC: multi ${rpcMulti - 1} getLogs (+1 blockNumber), tunggal ${rpcTunggal} getLogs, decimals ${hitung.lain}; total ${hitung.rpc} panggilan, ${Date.now() - t0} ms`);
  console.log("Tidak ditulis (uji saja).");
}

(async () => {
  const chain = process.argv[2]!;
  const banyak = arg("--banyak");
  if (banyak) { await ujiBanyak(chain, banyak.split(",").map((s) => s.trim()).filter(Boolean)); process.exit(0); }
  const alamat = process.argv[3]!;
  const tulis = process.argv.includes("--tulis");
  const menit = arg("--menit") ? Math.max(1, Number(arg("--menit"))) : 1;
  const token = getDb().prepare("SELECT * FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, alamat) as TokenRow | undefined;
  if (!token) { console.log("token tidak ada di tabel tokens"); process.exit(1); }
  const t0 = Date.now();
  const hitung = hitungBaru();
  const h = await kumpulkanMikroToken(token, tulis, menit, hitung);
  if (!h) { console.log("tidak ada jendela blok (penunjuk sudah di blok terkini)"); process.exit(0); }
  console.log(`$${token.symbol ?? "?"} (${chain}) blok ${h.blokDari}–${h.blokSampai} (${h.blokSampai - h.blokDari + 1} blok, ${menit} mnt) dalam ${Date.now() - t0} ms, ${hitung.rpc} RPC`);
  console.log(`harga ${h.harga?.toPrecision(4) ?? "?"} (${h.sumberHarga}) | vault ${h.vault ?? "TIDAK DIKENALI"} | transfer ${h.nTransfer}`);
  console.log(`BELI ${h.nBeli} tx ${usd(h.beliUsd)} (maks ${usd(h.beliMaksUsd)}) | JUAL ${h.nJual} tx ${usd(h.jualUsd)} (maks ${usd(h.jualMaksUsd)}) | net ${usd(h.beliUsd - h.jualUsd)}`);
  console.log(`pembeli unik ${h.pembeliUnik} (baru ${h.pembeliBaru}, ulang ${h.pembeliUlang}) | penjual unik ${h.penjualUnik}`);
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w, u]) => `${w.slice(0, 10)}… ${usd(u)}`).join(", ");
  console.log("pembeli terbesar:", top(h.pembeli) || "-");
  console.log("penjual terbesar:", top(h.penjual) || "-");
  console.log(tulis ? "DITULIS ke mikro_token / mikro_wallet." : "Tidak ditulis (uji saja).");
  process.exit(0);
})().catch((err) => { console.error("GAGAL:", String(err)); process.exit(1); });
