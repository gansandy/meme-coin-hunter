// UJI BUKU CALL WALLET (23 Sep 2026) — fungsi murni: cek holder new pair, wallet pra-call / pra-pump, dan kolom
// 5/15 mnt + awal pump di hitungHasilDariLilin. Tanpa jaringan.
//   npx tsx src2/alat/uji-buku-call-wallet.ts
import { nilaiHolderNewPair, cariPraCall, cariPraPump } from "../belajar/bukuCallWallet.js";
import { hitungHasilDariLilin } from "../belajar/bukuCall.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}
const opt = { maksSupplyPct: 2, minSaldoSeragam: 3, minFunderSama: 3 };
const SOL = 1e9;

console.log("== nilaiHolderNewPair ==");
{
  const pool = { address: "POOL", addr_type: 2, exchange: "pump_amm", amount_percentage: 0.3, native_balance: "0" };
  const bersih = [pool,
    { address: "A", addr_type: 0, amount_percentage: 0.015, native_balance: String(3.2 * SOL), native_transfer: { name: "Coinbase 2", from_address: "cb" } },
    { address: "B", addr_type: 0, amount_percentage: 0.01, native_balance: String(0.7 * SOL), native_transfer: { name: "Binance", from_address: "bn" } },
    { address: "C", addr_type: 0, amount_percentage: 0.008, native_balance: String(12 * SOL), native_transfer: { name: null, from_address: "x1" } },
  ];
  const r = nilaiHolderNewPair(bersih, "solana", opt);
  uji("pool dibuang", r.holderDicek === 3, r);
  uji("Coinbase & CEX lain dihitung terpisah", r.nCoinbase === 1 && r.nCexLain === 1, r);
  uji("maks supply 1,5 % → bersih", r.label === "bersih" && Math.abs((r.maksSupplyPct ?? 0) - 1.5) < 1e-9, r);

  const curiga = [pool,
    { address: "D", addr_type: 0, amount_percentage: 0.05, native_balance: String(1 * SOL), native_transfer: { from_address: "dev" } },
    { address: "E", addr_type: 0, amount_percentage: 0.01, native_balance: String(0.501 * SOL), native_transfer: { from_address: "dev" } },
    { address: "F", addr_type: 0, amount_percentage: 0.01, native_balance: String(0.5 * SOL), native_transfer: { from_address: "dev" } },
    { address: "G", addr_type: 0, amount_percentage: 0.01, native_balance: String(0.5005 * SOL), native_transfer: { from_address: "lain" } },
  ];
  const c = nilaiHolderNewPair(curiga, "solana", opt);
  uji("wallet > 2 % terdeteksi", c.nLebih2pct === 1, c);
  uji("3 saldo identik (±0,5 %)", c.nSaldoSeragamMaks === 3, c);
  uji("3 holder funder sama", c.nFunderSamaMaks === 3, c);
  uji("label curiga dengan 3 alasan", c.label === "curiga" && c.alasan.length === 3, c);
  uji("tanpa holder → label null", nilaiHolderNewPair([pool], "solana", opt).label === null);
}

console.log("== cariPraCall / cariPraPump ==");
{
  const call = 1_800_000_000_000, M = 60_000, s = (ms: number) => ms / 1000;
  const tr = [
    { address: "samping", start_holding_at: s(call - 5 * M), end_holding_at: s(call + 12 * M), history_bought_cost: 100, realized_profit: 40, amount_cur: 0 },
    { address: "jualParsial", start_holding_at: s(call - 3 * M), end_holding_at: null, last_active_timestamp: s(call + 20 * M), sell_tx_count_cur: 2, amount_cur: 5 },
    { address: "holder", start_holding_at: s(call - 4 * M), end_holding_at: null, sell_tx_count_cur: 0, amount_cur: 10 },
    { address: "terlaluAwal", start_holding_at: s(call - 30 * M), end_holding_at: s(call + 5 * M), amount_cur: 0 },
    { address: "jualTelat", start_holding_at: s(call - 5 * M), end_holding_at: s(call + 90 * M), amount_cur: 0 },
    { address: "pool", addr_type: 2, start_holding_at: s(call - 5 * M), end_holding_at: s(call + 5 * M) },
  ];
  const pc = cariPraCall(tr, "solana", call, { praCallMenit: [10, 1], jualSesudahMenit: 30 }, call + 60 * M).map((w) => w.wallet).sort();
  uji("pra-call: hanya beli 1–10 mnt sebelum & jual ≤30 mnt sesudah", JSON.stringify(pc) === JSON.stringify(["jualParsial", "samping"]), pc);
  const w = cariPraCall(tr, "solana", call, { praCallMenit: [10, 1], jualSesudahMenit: 30 }, call + 60 * M).find((x) => x.wallet === "samping")!;
  uji("ROI realisasi = profit/modal", Math.abs((w.roiRealisasi ?? 0) - 0.4) < 1e-9 && Math.abs((w.pegangMenit ?? 0) - 17) < 1e-9, w);

  const pump = call + 40 * M;
  const tp = [
    { address: "ssw", start_holding_at: s(pump - 8 * M), amount_cur: 3, history_bought_cost: 50, realized_profit: 150 },
    { address: "mepet", start_holding_at: s(pump - 1 * M), amount_cur: 3 },
    { address: "lama", start_holding_at: s(pump - 60 * M), amount_cur: 3 },
  ];
  const pp = cariPraPump(tp, "solana", pump, { praPumpMenit: [15, 2] }, pump + 60 * M).map((x) => x.wallet);
  uji("pra-pump: hanya 2–15 mnt sebelum pump", JSON.stringify(pp) === JSON.stringify(["ssw"]), pp);
}

console.log("== hitungHasilDariLilin: 5/15 mnt & awal pump ==");
{
  const call = 1_800_000_000_000, t0 = Math.floor(call / 1000);
  // lilin 1 mnt: 1,0 → turun ke 0,8 di mnt 3 → naik ke 2,4 di mnt 20
  const lilin = Array.from({ length: 60 }, (_, i) => {
    const harga = i < 3 ? 1 - i * 0.07 : i === 3 ? 0.8 : i < 20 ? 0.8 + (i - 3) * 0.05 : 2.4;
    return { ts: t0 + i * 60, open: harga, high: harga * 1.01, low: harga * 0.99, close: harga };
  });
  const h = hitungHasilDariLilin(lilin, call, call + 2 * 3_600_000, { nilaiSetelahJam: 1, perbaruiSetelahJam: 168 });
  uji("puncak 5 mnt ≈ 1,01x", Math.abs((h.puncak5m ?? 0) - 1.01) < 1e-6, h.puncak5m);
  uji("puncak 15 mnt < 2x", (h.puncak15m ?? 9) < 2 && (h.puncak15m ?? 0) > 1, h.puncak15m);
  uji("awal pump = lilin terendah (mnt 3) sebelum sentuh 2x", h.tsMulaiPump === (t0 + 3 * 60) * 1000, h.tsMulaiPump);
  const datar = lilin.map((c) => ({ ...c, high: 1.1, low: 0.9, open: 1, close: 1 }));
  uji("tidak pernah 2x → awal pump null", hitungHasilDariLilin(datar, call, call + 2 * 3_600_000, { nilaiSetelahJam: 1, perbaruiSetelahJam: 168 }).tsMulaiPump === null);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
