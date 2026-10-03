// UJI NILAI DOMPET PER CHAIN — metode NILAI-POSISI-1, JENDELA 40 HARI (3 Okt 2026): npx tsx src2/alat/uji-nilai-dompet-chain.ts
// Tanpa jaringan: semua panggilan GMGN lewat fetcher tiruan yang disuntik. DB = SQLite in-memory dengan semua migrasi.
// UJI WAJIB REKONSILIASI: fixture nyata RugDalio (src2/alat/fixture/rugdalio-holdings-20261003.json, GMGN wallet_holdings mentah 3 Okt 05:37
// WIB, diringkas) vs screenshot aplikasi Fomo boss 05:16 WIB.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { isHostBanned, _lepasBanHostUntukUji, banHostSampai, daftarBanHost, BAN_HOST_MAKS_MS } from "../util/http.js";
import { mulaiOrderLive, selesaiOrderLive } from "../util/jalurLive.js";
import { getConfig } from "../config.js";
import {
  ringkasWallet, ambilHoldings, nilaiDompetChainTick, vonisDompetChain, simpanKontrak, kandidatDompetChain, antreDompetChain, _setelUlangAntreanUntukUji,
  HOST_GMGN, JALUR_HOLDINGS, penilaianDompet, susunPenilaian, siapkanFomoWallet, catatGagal, JEDA_MS, anggaranPanggilan, _resetCachePraPumpUntukUji,
  BATAS_TICK_MS, bagusDompetChain, METODE_VERSI, nilaiToken, terealisasiRumus, tokenSampah, tokenLikuid, honeypotDipercaya, gabungDaftar, gabungLedger, tokenQuote, buktiPasar,
  MIN_TOKEN_DINILAI_USULAN, MIN_HARI_TEREALISASI_USULAN, MAKS_HALAMAN_JENDELA, LIKUIDITAS_MIN_USD, queryHoldings, JENDELA_HARI, batasJendelaTs, KELOMPOK_ANTRE,
  type TokenHoldings, type FetcherGmgn, type OpsiAmbil, type KontrakBukti, type OpsiTick, type DaftarHoldings,
} from "../belajar/nilaiDompetChain.js";

let lulus = 0, gagal = 0, nomor = 0;
const uji = (nama: string, ok: boolean, d?: unknown) => {
  nomor++;
  if (ok) { lulus++; console.log(`  ✓ ${nomor}. ${nama}`); }
  else { gagal++; console.log(`  ✗ ${nomor}. ${nama}`, JSON.stringify(d)?.slice(0, 900)); }
};
const dekat = (a: number | null | undefined, b: number, eps = 1e-6) => a !== null && a !== undefined && Math.abs(a - b) <= eps;
const dalamPersen = (a: number | null | undefined, b: number, pct: number) => a !== null && a !== undefined && Math.abs(a - b) <= (pct / 100) * Math.abs(b);

const HARI = 86_400_000;
const KINI = Date.parse("2026-10-03T00:00:00Z");
const DTK = (ms: number) => Math.floor(ms / 1000);
let urut = 0;
/** Token holdings tiruan (angka string seperti GMGN). Bawaan: likuiditas $50 rb, aktif 5 hari lalu. */
function tok(o: {
  sym?: string; ca?: string; dibeli?: number; biaya?: number; fee?: number; tinAmt?: number; tinCost?: number | null;
  dijual?: number; hasil?: number | null; sfee?: number; tout?: number; toutInc?: number;
  saldo?: number; usd?: number | null; harga?: number | null; rp?: number | null; up?: number;
  accuQ?: number; accuC?: number; lik?: number | null; honeypot?: boolean; aktifHariLalu?: number; mulai?: number;
}): TokenHoldings {
  urut++;
  return {
    balance: String(o.saldo ?? 0), ...(o.usd === null ? {} : { usd_value: String(o.usd ?? 0) }),
    ...(o.accuQ !== undefined ? { accu_amount: String(o.accuQ), accu_cost: String(o.accuC ?? 0), accu_fee: "0" } : {}),
    history_bought_amount: String(o.dibeli ?? 0), history_bought_cost: String(o.biaya ?? 0), history_bought_fee: String(o.fee ?? 0),
    history_transfer_in_amount: String(o.tinAmt ?? 0), ...(o.tinCost === null ? {} : { history_transfer_in_cost: String(o.tinCost ?? 0) }),
    history_sold_amount: String(o.dijual ?? 0), ...(o.hasil === null ? {} : { history_sold_income: String(o.hasil ?? 0) }), history_sold_fee: String(o.sfee ?? 0),
    history_transfer_out_amount: String(o.tout ?? 0), history_transfer_out_income: String(o.toutInc ?? 0), history_transfer_out_fee: "0",
    history_total_buys: o.dibeli ? 1 : 0, history_total_sells: o.dijual ? 1 : 0, history_total_transfer_ins: o.tinAmt ? 1 : 0, history_total_transfer_outs: o.tout ? 1 : 0,
    ...(o.rp === null ? {} : { realized_profit: String(o.rp ?? 0) }), unrealized_profit: String(o.up ?? 0),
    start_holding_at: o.mulai ?? DTK(KINI - 10 * HARI), end_holding_at: 0, last_active_timestamp: DTK(KINI - (o.aktifHariLalu ?? 5) * HARI),
    token: {
      token_address: o.ca ?? `TOK${urut}`, symbol: o.sym ?? `T${urut}`, ...(o.harga === null ? {} : { price: String(o.harga ?? 1) }),
      ...(o.lik === null ? {} : { liquidity: String(o.lik ?? 50_000) }), ...(o.honeypot !== undefined ? { is_honeypot: o.honeypot } : {}),
    },
  };
}
/** Token ditutup (dibeli 100 unit $100, dijual habis) dengan untung tertentu; realized_profit GMGN sama. */
const ditutup = (untung: number, sym?: string, o: { aktifHariLalu?: number } = {}) => tok({ sym, dibeli: 100, biaya: 100, dijual: 100, hasil: 100 + untung, rp: untung, ...o });
/** Posisi terbuka: modal $modal (transfer masuk, seperti beli lewat relayer Fomo), nilai kini $nilai. */
const pegang = (modal: number, nilai: number, sym?: string, o: Partial<Parameters<typeof tok>[0]> = {}) => tok({ sym, tinAmt: 1000, tinCost: modal, saldo: 1000, usd: nilai, harga: nilai / 1000, ...o });
const daftar = (token: TokenHoldings[], lengkap = true, x: Partial<DaftarHoldings> = {}): DaftarHoldings => ({ token, lengkap, halaman: 1, berhenti: lengkap ? "lewatJendela" : "halaman", ...x });
/** Satu daftar jendela 40 hari dari dua kelompok token (a = posisi terbuka, b = token ditutup/aktif — sisa bentuk uji lama; digabung
 *  apa adanya, a lebih dulu). lengkap=false + tsTertua = daftar terpotong. */
const rk = (a: TokenHoldings[], b: TokenHoldings[] = [], x: { lengkap?: boolean; tsTertua?: number } = {}) =>
  ringkasWallet({ chain: "solana", wallet: "W", fetchedAt: KINI, jendela: daftar([...a, ...b], x.lengkap ?? true, x.tsTertua !== undefined ? { tsTertua: x.tsTertua } : {}) });
const oUji = (fetcher: FetcherGmgn, x: Partial<OpsiAmbil> = {}): OpsiAmbil => ({ fetcher, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, ...x });

// ── (1) akuntansi per token: transfer masuk = perolehan ──
console.log("(1) akuntansi per token: beli & transfer masuk = perolehan");
{
  const t = tok({ tinAmt: 1000, tinCost: 100, saldo: 800, usd: 400, harga: 0.5, dijual: 200, hasil: 60, rp: null });
  const v = nilaiToken(t);
  uji("transfer masuk 1.000 unit $100 (tanpa swap): modal dihitung, biaya/unit $0,10, modal terbuka 800 × 0,1 = $80, belum $400 − $80 = +$320",
    dekat(v.biayaRataUnit, 0.1) && dekat(v.modalTerbukaUsd, 80) && dekat(v.belumUsd, 320) && v.alasanTak === null, v);
  uji("realized_profit kosong → rumus: jual 200 unit $60 − 200 × $0,10 = +$40 (sumber 'rumus')", dekat(v.terealisasiUsd, 40) && v.sumberTerealisasi === "rumus", v);
  const c = nilaiToken(tok({ dibeli: 500, biaya: 50, fee: 5, tinAmt: 500, tinCost: 45, saldo: 1000, usd: 300 }));
  uji("campuran beli 500 ($50 + fee $5) + transfer 500 ($45) → modal $100, biaya/unit $0,10, belum +$200 (tanpa jalur kejadian)", dekat(c.biayaRataUnit, 0.1) && dekat(c.belumUsd, 200), c);
  const g = nilaiToken(tok({ dibeli: 100, biaya: 100, dijual: 50, hasil: 80, rp: 33, saldo: 50, usd: 50, accuQ: 50, accuC: 40 }));
  uji("realized_profit GMGN dipakai bila ada (+$33, bukan rumus +$30); biaya/unit = accu_cost ÷ accu_amount (basis berjalan GMGN $0,80) → belum $50 − $40 = +$10",
    dekat(g.terealisasiUsd, 33) && g.sumberTerealisasi === "gmgn" && dekat(g.biayaRataUnit, 0.8) && dekat(g.belumUsd, 10), g);
  const out = nilaiToken(tok({ tinAmt: 100, tinCost: 100, tout: 50, toutInc: 80, rp: null }));
  uji("transfer keluar ber-income dihitung seperti jual (GMGN): 80 − 50 × $1 = +$30", dekat(out.terealisasiUsd, 30) && out.terjual, out);
}

// ── (1b) unit keluar tanpa catatan: hasil tak diketahui, BUKAN 0 ──
console.log("(1b) keluar tanpa catatan jual/transfer");
{
  const shroom = tok({ sym: "SHROOM", tinAmt: 1000, tinCost: 500, saldo: 0, usd: 0 });
  const v = nilaiToken(shroom);
  uji("saldo habis tanpa satu pun jual/transfer keluar → terealisasi null (bukan 0), modal keluar tanpa catatan $500", v.terealisasiUsd === null && v.keluarTakTercatatUnit === 1000 && dekat(v.modalKeluarTakTercatatUsd, 500) && v.sumberTerealisasi === null, v);
  const sebagian = tok({ sym: "PONSX", tinAmt: 1000, tinCost: 1000, dijual: 400, hasil: 600, rp: 200, saldo: 500, usd: 2500, accuQ: 600, accuC: 600 });
  const w = nilaiToken(sebagian);
  uji("10 % unit hilang (PONS: 6 %) → terealisasi = bagian tercatat (+$200), modal 100 unit hilang $100 jadi ketidakpastian", dekat(w.terealisasiUsd, 200) && w.keluarTakTercatatUnit === 100 && dekat(w.modalKeluarTakTercatatUsd, 100), w);
  uji("selisih ≤ 2 % unit masuk = toleransi (bukan keluar tanpa catatan)", nilaiToken(tok({ dibeli: 1000, biaya: 100, dijual: 990, hasil: 120, rp: 21 })).keluarTakTercatatUnit === 0);
  const k = rk([], [...Array.from({ length: 6 }, () => ditutup(100)), shroom]);
  uji("ringkas: SHROOM tidak menambah terealisasi, tidak ikut menangPct (6/6 = 100 %), tercatat di cakupan.keluarTakTercatat; bobot $500 > 25 % × $600 → DATA_KURANG",
    dekat(k.terealisasi30hUsd, 600) && k.menangPct === 100 && k.nTokenDitutup === 6 && k.cakupan.keluarTakTercatat.nToken === 1 && dekat(k.cakupan.keluarTakTercatat.modalUsd, 500) && k.vonis === "DATA_KURANG" && k.dataCukup.alasan.some((a) => /keluar tanpa catatan/.test(a)), { ter: k.terealisasi30hUsd, m: k.menangPct, c: k.cakupan.keluarTakTercatat, a: k.dataCukup.alasan });
  const k2 = rk([], [...Array.from({ length: 6 }, () => ditutup(1000)), shroom]);
  uji("modal keluar tanpa catatan kecil ($500 vs Σ|untung| $6.000) → UNTUNG dengan alasan 'keluar tanpa catatan … tidak dihitung 0'", k2.vonis === "UNTUNG" && k2.alasan.some((a) => /keluar tanpa catatan.*tidak dihitung 0/.test(a)), k2.alasan);
}

// ── (2) null ≠ 0 ──
console.log("(2) nilai kosong → null, bukan 0");
{
  const a = nilaiToken(tok({ tinAmt: 1000, tinCost: 0, saldo: 1000, usd: 500 }));
  uji("transfer_in_cost 0 (biaya tak diketahui) → modal & belum null (nilai posisi tetap $500)", a.modalTerbukaUsd === null && a.belumUsd === null && a.nilaiUsd === 500 && /tanpa biaya|kosong/.test(a.alasanTak ?? ""), a);
  const b = nilaiToken(tok({ dibeli: 100, biaya: 100, saldo: 100, usd: null, harga: null }));
  uji("harga & usd_value hilang → nilai & belum null (bukan 0)", b.nilaiUsd === null && b.belumUsd === null && dekat(b.modalTerbukaUsd, 100), b);
  const c = nilaiToken(tok({ dibeli: 100, biaya: 100, dijual: 100, hasil: null, rp: null }));
  uji("pendapatan jual kosong & realized kosong → terealisasi null", c.terealisasiUsd === null, c);
  const d = nilaiToken(tok({ saldo: 500, usd: 15 }));
  uji("saldo tanpa unit masuk (persediaan tak berlabel seluruhnya) → modal null", d.modalTerbukaUsd === null && d.belumUsd === null && /unit masuk 0/.test(d.alasanTak ?? ""), d);
  const e = nilaiToken(tok({ dibeli: 1000, biaya: 100, tinAmt: 10, tinCost: 0, saldo: 1010, usd: 202 }));
  uji("debu transfer tanpa biaya ≤ 2 % unit masuk → modal tetap diketahui", e.modalTerbukaUsd !== null && e.belumUsd !== null, e);
  const k = rk([tok({ tinAmt: 1000, tinCost: 0, saldo: 1000, usd: 500 })], []);
  uji("ringkas: satu-satunya posisi tanpa modal → belum & modal terbuka null (bukan 0), nilai posisi $500, DATA_KURANG",
    k.belumTerealisasiUsd === null && k.modalTerbukaUsd === null && k.nilaiPosisiUsd === 500 && k.vonis === "DATA_KURANG", k);
  const kosong = rk([], []);
  uji("wallet kosong: nilai posisi 0 & terealisasi 0 (benar-benar diambil), DATA_KURANG", kosong.nilaiPosisiUsd === 0 && kosong.terealisasi30hUsd === 0 && kosong.vonis === "DATA_KURANG", kosong);
  const tanpa = ringkasWallet({ chain: "solana", wallet: "W", fetchedAt: KINI, jendela: null });
  uji("daftar tidak diambil → nilai posisi, terealisasi, belum, modal null", tanpa.nilaiPosisiUsd === null && tanpa.terealisasi30hUsd === null && tanpa.belumTerealisasiUsd === null && tanpa.modalTerbukaUsd === null, tanpa);
}

// ── (3) token sampah & honeypot ──
console.log("(3) token sampah, honeypot, kas");
{
  const palsu = pegang(4_124_449, 4_046_054, "PONS", { lik: 0.03, honeypot: true });
  uji("PONS palsu ($4 jt, likuiditas $0,03, honeypot, tak pernah dijual) = sampah", tokenSampah(palsu) && !tokenLikuid(palsu), palsu.token);
  uji(`likuiditas < $${LIKUIDITAS_MIN_USD} = sampah; field likuiditas tidak ada = sampah`, tokenSampah(pegang(10, 999, "A", { lik: 999 })) && tokenSampah(pegang(10, 999, "B", { lik: null })));
  const hpJual = tok({ sym: "DKNG", dibeli: 100, biaya: 100, dijual: 50, hasil: 60, rp: 10, saldo: 50, usd: 55, lik: 244_829, honeypot: true });
  uji("flag honeypot GMGN pada xStocks yang PERNAH dijual (likuiditas $244 rb) → bukan honeypot, likuid", !honeypotDipercaya(hpJual) && tokenLikuid(hpJual) && !tokenSampah(hpJual));
  uji("honeypot tak pernah dijual → sampah, berapa pun likuiditasnya (tanpa pengecualian ≥ $100 rb; spesifikasi)", tokenSampah(pegang(10, 99, "H", { honeypot: true })) && tokenSampah(pegang(10, 99, "H2", { honeypot: true, lik: 150_000 })));
  const spam = tok({ sym: "SPAM", tinAmt: 1_000_000, tinCost: 300_000, dijual: 10, hasil: 0.5, rp: -3, saldo: 999_990, usd: 0, lik: 200 });
  uji("airdrop spam dengan transfer_in_cost karangan $300 rb yang 'dijual' $0,5 → tetap SAMPAH (bukan rugi palsu $300 rb)", tokenSampah(spam) && !buktiPasar(spam), spam);
  const spamK = rk([...Array.from({ length: 5 }, () => pegang(100, 200)), spam], [...Array.from({ length: 5 }, () => ditutup(10)), spam]);
  uji("…dan wallet tetap UNTUNG; modal GMGN sampah tercatat di cakupan.sampah.modalGmgnUsd", spamK.vonis === "UNTUNG" && dekat(spamK.belumTerealisasiUsd, 500) && dekat(spamK.cakupan.sampah.modalGmgnUsd, 300_000), { v: spamK.vonis, s: spamK.cakupan.sampah });
  const jualNyata = tok({ sym: "TRF", tinAmt: 1000, tinCost: 3000, dijual: 500, hasil: 100, rp: -1400, saldo: 500, usd: 0, lik: 200 });
  uji("transfer masuk + hasil jual material ($100 ≥ $10 & ≥ 1 % modal) → bukti pasar, bukan sampah", buktiPasar(jualNyata) && !tokenSampah(jualNyata));
  const rugSwap = tok({ sym: "RUGSWAP", dibeli: 1000, biaya: 20_000, saldo: 1000, usd: 3, lik: 300 });
  uji("dibeli SWAP lalu rug (likuiditas $300), tak pernah dijual → BUKAN sampah: nilai kini 0, belum −$20.000", !tokenSampah(rugSwap) && nilaiToken(rugSwap).nilaiUsd === 0 && dekat(nilaiToken(rugSwap).belumUsd, -20_000), nilaiToken(rugSwap));
  const kRug = rk([pegang(1000, 9000, "MENANG"), rugSwap, ...Array.from({ length: 4 }, () => pegang(10, 20))], []);
  uji("rug beli swap ikut angka wallet (belum +$8.040 − $20.000), tidak hilang sebagai sampah (bias ke untung)", dekat(kRug.belumTerealisasiUsd, 8000 - 20_000 + 40) && kRug.cakupan.sampah.nToken === 0 && kRug.cakupan.tanpaLikuiditasDijual === 1, { b: kRug.belumTerealisasiUsd, v: kRug.vonis });
  const rugJual = tok({ sym: "RUG", dibeli: 100, biaya: 1000, dijual: 50, hasil: 700, rp: 200, saldo: 50, usd: 999, lik: 10 });
  uji("token tak likuid yang PERNAH dijual → bukan sampah (pasar nyata): nilai kini 0, belum = −modal sisa $500, terealisasi tetap",
    !tokenSampah(rugJual) && nilaiToken(rugJual).nilaiUsd === 0 && dekat(nilaiToken(rugJual).belumUsd, -500) && dekat(nilaiToken(rugJual).terealisasiUsd, 200), nilaiToken(rugJual));
  const isi = [...Array.from({ length: 5 }, () => ditutup(100)), pegang(100, 300, "OK"), palsu, pegang(5, 50_000, "SAMPAH2", { lik: null }), tok({ sym: "USDC", saldo: 260, usd: 260, lik: 31_000_000, tinAmt: 260, tinCost: 260 })];
  const k = rk(isi, isi);
  uji("sampah dibuang dari SEMUA angka: nilai posisi $300 (bukan $4 jt), belum +$200, modal terbuka $100, cakupan.sampah 2 token $4,1 jt; USDC = kas $260",
    k.nilaiPosisiUsd === 300 && dekat(k.belumTerealisasiUsd, 200) && dekat(k.modalTerbukaUsd, 100) && k.cakupan.sampah.nToken === 2 && dekat(k.cakupan.sampah.nilaiGmgnUsd, 4_096_054) && k.kasUsd === 260 && k.nPosisiTerbuka === 1, k);
  uji("tokenQuote: simbol (USDC/SOL/WETH) & alamat USDC Solana", tokenQuote("solana", "x", "usdc") && tokenQuote("solana", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "???") && !tokenQuote("robinhood", "0x1", "PONS"));
}

// ── (4) gabung dua daftar tanpa dobel ──
console.log("(4) satu daftar jendela 40 hari: ledger tanpa dobel, token tua dibuang");
{
  const A = pegang(100, 500, "A", { ca: "CA_A", dijual: 0, rp: 0 });
  const A2 = { ...A, usd_value: "999" }; // salinan ledger yang sama di halaman berikut (tumpang tindih kursor): yang pertama dipakai
  const B = ditutup(50, "B");
  const g = gabungDaftar("robinhood", [A, A2, B]);
  uji("ledger sama dua kali → satu baris, catatan pertama dipakai", g.length === 2 && g[0]!.t.usd_value === "500" && g[0]!.nLedger === 1, g);
  const gEvm = gabungDaftar("robinhood", [pegang(1, 2, "X", { ca: "0xABC", mulai: 5 }), pegang(1, 3, "X", { ca: "0xabc", mulai: 5 })]);
  uji("kunci alamat EVM tidak peka huruf besar", gEvm.length === 1, gEvm.length);
  const isi = [...Array.from({ length: 5 }, () => ditutup(10)), A];
  const k = rk([A], [...isi.slice(0, 5), A2]);
  uji("nilai posisi & untung tidak dobel: nilai $500 (bukan $1.499), belum +$400, terealisasi 5 × $10", k.nilaiPosisiUsd === 500 && dekat(k.belumTerealisasiUsd, 400) && dekat(k.terealisasi30hUsd, 50) && k.nTokenDinilai === 6, k);
  // ledger GMGN berbeda untuk mint yang sama (ALLINU RugDalio Solana: dua catatan, start berbeda) → DIJUMLAHKAN, bukan dibuang
  const L1 = tok({ sym: "ALL", ca: "MINT_L", dibeli: 1000, biaya: 100, dijual: 100, hasil: 30, rp: 20, saldo: 900, usd: 450, accuQ: 900, accuC: 90, mulai: DTK(KINI - 9 * HARI) });
  const L2 = tok({ sym: "ALL", ca: "MINT_L", dibeli: 200, biaya: 20, dijual: 200, hasil: 280, rp: 260, saldo: 0, usd: 0, mulai: 0, aktifHariLalu: 50 });
  const gL = gabungDaftar("solana", [L1, L1, L2, L2]);
  uji("ledger berbeda satu mint → satu token dijumlahkan (realized $20 + $260 = $280; dibeli 1.200; last_active = terbesar); salinan ledger sama tidak dobel",
    gL.length === 1 && gL[0]!.nLedger === 2 && Number(gL[0]!.t.realized_profit) === 280 && Number(gL[0]!.t.history_bought_amount) === 1200 && Number(gL[0]!.t.usd_value) === 450 && gL[0]!.t.last_active_timestamp === L1.last_active_timestamp, gL);
  uji("gabungLedger: start = terkecil > 0, realized kosong di salah satu ledger → kosong (rumus atas jumlah)", (() => { const g = gabungLedger([L1, { ...L2, realized_profit: undefined }]); return g.realized_profit === undefined && g.start_holding_at === L1.start_holding_at; })());
  const kL = rk([L1, ...Array.from({ length: 5 }, () => pegang(10, 20))], [L1, L2]);
  uji("ringkas memakai jumlah ledger (ledger lama 50 hari ikut karena mint aktif dalam jendela — histori penuh): terealisasi $280, nilai posisi $450 + 5 × $20, ledgerDigabung 2",
    dekat(kL.terealisasi30hUsd, 280) && kL.nilaiPosisiUsd === 550 && kL.cakupan.ledgerDigabung === 2, { t: kL.terealisasi30hUsd, n: kL.nilaiPosisiUsd });
  // TOKEN TUA DIKELUARKAN (keputusan pemilik): posisi terbuka 45 hari tidak dihitung sama sekali; token 35 hari (dulu di luar "30 hari") kini ikut
  const lama = pegang(100, 900, "LAMA", { rp: 5000, dijual: 10, hasil: 5100, aktifHariLalu: 45 });
  const j35 = pegang(100, 300, "J35", { rp: 40, dijual: 10, hasil: 140, aktifHariLalu: 35 });
  const k2 = rk([lama, j35, ...Array.from({ length: 5 }, () => pegang(10, 20))], Array.from({ length: 5 }, () => ditutup(-10)));
  uji("posisi terbuka terakhir aktif 45 hari lalu → TIDAK dihitung (nilai, belum, terealisasi); token 35 hari ikut (nilai $300, realized +$40); cakupan luar jendela 1 token $900",
    k2.nilaiPosisiUsd === 300 + 100 && dekat(k2.terealisasi30hUsd, 40 - 50) && dekat(k2.belumTerealisasiUsd, 200 + 50) && !k2.posisiTeratas.some((p) => p.simbol === "LAMA")
    && k2.cakupan.jendela?.luarJendela.nToken === 1 && k2.cakupan.jendela?.luarJendela.nilaiGmgnUsd === 900 && k2.alasan.some((a) => /1 token terakhir aktif sebelum awal jendela 40 hari/.test(a)), { n: k2.nilaiPosisiUsd, t: k2.terealisasi30hUsd, b: k2.belumTerealisasiUsd, j: k2.cakupan.jendela });
  const tua = ditutup(5000, "TUA", { aktifHariLalu: 41 });
  const k3 = rk([], [...Array.from({ length: 5 }, () => ditutup(-10)), tua]);
  uji("token ditutup 41 hari lalu di halaman batas (lewatJendela) → realized-nya TIDAK ikut", dekat(k3.terealisasi30hUsd, -50) && k3.vonis === "RUGI", { t: k3.terealisasi30hUsd, v: k3.vonis });
  const tanpaTs = { ...ditutup(30, "TANPA_TS"), last_active_timestamp: undefined };
  const k4 = rk([], [...Array.from({ length: 5 }, () => ditutup(10)), tanpaTs]);
  uji("catatan tanpa last_active_timestamp ikut dihitung (hadir di daftar jendela) dan tercatat di cakupan.jendela.tanpaWaktu", dekat(k4.terealisasi30hUsd, 80) && k4.cakupan.jendela?.tanpaWaktu === 1, k4.cakupan.jendela);
}

// ── (5) vonis & konsentrasi ──
console.log("(5) vonis & konsentrasi");
const kU = rk([], Array.from({ length: 10 }, () => ditutup(100)));
uji("10 token ditutup +$100 → UNTUNG, menang 100 %, tanpa terbaik +$900", kU.vonis === "UNTUNG" && kU.menangPct === 100 && dekat(kU.tanpaTerbaikUsd, 900) && kU.dataCukup.ok && kU.nTokenDitutup === 10, kU);
const kU1 = rk([], [ditutup(5000, "BESAR"), ...Array.from({ length: 9 }, () => ditutup(-100))]);
uji("1 token +$5.000 & 9 × −$100 → UNTUNG_1_TOKEN, terbaik BESAR, tanpa terbaik −$900", kU1.vonis === "UNTUNG_1_TOKEN" && kU1.terbesar?.simbol === "BESAR" && dekat(kU1.tanpaTerbaikUsd, -900) && dekat(kU1.menangPct, 10), kU1);
const kB = rk([pegang(100, 1100, "PEGANG")], [...Array.from({ length: 10 }, () => ditutup(-10))]);
uji("terealisasi −$100 tapi pegang +$1.000 → BELUM_JUAL_UNTUNG", kB.vonis === "BELUM_JUAL_UNTUNG" && dekat(kB.belumTerealisasiUsd, 1000) && dekat(kB.terealisasi30hUsd, -100), kB);
const kR = rk([], Array.from({ length: 10 }, () => ditutup(-100)));
uji("10 token −$100 → RUGI, terbaik null", kR.vonis === "RUGI" && kR.menangPct === 0 && kR.terbesar === null, kR);
const kD = rk([], [ditutup(100), ditutup(100), ditutup(100)]);
uji(`3 token < ${MIN_TOKEN_DINILAI_USULAN} → DATA_KURANG, ambang USULAN`, kD.vonis === "DATA_KURANG" && /USULAN/.test(kD.dataCukup.ambang.status) && kD.dataCukup.alasan.some((a) => /token dinilai 3/.test(a)), kD.dataCukup);
const kPegang = rk([pegang(1000, 9000, "BESAR"), ...Array.from({ length: 5 }, () => pegang(100, 50))], Array.from({ length: 5 }, () => ditutup(20)));
uji("konsentrasi: posisi terbesar 9.000 ÷ 9.250, untung terbaik BESAR +$8.000, tanpa terbaik +$100 − $250 → UNTUNG_1_TOKEN",
  dekat(kPegang.konsentrasi.porsiPosisiTerbesar, 9000 / 9250) && kPegang.konsentrasi.untungTerbaik?.simbol === "BESAR" && dekat(kPegang.konsentrasi.untungTanpaTerbaikUsd, -150) && kPegang.vonis === "UNTUNG_1_TOKEN", kPegang.konsentrasi);
uji("posisi teratas: urut nilai, untungPct = belum ÷ modal (BESAR +800 %), pegangSejak", kPegang.posisiTeratas[0]?.simbol === "BESAR" && dekat(kPegang.posisiTeratas[0]?.untungPct, 800) && (kPegang.posisiTeratas[0]?.pegangSejak ?? 0) > 0 && kPegang.posisiTeratas.length === 6, kPegang.posisiTeratas[0]);
uji("kontrak: metodeVersi NILAI-POSISI-1, jendela 40 hari ('token aktif 40 hari terakhir, histori penuh per token'; posisi lama tidak dihitung)",
  kU.metodeVersi === "NILAI-POSISI-1" && METODE_VERSI === "NILAI-POSISI-1" && JENDELA_HARI === 40 && kU.jendelaHari === 40 && kU.periodeHari === 40 && /^token aktif 40 hari terakhir, histori penuh per token; /.test(kU.periode)
  && /termasuk posisi terbuka lama\) TIDAK dihitung/.test(kU.periode) && kU.cakupan.jendela?.lengkap === true && kU.cakupan.jendela.terpotong === false, kU.periode);
const kTak = rk([tok({ sym: "TANPAMODAL", tinAmt: 1000, tinCost: 0, saldo: 1000, usd: 5000 })], Array.from({ length: 10 }, () => ditutup(100)));
uji("posisi $5.000 tanpa modal diketahui vs Σ|untung| $1.000 → DATA_KURANG (tak dinilai tidak boleh membalik vonis diam-diam)", kTak.vonis === "DATA_KURANG" && kTak.cakupan.takLengkap.nToken === 1 && kTak.dataCukup.alasan.some((a) => /ketidakpastian/.test(a)), kTak.dataCukup);
const kTakKecil = rk([tok({ sym: "KECIL", tinAmt: 1000, tinCost: 0, saldo: 1000, usd: 15 })], Array.from({ length: 10 }, () => ditutup(100)));
uji("posisi $15 tanpa modal → tetap UNTUNG, tercatat di cakupan.takLengkap & alasan", kTakKecil.vonis === "UNTUNG" && kTakKecil.cakupan.takLengkap.nToken === 1 && kTakKecil.alasan.some((a) => /tak diketahui/.test(a)), kTakKecil.alasan);
const kBerlabel = rk([tok({ sym: "BUNX", tinAmt: 1000, tinCost: 100, saldo: 5000, usd: 2000 }), ...Array.from({ length: 5 }, () => pegang(10, 20))], []);
uji("unit tak berlabel (saldo 5.000 > masuk 1.000): modal = biaya rata-rata × saldo ($500), posisi 'perkiraan', cakupan.unitTakBerlabel",
  kBerlabel.posisiTeratas[0]?.perkiraan === true && dekat(kBerlabel.posisiTeratas[0]?.modalUsd, 500) && kBerlabel.cakupan.unitTakBerlabel.nToken === 1, kBerlabel.posisiTeratas[0]);
uji("unit tak berlabel = asumsi, bukan pasti: bobot 80 % × |belum $1.500| = $1.200 > 25 % Σ|untung| pasti ($350) → DATA_KURANG (satu aturan dengan modal tak diketahui)",
  dekat(kBerlabel.cakupan.unitTakBerlabel.bobotUsd, 1200) && kBerlabel.vonis === "DATA_KURANG" && kBerlabel.dataCukup.alasan.some((a) => /ketidakpastian/.test(a) && /tanpa catatan masuk/.test(a)), kBerlabel.dataCukup.alasan);
const kBerlabelKecil = rk([tok({ sym: "BUNK", tinAmt: 1000, tinCost: 100, saldo: 1100, usd: 220 }), ...Array.from({ length: 5 }, () => pegang(100, 300))], []);
uji("unit tak berlabel kecil (9 %): bobot $10 di bawah batas → tetap UNTUNG, tercatat di alasan", kBerlabelKecil.vonis === "UNTUNG" && kBerlabelKecil.alasan.some((a) => /unit tak berlabel/.test(a)), kBerlabelKecil.alasan);
const kDiver = rk([pegang(100, 1100, "A1"), pegang(100, 1100, "A2")], [...Array.from({ length: 10 }, () => ditutup(-10))]);
uji("urutan vonis spesifikasi: terealisasi −$100 tetapi untung tersebar (tanpa terbaik +$900) → UNTUNG, bukan BELUM_JUAL_UNTUNG", kDiver.vonis === "UNTUNG" && dekat(kDiver.tanpaTerbaikUsd, 900), kDiver.alasan);
const kDebu = rk(Array.from({ length: 8 }, () => tok({ dibeli: 1, biaya: 0.1, saldo: 1, usd: 0.3, harga: 0.3 })), []);
uji("debu tidak memenuhi syarat jumlah token: 8 posisi $0,30 (modal $0,10) → token dinilai 0, DATA_KURANG", kDebu.nTokenDinilai === 0 && kDebu.vonis === "DATA_KURANG", { n: kDebu.nTokenDinilai, a: kDebu.dataCukup.alasan });
const kTanpaHarga = rk([tok({ sym: "NOHARGA", dibeli: 100, biaya: 5000, saldo: 100, usd: null, harga: null }), ...Array.from({ length: 5 }, () => pegang(100, 300))], []);
uji("posisi tanpa harga: nilaiUsd null di posisiTeratas (bukan $0), bobot = modal $5.000 → DATA_KURANG", kTanpaHarga.posisiTeratas.some((p) => p.simbol === "NOHARGA" && p.nilaiUsd === null) && kTanpaHarga.vonis === "DATA_KURANG" && dekat(kTanpaHarga.cakupan.takLengkap.bobotUsd, 5000), kTanpaHarga.posisiTeratas);
const kKasTak = rk([tok({ sym: "USDC", dibeli: 100, biaya: 100, saldo: 100, usd: null, harga: null, lik: 1e7 }), ...Array.from({ length: 5 }, () => pegang(100, 300))], []);
uji("kas yang nilainya tak diketahui → kasUsd null (bukan 0)", kKasTak.kasUsd === null, kKasTak.kasUsd);

// ── (6) daftar aktif 30 hari terpotong → periode dipersempit ──
console.log("(6) jendela terpotong → dipersempit");
{
  const isi = Array.from({ length: 10 }, (_, i) => ditutup(100, `D${i}`, { aktifHariLalu: 1 + i }));
  const k = rk([], isi, { lengkap: false, tsTertua: DTK(KINI - 10 * HARI) });
  uji("daftar aktif terpotong di 10 hari → periode 10 hari, label 'terealisasi 10,0 h', tetap UNTUNG", dekat(k.periodeHari, 10, 0.01) && k.vonis === "UNTUNG" && /10,0 h/.test(susunPenilaian("solana", "W", { kontrak: k, umurMs: 0, kedaluwarsa: false, gagalTerakhir: null, gagalPada: null }).ringkas), k.periodeHari);
  const k2 = rk([], isi, { lengkap: false, tsTertua: DTK(KINI - 3 * HARI) });
  uji(`jendela 3 hari < ${MIN_HARI_TEREALISASI_USULAN} → DATA_KURANG`, k2.vonis === "DATA_KURANG" && k2.dataCukup.alasan.some((a) => /terpotong \(> 60 halaman\): jendela 3\.0 hari/.test(a)), k2.dataCukup.alasan);
  const kT = rk([pegang(100, 300, "P20", { aktifHariLalu: 20 }), ...Array.from({ length: 5 }, () => pegang(10, 20))], isi, { lengkap: false, tsTertua: DTK(KINI - 20 * HARI) });
  uji("daftar terpotong di 20 hari: posisi terbuka yang terlihat dihitung (nilai $400), periode & cakupan menyebut DAFTAR TERPOTONG, tetap UNTUNG",
    kT.nilaiPosisiUsd === 400 && dekat(kT.periodeHari, 20, 0.01) && /DAFTAR TERPOTONG \(> 60 halaman, 1 halaman\): jendela dipersempit ke token aktif 20\.0 hari/.test(kT.periode)
    && kT.cakupan.jendela?.terpotong === true && kT.lengkapHalaman === false && kT.vonis === "UNTUNG", { p: kT.periode, v: kT.vonis, n: kT.nilaiPosisiUsd });
}

// ── (7) pengambilan: query, berhenti di batas 40 hari, anggaran ──
console.log("(7) paginasi holdings jendela 40 hari");
{
  const BATAS = batasJendelaTs(KINI);
  uji("batasJendelaTs = sekarang − 40 hari (detik)", BATAS === DTK(KINI - 40 * HARI), BATAS);
  // halaman urut last_active turun; halaman ke-3 memuat token 41 hari → berhenti di situ (token 35/39 hari di halaman itu tetap dipakai)
  const hal: TokenHoldings[][] = [
    [pegang(10, 50, "H1", { aktifHariLalu: 1 }), ditutup(20, "H2", { aktifHariLalu: 2 }), pegang(10, 30, "H3", { aktifHariLalu: 3 })],
    [ditutup(5, "H10", { aktifHariLalu: 10 }), pegang(10, 40, "H20", { aktifHariLalu: 20 }), ditutup(-5, "H30", { aktifHariLalu: 30 })],
    [pegang(10, 70, "H35", { aktifHariLalu: 35 }), ditutup(7, "H39", { aktifHariLalu: 39 }), pegang(10, 9_999, "TUA41", { aktifHariLalu: 41 })],
    [pegang(10, 5_000, "TUA45", { aktifHariLalu: 45 })],
  ];
  const diminta: Array<Record<string, string | number>> = [];
  const f: FetcherGmgn = async (req) => { diminta.push(req.query); const i = req.query.cursor ? Number(req.query.cursor) : 0; return { http: 200, body: { code: 0, data: { list: hal[i] ?? [], next: i + 1 < hal.length ? String(i + 1) : "" } } }; };
  _setelUlangAntreanUntukUji();
  const d = await ambilHoldings("robinhood", "0xw", oUji(f), { batasTs: BATAS });
  uji("paginasi BERHENTI di halaman yang memuat token < batas 40 hari (halaman 3), tidak meminta halaman 4; isi mentah 9 token", d.lengkap && d.halaman === 3 && d.berhenti === "lewatJendela" && diminta.length === 3 && d.token.length === 9, { d: { ...d, token: d.token.length }, n: diminta.length });
  uji("query: order_by=last_active_timestamp desc, sellout=true, tx30d=false, hide_airdrop=false, showsmall=true, kursor diteruskan",
    diminta.every((q) => q.order_by === "last_active_timestamp" && q.direction === "desc" && q.sellout === "true" && q.tx30d === "false" && q.hide_airdrop === "false" && q.showsmall === "true" && q.limit === 50) && diminta[1]!.cursor === "1" && !diminta[0]!.cursor, diminta[0]);
  const kd = ringkasWallet({ chain: "robinhood", wallet: "0xw", fetchedAt: KINI, jendela: d });
  uji("token tua di halaman batas DIKELUARKAN: TUA41 ($9.999) tidak ada di nilai posisi; H35/H39 ikut; nilai = 50 + 30 + 40 + 70",
    kd.nilaiPosisiUsd === 190 && !kd.posisiTeratas.some((p) => p.simbol === "TUA41") && kd.posisiTeratas.some((p) => p.simbol === "H35") && dekat(kd.terealisasi30hUsd, 20 + 5 - 5 + 7)
    && kd.cakupan.jendela?.luarJendela.nToken === 1 && kd.cakupan.jendela.halaman === 3 && kd.cakupan.jendela.berhenti === "lewatJendela" && kd.cakupan.panggilan === 3 && kd.periodeHari === 40, { n: kd.nilaiPosisiUsd, t: kd.terealisasi30hUsd, j: kd.cakupan.jendela });
  uji("query satu daftar untuk semua chain: chain sol", queryHoldings("solana", "W").chain === "sol" && queryHoldings("solana", "W").sellout === "true");
  _setelUlangAntreanUntukUji();
  let p = 0;
  const dMaks = await ambilHoldings("solana", "W", oUji(async () => { p++; return { http: 200, body: { code: 0, data: { list: [pegang(1, 100)], next: `h${p}` } } }; }), { batasTs: BATAS });
  uji(`> ${MAKS_HALAMAN_JENDELA} halaman tanpa mencapai batas → lengkap=false (terpotong "halaman")`, !dMaks.lengkap && dMaks.halaman === MAKS_HALAMAN_JENDELA && dMaks.berhenti === "halaman", { ...dMaks, token: dMaks.token.length });
  _setelUlangAntreanUntukUji();
  const dAgg = await ambilHoldings("solana", "W", oUji(async () => ({ http: 200, body: { code: 0, data: { list: [ditutup(1)], next: "lagi" } } }), { anggaran: { sisa: 2, sampaiMs: KINI + HARI } }), { batasTs: BATAS });
  uji("anggaran 2 panggilan → berhenti 'anggaran', lengkap=false, isi sebagian, tsTertua tercatat", !dAgg.lengkap && dAgg.berhenti === "anggaran" && dAgg.halaman === 2 && (dAgg.tsTertua ?? 0) > 0, { ...dAgg, token: dAgg.token.length });
  _setelUlangAntreanUntukUji();
  const Lp = tok({ sym: "LG", ca: "MINT_P", dibeli: 10, biaya: 10, saldo: 10, usd: 20, mulai: 111 }), Lq = tok({ sym: "LG", ca: "MINT_P", dibeli: 5, biaya: 5, dijual: 5, hasil: 9, rp: 4, mulai: 0 });
  const halO = [[Lp, Lq], [Lp, ditutup(1)]];
  const dO = await ambilHoldings("solana", "W", oUji(async (req) => { const i = req.query.cursor ? 1 : 0; return { http: 200, body: { code: 0, data: { list: halO[i], next: i === 0 ? "1" : "" } } }; }), { batasTs: BATAS });
  uji("paginasi: ledger yang sama di dua halaman (tumpang tindih kursor) satu saja; ledger lain untuk mint yang sama disimpan; next kosong → 'habis' lengkap", dO.token.length === 3 && dO.token.filter((t) => t.token?.token_address === "MINT_P").length === 2 && dO.lengkap && dO.berhenti === "habis", dO.token.map((t) => [t.token?.token_address, t.start_holding_at]));
}

// ── (8) UJI WAJIB REKONSILIASI: RugDalio vs aplikasi Fomo — jendela 40 hari relatif WAKTU FIXTURE ──
console.log("(8) REKONSILIASI RugDalio (fixture GMGN 3 Okt 05:37) vs aplikasi Fomo (05:16), jendela 40 hari");
const DIR = path.dirname(fileURLToPath(import.meta.url));
type DaftarFx = { wallet: string; halaman: number; lengkap: boolean; nMentah: number; tsTertua: number; token: TokenHoldings[] };
const fx = JSON.parse(fs.readFileSync(path.join(DIR, "fixture", "rugdalio-holdings-20261003.json"), "utf8")) as {
  diambil: string; acuanAplikasiFomo: { nilaiPosisiUsd: number; PONS: number; PONS_pct: number; BUN: number; BUN_pct: number; posisiTerbuka: number; kas: number };
  robinhood_terbuka: DaftarFx; robinhood_aktif30: DaftarFx; sol_terbuka: DaftarFx; sol_aktif30: DaftarFx;
};
const FX_PADA = Date.parse(fx.diambil); // "sekarang" uji = waktu fixture
const BATAS_FX = batasJendelaTs(FX_PADA);
const acuan = fx.acuanAplikasiFomo;
const tsFx = (t: TokenHoldings) => Number(t.last_active_timestamp ?? 0);
// Fixture diambil dengan DUA daftar lama: posisi terbuka sepanjang masa (urut usd_value; ekor < $1 dibuang saat diringkas, daftar mentah
// berhenti di halaman < $1) dan aktif 30 hari (urut last_active; mentah TERPOTONG di 12 halaman: RH s.d. 9 Sep, Sol s.d. 17 Sep).
// Daftar jendela 40 hari disusun dari gabungan keduanya, urut last_active turun (salinan ledger yang sama dibuang ringkasWallet):
//  • JENDELA PENUH (kRH/kSol): semua token gabungan, lengkap. Posisi terbuka LENGKAP (posisi terbuka mentah tertua: RH 5 Sep, Sol 24 Agu —
//    semuanya ≥ batas 40 hari 23 Agu 22:29 UTC), tetapi token DITUTUP antara batas dan tsTertua daftar aktif tidak ada di fixture → terealisasi
//    di sini batas bawah. Dipakai untuk rekonsiliasi nilai posisi.
//  • JENDELA TERPOTONG (kRHp/kSolp): hanya token ≥ tsTertua daftar aktif mentah, lengkap=false (seperti tick yang kehabisan anggaran):
//    jendela dipersempit ±23,6 h / ±15,4 h — persis cakupan fixture untuk terealisasi; dipakai untuk uji terealisasi & ketidakpastian.
const jendelaFx = (t: DaftarFx, a: DaftarFx, penuh: boolean): DaftarHoldings => {
  const isi = [...t.token, ...a.token].filter((x) => penuh || tsFx(x) >= a.tsTertua).sort((x, y) => tsFx(y) - tsFx(x)); // sort stabil: salinan daftar terbuka dulu
  return { token: isi, lengkap: penuh, halaman: Math.ceil(isi.length / 50), berhenti: penuh ? "lewatJendela" : "anggaran", ...(penuh ? {} : { tsTertua: a.tsTertua }) };
};
const kRH = ringkasWallet({ chain: "robinhood", wallet: fx.robinhood_terbuka.wallet, fetchedAt: FX_PADA, jendela: jendelaFx(fx.robinhood_terbuka, fx.robinhood_aktif30, true) });
const kSol = ringkasWallet({ chain: "solana", wallet: fx.sol_terbuka.wallet, fetchedAt: FX_PADA, jendela: jendelaFx(fx.sol_terbuka, fx.sol_aktif30, true) });
const kRHp = ringkasWallet({ chain: "robinhood", wallet: fx.robinhood_terbuka.wallet, fetchedAt: FX_PADA, jendela: jendelaFx(fx.robinhood_terbuka, fx.robinhood_aktif30, false) });
const kSolp = ringkasWallet({ chain: "solana", wallet: fx.sol_terbuka.wallet, fetchedAt: FX_PADA, jendela: jendelaFx(fx.sol_terbuka, fx.sol_aktif30, false) });
const totalNilai = (kRH.nilaiPosisiUsd ?? 0) + (kSol.nilaiPosisiUsd ?? 0);
const totalNilaiP = (kRHp.nilaiPosisiUsd ?? 0) + (kSolp.nilaiPosisiUsd ?? 0);
const pons = kRH.posisiTeratas.find((p) => p.simbol === "PONS"), bun = kRH.posisiTeratas.find((p) => p.simbol === "BUN");
const rp = (x: number | null | undefined) => (x === null || x === undefined ? "?" : `$${x.toLocaleString("id-ID")}`);
console.log(`    batas jendela ${new Date(BATAS_FX * 1000).toISOString()} (fixture ${fx.diambil} − ${JENDELA_HARI} hari)`);
console.log(`    JENDELA PENUH: nilai posisi RH ${rp(kRH.nilaiPosisiUsd)} + Sol ${rp(kSol.nilaiPosisiUsd)} = $${totalNilai.toLocaleString("id-ID")} vs Fomo $${acuan.nilaiPosisiUsd.toLocaleString("id-ID")} (${((totalNilai / acuan.nilaiPosisiUsd) * 100).toFixed(2)} %); token di luar jendela RH ${kRH.cakupan.jendela?.luarJendela.nToken}, Sol ${kSol.cakupan.jendela?.luarJendela.nToken}`);
console.log(`    PONS ${rp(pons?.nilaiUsd)} untung ${pons?.untungPct} % (modal ${rp(pons?.modalUsd)}) vs Fomo $${acuan.PONS.toLocaleString("id-ID")} +${acuan.PONS_pct} % (modal tersirat $${Math.round(acuan.PONS / (1 + acuan.PONS_pct / 100)).toLocaleString("id-ID")})`);
console.log(`    BUN  ${rp(bun?.nilaiUsd)} untung ${bun?.untungPct} % (modal ${rp(bun?.modalUsd)}, perkiraan ${bun?.perkiraan === true}) vs Fomo $${acuan.BUN.toLocaleString("id-ID")} +${acuan.BUN_pct} % (modal tersirat $${Math.round(acuan.BUN / (1 + acuan.BUN_pct / 100)).toLocaleString("id-ID")})`);
console.log(`    posisi terbuka ≥ $1: RH ${kRH.nPosisiTerbuka} + Sol ${kSol.nPosisiTerbuka} = ${kRH.nPosisiTerbuka + kSol.nPosisiTerbuka} vs Fomo ${acuan.posisiTerbuka}; kas Sol ${rp(kSol.kasUsd)} vs Fomo $${acuan.kas}`);
for (const [nm, k] of [["RH penuh", kRH], ["Sol penuh", kSol], ["RH terpotong", kRHp], ["Sol terpotong", kSolp]] as const) {
  console.log(`    ${nm}: ${k.vonis}, nilai ${rp(k.nilaiPosisiUsd)}, terealisasi ${k.periodeHari} h $${k.terealisasi30hUsd}, belum $${k.belumTerealisasiUsd}, tanpa terbaik $${k.konsentrasi.untungTanpaTerbaikUsd}, menang ${k.menangPct?.toFixed(1)} % dari ${k.nTokenDitutup} ditutup; ` +
    `ketidakpastian $${k.cakupan.takLengkap.bobotUsd} (keluar tanpa catatan ${k.cakupan.keluarTakTercatat.nToken} token $${k.cakupan.keluarTakTercatat.modalUsd}, unit tak berlabel ${k.cakupan.unitTakBerlabel.nToken} token bobot $${k.cakupan.unitTakBerlabel.bobotUsd}); ` +
    `sampah ${k.cakupan.sampah.nToken} token nilai GMGN $${k.cakupan.sampah.nilaiGmgnUsd.toLocaleString("id-ID")}; ledger digabung ${k.cakupan.ledgerDigabung}${k.dataCukup.ok ? "" : `; DATA KURANG: ${k.dataCukup.alasan.join(" | ").slice(0, 300)}`}`);
}
// posisi terbuka yang hilang bila jendela TERPOTONG di tsTertua daftar aktif (aktif terakhir sebelum itu)
const hilangP = (t: DaftarFx, a: DaftarFx, chain: string) => t.token.filter((x) => tsFx(x) < a.tsTertua && Number(x.balance ?? 0) > 0 && Number(x.usd_value ?? 0) >= 1 && !tokenSampah(x) && !tokenQuote(chain, x.token?.token_address, x.token?.symbol));
const hRH = hilangP(fx.robinhood_terbuka, fx.robinhood_aktif30, "robinhood"), hSol = hilangP(fx.sol_terbuka, fx.sol_aktif30, "solana");
console.log(`    JENDELA TERPOTONG (seperti tick kehabisan anggaran): nilai RH+Sol $${totalNilaiP.toLocaleString("id-ID")} (${((totalNilaiP / acuan.nilaiPosisiUsd) * 100).toFixed(2)} % Fomo); posisi yang tak terlihat: RH ${hRH.length ? hRH.map((x) => `${x.token?.symbol} $${Math.round(Number(x.usd_value))}`).join(", ") : "-"}; Sol ${hSol.map((x) => `${x.token?.symbol} $${Math.round(Number(x.usd_value))} (aktif ${new Date(tsFx(x) * 1000).toISOString().slice(0, 10)})`).join(", ") || "-"}`);
const ponsMentah = fx.robinhood_terbuka.token.find((t) => t.token?.token_address === pons?.token)!;
const bunMentah = fx.robinhood_terbuka.token.find((t) => t.token?.token_address === bun?.token)!;
uji("PONS (aktif 22 Sep) & BUN (aktif 2 Okt) di dalam jendela 40 hari relatif waktu fixture; semua posisi terbuka fixture aktif ≥ batas (tak ada yang dikeluarkan)",
  !!ponsMentah && !!bunMentah && tsFx(ponsMentah) >= BATAS_FX && tsFx(bunMentah) >= BATAS_FX && new Date(tsFx(ponsMentah) * 1000).toISOString().startsWith("2026-09-22")
  && kRH.cakupan.jendela?.luarJendela.nToken === 0 && kSol.cakupan.jendela?.luarJendela.nToken === 0 && kRH.periodeHari === 40, { pons: tsFx(ponsMentah), bun: tsFx(bunMentah), BATAS_FX });
uji("nilai posisi Robinhood + Solana (jendela 40 hari) dalam ±3 % dari aplikasi Fomo $2.229.534,82", dalamPersen(totalNilai, acuan.nilaiPosisiUsd, 3), totalNilai);
uji("PONS dalam ±3 % dari $1.504.151,56", dalamPersen(pons?.nilaiUsd, acuan.PONS, 3), pons);
uji("BUN dalam ±3 % dari $372.969,85", dalamPersen(bun?.nilaiUsd, acuan.BUN, 3), bun);
const ponsPalsu = "0xc82fb80ab69f68ca9f885f43f2b0cde0b499102c";
uji("token sampah TIDAK masuk: PONS palsu $4 jt (likuiditas $0,03, honeypot) bukan posisi; sampah RH ≥ $4 jt tercatat di cakupan (nilai & modal GMGN)",
  !kRH.posisiTeratas.some((p) => p.token === ponsPalsu) && kRH.cakupan.sampah.nilaiGmgnUsd > 4_000_000 && kRH.cakupan.sampah.modalGmgnUsd > 0 && (kRH.nilaiPosisiUsd ?? 0) < 2_100_000, kRH.cakupan.sampah);
uji("vonis Robinhood RugDalio = UNTUNG (jendela penuh & terpotong), ketidakpastian di bawah batas", kRH.vonis === "UNTUNG" && kRH.dataCukup.ok && kRHp.vonis === "UNTUNG" && kRHp.dataCukup.ok, { vonis: [kRH.vonis, kRHp.vonis], alasan: kRH.dataCukup.alasan, alasanP: kRHp.dataCukup.alasan });
uji("vonis Solana RugDalio = UNTUNG (jendela penuh)", kSol.vonis === "UNTUNG" && kSol.dataCukup.ok, { vonis: kSol.vonis, alasan: kSol.dataCukup.alasan });
// AKIBAT JENDELA TERPOTONG (dicatat, bukan disembunyikan): Hosico (+$17 rb belum, aktif 3 Sep) dkk tak terlihat → Σ|untung| pasti turun dan
// ketidakpastian lama (DKNG/RDDT keluar tanpa catatan $44 rb) melewati batas 25 % → DATA_KURANG. Daftar lengkap 40 hari → UNTUNG.
uji("Solana jendela TERPOTONG 15,4 h → DATA_KURANG karena ketidakpastian (posisi Hosico dkk di luar jendela yang terlihat), bukan RUGI",
  kSolp.vonis === "DATA_KURANG" && kSolp.dataCukup.alasan.some((a) => /ketidakpastian/.test(a)) && !kSolp.posisiTeratas.some((p) => p.simbol === "Hosico") && kSol.posisiTeratas.some((p) => p.simbol === "Hosico"), { vonis: kSolp.vonis, alasan: kSolp.dataCukup.alasan });
uji("jendela terpotong hanya membuang posisi yang tak terlihat: nilai RH sama (tak ada posisi RH aktif sebelum 9 Sep), Sol turun tepat Σ posisi aktif sebelum 17 Sep",
  dekat(kRHp.nilaiPosisiUsd, kRH.nilaiPosisiUsd ?? 0, 0.01) && hRH.length === 0 && dekat((kSol.nilaiPosisiUsd ?? 0) - (kSolp.nilaiPosisiUsd ?? 0), hSol.reduce((s, x) => s + Number(x.usd_value), 0), 0.05) && /DAFTAR TERPOTONG/.test(kSolp.periode),
  { rh: [kRH.nilaiPosisiUsd, kRHp.nilaiPosisiUsd], sol: [kSol.nilaiPosisiUsd, kSolp.nilaiPosisiUsd], hSol: hSol.map((x) => x.token?.symbol) });
uji("PONS: terealisasi = realized_profit GMGN $29.278 dan rumus biaya rata-rata (jual + transfer keluar ber-income) cocok ±0,1 %",
  dalamPersen(nilaiToken(ponsMentah).terealisasiUsd, 29_278.21, 0.1) && dalamPersen(terealisasiRumus(ponsMentah), 29_278.21, 0.1), [nilaiToken(ponsMentah).terealisasiUsd, terealisasiRumus(ponsMentah)]);
// keluar tanpa catatan (temuan verifikasi P1): 14 token RH saldo 0 tanpa jual/transfer keluar (SHROOM $37.298, TWINE, SABLE, …) + sisa
// IPO/INU + 6 % unit PONS — hasilnya tak diketahui, tidak boleh tercatat sebagai terealisasi 0 / ikut menangPct (jendela terpotong = cakupan fixture)
{
  const takRH = new Set(kRHp.cakupan.takLengkap.top.map((x) => x.simbol));
  const shroom = fx.robinhood_aktif30.token.find((t) => t.token?.symbol === "SHROOM");
  uji("RH: SHROOM (saldo 0, jual 0) → terealisasi null; ≥ 14 token keluar tanpa catatan, modal ±$93 rb di ketidakpastian; PONS 6 % unit hilang tercatat",
    !!shroom && nilaiToken(shroom).terealisasiUsd === null && kRHp.cakupan.keluarTakTercatat.nToken >= 14 && dalamPersen(kRHp.cakupan.keluarTakTercatat.modalUsd, 93_000, 5) && takRH.has("SHROOM") && takRH.has("PONS"),
    { c: kRHp.cakupan.keluarTakTercatat, top: kRHp.cakupan.takLengkap.top });
  uji("RH: menangPct hanya dari token yang semua unit keluarnya tercatat (bukan 7 penutupan lama yang memuat token hilang)", kRHp.nTokenDitutup < 7 && kRHp.alasan.some((a) => /keluar tanpa catatan/.test(a)), { n: kRHp.nTokenDitutup, m: kRHp.menangPct });
  uji("RH: BUN 79–80 % unit tanpa catatan masuk → bobot asumsi masuk ketidakpastian (bukan dianggap pasti)", kRH.cakupan.unitTakBerlabel.bobotUsd > 150_000 && new Set(kRH.cakupan.takLengkap.top.map((x) => x.simbol)).has("BUN"), kRH.cakupan.unitTakBerlabel);
}
// ledger ganda Solana (temuan verifikasi P2): ALLINU/NEAR/DKNG/PEPE dua catatan berbeda → dijumlahkan; terealisasi Sol $38.009 (dulu $37.730)
uji("Solana (jendela terpotong = cakupan fixture): ledger ganda dijumlahkan → terealisasi ±$38.009 (bukan $37.730 karena NEAR $260 & ALLINU $18 terbuang)", kSolp.cakupan.ledgerDigabung >= 6 && dalamPersen(kSolp.terealisasi30hUsd, 38_009, 0.1), { t: kSolp.terealisasi30hUsd, l: kSolp.cakupan.ledgerDigabung });
uji("jendela dipersempit (daftar terpotong di tsTertua daftar aktif mentah): RH ±23,6 h, Sol ±15,4 h; cakupan.jendela.terpotong", dekat(kRHp.periodeHari, 23.65, 0.05) && dekat(kSolp.periodeHari, 15.42, 0.05) && kRHp.cakupan.jendela?.terpotong === true, [kRHp.periodeHari, kSolp.periodeHari]);
// konsistensi dengan GMGN di Solana (GMGN mengisi unrealized_profit Solana, Robinhood "0"): basis biaya kita = basis GMGN (accu), jadi
// belum terealisasi kita = unrealized_profit GMGN KECUALI bila unrealized GMGN dihitung pada harga basi (Hosico/WDYT: nilai tersirat GMGN
// $29 rb/$19 rb vs usd_value kini $38 rb/$21 rb) — kita memakai usd_value kini (seperti aplikasi Fomo)
{
  const solTerbuka = fx.sol_terbuka.token.filter((t) => !tokenSampah(t) && !tokenQuote("solana", t.token?.token_address, t.token?.symbol) && Math.abs(Number(t.unrealized_profit ?? 0)) >= 100);
  const beda = solTerbuka.filter((t) => { const b = nilaiToken(t).belumUsd; return b === null || !dalamPersen(b, Number(t.unrealized_profit), 1); });
  const basi = beda.filter((t) => { const v = nilaiToken(t); return v.modalTerbukaUsd !== null && !dalamPersen(Number(t.unrealized_profit) + v.modalTerbukaUsd, Number(t.usd_value), 1); });
  console.log(`    Solana: belum kita = unrealized_profit GMGN pada ${solTerbuka.length - beda.length}/${solTerbuka.length} posisi; beda (harga GMGN basi): ${beda.map((t) => `${t.token?.symbol} kita ${Math.round(nilaiToken(t).belumUsd ?? 0)} vs GMGN ${Math.round(Number(t.unrealized_profit))}`).join(", ") || "-"}`);
  uji(`Solana: belum terealisasi kita = unrealized_profit GMGN (±1 %) pada ≥ 75 % dari ${solTerbuka.length} posisi; sisanya hanya karena harga GMGN basi (modal kita + unrealized GMGN ≠ usd_value kini)`,
    solTerbuka.length >= 5 && (solTerbuka.length - beda.length) / solTerbuka.length >= 0.75 && basi.length === beda.length, beda.map((t) => [t.token?.symbol, nilaiToken(t).belumUsd, t.unrealized_profit]));
}
uji("Solana RugDalio: kas USDC $260 ≈ kas aplikasi $255,58 (bukan posisi)", dalamPersen(kSol.kasUsd, acuan.kas, 5), kSol.kasUsd);
// simulasi pengambilan dari fixture ringkas: daftar jendela gabungan dilayani 50 token/halaman urut last_active turun.
//  (a) anggaran cukup → next kosong ("habis", lengkap) → kontrak = jendela penuh; (b) anggaran = halaman yang diliput daftar aktif mentah →
//  terpotong "anggaran" → jendela dipersempit.
{
  const db8 = new Database(":memory:");
  jalankanMigrasiKe(db8);
  const pakai: Record<string, number> = {};
  const diminta8: Array<Record<string, string | number>> = [];
  const isiFx = (rh: boolean) => jendelaFx(rh ? fx.robinhood_terbuka : fx.sol_terbuka, rh ? fx.robinhood_aktif30 : fx.sol_aktif30, true).token;
  const fFx: FetcherGmgn = async (req) => {
    diminta8.push(req.query);
    const isi = isiFx(req.query.chain === "robinhood");
    pakai[String(req.query.chain)] = (pakai[String(req.query.chain)] ?? 0) + 1;
    const i = req.query.cursor ? Number(req.query.cursor) : 0;
    return { http: 200, body: { code: 0, data: { list: isi.slice(i * 50, i * 50 + 50), next: (i + 1) * 50 < isi.length ? String(i + 1) : "" } } };
  };
  const tick = async (chain: string, wallet: string, maksPanggilan?: number) => {
    _setelUlangAntreanUntukUji();
    db8.prepare("DELETE FROM dompet_nilai_chain").run();
    return nilaiDompetChainTick(undefined, { db: db8, fetcher: fFx, jedaMs: 0, tidur: async () => {}, kini: () => FX_PADA, bucket: false, kandidat: [{ chain, wallet }], ...(maksPanggilan ? { maksPanggilan } : {}) });
  };
  const r = await tick("robinhood", fx.robinhood_terbuka.wallet);
  const vRH = vonisDompetChain("robinhood", fx.robinhood_terbuka.wallet, db8, FX_PADA);
  const pRH = penilaianDompet("robinhood", fx.robinhood_terbuka.wallet, db8, FX_PADA);
  const r2 = await tick("solana", fx.sol_terbuka.wallet);
  const vSol = vonisDompetChain("solana", fx.sol_terbuka.wallet, db8, FX_PADA);
  console.log(`    tick dari fixture ringkas: RH ${pakai.robinhood} halaman, Sol ${pakai.sol} halaman (satu daftar, tanpa wallet_activity)`);
  uji("tick dari fixture (jendela penuh): RH & Sol SELESAI UNTUNG, satu daftar jendela (query last_active/sellout=true/tx30d=false), nilai RH+Sol ±3 % Fomo, panggilan = halaman",
    r.status === "SELESAI" && r.vonis === "UNTUNG" && r2.status === "SELESAI" && r2.vonis === "UNTUNG" && vRH?.kontrak.cakupan.jendela?.lengkap === true && vRH.kontrak.cakupan.jendela.berhenti === "habis"
    && diminta8.every((q) => q.order_by === "last_active_timestamp" && q.sellout === "true" && q.tx30d === "false")
    && dalamPersen((vRH?.kontrak.nilaiPosisiUsd ?? 0) + (vSol?.kontrak.nilaiPosisiUsd ?? 0), acuan.nilaiPosisiUsd, 3)
    && vRH?.kontrak.cakupan.panggilan === pakai.robinhood && vSol?.kontrak.cakupan.panggilan === pakai.sol, { r, r2, pakai, nRH: vRH?.kontrak.nilaiPosisiUsd, nSol: vSol?.kontrak.nilaiPosisiUsd });
  console.log(`    label: ${pRH.label}`);
  uji("label RH memuat 'nilai posisi $X, untung belum dijual $Y, terealisasi 40 h $Z'", pRH.bagus && /^untung di robinhood — nilai posisi \$1,97 jt, untung belum dijual \+\$1,6\d jt, terealisasi 40 h \+\$\d+ rb \(tanpa token terbaik \+\$\d+ rb\)$/.test(pRH.ringkas) && pRH.angka?.jendelaHari === 40, pRH.ringkas);
  const nHalSol = Math.ceil(isiFx(false).filter((x) => tsFx(x) >= fx.sol_aktif30.tsTertua).length / 50);
  const r3 = await tick("solana", fx.sol_terbuka.wallet, nHalSol);
  const vSol3 = vonisDompetChain("solana", fx.sol_terbuka.wallet, db8, FX_PADA);
  console.log(`    tick Sol dengan anggaran ${nHalSol} panggilan: ${vSol3?.kontrak.cakupan.jendela?.berhenti}, jendela ${vSol3?.kontrak.periodeHari} h, nilai ${rp(vSol3?.kontrak.nilaiPosisiUsd)}`);
  uji("tick Sol kehabisan anggaran → terpotong 'anggaran', jendela dipersempit (< 40 h, ≥ 7 h), tetap SELESAI dengan kontrak", r3.status === "SELESAI" && vSol3?.kontrak.cakupan.jendela?.berhenti === "anggaran" && (vSol3.kontrak.periodeHari ?? 40) < 40 && (vSol3.kontrak.periodeHari ?? 0) >= 7, { r3, j: vSol3?.kontrak.cakupan.jendela, h: vSol3?.kontrak.periodeHari });
}
// perkiraan panggilan NYATA per wallet dari fixture MENTAH (600 token/daftar): kepadatan daftar aktif mentah (token/hari) × 40 hari ÷ 50
{
  const mentah = process.env.UJI_FIXTURE_RUGDALIO ?? "C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/fixture-rugdalio.json";
  let j: Record<string, { token: TokenHoldings[] }> | null = null;
  try { j = JSON.parse(fs.readFileSync(mentah, "utf8")); } catch { j = null; }
  if (!j) console.log("  – fixture mentah tidak ada, perkiraan halaman dilewati");
  else {
    const est = (a: TokenHoldings[]) => { const ts = a.map(tsFx).filter((x) => x > 0); const hari = (FX_PADA / 1000 - Math.min(...ts)) / 86_400; return { hari, halaman: Math.ceil((a.length / hari) * JENDELA_HARI / 50) }; };
    const eRH = est(j.robinhood_aktif30!.token), eSol = est(j.sol_aktif30!.token);
    const tuaTerbuka = (L: TokenHoldings[]) => L.filter((t) => tsFx(t) > 0 && tsFx(t) < BATAS_FX && Number(t.balance ?? 0) > 0).length;
    const jam = (h: number, jeda: number) => ((h * (jeda + 3)) / 60).toFixed(0);
    console.log(`    perkiraan panggilan NYATA per wallet (jendela 40 hari): RH ±${eRH.halaman} (600 token = ${eRH.hari.toFixed(1)} hari), Sol ±${eSol.halaman} (600 token = ${eSol.hari.toFixed(1)} hari); ` +
      `anggaran jeda 30 dtk ${anggaranPanggilan(30_000)}, jeda 60 dtk ${anggaranPanggilan(60_000)} panggilan → jeda 60 dtk: RH ±${jam(Math.min(eRH.halaman, anggaranPanggilan(60_000)), 60)} mnt, Sol ±${jam(Math.min(eSol.halaman, anggaranPanggilan(60_000)), 60)} mnt (Sol terpotong ±${((anggaranPanggilan(60_000) * 50) / (600 / eSol.hari)).toFixed(0)} hari)`);
    uji("fixture mentah: tak satu pun posisi terbuka RugDalio (RH & Sol, 600 token/daftar) terakhir aktif > 40 hari lalu", tuaTerbuka(j.robinhood_terbuka!.token) === 0 && tuaTerbuka(j.sol_terbuka!.token) === 0, [tuaTerbuka(j.robinhood_terbuka!.token), tuaTerbuka(j.sol_terbuka!.token)]);
  }
}

// ── (9) 429 ber-reset_at di tengah wallet ──
console.log("(9) 429 RATE_LIMIT_BANNED: ban host, tick berhenti, hasil lama tetap");
const db = new Database(":memory:");
jalankanMigrasiKe(db);
_pakaiDbUntukUji(db);
const W9 = "So1anaWa11etAbc";
const lama9: KontrakBukti = { ...kU, chain: "solana", wallet: W9, fetchedAt: KINI - 3 * HARI };
simpanKontrak(db, lama9);
_setelUlangAntreanUntukUji();
const resetAt = Math.floor(Date.now() / 1000) + 600;
let p9 = 0;
const f9: FetcherGmgn = async (req) => {
  p9++;
  if (!req.query.cursor) return { http: 200, body: { code: 0, data: { list: [ditutup(10)], next: "hal2" } } };
  return { http: 429, body: { code: 429, error: "RATE_LIMIT_BANNED", reset_at: resetAt } };
};
const r9 = await nilaiDompetChainTick(undefined, { db, fetcher: f9, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "sol", wallet: W9 }] });
uji("tick BERHENTI dan host GMGN terdaftar di-ban (daftar jendela hal 1 OK, hal 2 → 429)", r9.status === "BERHENTI" && isHostBanned(HOST_GMGN) && p9 === 2, { r9, p9 });
const baris9 = db.prepare("SELECT * FROM dompet_nilai_chain WHERE chain = 'solana' AND wallet = ?").get(W9) as { kontrak_json: string; fetched_at: number; gagal_terakhir: string | null; gagal_pada: number | null; vonis: string };
uji("hasil lama tetap (kontrak & fetched_at), gagal_terakhir/gagal_pada terisi", baris9.kontrak_json === JSON.stringify(lama9) && baris9.fetched_at === KINI - 3 * HARI && /429/.test(baris9.gagal_terakhir ?? "") && baris9.gagal_pada === KINI && baris9.vonis === "UNTUNG", baris9);
let p9b = 0;
const r9b = await nilaiDompetChainTick(undefined, { db, fetcher: async () => { p9b++; return { http: 200, body: { code: 0, data: { list: [], next: "" } } }; }, jedaMs: 0, tidur: async () => {}, kini: () => KINI + 2 * 3_600_000, bucket: false, kandidat: [{ chain: "solana", wallet: W9 }] });
uji("selama ban: tick berikutnya berhenti SEBELUM memanggil GMGN", r9b.status === "BERHENTI" && p9b === 0, { r9b, p9b });
_lepasBanHostUntukUji(HOST_GMGN);
_setelUlangAntreanUntukUji();
const tidur429: number[] = [];
let p9c = 0;
const r9c = await nilaiDompetChainTick(undefined, { db, fetcher: async () => { p9c++; return { http: 429, body: { code: 429 } }; }, jedaMs: 0, tidur: async (ms) => { tidur429.push(ms); }, kini: () => KINI + 2 * 3_600_000, bucket: false, kandidat: [{ chain: "solana", wallet: W9 }] });
uji("429 tanpa reset_at: 3 percobaan, jeda ≈ 1 & 2 menit (+jitter), lalu berhenti tanpa ban host", r9c.status === "BERHENTI" && p9c === 3 && tidur429.length === 2
  && tidur429[0]! >= 60_000 && tidur429[0]! < 75_001 && tidur429[1]! >= 120_000 && tidur429[1]! < 135_001 && !isHostBanned(HOST_GMGN), { r9c, p9c, tidur429 });
_setelUlangAntreanUntukUji();

// ── (10) tick sukses, antre, kandidat ──
console.log("(10) tick sukses, antre, kandidat");
{
  const W10 = "0xAbCdEf0000000000000000000000000000000010";
  const diminta: Array<{ q: Record<string, string | number>; tt: boolean; jalur: string }> = [];
  const isi = [...Array.from({ length: 6 }, () => ditutup(50)), pegang(100, 400, "PEG")];
  const f10: FetcherGmgn = async (req) => { diminta.push({ q: req.query, tt: req.bertandaTangan, jalur: req.jalur }); return { http: 200, body: { code: 0, data: { list: [...isi, pegang(1, 0.1, "DEBU", { lik: 10 })], next: "" } } }; };
  _setelUlangAntreanUntukUji();
  const r = await nilaiDompetChainTick(undefined, { db, fetcher: f10, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "bsc", wallet: W10 }] });
  const v = vonisDompetChain("bsc", W10, db, KINI);
  uji("tick sukses: SATU panggilan holdings bertanda tangan (daftar jendela 40 hari, next kosong), alamat EVM huruf kecil, tanpa wallet_activity",
    r.status === "SELESAI" && diminta.length === 1 && diminta.every((x) => x.tt && x.jalur === JALUR_HOLDINGS && x.q.wallet_address === W10.toLowerCase() && x.q.chain === "bsc" && x.q.order_by === "last_active_timestamp") && v?.kontrak.cakupan.panggilan === 1, { r, diminta });
  uji("kontrak tersimpan: nilai posisi $400, belum +$300, terealisasi 6 × $50 = $300, UNTUNG, metode NILAI-POSISI-1",
    v?.kontrak.nilaiPosisiUsd === 400 && dekat(v.kontrak.belumTerealisasiUsd, 300) && dekat(v.kontrak.terealisasi30hUsd, 300) && v.kontrak.vonis === "UNTUNG" && v.kontrak.metodeVersi === "NILAI-POSISI-1", v?.kontrak);
  const b = db.prepare("SELECT metode_versi, terealisasi_usd, belum_usd, modal_usd, n_terjual FROM dompet_nilai_chain WHERE wallet = ?").get(W10.toLowerCase()) as Record<string, unknown>;
  uji("kolom DB: metode_versi, terealisasi_usd = terealisasi 40 h, belum_usd, modal_usd = modal terbuka, n_terjual", b.metode_versi === "NILAI-POSISI-1" && b.terealisasi_usd === 300 && b.belum_usd === 300 && b.modal_usd === 100 && b.n_terjual === 6, b);
  const a = antreDompetChain([{ chain: "bsc", wallet: W10.toLowerCase() }, { chain: "solana", wallet: W9 }], KINI + 4 * 3_600_000, db);
  uji("antre: wallet segar (< 24 jam) dilewati; wallet basi tetap antre", a.length === 1 && a[0]!.wallet === W9, a);
  // kontrak versi lama (BELI-SENDIRI-3) tetap terbaca & dijadwalkan ulang walau < 24 jam (lapis 1, sebelum wallet baru)
  const kLama = { ...kU, metodeVersi: "BELI-SENDIRI-3" as const, chain: "solana", wallet: "WLamaRugi", fetchedAt: KINI - 3_600_000, vonis: "RUGI" as const };
  simpanKontrak(db, kLama);
  const aL = antreDompetChain([{ chain: "solana", wallet: "WBaru" }, { chain: "solana", wallet: "WLamaRugi" }], KINI, db);
  uji("antre: kontrak BELI-SENDIRI-3 (1 jam) tetap dijadwalkan ulang, SESUDAH wallet yang belum pernah dinilai (kelompok sama)", aL.map((x) => x.wallet).join(",") === "WBaru,WLamaRugi", aL);
  const pL = penilaianDompet("solana", "WLamaRugi", db, KINI);
  uji("kontrak lama terbaca: metode BELI-SENDIRI-3, teks 'metode lama … menunggu penilaian ulang', nilai posisi null", pL.metode === "BELI-SENDIRI-3" && /metode lama BELI-SENDIRI-3/.test(pL.ringkas) && pL.angka?.nilaiPosisiUsd === null, pL);
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run("dompet_pilihan", JSON.stringify([{ chain: "bsc", wallet: "0xAAA", label: "x" }, { chain: "sol", wallet: "SoLwAlLeT" }]));
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run("dompet_roster", JSON.stringify({ a: { chain: "robinhood", wallet: "0xBBB" }, b: { chain: "arc", wallet: "0xCCC" } }));
  const kand0 = kandidatDompetChain(db);
  uji("kandidat kv: chain sol→solana, EVM huruf kecil, Solana apa adanya, chain tak didukung dibuang",
    kand0.length === 4 && kand0.some((k) => k.chain === "bsc" && k.wallet === "0xaaa" && k.prioritas === true) && kand0.some((k) => k.wallet === getConfig().dompetPilihan.wallets[0]!.wallet && k.prioritas === true) && kand0.some((k) => k.chain === "solana" && k.wallet === "SoLwAlLeT") && kand0.some((k) => k.chain === "robinhood" && k.wallet === "0xbbb"), kand0);
  await siapkanFomoWallet();
  const T0 = KINI, resmi = (t: string) => JSON.stringify([{ token: t, simbol: null, alertPada: T0, txPada: T0, ukuranAlert: 0, ukuranTx: 0, verifikasi: "fomoscan" }]);
  db.prepare("INSERT INTO kv (key, value) VALUES ('trader_inti', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(["IntiGuy"]));
  const ins = db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, ?, ?, 1, ?, ?, ?)");
  ins.run("lainGuy", "solana", "SolLainGuyWallet", resmi("a"), T0, T0);
  ins.run("IntiGuy", "bsc", "0xINTI", resmi("b"), T0, T0);
  db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at) VALUES ('robinhood', ?, ?, ?, ?)").run("0xtok1", "TOKA", T0, T0);
  const cocok = JSON.stringify([1, 2, 3].map((i) => ({ token: "0xtok1", simbol: "TOKA", alertPada: T0 + i * 1000 + 60_000, txPada: T0 + i * 1000, ukuranAlert: 100, ukuranTx: 100 })));
  ins.run("cocokGuy", "robinhood", "0xCOCOK", cocok, T0, T0);
  const kand = kandidatDompetChain(db);
  const iInti = kand.findIndex((k) => k.wallet === "0xinti"), iRoster = kand.findIndex((k) => k.wallet === "0xbbb"), iLain = kand.findIndex((k) => k.wallet === "SolLainGuyWallet");
  uji("kandidat: pilihan (kelompok 0) → handle inti (1) → roster Fomo (2) → fomo_wallet dipercaya lainnya (2); tingkat 'cocok' tidak",
    kand.length === 6 && iInti === 3 && iRoster === 4 && iLain === 5 && kand.map((k) => k.kelompok).join(",") === "0,0,0,1,2,2" && !kand.some((k) => k.wallet === "0xcocok"), kand);
}
_pakaiDbUntukUji(null);

// ── (11) bentuk respons salah → gagal, bukan "kosong lengkap" ──
console.log("(11) bentuk respons");
{
  const db11 = new Database(":memory:");
  jalankanMigrasiKe(db11);
  const W11 = "So1anaWa11et11";
  const lama11: KontrakBukti = { ...kU, chain: "solana", wallet: W11, fetchedAt: KINI - 3 * HARI };
  const opsi11 = (fetcher: FetcherGmgn) => ({ db: db11, fetcher, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "solana", wallet: W11 }] });
  for (const [nama, body] of [["data null", { code: 0, data: null }], ["list tidak ada", { code: 0, data: { next: "" } }]] as const) {
    db11.prepare("DELETE FROM dompet_nilai_chain").run();
    simpanKontrak(db11, lama11);
    _setelUlangAntreanUntukUji();
    const r = await nilaiDompetChainTick(undefined, opsi11(async () => ({ http: 200, body })));
    const b = db11.prepare("SELECT vonis, kontrak_json, gagal_terakhir FROM dompet_nilai_chain WHERE wallet = ?").get(W11) as { vonis: string; kontrak_json: string; gagal_terakhir: string | null };
    uji(`holdings ${nama} → GAGAL, kontrak UNTUNG lama tetap (bukan DATA_KURANG dengan $0)`, r.status === "GAGAL" && b.vonis === "UNTUNG" && b.kontrak_json === JSON.stringify(lama11) && /bentuk respons/.test(b.gagal_terakhir ?? ""), { r, b: { ...b, kontrak_json: undefined } });
  }
  db11.prepare("DELETE FROM dompet_nilai_chain").run();
  _setelUlangAntreanUntukUji();
  const r11 = await nilaiDompetChainTick(undefined, opsi11(async () => ({ http: 200, body: { code: 0, data: { list: [pegang(10, 99, "SAMPAH", { lik: 1 })], next: "" } } })));
  const b11 = db11.prepare("SELECT vonis, terealisasi_usd, modal_usd, belum_usd FROM dompet_nilai_chain WHERE wallet = ?").get(W11) as { vonis: string; terealisasi_usd: number | null; modal_usd: number | null; belum_usd: number | null };
  uji("hanya token sampah → SELESAI DATA_KURANG, nilai/terealisasi 0 (daftar diambil, memang kosong)", r11.status === "SELESAI" && b11.vonis === "DATA_KURANG" && b11.terealisasi_usd === 0 && b11.belum_usd === 0, b11);
}

// ── (12) ban di badan HTTP 200, jepit reset_at, penahan modul, ditahan/batal tanpa tulis ──
console.log("(12) ban & penahan");
{
  const db12 = new Database(":memory:");
  jalankanMigrasiKe(db12);
  const W12 = "So1anaWa11et12";
  const opsi12 = (fetcher: FetcherGmgn, kini = KINI, signal?: AbortSignal): [AbortSignal | undefined, OpsiTick] => [signal, { db: db12, fetcher, jedaMs: 0, tidur: async () => {}, kini: () => kini, bucket: false, kandidat: [{ chain: "solana", wallet: W12 }] }];
  _lepasBanHostUntukUji(HOST_GMGN);
  _setelUlangAntreanUntukUji();
  const r = await nilaiDompetChainTick(...opsi12(async () => ({ http: 200, body: { code: 429, error: "RATE_LIMIT_BANNED", reset_at: Math.floor(Date.now() / 1000) + 300 } })));
  uji("HTTP 200 dengan badan {code:429, RATE_LIMIT_BANNED, reset_at} → ban host terdaftar, BERHENTI", r.status === "BERHENTI" && isHostBanned(HOST_GMGN), r);
  _lepasBanHostUntukUji(HOST_GMGN);
  _setelUlangAntreanUntukUji();
  const sebelum = Date.now();
  await nilaiDompetChainTick(...opsi12(async () => ({ http: 429, body: { code: 429, error: "RATE_LIMIT_BANNED", reset_at: Date.now() + 600_000 } }), KINI + 2 * 3_600_000));
  const sampai = banHostSampai(HOST_GMGN);
  uji("reset_at dalam milidetik → ban dijepit ≤ 60 mnt", sampai > sebelum && sampai <= Date.now() + BAN_HOST_MAKS_MS, { sampai: new Date(sampai).toISOString() });
  _lepasBanHostUntukUji(HOST_GMGN);
  uji("daftarBanHost: reset yang sudah lewat diabaikan", daftarBanHost(HOST_GMGN, Date.now() - 1000) === 0 && !isHostBanned(HOST_GMGN));
  _setelUlangAntreanUntukUji();
  db12.prepare("DELETE FROM dompet_nilai_chain").run();
  let p = 0, pb = 0;
  const rc = await nilaiDompetChainTick(...opsi12(async () => { p++; return { http: 429, body: { code: 429 } }; }));
  const rd = await nilaiDompetChainTick(undefined, { db: db12, fetcher: async () => { pb++; return { http: 200, body: { code: 0, data: { list: [], next: "" } } }; }, jedaMs: 0, tidur: async () => {}, kini: () => KINI + 60_000, bucket: false, kandidat: [{ chain: "solana", wallet: "WalletLain12" }] });
  uji("3× 429 tanpa reset_at → modul diam 15 mnt: tick wallet LAIN berhenti tanpa memanggil GMGN", rc.status === "BERHENTI" && p === 3 && rd.status === "BERHENTI" && pb === 0 && /modul diam/.test(rd.pesan ?? ""), { rc, rd, p, pb });
  const re = await nilaiDompetChainTick(undefined, { db: db12, fetcher: async () => { pb++; return { http: 200, body: { code: 0, data: { list: [], next: "" } } }; }, jedaMs: 0, tidur: async () => {}, kini: () => KINI + 16 * 60_000, bucket: false, kandidat: [{ chain: "solana", wallet: "WalletLain12" }] });
  uji("sesudah 15 mnt modul jalan lagi (1 panggilan: daftar jendela kosong)", re.status === "SELESAI" && pb === 1, re);
  _setelUlangAntreanUntukUji();
  db12.prepare("DELETE FROM dompet_nilai_chain").run();
  const rf = await nilaiDompetChainTick(...opsi12(async () => { mulaiOrderLive(); return { http: 200, body: { code: 0, data: { list: [pegang(1, 100)], next: "hal2" } } }; }));
  selesaiOrderLive();
  const nf = (db12.prepare("SELECT COUNT(*) n FROM dompet_nilai_chain").get() as { n: number }).n;
  uji("order live di tengah wallet → BERHENTI tanpa catatGagal", rf.status === "BERHENTI" && nf === 0, { rf, nf });
  _setelUlangAntreanUntukUji();
  const ac = new AbortController();
  const rg = await nilaiDompetChainTick(...opsi12(async () => { ac.abort(); return { http: 200, body: { code: 0, data: { list: [pegang(1, 100)], next: "hal2" } } }; }, KINI, ac.signal));
  const ng = (db12.prepare("SELECT COUNT(*) n FROM dompet_nilai_chain").get() as { n: number }).n;
  uji("dibatalkan (bukan watchdog) di tengah wallet → BERHENTI tanpa menulis", rg.status === "BERHENTI" && ng === 0, { rg, ng });
}

// ── (13) jeda dari config nilaiDompet.jedaMs ──
console.log("(13) jeda config");
uji("JEDA_MS bawaan 30 dtk; config bawaan nilaiDompet {aktif: true, jedaMs: 30000}, tanpa relayerFomo", JEDA_MS === 30_000 && getConfig().nilaiDompet.aktif === true && getConfig().nilaiDompet.jedaMs === 30_000 && !("relayerFomo" in getConfig().nilaiDompet), getConfig().nilaiDompet);
uji("hanyaData.jobIzin bawaan memuat nilai-dompet-chain", getConfig().hanyaData.jobIzin.includes("nilai-dompet-chain"));
{
  const db13 = new Database(":memory:");
  jalankanMigrasiKe(db13);
  const cfgND = getConfig().nilaiDompet, lamaJeda = cfgND.jedaMs;
  cfgND.jedaMs = 7_777;
  try {
    _setelUlangAntreanUntukUji();
    const tidur13: number[] = [];
    const r = await nilaiDompetChainTick(undefined, { db: db13, fetcher: async (req) => ({ http: 200, body: { code: 0, data: { list: [ditutup(10)], next: req.query.cursor ? "" : "2" } } }), tidur: async (ms) => { tidur13.push(ms); }, kini: () => KINI, bucket: false, kandidat: [{ chain: "solana", wallet: "W13" }] });
    uji("tanpa opsi.jedaMs: jeda antar panggilan = config nilaiDompet.jedaMs (7.777 ms)", r.status === "SELESAI" && tidur13.length === 1 && tidur13[0] === 7_777, { r, tidur13 });
  } finally { cfgND.jedaMs = lamaJeda; }
}

// ── (14) penilaianDompet: SATU sumber kualitas per chain ──
console.log("(14) penilaianDompet");
{
  const db14 = new Database(":memory:");
  jalankanMigrasiKe(db14);
  const WU = "0xUntung", WR = "SolRugiWallet", WD = "0xDataKurang";
  simpanKontrak(db14, { ...kU, chain: "bsc", wallet: WU.toLowerCase(), fetchedAt: KINI - 3_600_000 });
  simpanKontrak(db14, { ...kR, chain: "solana", wallet: WR, fetchedAt: KINI - 3_600_000 });
  simpanKontrak(db14, { ...kD, chain: "bsc", wallet: WD.toLowerCase(), fetchedAt: KINI - 3_600_000 });
  const pU = penilaianDompet("bsc", WU, db14, KINI);
  uji("UNTUNG segar → bagus, label 'nilai posisi $X, untung belum dijual $Y, terealisasi 40 h $Z (tanpa token terbaik …)'",
    pU.vonis === "UNTUNG" && pU.bagus && pU.ikon === "✅" && pU.ringkas === "untung di bsc — nilai posisi $0, untung belum dijual +$0, terealisasi 40 h +$1,0 rb (tanpa token terbaik +$900)" && pU.angka?.jendelaHari === 40
    && pU.metode === "NILAI-POSISI-1" && pU.dicekPada === KINI - 3_600_000 && pU.angka?.nTokenTerjual === 10 && pU.angka?.nilaiPosisiUsd === 0, pU);
  uji("hasil BSC TIDAK berlaku di chain lain", penilaianDompet("robinhood", WU, db14, KINI).vonis === "BELUM_DINILAI" && !penilaianDompet("robinhood", WU, db14, KINI).bagus);
  const pK = penilaianDompet("bsc", WU, db14, KINI + 3 * HARI);
  uji("UNTUNG kedaluwarsa (> 48 jam) → BUKAN bagus, ikon ⌛, teks KEDALUWARSA", pK.vonis === "UNTUNG" && !pK.bagus && pK.kedaluwarsa && pK.ikon === "⌛" && /KEDALUWARSA/.test(pK.ringkas), pK);
  const pR = penilaianDompet("solana", WR, db14, KINI);
  uji("RUGI → bukan bagus, '📉 rugi di solana — nilai posisi …'", pR.vonis === "RUGI" && !pR.bagus && pR.label.startsWith("📉 rugi di solana — nilai posisi $0"), pR.label);
  const pD = penilaianDompet("bsc", WD, db14, KINI);
  uji("DATA_KURANG → 'belum ternilai' dengan alasan, bukan bagus", pD.vonis === "DATA_KURANG" && !pD.bagus && /^❔ belum ternilai di bsc \(data kurang: token dinilai 3/.test(pD.label), pD.label);
  const pB = penilaianDompet("robinhood", "0xTidakAda", db14, KINI);
  uji("tanpa baris → BELUM_DINILAI, angka null (bukan 0)", pB.vonis === "BELUM_DINILAI" && pB.label === "❔ belum dinilai di robinhood" && pB.angka === null && pB.dicekPada === null, pB);
  catatGagal(db14, "solana", "SolGagalSaja", "HTTP 502 /v1/user/wallet_holdings", KINI);
  const pG = penilaianDompet("solana", "SolGagalSaja", db14, KINI);
  uji("baris gagal tanpa kontrak → belum dinilai + kegagalan sumber TERLIHAT", pG.vonis === "BELUM_DINILAI" && /gagal: HTTP 502/.test(pG.ringkas) && pG.gagalTerakhir !== null, pG.ringkas);
  uji("chain tak didukung (arc) → belum dinilai, chain belum didukung", /chain arc belum didukung/.test(penilaianDompet("arc", "0x1", db14, KINI).ringkas));
  uji("UNTUNG_1_TOKEN → 🎯 bukan bagus, menyebut token terbaik", (() => { const p = susunPenilaian("solana", "W", { kontrak: kU1, umurMs: 0, kedaluwarsa: false, gagalTerakhir: null, gagalPada: null }); return p.ikon === "🎯" && !p.bagus && /BESAR \+\$5,0 rb/.test(p.ringkas) && /nilai posisi/.test(p.ringkas); })());
  uji("BELUM_JUAL_UNTUNG → ⏳ bukan bagus, 'untung belum dijual +$1,0 rb'", (() => { const p = susunPenilaian("solana", "W", { kontrak: kB, umurMs: 0, kedaluwarsa: false, gagalTerakhir: null, gagalPada: null }); return p.ikon === "⏳" && !p.bagus && /untung belum dijual \+\$1,0 rb/.test(p.ringkas); })());
  { const lama2: KontrakBukti = { ...kU, periodeHari: 30 }; delete (lama2 as { jendelaHari?: number }).jendelaHari;
    const p2 = susunPenilaian("solana", "W", { kontrak: lama2, umurMs: 0, kedaluwarsa: false, gagalTerakhir: null, gagalPada: null });
    uji("kontrak NILAI-POSISI-1 dua daftar lama (tanpa jendelaHari, periode 30) tetap terbaca: 'terealisasi 30 h', angka.jendelaHari 30", /terealisasi 30 h \+\$1,0 rb/.test(p2.ringkas) && p2.angka?.jendelaHari === 30, p2.ringkas); }
  uji("belum terealisasi tak diketahui → '?' (bukan +$0)", /untung belum dijual \?/.test(susunPenilaian("solana", "W", { kontrak: { ...kR, belumTerealisasiUsd: null }, umurMs: 0, kedaluwarsa: false, gagalTerakhir: null, gagalPada: null }).ringkas));
  uji("DB tak terbaca → BELUM_DINILAI (tidak melempar)", (() => { const rusak = new Database(":memory:"); return penilaianDompet("solana", "X", rusak, KINI).vonis === "BELUM_DINILAI"; })());
}

// ── (15) anggaran per wallet, watchdog, prioritas antre, kandidat pra-pump ──
console.log("(15) anggaran, watchdog, prioritas, kandidat pra-pump");
{
  const db15 = new Database(":memory:");
  jalankanMigrasiKe(db15);
  uji("anggaranPanggilan: jeda 60 dtk → 0,8 × 50 mnt ÷ ±63 dtk ≥ 36 panggilan; jeda 0 → ≥ 10", anggaranPanggilan(60_000) >= 36 && anggaranPanggilan(0) >= 10 && BATAS_TICK_MS === 50 * 60_000, anggaranPanggilan(60_000));
  _setelUlangAntreanUntukUji();
  let p = 0;
  const r = await nilaiDompetChainTick(undefined, { db: db15, fetcher: async () => { p++; return { http: 200, body: { code: 0, data: { list: [pegang(1, 100)], next: `h${p}` } } }; },
    jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "solana", wallet: "W15a" }], maksPanggilan: 3 });
  const v = vonisDompetChain("solana", "W15a", db15, KINI);
  uji("anggaran habis (3 panggilan, semua token aktif 5 hari lalu) → SELESAI, jendela dipersempit ke 5 hari < 7 → DATA_KURANG, kontrak tersimpan",
    r.status === "SELESAI" && p === 3 && v?.kontrak.vonis === "DATA_KURANG" && v.kontrak.lengkapHalaman === false && v.kontrak.cakupan.jendela?.berhenti === "anggaran" && v.kontrak.cakupan.jendela.halaman === 3
    && v.kontrak.dataCukup.alasan.some((a) => /anggaran panggilan habis\): jendela 5\.0 hari/.test(a)), { r, p, alasan: v?.kontrak.dataCukup.alasan });
  _setelUlangAntreanUntukUji();
  const ac = new AbortController();
  const kand = [{ chain: "solana", wallet: "WalletBesarA" }, { chain: "solana", wallet: "WalletB" }];
  const dipanggil: string[] = [];
  const rc = await nilaiDompetChainTick(ac.signal, { db: db15, fetcher: async (req) => { dipanggil.push(String(req.query.wallet_address)); ac.abort(new Error("watchdog nilai-dompet-chain: tick > 1800000 ms")); return { http: 200, body: { code: 0, data: { list: [pegang(1, 100)], next: "lagi" } } }; },
    jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: kand });
  const g = db15.prepare("SELECT gagal_terakhir, gagal_pada FROM dompet_nilai_chain WHERE wallet = 'WalletBesarA'").get() as { gagal_terakhir: string | null; gagal_pada: number | null } | undefined;
  _setelUlangAntreanUntukUji();
  const rd = await nilaiDompetChainTick(undefined, { db: db15, fetcher: async (req) => { dipanggil.push(String(req.query.wallet_address)); return { http: 200, body: { code: 0, data: { list: [], next: "" } } }; },
    jedaMs: 0, tidur: async () => {}, kini: () => KINI + 60_000, bucket: false, kandidat: kand });
  uji("watchdog membatalkan → 'dibatalkan watchdog' tercatat; tick berikutnya menilai WalletB",
    rc.status === "BERHENTI" && /dibatalkan watchdog/.test(g?.gagal_terakhir ?? "") && g?.gagal_pada === KINI && rd.status === "SELESAI" && rd.wallet === "WalletB" && dipanggil.at(-1) === "WalletB", { rc, g, rd, dipanggil });
  simpanKontrak(db15, { ...kU, chain: "solana", wallet: "WUntungBasi", fetchedAt: KINI - 30 * 3_600_000 });
  simpanKontrak(db15, { ...kR, chain: "solana", wallet: "WRugiBasi", fetchedAt: KINI - 40 * 3_600_000 });
  const a = antreDompetChain([{ chain: "solana", wallet: "WBaru1" }, { chain: "solana", wallet: "WRugiBasi" }, { chain: "solana", wallet: "WUntungBasi" }, { chain: "solana", wallet: "WPilihanBaru", prioritas: true }], KINI, db15);
  uji("bagusDompetChain = penilaianDompet().bagus: UNTUNG 30 jam ya, 50 jam tidak, RUGI tidak, chain lain tidak",
    bagusDompetChain("solana", "WUntungBasi", db15, KINI) === penilaianDompet("solana", "WUntungBasi", db15, KINI).bagus && bagusDompetChain("solana", "WUntungBasi", db15, KINI)
    && !bagusDompetChain("solana", "WUntungBasi", db15, KINI + 20 * 3_600_000) && !bagusDompetChain("solana", "WRugiBasi", db15, KINI) && !bagusDompetChain("bsc", "WUntungBasi", db15, KINI));
  uji("antre (kandidat tanpa kelompok): pilihan dulu, lalu belum dinilai, lalu paling basi (RUGI 40 jam sebelum UNTUNG 30 jam)", a.map((x) => x.wallet).join(",") === "WPilihanBaru,WBaru1,WRugiBasi,WUntungBasi", a);
  const insS = db15.prepare("INSERT INTO dompet_skor (chain, wallet, kelas, skor, as_of) VALUES (?, ?, ?, ?, ?)");
  insS.run("solana", "SolInsider15", "INSIDER", 0.9, KINI); insS.run("bsc", "0xalpha15", "ALPHA", 0.5, KINI); insS.run("solana", "SolBiasa15", "BIASA", 0.1, KINI);
  _resetCachePraPumpUntukUji();
  const kd = kandidatDompetChain(db15);
  uji("kandidat: dompet_skor INSIDER/ALPHA ikut dinilai (kelompok 3), BIASA tidak", kd.some((k) => k.wallet === "SolInsider15" && k.kelompok === KELOMPOK_ANTRE.PRA_PUMP) && kd.some((k) => k.chain === "bsc" && k.wallet === "0xalpha15") && !kd.some((k) => k.wallet === "SolBiasa15"), kd);
}

// ── (15b) URUTAN PRIORITAS ANTRE (perintah pemilik 3 Okt 2026) ──
console.log("(15b) prioritas antre: pilihan boss → trader conviction utama → roster Fomo → INSIDER/ALPHA/pembeli-dasar");
{
  const db16 = new Database(":memory:");
  jalankanMigrasiKe(db16);
  _pakaiDbUntukUji(db16);
  await siapkanFomoWallet();
  const kv = (k: string, v: unknown) => db16.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, JSON.stringify(v));
  kv("dompet_pilihan", [{ chain: "solana", wallet: "SolPilihanLama" }, { chain: "solana", wallet: "SolPilihanBaru" }]);
  kv("dompet_roster", [{ chain: "solana", wallet: "SolRosterBasi" }, { chain: "solana", wallet: "SolRosterBaru" }, { chain: "solana", wallet: "SolRosterLama" }, { chain: "solana", wallet: "SolRosterSegar" }, { chain: "solana", wallet: "SolKelasDiRoster" }]);
  kv("trader_kelas", { kelasGuy: { kelas: "A" } });
  kv("trader_inti", ["@IntiGuy2"]);
  const T0 = KINI, resmi = (t: string) => JSON.stringify([{ token: t, simbol: null, alertPada: T0, txPada: T0, ukuranAlert: 0, ukuranTx: 0, verifikasi: "fomoscan" }]);
  const ins = db16.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, ?, ?, 1, ?, ?, ?)");
  ins.run("kelasGuy", "solana", "SolKelasDiRoster", resmi("c"), T0, T0); // juga di roster → kelompok conviction (kelompok terkecil menang)
  ins.run("IntiGuy2", "solana", "SolInti2", resmi("d"), T0, T0);
  ins.run("biasaGuy", "solana", "SolFomoBiasa", resmi("e"), T0, T0);
  db16.prepare("INSERT INTO dompet_skor (chain, wallet, kelas, skor, as_of) VALUES (?, ?, ?, ?, ?)").run("solana", "SolInsider16", "INSIDER", 0.9, KINI);
  _resetCachePraPumpUntukUji();
  simpanKontrak(db16, { ...kU, chain: "solana", wallet: "SolPilihanLama", fetchedAt: KINI - 30 * 3_600_000 });
  simpanKontrak(db16, { ...kU, chain: "solana", wallet: "SolRosterBasi", fetchedAt: KINI - 50 * 3_600_000 });
  simpanKontrak(db16, { ...kU, metodeVersi: "BELI-SENDIRI-3" as const, chain: "solana", wallet: "SolRosterLama", fetchedAt: KINI - 2 * 3_600_000 });
  simpanKontrak(db16, { ...kU, chain: "solana", wallet: "SolRosterSegar", fetchedAt: KINI - 2 * 3_600_000 });
  const kd = kandidatDompetChain(db16);
  const a = antreDompetChain(kd, KINI, db16);
  const cfgPilihan = new Set(getConfig().dompetPilihan.wallets.map((w) => w.wallet)); // pilihan dari config ikut kelompok 0 (tidak diuji di sini)
  const urut = a.filter((x) => !cfgPilihan.has(x.wallet)).map((x) => `${x.kelompok}:${x.wallet}`).join(" ");
  console.log(`    antre: ${urut}`);
  uji("kandidat: wallet roster milik handle trader_kelas masuk kelompok CONVICTION (bukan roster); fomo_wallet biasa di kelompok ROSTER_FOMO",
    kd.find((k) => k.wallet === "SolKelasDiRoster")?.kelompok === KELOMPOK_ANTRE.CONVICTION && kd.find((k) => k.wallet === "SolInti2")?.kelompok === KELOMPOK_ANTRE.CONVICTION
    && kd.find((k) => k.wallet === "SolFomoBiasa")?.kelompok === KELOMPOK_ANTRE.ROSTER_FOMO && kd.find((k) => k.wallet === "SolPilihanBaru")?.prioritas === true, kd);
  uji("antre: kelompok 0 → 1 → 2 → 3; di dalam kelompok belum dinilai dulu, lalu metode lama, lalu paling basi; segar < 24 jam dilewati",
    urut === "0:SolPilihanBaru 0:SolPilihanLama 1:SolKelasDiRoster 1:SolInti2 2:SolRosterBaru 2:SolFomoBiasa 2:SolRosterLama 2:SolRosterBasi 3:SolInsider16", urut);
  const r = await nilaiDompetChainTick(undefined, { db: db16, fetcher: async () => ({ http: 200, body: { code: 0, data: { list: [], next: "" } } }), jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false });
  uji("tick memakai urutan itu: wallet pertama yang dinilai = pilihan boss yang belum pernah dinilai", r.status === "SELESAI" && r.wallet === "SolPilihanBaru", r);
  _pakaiDbUntukUji(null);
}

// ── (16) bentuk lama ringkasWallet({token, lengkapHalaman}) tetap jalan (dipakai uji konsumen) ──
console.log("(16) bentuk masukan lama");
{
  const k = ringkasWallet({ chain: "bsc", wallet: "0xw", fetchedAt: KINI, lengkapHalaman: true, token: Array.from({ length: 10 }, () => ditutup(100)), kejadian: new Map() });
  uji("{token, lengkapHalaman, kejadian} → satu daftar sebagai terbuka & aktif 30 hari: UNTUNG +$1.000", k.vonis === "UNTUNG" && dekat(k.terealisasi30hUsd, 1000) && k.nilaiPosisiUsd === 0, k);
  const kt = ringkasWallet({ chain: "bsc", wallet: "0xw", fetchedAt: KINI, lengkapHalaman: false, token: Array.from({ length: 10 }, () => ditutup(100)) });
  uji("lengkapHalaman=false → DATA_KURANG", kt.vonis === "DATA_KURANG", kt.dataCukup.alasan);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
