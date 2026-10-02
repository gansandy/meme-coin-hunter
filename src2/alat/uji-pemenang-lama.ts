// Uji DOMPET PEMENANG PEGANG LAMA (belajar/pemenangLama.ts): npx tsx src2/alat/uji-pemenang-lama.ts
// DB in-memory + migrasi asli, trader GMGN tiruan (tanpa jaringan).
import Database from "better-sqlite3";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvGet } from "../db/database.js";
import { getConfig } from "../config.js";
import {
  antreanPutar, barisDariTrader, papanDompetPemenang, pemenangLamaTick, pilihTokenPemenang, teksPemenang, type DepsPemenang,
} from "../belajar/pemenangLama.js";

let gagal = 0;
const cek = (n: string, ok: boolean, info?: unknown) => { if (!ok) gagal++; console.log(`${ok ? "✓" : "✗"} ${n}${ok ? "" : ` — ${JSON.stringify(info)}`}`); };

const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);

const H = 3_600_000, DET = (ms: number) => Math.floor(ms / 1000);
const NOW = 1_790_000_000_000;

// ---------------------------------------------------------------- barisDariTrader
{
  const k = { hargaPuncak: 0.01, supply: 1_000_000_000 };
  const biasa = barisDariTrader({ address: "WalBiasa1", addr_type: 0, exchange: "", profit: 500, realized_profit: 400, unrealized_profit: 100,
    history_bought_cost: 100, buy_amount_cur: 100_000, avg_cost: 0.001, start_holding_at: DET(NOW - 30 * H), end_holding_at: null, balance: 5,
    sell_amount_percentage: 0.6, buy_tx_count_cur: 2, sell_tx_count_cur: 3, tags: ["smart_degen"], maker_token_tags: ["top_holder"], wallet_tag_v2: "TOP3",
    native_transfer: { name: "Coinbase", from_address: "CbAddr", amount: "2.5" }, twitter_username: "budi" }, "solana", "CaTok", NOW, k)!;
  cek("masih pegang: lama = sekarang − mulai (30 j), selesai null", biasa.selesai_pegang === null && Math.abs(biasa.lama_pegang_jam! - 30) < 1e-9, biasa);
  cek("MC masuk = avg_cost × supply; rasio puncak = avg/puncak", biasa.mc_masuk === 1_000_000 && Math.abs(biasa.rasio_puncak! - 0.1) < 1e-12, biasa);
  cek("persen terjual dari pecahan → 60 %; label tanpa top_holder/TOPn", Math.abs(biasa.persen_terjual! - 60) < 1e-9 && biasa.label === "smart_degen", biasa);
  cek("sumber dana ringkas & baris bersih", biasa.sumber_dana === "Coinbase|CbAddr|2.5" && biasa.dibuang === 0 && biasa.twitter === "budi", biasa);
  const keluar = barisDariTrader({ address: "WalKeluar", addr_type: 0, profit: 10, history_bought_cost: 10, buy_amount_cur: 10,
    start_holding_at: DET(NOW - 100 * H), end_holding_at: DET(NOW - 40 * H), balance: 0, sell_amount_percentage: 1 }, "solana", "CaTok", NOW, k)!;
  cek("sudah keluar: lama = selesai − mulai (60 j)", keluar.selesai_pegang === NOW - 40 * H && Math.abs(keluar.lama_pegang_jam! - 60) < 1e-9 && keluar.persen_terjual === 100, keluar);
  const keluarTanpaEnd = barisDariTrader({ address: "WalK2", profit: 1, history_bought_cost: 5, buy_amount_cur: 5, start_holding_at: DET(NOW - 10 * H),
    end_holding_at: 0, balance: 0, last_active_timestamp: DET(NOW - 4 * H) }, "solana", "CaTok", NOW, k)!;
  cek("saldo 0 tanpa end_holding_at → aktif terakhir (6 j)", Math.abs(keluarTanpaEnd.lama_pegang_jam! - 6) < 1e-9, keluarTanpaEnd);
  const avgHitung = barisDariTrader({ address: "WalAvg", history_bought_cost: 50, buy_amount_cur: 1000, avg_cost: null }, "solana", "CaTok", NOW, { hargaPuncak: null, supply: null })!;
  cek("avg_cost kosong → modal/jumlah; tanpa supply → mc_masuk null", avgHitung.avg_cost === 0.05 && avgHitung.mc_masuk === null && avgHitung.rasio_puncak === null, avgHitung);
  const pool = barisDariTrader({ address: "PoolX", addr_type: 2, exchange: "pump_amm", profit: 0 }, "solana", "CaTok", NOW, k)!;
  const ex = barisDariTrader({ address: "PoolY", addr_type: 0, exchange: "raydium", profit: 5 }, "solana", "CaTok", NOW, k)!;
  const tf = barisDariTrader({ address: "WalTf", history_bought_cost: 0, buy_amount_cur: 0, history_transfer_in_amount: 33_000, profit: 999 }, "solana", "CaTok", NOW, k)!;
  const tf2 = barisDariTrader({ address: "WalTf2", history_bought_cost: 10, buy_amount_cur: 100, history_transfer_in_amount: 5_000, profit: 99 }, "solana", "CaTok", NOW, k)!;
  const snp = barisDariTrader({ address: "WalSnp", maker_token_tags: ["sniper"], profit: 50, history_bought_cost: 1, buy_amount_cur: 1 }, "solana", "CaTok", NOW, k)!;
  const sus = barisDariTrader({ address: "WalSus", is_suspicious: true, profit: 50, history_bought_cost: 1, buy_amount_cur: 1 }, "solana", "CaTok", NOW, k)!;
  cek("pool addr_type≠0 & exchange terisi ditandai dibuang", pool.dibuang === 1 && pool.pool === 1 && ex.dibuang === 1 && ex.pool === 1);
  cek("transfer masuk TANPA modal diketahui (tanpa beli / transfer > 2 % unit) ditandai", tf.dari_transfer === 1 && tf.dibuang === 1 && tf2.dari_transfer === 1 && /transfer masuk tanpa modal/.test(tf.alasan_buang ?? ""));
  const tf3 = barisDariTrader({ address: "WalFomo", history_bought_cost: 0, buy_amount_cur: 0, history_transfer_in_amount: 33_000, history_transfer_in_cost: 1_500, profit: 999 }, "robinhood", "0xCa", NOW, k)!;
  cek("transfer BER-MODAL (beli Fomo Robinhood lewat relayer) = perolehan: tidak ditandai/dibuang, modal = transfer_in_cost", tf3.dari_transfer === 0 && tf3.dibuang === 0 && tf3.modal_usd === 1_500, tf3);
  cek("sniper & mencurigakan ditandai", snp.label_bot === 1 && snp.dibuang === 1 && sus.mencurigakan === 1 && sus.dibuang === 1);
  const evm = barisDariTrader({ address: "0xABCDEF0000000000000000000000000000000001" }, "robinhood", "0xAAAA000000000000000000000000000000000002", NOW, k)!;
  cek("EVM: wallet & ca huruf kecil", evm.wallet === "0xabcdef0000000000000000000000000000000001" && evm.ca === "0xaaaa000000000000000000000000000000000002");
}

// ---------------------------------------------------------------- pemilihan token ≥ 5× & antrean
const cfg = getConfig().pemenangLama;
cfg.aktif = true; cfg.kelipatanMin = 5; cfg.hariMundur = 14; cfg.ambilUlangJam = 24; cfg.maksTokenPerPutaran = 20;
{
  const insC = d.prepare("INSERT INTO buku_call (sumber, caller, jenis_caller, aksi, chain, ca, pada, msg_id) VALUES ('s', 'c', 'manusia', ?, ?, ?, ?, ?)");
  const insH = d.prepare("INSERT INTO buku_call_hasil (call_id, dinilai_pada, harga_call, puncak_24j, puncak_72j, puncak_7h, cakupan) VALUES (?, 0, ?, ?, ?, ?, 'lengkap')");
  let msg = 1;
  const call = (aksi: string, chain: string, ca: string, pada: number, harga: number | null, p24: number | null, p72: number | null, p7h: number | null) => {
    const id = insC.run(aksi, chain, ca, pada, msg++).lastInsertRowid as number;
    if (harga !== null) insH.run(id, harga, p24, p72, p7h);
  };
  call("call", "solana", "TokA", NOW - 2 * 86_400_000, 0.001, 2, 3, 8);        // lolos (7h 8×)
  call("call", "solana", "TokA", NOW - 1 * 86_400_000, 0.004, 1, 1, 1.5);      // call ke-2 → abaikan (bukan pertama)
  call("call", "solana", "TokB", NOW - 3 * 86_400_000, 0.01, 2, 3, 4);         // 4× → tidak lolos
  call("call", "solana", "TokB", NOW - 2 * 86_400_000, 0.002, 20, 20, 20);     // call BUKAN pertama 20× → tetap tidak lolos
  call("call", "bsc", "0xbsc", NOW - 1 * 86_400_000, 0.01, 50, 50, 50);        // chain lain
  call("call", "solana", "TokLama", NOW - 20 * 86_400_000, 0.01, 50, 50, 50);  // di luar 14 hari
  call("sell", "solana", "TokJual", NOW - 1 * 86_400_000, 0.01, 50, 50, 50);   // aksi sell → bukan call
  call("buy", "robinhood", "0xAB00000000000000000000000000000000000001", NOW - 1 * 86_400_000, 0.02, 6, null, null); // 6× (EVM → lower)
  const insN = d.prepare("INSERT INTO nadir_status (chain, ca, pertama_alert_pada, harga_a, puncak) VALUES (?, ?, ?, ?, ?)");
  insN.run("solana", "TokN", NOW - 86_400_000, 0.001, 0.0055);   // 5,5× → lolos
  insN.run("solana", "TokN2", NOW - 86_400_000, 0.001, 0.004);   // 4× → tidak
  insN.run("solana", "TokA", NOW - 86_400_000, 0.001, 0.012);    // 12× — sumber kedua untuk TokA, kelipatan maks dipakai
}
const kand = pilihTokenPemenang(NOW, cfg);
const kunci = kand.map((t) => `${t.chain}|${t.ca}`).sort();
cek("pemilihan: hanya token ≥ 5× dari call/alert PERTAMA, solana/robinhood, 14 hari", JSON.stringify(kunci) === JSON.stringify(["robinhood|0xab00000000000000000000000000000000000001", "solana|TokA", "solana|TokN"]), kunci);
const tokA = kand.find((t) => t.ca === "TokA")!;
cek("TokA: gabungan sumber, kelipatan maks 12", tokA.kelipatan === 12 && tokA.sumber === "buku_call+nadir", tokA);

{
  const aTerakhir = new Map([["solana|TokA", { pada: NOW - 2 * H, nTrader: 50 }], ["solana|TokN", { pada: NOW - 7 * H, nTrader: 0 }]]);
  const a = antreanPutar(kand, aTerakhir, null, NOW, { ambilUlangJam: 24, maks: 20 }).map((t) => t.ca);
  cek("jeda 24 j: TokA (2 j lalu) dilewati; pengambilan kosong 7 j lalu dicoba lagi", !a.includes("TokA") && a.includes("TokN"), a);
  const b = antreanPutar(kand, new Map(), "solana|TokA", NOW, { ambilUlangJam: 24, maks: 2 }).map((t) => `${t.chain}|${t.ca}`);
  cek("antrean berputar mulai sesudah kursor (lalu kembali ke awal)", JSON.stringify(b) === JSON.stringify(["solana|TokN", "robinhood|0xab00000000000000000000000000000000000001"]), b);
}

// ---------------------------------------------------------------- job: upsert tanpa duplikat, jeda antar panggilan
const trader = (addr: string, profit: number, mulaiJamLalu: number, selesaiJamLalu: number | null, extra: Record<string, unknown> = {}) => ({
  address: addr, addr_type: 0, exchange: "", profit, history_bought_cost: 100, buy_amount_cur: 1000, avg_cost: 0.1,
  start_holding_at: DET(NOW - mulaiJamLalu * H), end_holding_at: selesaiJamLalu === null ? null : DET(NOW - selesaiJamLalu * H), balance: selesaiJamLalu === null ? 10 : 0, ...extra,
});
const dataTrader: Record<string, Array<Record<string, unknown>>> = {
  TokA: [trader("Lama1", 1000, 100, 10), trader("Lama2", 5000, 200, null), trader("Cepat1", 9000, 3, 2), trader("Rugi1", -50, 50, 40),
    { address: "PoolZ", addr_type: 2, exchange: "pump_amm", profit: 1e6 }, trader("Snp", 1e5, 90, 1, { tags: ["sniper"] }), trader("Tf", 1e5, 90, null, { history_transfer_in_amount: 1e6 })],
  TokN: [trader("Lama1", 2000, 120, 20), trader("Lama2", 100, 150, 30), trader("Cepat1", 7000, 2, 1), trader("Sekali", 1e5, 500, null)],
  "0xab00000000000000000000000000000000000001": [trader("0xAA00000000000000000000000000000000000001", 10, 10, null)],
};
const panggilan: string[] = []; const jeda: number[] = [];
const deps: DepsPemenang = {
  ambilTrader: async (_c, ca) => { panggilan.push(`trader:${ca}`); return dataTrader[ca] ?? []; },
  ambilInfo: async (_c, ca) => { panggilan.push(`info:${ca}`); return { price: 0.5, athPrice: ca === "TokA" ? 1 : null, supply: 1_000_000, simbol: `S_${ca.slice(0, 4)}` }; },
  bolehPanggil: () => true,
  tunggu: async (ms) => { jeda.push(ms); },
};
const r1 = await pemenangLamaTick(undefined, NOW, deps);
const nBaris1 = (d.prepare("SELECT COUNT(*) n FROM dompet_pemenang_token").get() as { n: number }).n;
cek("tick 1: 3 token, 6 panggilan, jeda ≥ 1,2 dtk di antara tiap panggilan", r1.token === 3 && r1.panggilan === 6 && jeda.length === 5 && jeda.every((m) => m >= 1200), { r1, jeda });
cek("tick 1: semua baris tersimpan (termasuk yang dibuang)", nBaris1 === 7 + 4 + 1 && r1.baris === 12, nBaris1);
const rA = d.prepare("SELECT harga_puncak, kelipatan, simbol, n_trader, n_bersih FROM dompet_pemenang_ambil WHERE ca = 'TokA'").get() as { harga_puncak: number; kelipatan: number; simbol: string; n_trader: number; n_bersih: number };
cek("pengambilan terakhir tersimpan: puncak = maks(acuan×kelipatan, ATH), n bersih", Math.abs(rA.harga_puncak - 1) < 1e-12 && rA.n_trader === 7 && rA.n_bersih === 4 && rA.simbol === "S_TokA", rA);
cek("kursor kv tersimpan", !!kvGet("pemenang_lama_kursor"));
const r2 = await pemenangLamaTick(undefined, NOW + H, deps);
cek("tick 2 (1 j kemudian): tidak ada yang diambil ulang (jeda 24 j)", r2.token === 0, r2);
dataTrader.TokA![0] = trader("Lama1", 1500, 124, 10); // posisi berubah
const r3 = await pemenangLamaTick(undefined, NOW + 25 * H, deps);
const nBaris3 = (d.prepare("SELECT COUNT(*) n FROM dompet_pemenang_token").get() as { n: number }).n;
const lama1 = d.prepare("SELECT profit_usd, diambil_pada FROM dompet_pemenang_token WHERE wallet = 'Lama1' AND ca = 'TokA'").get() as { profit_usd: number; diambil_pada: number };
cek("ambil ulang 25 j kemudian: upsert, tidak duplikat, nilai diperbarui", r3.token === 3 && nBaris3 === nBaris1 && lama1.profit_usd === 1500 && lama1.diambil_pada === NOW + 25 * H, { r3, nBaris3, lama1 });

// ---------------------------------------------------------------- papan & kategori
{
  const p = papanDompetPemenang("solana");
  const w = p.dompet.map((x) => x.wallet);
  cek("agregat mengecualikan pool/transfer/sniper", !w.includes("PoolZ") && !w.includes("Snp") && !w.includes("Tf"), w);
  // lama per wallet (jam, pada NOW+25H): Lama1 TokA 1500 (124→10 = 114), TokN (120→20 = 100) → median 107
  //   Lama2 TokA masih pegang (200+25 = 225), TokN 120 → median 172,5 · Cepat1 (1, 1) → 1 · Sekali 525 · Rugi1 10 (rugi)
  // acuan = median lama wallet total profit > 0 {107, 172,5, 1, 525} = (107 + 172,5)/2 = 139,75
  cek("acuan median lama pegang dihitung dari data (139,75 j)", Math.abs((p.acuanMedianJam ?? 0) - 139.75) < 1e-6, p.acuanMedianJam);
  const kat = p.dompet.filter((x) => x.kategori).map((x) => x.wallet);
  cek("kategori pegang lama berulang: hanya Lama2 (Lama1 di bawah acuan, Cepat1 cepat, Sekali 1 token)", JSON.stringify(kat) === JSON.stringify(["Lama2"]), { kat, dompet: p.dompet.map((x) => [x.wallet, x.nUntung, x.medianLamaJam]) });
  cek("urutan bawaan: n untung turun lalu total profit turun", JSON.stringify(w) === JSON.stringify(["Cepat1", "Lama2", "Lama1", "Sekali", "Rugi1"]), w);
  const pp = papanDompetPemenang("solana", { urut: "profit" }).dompet.map((x) => x.wallet);
  cek("urut profit: total profit turun", JSON.stringify(pp) === JSON.stringify(["Sekali", "Cepat1", "Lama2", "Lama1", "Rugi1"]), pp);
  const lama2 = p.dompet.find((x) => x.wallet === "Lama2")!;
  cek("median rasio puncak & contoh token", lama2.contoh.length === 2 && lama2.contoh[0]!.simbol === "S_TokA" && lama2.medianRasioPuncak !== null, lama2);
  const t = teksPemenang("solana");
  cek("teks /pemenang memuat dompet kategori + tautan gmgn", /Lama…ama2|Lama2/.test(t) && t.includes("https://gmgn.ai/sol/address/Lama2") && !t.includes("Cepat1"), t);
  cek("teks robinhood tanpa kategori → pesan belum ada", /Belum ada dompet/.test(teksPemenang("robinhood")));
}

cfg.aktif = false;
cek("saklar mati → tick tidak jalan", (await pemenangLamaTick(undefined, NOW + 100 * H, deps)).token === 0);

if (gagal) { console.log(`\n${gagal} GAGAL`); process.exit(1); }
console.log("\nsemua lulus");
