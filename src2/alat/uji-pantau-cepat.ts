// UJI KERING PANTAU CEPAT (12 Sep 2026, user: "dry run ya. cek apa sudah benar semuanya pada waktu pengambilan posisi").
//   npx tsx src2/alat/uji-pantau-cepat.ts
// Memakai DB lokal (data/hunter.db) dengan token & posisi sintetis bertanda UJIPC — TANPA RPC (pembaca pool disuntik),
// tanpa Telegram (tidak ada handler notify karena bot tidak dijalankan), tanpa live (tidak ada baris live_positions).
// Bagian A: pemilihan posisi & penjaga glitch dengan pemroses tiruan. Bagian B: mesin exit ASLI (processPosition) —
// harga pool +100 % di atas entry harus memicu TP1 (+80 %, jual 50 %) pada tick kedua (konfirmasi dua tick), dan
// harga pool −60 % harus memicu SL pada tick kedua. Semua baris sintetis dihapus di akhir. Keluar kode 1 bila gagal.
import { getDb, kvDel, kvGet } from "../db/database.js";
import { getConfig } from "../config.js";
import { insertPosition, getPosition } from "../db/repos.js";
import { pantauCepatTick } from "../dagang/posisi.js";

let gagal = 0, lulus = 0;
function uji(nama: string, ok: boolean, ket = ""): void {
  if (ok) { lulus++; console.log(`  ok   ${nama}${ket ? " — " + ket : ""}`); } else { gagal++; console.log(`  GAGAL ${nama}${ket ? " — " + ket : ""}`); }
}
const db = getDb();
const now = Date.now();
const ADDR_RH = "0x00000000000000000000000000000000ujipc001";
const ADDR_SOL = "UJIPCsolana111111111111111111111111111111111";
const PAIR = "0x00000000000000000000000000000000ujipcpair";

function buatToken(chain: string, address: string, pair: string | null, harga: number): number {
  db.prepare("DELETE FROM tokens WHERE symbol = 'UJIPC' AND chain = ?").run(chain);
  const r = db.prepare(`INSERT INTO tokens (chain, address, pair_address, symbol, name, first_seen_at, last_updated_at, pair_created_at, price_usd, mcap_usd, liquidity_usd, vol24h_usd, vol1h_usd, buys1h, sells1h, holder_count, source, status)
    VALUES (?, ?, ?, 'UJIPC', 'Uji Pantau Cepat', ?, ?, ?, ?, 200000, 50000, 100000, 20000, 50, 30, 300, 'uji', 'WATCH')`).run(chain, address, pair, now, now, now - 3 * 3600e3, harga);
  return Number(r.lastInsertRowid);
}
function buatPosisi(tokenId: number, entry: number | null, capital = 10): number {
  const pos = insertPosition({ tokenId, proposalId: null, capitalUsd: capital, slPct: 50, tpJson: JSON.stringify([{ naikPct: 80, jualPorsi: 0.5 }]), trailingPct: 51, progressionStep: 0 });
  if (entry !== null) {
    db.prepare("UPDATE positions SET avg_entry_price = ?, tokens_qty = ?, invested_usd = ?, sl_price = ?, highest_price = ? WHERE id = ?").run(entry, capital / entry, capital, entry * 0.5, entry, pos.id);
  }
  return pos.id;
}
function harga(tokenId: number): number { return (db.prepare("SELECT price_usd p FROM tokens WHERE id = ?").get(tokenId) as { p: number }).p; }
function bersihkan(ids: number[], tokenIds: number[]): void {
  for (const id of ids) {
    for (const t of ["trades", "paper_trades", "position_trades"]) { try { db.prepare(`DELETE FROM ${t} WHERE position_id = ?`).run(id); } catch { /* tabel tidak ada */ } }
    db.prepare("DELETE FROM positions WHERE id = ?").run(id);
    for (const k of ["pantau_cepat_", "tick_sebelum_", "uji_posisi_", "varian_posisi_", "konteks_posisi_"]) kvDel(`${k}${id}`);
  }
  for (const t of tokenIds) { db.prepare("DELETE FROM tokens WHERE id = ?").run(t); for (const k of ["harga_ragu_", "lastlook_notif_", "runner_"]) kvDel(`${k}${t}`); }
  db.prepare("DELETE FROM tokens WHERE symbol = 'UJIPC'").run();
}

const cfg = getConfig().strategi.pantauCepat;
console.log(`config pantauCepat: aktif=${cfg.aktif} interval=${cfg.intervalDetik}s hanyaDekat=${cfg.hanyaDekat} dekatPct=${cfg.dekatPct} maksPosisiPerTick=${cfg.maksPosisiPerTick}`);
uji("config: interval 10 dtk, semua posisi (hanyaDekat=false)", cfg.intervalDetik === 10 && cfg.hanyaDekat === false);

const tokRh = buatToken("robinhood", ADDR_RH, PAIR, 1.0);
const tokSol = buatToken("solana", ADDR_SOL, "UJIPCpair", 1.0);
const posA = buatPosisi(tokRh, 0.5);        // +100 % dari entry → di atas TP1 (+80 %)
const posB = buatPosisi(tokRh, null);       // belum terisi
const posC = buatPosisi(tokSol, 0.5);       // Solana — bukan jalur pool EVM
const posD = buatPosisi(tokRh, 0.9);        // token sama dengan A → satu eth_call
const semua = [posA, posB, posC, posD];
const tokens = [tokRh, tokSol];
const idUjiLain = (db.prepare("SELECT count(*) n FROM positions WHERE status = 'OPEN' AND id NOT IN (?, ?, ?, ?)").get(...semua) as { n: number }).n;
console.log(`posisi sintetis A=${posA} B=${posB} C=${posC} D=${posD}; posisi OPEN lain di DB lokal: ${idUjiLain}`);

(async () => {
  try {
    console.log("A) pemilihan posisi & penjaga glitch (pemroses tiruan)");
    const diproses: number[] = [];
    let h = await pantauCepatTick({ bacaPool: async () => 1.02, proses: async (id) => { diproses.push(id); } });
    const milik = (ids: number[]) => ids.filter((i) => semua.includes(i));
    uji("A & D dibaca dari pool, B (belum terisi) & C (Solana) dilewati", milik(h.dibaca).sort().join() === [posA, posD].sort().join(), `dibaca ${milik(h.dibaca)}; dilewati ${JSON.stringify(h.dilewati.filter((d) => semua.includes(d.id)))}`);
    uji("satu token = satu eth_call walau dua posisi", h.rpc - idUjiLain <= 1, `rpc total ${h.rpc} (posisi lain ${idUjiLain})`);
    uji("harga token ditimpa harga pool", Math.abs(harga(tokRh) - 1.02) < 1e-9, `price_usd=${harga(tokRh)}`);
    uji("kv pantau_cepat_<id> ditulis", kvGet(`pantau_cepat_${posA}`) !== null);
    uji("processPosition dipanggil untuk A dan D", milik(diproses).sort().join() === [posA, posD].sort().join());

    h = await pantauCepatTick({ bacaPool: async () => 10, proses: async () => {} });
    uji("pool 10× harga DB = glitch → diabaikan", h.dilewati.some((d) => d.id === posA && d.sebab === "pool gagal/glitch") && Math.abs(harga(tokRh) - 1.02) < 1e-9);
    h = await pantauCepatTick({ bacaPool: async () => { throw new Error("rpc mati"); }, proses: async () => {} });
    uji("RPC gagal → posisi dilewati, tidak melempar", h.dilewati.some((d) => d.id === posA));

    cfg.hanyaDekat = true;
    h = await pantauCepatTick({ bacaPool: async () => 1.02, proses: async () => {} });
    uji("hanyaDekat: A (+104 %, di atas TP1) tetap dibaca; D (+13 %, jauh) dilewati", h.dibaca.includes(posA) && h.dilewati.some((d) => d.id === posD && d.sebab === "jauh dari TP/SL"));
    cfg.hanyaDekat = false;

    console.log("B) mesin exit asli: TP1 lewat dua tick pool");
    const qtyAwal = getPosition(posA)!.tokens_qty;
    await pantauCepatTick({ bacaPool: async () => 1.02 });
    const setelah1 = getPosition(posA)!;
    uji("tick 1: belum jual (konfirmasi dua tick)", setelah1.status === "OPEN" && Math.abs(setelah1.tokens_qty - qtyAwal) < 1e-9, `qty ${setelah1.tokens_qty}`);
    await pantauCepatTick({ bacaPool: async () => 1.02 });
    const setelah2 = getPosition(posA)!;
    let tps: Array<{ done?: boolean }> = []; try { tps = JSON.parse(setelah2.tp_json ?? "[]"); } catch { tps = []; }
    uji("tick 2: TP1 jual 50 %", Math.abs(setelah2.tokens_qty - qtyAwal / 2) < 1e-6 && tps[0]?.done === true, `qty ${qtyAwal} → ${setelah2.tokens_qty}, tp_json ${setelah2.tp_json}, realized ${setelah2.realized_pnl_usd?.toFixed(2)}`);
    uji("setelah TP1 SL naik ke ≥ impas (lantai 0 %)", (setelah2.sl_price ?? 0) >= 0.5 * 0.999, `sl_price ${setelah2.sl_price}`);

    console.log("C) mesin exit asli: SL lewat dua tick pool");
    db.prepare("UPDATE tokens SET price_usd = 0.9 WHERE id = ?").run(tokRh);
    const qtyD = getPosition(posD)!.tokens_qty;
    await pantauCepatTick({ bacaPool: async () => 0.4 });      // −56 % dari entry D 0.9 → di bawah SL 0.45
    await pantauCepatTick({ bacaPool: async () => 0.4 });
    const dSetelah = getPosition(posD)!;
    uji("D: SL −50 % menutup posisi pada tick kedua", dSetelah.status !== "OPEN" || dSetelah.tokens_qty < qtyD * 0.01, `status ${dSetelah.status} alasan ${dSetelah.close_reason} qty ${qtyD} → ${dSetelah.tokens_qty}`);
  } catch (err) {
    gagal++; console.log("  GAGAL: pengecualian", String(err));
  } finally {
    bersihkan(semua, tokens);
    const sisa = (db.prepare("SELECT count(*) n FROM tokens WHERE symbol = 'UJIPC'").get() as { n: number }).n + (db.prepare("SELECT count(*) n FROM positions WHERE id IN (?, ?, ?, ?)").get(...semua) as { n: number }).n;
    uji("bersih-bersih: baris sintetis terhapus", sisa === 0);
    console.log(`${lulus} lulus, ${gagal} gagal`);
    process.exit(gagal ? 1 : 0);
  }
})();
