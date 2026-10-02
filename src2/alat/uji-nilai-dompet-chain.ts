// UJI NILAI DOMPET PER CHAIN — metode BELI-SENDIRI-3 (3 Okt 2026; uji BELI-SENDIRI-2 dipertahankan bila masih relevan): npx tsx src2/alat/uji-nilai-dompet-chain.ts
// Tanpa jaringan: semua panggilan GMGN lewat fetcher tiruan yang disuntik. DB = SQLite in-memory dengan semua migrasi (termasuk 166).
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { isHostBanned, _lepasBanHostUntukUji, banHostSampai, daftarBanHost, BAN_HOST_MAKS_MS } from "../util/http.js";
import { mulaiOrderLive, selesaiOrderLive } from "../util/jalurLive.js";
import { getConfig } from "../config.js";
import {
  kategoriToken, nilaiTokenBersih, nilaiTokenCampuran, ringkasWallet, ambilHoldings, ambilKejadian, nilaiDompetChainTick, vonisDompetChain,
  simpanKontrak, kandidatDompetChain, antreDompetChain, _setelUlangAntreanUntukUji, HOST_GMGN, JALUR_HOLDINGS, JALUR_AKTIVITAS,
  penilaianDompet, susunPenilaian, siapkanFomoWallet, catatGagal, JEDA_MS, anggaranPanggilan, _resetCachePraPumpUntukUji, BATAS_TICK_MS, bagusDompetChain,
  MAKS_HALAMAN_HOLDINGS, MIN_TOKEN_TERJUAL_USULAN, KEBIJAKAN_ATRIBUSI, rekonsiliasiKejadian, campuranDebu, GagalKejadianTetap,
  METODE_VERSI, RELAYER_FOMO_BAWAAN, klasifikasiToken, petakanRelayer, ambilTransferMasukWallet, relayerChain, tokenTanpaLikuiditas, agregatKosong, MAKS_HALAMAN_TRANSFER_WALLET,
  jalurKejadian, statusLikuiditas, tokenQuote, MAKS_HALAMAN_HOLDINGS_AIRDROP, PORSI_ANGGARAN_TICK, bobotJalur,
  type TokenHoldings, type Kejadian, type FetcherGmgn, type PermintaanGmgn, type OpsiAmbil, type KontrakBukti, type OpsiTick,
} from "../belajar/nilaiDompetChain.js";

let lulus = 0, gagal = 0, nomor = 0;
const uji = (nama: string, ok: boolean, d?: unknown) => {
  nomor++;
  if (ok) { lulus++; console.log(`  ✓ ${nomor}. ${nama}`); }
  else { gagal++; console.log(`  ✗ ${nomor}. ${nama}`, JSON.stringify(d)?.slice(0, 600)); }
};
const dekat = (a: number | null | undefined, b: number, eps = 1e-6) => a !== null && a !== undefined && Math.abs(a - b) <= eps;

const HARI = 86_400_000;
const KINI = Date.parse("2026-10-03T00:00:00Z");
let urut = 0;
/** Token holdings tiruan (angka string seperti GMGN). */
function tok(o: {
  sym?: string; beli?: number; tin?: number; tinAmt?: number; dibeli?: number; biaya?: number; fee?: number; dijual?: number; hasil?: number; sfee?: number; jualN?: number;
  saldo?: number; usd?: number | null; tout?: number; rp?: number; up?: number; mulai?: number; akhir?: number; harga?: number | null; ca?: string;
  /** likuiditas pool USD (bawaan $50 rb; null = field tidak ada) — BELI-SENDIRI-3 */ lik?: number | null; honeypot?: boolean; tinCost?: number;
}): TokenHoldings {
  urut++;
  return {
    balance: String(o.saldo ?? 0), usd_value: o.usd === null ? undefined : String(o.usd ?? 0),
    history_bought_amount: String(o.dibeli ?? 0), history_bought_cost: String(o.biaya ?? 0), history_bought_fee: String(o.fee ?? 0),
    ...(o.tinCost !== undefined ? { history_transfer_in_cost: String(o.tinCost) } : {}),
    history_transfer_in_amount: String(o.tinAmt ?? (o.tin ? 1000 : 0)), history_sold_amount: String(o.dijual ?? 0), history_sold_income: String(o.hasil ?? 0),
    history_sold_fee: String(o.sfee ?? 0), history_transfer_out_amount: String(o.tout ?? 0),
    history_total_buys: o.beli ?? 0, history_total_sells: o.jualN ?? (o.dijual ? 1 : 0), history_total_transfer_ins: o.tin ?? 0, history_total_transfer_outs: o.tout ? 1 : 0,
    realized_profit: String(o.rp ?? 0), unrealized_profit: String(o.up ?? 0),
    start_holding_at: o.mulai ?? Math.floor((KINI - 10 * HARI) / 1000), end_holding_at: o.akhir ?? 0,
    token: {
      token_address: o.ca ?? `TOK${urut}`, symbol: o.sym ?? `T${urut}`, price: o.harga === null ? undefined : String(o.harga ?? 0),
      ...(o.lik === null ? {} : { liquidity: String(o.lik ?? 50_000) }), ...(o.honeypot !== undefined ? { is_honeypot: o.honeypot } : {}),
    },
  };
}
/** Token bersih terjual penuh dengan untung tertentu (modal 100). */
const terjual = (untung: number, sym?: string) => tok({ sym, beli: 1, dibeli: 100, biaya: 100, dijual: 100, hasil: 100 + untung, rp: untung, mulai: Math.floor((KINI - 5 * HARI) / 1000), akhir: Math.floor((KINI - 4 * HARI) / 1000) });
const kj = (timestamp: number, event_type: Kejadian["event_type"], token_amount: number, cost_usd = 0): Kejadian => ({ timestamp, event_type, token_amount, cost_usd });

// ── (1) fixture Astra: beli 10 $100 → jual 10 $200 → BARU transfer masuk 90 ──
console.log("(1) urutan waktu: transfer sesudah jual tidak mengubah untung");
const h1 = nilaiTokenCampuran([kj(1, "buy", 10, 100), kj(2, "sell", 10, 200), kj(3, "transfer_in", 90)], 1);
uji("terealisasi sendiri = +$100, transfer sesudahnya tidak memotong", h1.status === "DINILAI" && dekat(h1.terealisasiUsd, 100) && h1.terjual, h1);
uji("sisa sendiri 0 (belum = 0), sisa asing 90; kebijakan tercatat", dekat(h1.sisaSendiri.qty, 0) && dekat(h1.sisaAsing, 90) && h1.belumUsd === 0 && h1.kebijakan === KEBIJAKAN_ATRIBUSI, h1);
// masukan tak berurutan → diurutkan timestamp
const h1b = nilaiTokenCampuran([kj(3, "transfer_in", 90), kj(2, "sell", 10, 200), kj(1, "buy", 10, 100)], 1);
uji("masukan acak diurutkan timestamp → hasil sama +$100", dekat(h1b.terealisasiUsd, 100), h1b);

// ── (2) transfer masuk 50 → beli 50 $50 → jual 50 $100 ──
console.log("(2) porsi saat kejadian");
const h2 = nilaiTokenCampuran([kj(1, "transfer_in", 50), kj(2, "buy", 50, 50), kj(3, "sell", 50, 100)], 2);
uji("porsi 0,5 → terealisasi +$25", h2.status === "DINILAI" && dekat(h2.terealisasiUsd, 25), h2);
uji("sisa sendiri 25 unit biaya $25, asing 25; belum = 25×2 − 25 = +$25", dekat(h2.sisaSendiri.qty, 25) && dekat(h2.sisaSendiri.biaya, 25) && dekat(h2.sisaAsing, 25) && dekat(h2.belumUsd, 25), h2);
uji("modal = biaya beli sendiri $50", dekat(h2.modalUsd, 50), h2);

// ── (3) jual melebihi persediaan terlacak ──
console.log("(3) persediaan awal tak terlacak");
const h3 = nilaiTokenCampuran([kj(1, "buy", 10, 10), kj(2, "sell", 50, 500)], 1);
uji("jual 50 > persediaan 10 → TAK_LENGKAP", h3.status === "TAK_LENGKAP" && /tak terlacak/.test(h3.alasan ?? ""), h3);
const k3 = ringkasWallet({ chain: "solana", wallet: "W3", fetchedAt: KINI, lengkapHalaman: true, token: [tok({ beli: 1, tin: 1, rp: 9000 })], kejadian: new Map([[`TOK${urut}`, [kj(1, "buy", 10, 10), kj(2, "sell", 50, 500)]]]) });
uji("ringkasWallet: token TAK_LENGKAP tidak dinilai (campuranTakLengkap 1, nTokenDinilai 0, terealisasi & modal null — bukan 0, bukan +$490)",
  k3.cakupan.campuranTakLengkap === 1 && k3.nTokenDinilai === 0 && k3.terealisasiUsd === null && k3.modalUsd === null && k3.vonis === "DATA_KURANG", k3);
const b3 = nilaiTokenBersih(tok({ beli: 1, dibeli: 100, biaya: 100, dijual: 1000, hasil: 5000 }));
uji("token bersih jual 10× beli (persediaan tak berlabel, kasus SOL Quanterty) → TAK_LENGKAP", b3.status === "TAK_LENGKAP", b3);

// ── (4) transfer keluar unit sendiri ──
console.log("(4) transfer keluar bukan rugi");
const h4 = nilaiTokenCampuran([kj(1, "buy", 10, 100), kj(2, "transfer_out", 5)], 3);
uji("campuran: transfer keluar 5 dari 10 → biaya $50 keluar sampel, terealisasi 0 (bukan −$50), modal $50, belum 5×3 − 50 = −$35",
  h4.status === "DINILAI" && dekat(h4.terealisasiUsd, 0) && dekat(h4.biayaTransferKeluarUsd, 50) && dekat(h4.modalUsd, 50) && dekat(h4.belumUsd, -35) && !h4.terjual, h4);
const h4b = nilaiTokenCampuran([kj(1, "transfer_in", 10), kj(2, "buy", 10, 100), kj(3, "transfer_out", 10)], 3);
uji("campuran: transfer keluar dibagi menurut porsi (5 sendiri, biaya $50)", dekat(h4b.biayaTransferKeluarUsd, 50) && dekat(h4b.sisaSendiri.qty, 5) && dekat(h4b.sisaAsing, 5), h4b);
const t4 = tok({ beli: 1, dibeli: 100, biaya: 200, tout: 50, saldo: 50, usd: 150 });
const b4 = nilaiTokenBersih(t4);
uji("bersih: transfer keluar 50/100 → biaya $100 keluar sampel, modal $100, terealisasi 0, belum 150 − 100 = +$50",
  b4.status === "DINILAI" && dekat(b4.biayaTransferKeluarUsd, 100) && dekat(b4.modalUsd, 100) && dekat(b4.terealisasiUsd, 0) && dekat(b4.belumUsd, 50), b4);
const k4 = ringkasWallet({ chain: "bsc", wallet: "0xw4", fetchedAt: KINI, lengkapHalaman: true, token: [t4], kejadian: new Map() });
uji("cakupan.transferKeluarSendiri tercatat (1 token, $100)", k4.cakupan.transferKeluarSendiri.nToken === 1 && dekat(k4.cakupan.transferKeluarSendiri.biayaUsd, 100), k4.cakupan);

// ── (5) kategori, transfer saja dikeluarkan, biaya rata-rata, halaman terpotong ──
console.log("(5) kategori, biaya rata-rata, halaman");
const tBersih = tok({ sym: "BRS", beli: 2, dibeli: 100, biaya: 90, fee: 10, dijual: 40, hasil: 80, sfee: 2, saldo: 60, usd: 120 });
const tTransfer = tok({ sym: "TRF", tin: 1, rp: 50_000, saldo: 1000, usd: 900 });
const tCampur = tok({ sym: "CMP", beli: 1, tin: 1, rp: 100 });
const tKosong = tok({ sym: "KSG" });
uji("kategoriToken: bersih / transferSaja / campuran / kosong",
  kategoriToken(tBersih) === "bersih" && kategoriToken(tTransfer) === "transferSaja" && kategoriToken(tCampur) === "campuran" && kategoriToken(tKosong) === "kosong");
const b5 = nilaiTokenBersih(tBersih);
uji("bersih: terealisasi = (80 − 2) − 100×40/100 = +$38; belum = 120 − 100×60/100 = +$60; modal $100", dekat(b5.terealisasiUsd, 38) && dekat(b5.belumUsd, 60) && dekat(b5.modalUsd, 100) && b5.terjual, b5);
const k5 = ringkasWallet({ chain: "solana", wallet: "W5", fetchedAt: KINI, lengkapHalaman: true, token: [tBersih, tTransfer, tCampur, tKosong], kejadian: new Map() });
uji("transfer saja dikeluarkan ($50 rb realized GMGN tidak ikut), campuran di bawah ambang tidak diambil", k5.nTokenDinilai === 1 && dekat(k5.terealisasiUsd, 38) && k5.cakupan.transferSajaTerlihat === 1
  && k5.cakupan.campuranTidakDiambil === 1 && k5.cakupan.campuranDiBawahAmbang === 1 && k5.cakupan.kosong === 1 && /hide_airdrop/.test(k5.cakupan.catatan), k5.cakupan);
const sepuluh = Array.from({ length: 10 }, () => terjual(100));
const k5b = ringkasWallet({ chain: "solana", wallet: "W5b", fetchedAt: KINI, lengkapHalaman: false, token: sepuluh, kejadian: new Map() });
uji("halaman terpotong → DATA_KURANG walau 10 token untung", k5b.vonis === "DATA_KURANG" && !k5b.lengkapHalaman && k5b.dataCukup.alasan.some((a) => /terpotong/.test(a)), k5b);
_setelUlangAntreanUntukUji();
const oUji = (fetcher: FetcherGmgn): OpsiAmbil => ({ fetcher, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false });
let panggilTerpotong = 0;
const hTerpotong = await ambilHoldings("solana", "W5c", oUji(async () => { panggilTerpotong++; return { http: 200, body: { code: 0, data: { list: [tok({ beli: 1 })], next: `c${panggilTerpotong}` } } }; }));
uji(`ambilHoldings berhenti di ${MAKS_HALAMAN_HOLDINGS} halaman → lengkap=false`, !hTerpotong.lengkap && panggilTerpotong === MAKS_HALAMAN_HOLDINGS && hTerpotong.token.length === MAKS_HALAMAN_HOLDINGS, { panggilTerpotong, lengkap: hTerpotong.lengkap });

// ── (6) harga hilang ──
console.log("(6) harga hilang → null, bukan 0");
const b6 = nilaiTokenBersih(tok({ beli: 1, dibeli: 100, biaya: 100, saldo: 100, usd: null, harga: null }));
uji("bersih masih dipegang tanpa usd_value & harga → belumUsd null", b6.status === "DINILAI" && b6.belumUsd === null, b6);
const b6b = nilaiTokenBersih(tok({ beli: 1, dibeli: 100, biaya: 100, saldo: 100, usd: null, harga: 3 }));
uji("usd_value hilang tapi harga ada → saldo × harga − biaya = +$200", dekat(b6b.belumUsd, 200), b6b);
const h6 = nilaiTokenCampuran([kj(1, "buy", 10, 100)], null);
uji("campuran tanpa harga kini & masih pegang → belumUsd null", h6.status === "DINILAI" && h6.belumUsd === null, h6);
const k6 = ringkasWallet({ chain: "solana", wallet: "W6", fetchedAt: KINI, lengkapHalaman: true, token: [tok({ beli: 1, dibeli: 100, biaya: 100, saldo: 100, usd: null, harga: null })], kejadian: new Map() });
uji("ringkas: hanya token tanpa harga → belumTerealisasiUsd null + belumTanpaHarga 1", k6.belumTerealisasiUsd === null && k6.belumTanpaHarga === 1, k6);
const k6b = ringkasWallet({ chain: "solana", wallet: "W6b", fetchedAt: KINI, lengkapHalaman: true, token: [tok({ beli: 1, dibeli: 100, biaya: 100, saldo: 100, usd: null, harga: null }), tBersih], kejadian: new Map() });
uji("ringkas: jumlahkan yang ada (+$60) + flag 1 tanpa harga", dekat(k6b.belumTerealisasiUsd, 60) && k6b.belumTanpaHarga === 1 && k6b.alasan.some((a) => /tanpa harga/.test(a)), k6b);

// ── (7) vonis & konsentrasi ──
console.log("(7) vonis & konsentrasi");
const rk = (token: TokenHoldings[], lengkap = true) => ringkasWallet({ chain: "solana", wallet: "W7", fetchedAt: KINI, lengkapHalaman: lengkap, token, kejadian: new Map() });
const kU = rk(Array.from({ length: 10 }, () => terjual(100)));
uji("10 token +$100 → UNTUNG, menang 100 %, tanpa terbaik +$900", kU.vonis === "UNTUNG" && kU.menangPct === 100 && dekat(kU.tanpaTerbaikUsd, 900) && kU.dataCukup.ok, kU);
const kU1 = rk([terjual(5000, "BESAR"), ...Array.from({ length: 9 }, () => terjual(-100))]);
uji("1 token +$5000 & 9 × −$100 → UNTUNG_1_TOKEN (bukan dibuang), porsiTerbesar 1, tanpa terbaik −$900",
  kU1.vonis === "UNTUNG_1_TOKEN" && kU1.terbesar?.simbol === "BESAR" && dekat(kU1.porsiTerbesar, 1) && dekat(kU1.tanpaTerbaikUsd, -900) && dekat(kU1.menangPct, 10), kU1);
const kB = rk([...Array.from({ length: 10 }, () => terjual(-10)), tok({ beli: 1, dibeli: 100, biaya: 100, saldo: 100, usd: 1100 })]);
uji("terealisasi −$100 tapi pegang +$1000 → BELUM_JUAL_UNTUNG", kB.vonis === "BELUM_JUAL_UNTUNG" && dekat(kB.belumTerealisasiUsd, 1000) && dekat(kB.terealisasiUsd, -100), kB);
const kR = rk(Array.from({ length: 10 }, () => terjual(-100)));
uji("10 token −$100 → RUGI", kR.vonis === "RUGI" && kR.menangPct === 0, kR);
const kD = rk([terjual(100), terjual(100), terjual(100)]);
uji(`3 token terjual < ${MIN_TOKEN_TERJUAL_USULAN} → DATA_KURANG, ambang ditandai USULAN`, kD.vonis === "DATA_KURANG" && !kD.dataCukup.ok && /USULAN/.test(kD.dataCukup.ambang.status), kD.dataCukup);
uji("kontrak: metodeVersi, periode, holdMedianJam 24 jam, dibuka30h 10 token", kU.metodeVersi === "BELI-SENDIRI-3" && METODE_VERSI === "BELI-SENDIRI-3" && /tx30d/.test(kU.periode) && dekat(kU.holdMedianJam, 24) && kU.dibuka30h.n === 10 && dekat(kU.dibuka30h.terealisasiUsd, 1000), kU);
const kLama = rk([tok({ beli: 1, dibeli: 100, biaya: 100, dijual: 100, hasil: 200, mulai: Math.floor((KINI - 60 * HARI) / 1000) }), ...Array.from({ length: 9 }, () => terjual(10))]);
uji("dibuka30h hanya posisi dimulai ≤ 30 hari (9 dari 10)", kLama.dibuka30h.n === 9 && dekat(kLama.dibuka30h.terealisasiUsd, 90), kLama.dibuka30h);

// ── (8) 429 ber-reset_at di tengah wallet ──
console.log("(8) 429 RATE_LIMIT_BANNED: ban host, tick berhenti, hasil lama tetap");
const db = new Database(":memory:");
jalankanMigrasiKe(db);
_pakaiDbUntukUji(db);
const W8 = "So1anaWa11etAbc";
const lama: KontrakBukti = { ...kU, chain: "solana", wallet: W8, fetchedAt: KINI - 3 * HARI };
simpanKontrak(db, lama);
_setelUlangAntreanUntukUji();
const resetAt = Math.floor(Date.now() / 1000) + 600;
let p8 = 0;
const f8: FetcherGmgn = async (req) => {
  p8++;
  if (req.jalur === JALUR_HOLDINGS && !req.query.cursor) return { http: 200, body: { code: 0, data: { list: [terjual(10)], next: "hal2" } } };
  return { http: 429, body: { code: 429, error: "RATE_LIMIT_BANNED", reset_at: resetAt } };
};
const r8 = await nilaiDompetChainTick(undefined, { db, fetcher: f8, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "sol", wallet: W8 }] });
uji("tick BERHENTI dan host GMGN terdaftar di-ban (seluruh bot mundur)", r8.status === "BERHENTI" && isHostBanned(HOST_GMGN) && p8 === 2, { r8, p8 });
const baris8 = db.prepare("SELECT * FROM dompet_nilai_chain WHERE chain = 'solana' AND wallet = ?").get(W8) as { kontrak_json: string; fetched_at: number; gagal_terakhir: string | null; gagal_pada: number | null; vonis: string };
uji("hasil lama tetap (kontrak & fetched_at), gagal_terakhir/gagal_pada terisi", baris8.kontrak_json === JSON.stringify(lama) && baris8.fetched_at === KINI - 3 * HARI && /429/.test(baris8.gagal_terakhir ?? "") && baris8.gagal_pada === KINI && baris8.vonis === "UNTUNG", baris8);
const v8 = vonisDompetChain("sol", W8, db, KINI);
uji("vonisDompetChain: kontrak lama + kedaluwarsa terlihat (umur 3 hari)", !!v8 && v8.kedaluwarsa && v8.umurMs === 3 * HARI && v8.kontrak.vonis === "UNTUNG" && /429/.test(v8.gagalTerakhir ?? ""), v8 && { ...v8, kontrak: undefined });
let p8b = 0;
const r8b = await nilaiDompetChainTick(undefined, { db, fetcher: async () => { p8b++; return { http: 200, body: { code: 0, data: { list: [], next: "" } } }; }, jedaMs: 0, tidur: async () => {}, kini: () => KINI + 2 * 3_600_000, bucket: false, kandidat: [{ chain: "solana", wallet: W8 }] });
const baris8b = db.prepare("SELECT gagal_pada FROM dompet_nilai_chain WHERE wallet = ?").get(W8) as { gagal_pada: number };
uji("selama ban: tick berikutnya berhenti SEBELUM memanggil GMGN, data tidak diubah", r8b.status === "BERHENTI" && p8b === 0 && baris8b.gagal_pada === KINI, { r8b, p8b });
_lepasBanHostUntukUji(HOST_GMGN);
// 429 tanpa reset_at: mundur 2^n menit + jitter, maks 3 percobaan
_setelUlangAntreanUntukUji();
const tidur429: number[] = [];
let p8c = 0;
const r8c = await nilaiDompetChainTick(undefined, { db, fetcher: async () => { p8c++; return { http: 429, body: { code: 429 } }; }, jedaMs: 0, tidur: async (ms) => { tidur429.push(ms); }, kini: () => KINI + 2 * 3_600_000, bucket: false, kandidat: [{ chain: "solana", wallet: W8 }] });
uji("429 tanpa reset_at: 3 percobaan, jeda ≈ 1 & 2 menit (+jitter), lalu berhenti tanpa ban host", r8c.status === "BERHENTI" && p8c === 3 && tidur429.length === 2
  && tidur429[0]! >= 60_000 && tidur429[0]! < 75_001 && tidur429[1]! >= 120_000 && tidur429[1]! < 135_001 && !isHostBanned(HOST_GMGN), { r8c, p8c, tidur429 });

// ── (9) kejadian dipaginasi lewat cursor + tick sukses ──
console.log("(9) paginasi kejadian & tick sukses");
_setelUlangAntreanUntukUji();
const permintaan: PermintaanGmgn[] = [];
const fAkt: FetcherGmgn = async (req) => {
  permintaan.push(req);
  const tp = req.query.type === undefined ? "" : String(req.query.type), c = String(req.query.cursor ?? "");
  // tanpa `type` = beli + jual (urutan API terbaru dulu; halaman 2 lewat cursor)
  if (tp === "") return c ? { http: 200, body: { code: 0, data: { activities: [{ timestamp: 1, event_type: "buy", token_amount: "50", cost_usd: "50", tx_hash: "b1" }], next: "" } } }
    : { http: 200, body: { code: 0, data: { activities: [{ timestamp: 3, event_type: "sell", token_amount: "100", cost_usd: "400", tx_hash: "s1" }, { timestamp: 2, event_type: "buy", token_amount: "50", cost_usd: "50", tx_hash: "b2" }], next: "kursorBeli" } } };
  if (tp === "transferIn") return { http: 200, body: { code: 0, data: { activities: [{ timestamp: 0, event_type: "transfer_in", token_amount: "100", tx_hash: "t1" }], next: "" } } };
  return { http: 200, body: { code: 0, data: { activities: [], next: "" } } };
};
const kj9 = await ambilKejadian("solana", "W9", "CA9", oUji(fAkt));
const beliKe2 = permintaan.find((r) => r.query.type === undefined && r.query.cursor === "kursorBeli");
const tipeDiminta = new Set(permintaan.map((r) => String(r.query.type ?? "")));
uji("beli+jual SATU permintaan tanpa `type` (cursor = data.next diteruskan) + transferIn + transferOut = 3 jenis permintaan, 4 kejadian",
  !!beliKe2 && kj9.length === 4 && tipeDiminta.size === 3 && tipeDiminta.has("") && tipeDiminta.has("transferIn") && tipeDiminta.has("transferOut") && !tipeDiminta.has("buy") && !tipeDiminta.has("sell")
  && permintaan.length === 4 && permintaan.every((r) => r.jalur === JALUR_AKTIVITAS && !r.bertandaTangan), { kj9, permintaan });
uji("hasil diurutkan menurut jenis (beli, transfer masuk, jual) walau API mengirim jual dulu", kj9.map((k) => k.event_type).join(",") === "buy,buy,transfer_in,sell", kj9.map((k) => k.event_type));
const h9 = nilaiTokenCampuran(kj9, 1);
uji("hasil: asing 100 lalu beli 100 $100, jual 100 $400 → porsi 0,5 → +$150", dekat(h9.terealisasiUsd, 150), h9);
_setelUlangAntreanUntukUji();
permintaan.length = 0;
const W9 = "0xAbCdEf0000000000000000000000000000000009";
// holdings CMP9 cocok dengan kejadian fAkt (rekonsiliasi wajib): beli 2× 100 unit $100, transfer masuk 1× 100, jual 1× 100 $400, saldo 100
const tCampur9 = tok({ sym: "CMP9", ca: "CA9", beli: 2, tin: 1, tinAmt: 100, dibeli: 100, biaya: 100, dijual: 100, hasil: 400, rp: 3000, saldo: 100, usd: 100, harga: 1 });
const f9: FetcherGmgn = async (req) => {
  if (req.jalur === JALUR_HOLDINGS) {
    permintaan.push(req);
    return req.query.cursor ? { http: 200, body: { code: 0, data: { list: [...Array.from({ length: 5 }, () => terjual(50)), tCampur9], next: "" } } }
      : { http: 200, body: { code: 0, data: { list: Array.from({ length: 5 }, () => terjual(50)), next: "hal2" } } };
  }
  return fAkt(req);
};
const hold9 = () => permintaan.filter((r) => r.jalur === JALUR_HOLDINGS);
const r9 = await nilaiDompetChainTick(undefined, { db, fetcher: f9, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "bsc", wallet: W9 }] });
const v9 = vonisDompetChain("bsc", W9, db, KINI);
uji("tick sukses: holdings 2 halaman bertanda tangan (chain=bsc, EVM hide_airdrop=false, tx30d), alamat EVM huruf kecil",
  r9.status === "SELESAI" && hold9().length === 2 && hold9()[1]!.query.cursor === "hal2" && hold9().every((r) => r.bertandaTangan && r.query.chain === "bsc" && r.query.hide_airdrop === "false" && r.query.tx30d === "true" && r.query.wallet_address === W9.toLowerCase()), { r9, hold: hold9() });
uji("kontrak tersimpan: 10 bersih + 1 campuran dinilai, terealisasi 10×50 + 150 = +$650, UNTUNG, belum kedaluwarsa",
  !!v9 && v9.kontrak.cakupan.bersih === 10 && v9.kontrak.cakupan.campuranDinilai === 1 && dekat(v9.kontrak.terealisasiUsd, 650) && v9.kontrak.vonis === "UNTUNG" && !v9.kedaluwarsa, v9?.kontrak);
const antre9 = antreDompetChain([{ chain: "bsc", wallet: W9.toLowerCase() }, { chain: "solana", wallet: W8 }], KINI + 4 * 3_600_000, db);
uji("antre: wallet segar (< 24 jam) dilewati; wallet basi tetap antre", antre9.length === 1 && antre9[0]!.wallet === W8, antre9);
db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run("dompet_pilihan", JSON.stringify([{ chain: "bsc", wallet: "0xAAA", label: "x" }, { chain: "sol", wallet: "SoLwAlLeT" }]));
db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run("dompet_roster", JSON.stringify({ a: { chain: "robinhood", wallet: "0xBBB" }, b: { chain: "arc", wallet: "0xCCC" } }));
const kand0 = kandidatDompetChain(db);
uji("kandidat kv: chain sol→solana, EVM huruf kecil, Solana apa adanya, chain tak didukung dibuang",
  kand0.length === 4 && kand0.some((k) => k.chain === "bsc" && k.wallet === "0xaaa" && k.prioritas === true) && kand0.some((k) => k.wallet === getConfig().dompetPilihan.wallets[0]!.wallet && k.prioritas === true) && kand0.some((k) => k.chain === "solana" && k.wallet === "SoLwAlLeT") && kand0.some((k) => k.chain === "robinhood" && k.wallet === "0xbbb"), kand0);
// fomo_wallet: dipercaya (fomoscan) milik handle inti & handle lain ikut (inti dulu); "cocok" (3 bukti cocok-ukuran saja) TIDAK
{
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
  const iInti = kand.findIndex((k) => k.wallet === "0xinti"), iLain = kand.findIndex((k) => k.wallet === "SolLainGuyWallet");
  uji("kandidat: semua fomo_wallet dipercaya ikut (handle inti lebih dulu dari handle lain), sesudah kv; tingkat 'cocok' tidak",
    kand.length === 6 && iInti === 4 && iLain === 5 && !kand.some((k) => k.wallet === "0xcocok"), kand);
}
_pakaiDbUntukUji(null);

// ── (10) sanity berkas mentah nyata ether_monk ──
console.log("(10) sanity berkas mentah ether_monk");
const dirMentah = process.env.UJI_HOLDINGS_DIR ?? "C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/holdings";
let berkas: string | null = null;
try {
  for (const f of fs.readdirSync(dirMentah).filter((x) => x.endsWith("_semua.json"))) {
    const j = JSON.parse(fs.readFileSync(path.join(dirMentah, f), "utf8")) as { nama?: string };
    if (j.nama === "ether_monk") { berkas = path.join(dirMentah, f); break; }
  }
} catch { berkas = null; }
if (!berkas) console.log("  – berkas ether_monk tidak ada, sanity dilewati");
else {
  const j = JSON.parse(fs.readFileSync(berkas, "utf8")) as { token: TokenHoldings[]; fetched_at: number; lengkap: boolean; wallet: string };
  const bersih = j.token.filter((t) => kategoriToken(t) === "bersih");
  const gmgnBersih = bersih.reduce((s, t) => s + Number(t.realized_profit ?? 0), 0);
  const hasil = bersih.map((t) => ({ t, h: nilaiTokenBersih(t) }));
  const dinilai = hasil.filter((x) => x.h.status === "DINILAI");
  const kami = dinilai.reduce((s, x) => s + x.h.terealisasiUsd, 0);
  const gmgnDinilai = dinilai.reduce((s, x) => s + Number(x.t.realized_profit ?? 0), 0);
  const kAsli = ringkasWallet({ chain: "solana", wallet: j.wallet, fetchedAt: j.fetched_at, lengkapHalaman: j.lengkap, token: j.token, kejadian: new Map() });
  console.log(`  token bersih ${bersih.length} (dinilai ${dinilai.length}, tak lengkap ${bersih.length - dinilai.length}); GMGN realized bersih ${Math.round(gmgnBersih)}; `
    + `kami (biaya rata-rata) ${Math.round(kami)} vs GMGN token yang sama ${Math.round(gmgnDinilai)} → selisih ${Math.round(kami - gmgnDinilai)} (${(((kami - gmgnDinilai) / Math.abs(gmgnDinilai)) * 100).toFixed(1)} %)`);
  console.log(`  kontrak (tanpa kejadian campuran): vonis ${kAsli.vonis}, terealisasi ${kAsli.terealisasiUsd}, belum ${kAsli.belumTerealisasiUsd}, modal ${kAsli.modalUsd}, terjual ${kAsli.nTokenTerjual}, menang ${kAsli.menangPct?.toFixed(1)} %, cakupan ${JSON.stringify(kAsli.cakupan)}`);
  uji("ether_monk: token bersih 24, GMGN realized bersih ≈ −$89,5 rb", bersih.length === 24 && Math.abs(gmgnBersih + 89_460) < 500, { n: bersih.length, gmgnBersih });
  uji("ether_monk: biaya rata-rata searah & dalam ±10 % dari GMGN pada token yang sama (dilaporkan, tidak dipaksa sama)", kami < 0 && Math.abs(kami - gmgnDinilai) <= 0.1 * Math.abs(gmgnDinilai), { kami, gmgnDinilai });
  console.log(`  tak dinilai: bobot $${Math.round(kAsli.takDinilai.bobotUsd)} vs hasil dinilai $${Math.round(kAsli.takDinilai.bobotDinilaiUsd)}; top ${JSON.stringify(kAsli.takDinilai.top.slice(0, 3))}`);
  uji("ether_monk: token transfer saja tidak ikut dinilai; dinilai = bersih + campuran debu (tanpa kejadian)",
    kAsli.cakupan.transferSajaTerlihat === 499 && kAsli.nTokenDinilai === kAsli.cakupan.bersih + kAsli.cakupan.campuranDebuSebagaiBersih, kAsli.cakupan);
  uji("ether_monk: token campuran material tanpa kejadian (CATE/STONK) tidak diam-diam membalik vonis → DATA_KURANG dengan alasan bobot",
    kAsli.vonis === "DATA_KURANG" && kAsli.dataCukup.alasan.some((a) => /tak dinilai/.test(a)), { vonis: kAsli.vonis, alasan: kAsli.dataCukup.alasan });
}

// =====================================================================================================================
// PERBAIKAN REVIEW (3 Okt): rekonsiliasi kejadian, USD kosong, unit hilang, bobot tak dinilai, galat sementara, bentuk respons,
// event_type, ban di badan 200, jepit reset_at, penahan modul, ditahan/batal tanpa tulis, NULL bila tak dinilai, P3 kecil.
// =====================================================================================================================

// ── (11) rekonsiliasi kejadian vs history_* holdings ──
console.log("(11) rekonsiliasi kejadian vs holdings");
const t11 = tok({ ca: "CA11", beli: 1, tin: 1, tinAmt: 990, dibeli: 10, biaya: 10, dijual: 10, hasil: 100, saldo: 990, usd: 990, harga: 1, rp: 5000 });
const kjLengkap11 = [kj(1, "transfer_in", 990), kj(2, "buy", 10, 10), kj(3, "sell", 10, 100)];
uji("kejadian lengkap → cocok (null)", rekonsiliasiKejadian(t11, kjLengkap11) === null, rekonsiliasiKejadian(t11, kjLengkap11));
const kjTanpaTin = [kj(2, "buy", 10, 10), kj(3, "sell", 10, 100)];
uji("transfer masuk 990 tak terambil → tidak cocok (unit transfer_in)", /transfer_in/.test(rekonsiliasiKejadian(t11, kjTanpaTin) ?? ""), rekonsiliasiKejadian(t11, kjTanpaTin));
const k11 = ringkasWallet({ chain: "solana", wallet: "W11", fetchedAt: KINI, lengkapHalaman: true, token: [t11], kejadian: new Map([["CA11", kjTanpaTin]]) });
uji("ringkas: transfer hilang → TAK_LENGKAP (bukan +$90 palsu; yang benar +$0,90)", k11.cakupan.campuranTakLengkap === 1 && k11.nTokenDinilai === 0 && /kejadian ≠ holdings/.test(k11.takDinilai.top[0]?.sebab ?? ""), k11);
const k11ok = ringkasWallet({ chain: "solana", wallet: "W11", fetchedAt: KINI, lengkapHalaman: true, token: [t11], kejadian: new Map([["CA11", kjLengkap11]]) });
uji("ringkas: kejadian lengkap → porsi 10/1000 → +$0,90", k11ok.cakupan.campuranDinilai === 1 && dekat(k11ok.terealisasiUsd, 0.9, 0.01), k11ok.rincianTop);
const t11b = tok({ beli: 1, dibeli: 20, biaya: 20, tin: 1, tinAmt: 0, dijual: 20, hasil: 200, jualN: 2, saldo: 0 });
uji("jual terakhir tak terambil → tidak cocok (unit sell)", /sell/.test(rekonsiliasiKejadian(t11b, [kj(1, "buy", 20, 20), kj(2, "sell", 10, 100)]) ?? ""));
uji("token_amount mentah tanpa desimal (×1e6) → tidak cocok", rekonsiliasiKejadian(t11, [kj(1, "transfer_in", 990e6), kj(2, "buy", 10e6, 10), kj(3, "sell", 10e6, 100)]) !== null);
uji("BELI-SENDIRI-3: jumlah kejadian beda dari history_total_* (2 beli vs 1) TIDAK membuat tak cocok bila unit & USD cocok", rekonsiliasiKejadian(t11, [kj(1, "transfer_in", 990), kj(2, "buy", 5, 5), kj(2, "buy", 5, 5), kj(3, "sell", 10, 100)]) === null);
uji("USD jual beda > 5 % dari history_sold_income → tidak cocok", /USD jual/.test(rekonsiliasiKejadian(t11, [kj(1, "transfer_in", 990), kj(2, "buy", 10, 10), kj(3, "sell", 10, 150)]) ?? ""));
uji("USD beli = biaya + fee juga diterima (arti cost_usd belum pasti)", rekonsiliasiKejadian({ ...t11, history_bought_fee: "1" }, [kj(1, "transfer_in", 990), kj(2, "buy", 10, 11), kj(3, "sell", 10, 100)]) === null);
uji("persediaan akhir ≠ balance → tidak cocok", /balance/.test(rekonsiliasiKejadian({ ...t11, balance: "500" }, kjLengkap11) ?? ""));

// ── (12) USD kosong tidak pernah jadi 0 ──
console.log("(12) cost_usd/sold_income kosong");
const kjNull = (timestamp: number, event_type: Kejadian["event_type"], token_amount: number, price_usd: number | null = null): Kejadian => ({ timestamp, event_type, token_amount, cost_usd: null, price_usd });
const h12a = nilaiTokenCampuran([kj(1, "buy", 20, 100), kjNull(2, "sell", 20)], 1);
uji("jual cost_usd null tanpa price_usd → TAK_LENGKAP (bukan rugi −$100 palsu)", h12a.status === "TAK_LENGKAP" && /USD/.test(h12a.alasan ?? ""), h12a);
const h12b = nilaiTokenCampuran([kj(1, "buy", 10, 10), kjNull(2, "buy", 90), kj(3, "sell", 100, 1000)], 1);
uji("beli kedua cost_usd null tanpa price_usd → TAK_LENGKAP (bukan untung +$900 palsu)", h12b.status === "TAK_LENGKAP", h12b);
const h12c = nilaiTokenCampuran([kj(1, "buy", 20, 100), kjNull(2, "sell", 20, 8)], 1);
uji("jual cost_usd null tapi price_usd 8 → 20 × 8 = $160 → +$60", h12c.status === "DINILAI" && dekat(h12c.terealisasiUsd, 60), h12c);
const b12 = nilaiTokenBersih({ ...tok({ beli: 1, dibeli: 100, biaya: 100, dijual: 100 }), history_sold_income: null });
uji("bersih: sold_amount > 0 tapi sold_income kosong → TAK_LENGKAP (bukan −$1.000/−$100 palsu)", b12.status === "TAK_LENGKAP", b12);
const b12b = nilaiTokenBersih({ ...tok({ beli: 1, dibeli: 100, dijual: 100, hasil: 500 }), history_bought_cost: null });
uji("bersih: bought_amount > 0 tapi bought_cost kosong → TAK_LENGKAP (bukan +$500 palsu)", b12b.status === "TAK_LENGKAP", b12b);

// ── (13) unit beli hilang (burn rug) ──
console.log("(13) unit tak terlacak");
const t13 = tok({ sym: "RUG", beli: 1, dibeli: 100, biaya: 1000, saldo: 0 });
const b13 = nilaiTokenBersih(t13);
uji("dibeli 100, tak dijual, tak ditransfer, saldo 0 → TAK_LENGKAP, biayaTakTerlacak $1.000 (bukan 0/0 diam)", b13.status === "TAK_LENGKAP" && dekat(b13.biayaTakTerlacakUsd ?? null, 1000), b13);
const b13b = nilaiTokenBersih(tok({ beli: 1, dibeli: 100, biaya: 300, dijual: 34, hasil: 50, saldo: 0 }));
uji("66 % unit hilang (pola VIDAx) → TAK_LENGKAP, biaya terdampak $198", b13b.status === "TAK_LENGKAP" && dekat(b13b.biayaTakTerlacakUsd ?? null, 198, 0.01), b13b);
const b13c = nilaiTokenBersih(tok({ beli: 1, dibeli: 100, biaya: 100, dijual: 99, hasil: 120, saldo: 0 }));
uji("hilang 1 % (≤ toleransi 2 %) → tetap dinilai", b13c.status === "DINILAI", b13c);
const k13 = ringkasWallet({ chain: "solana", wallet: "W13", fetchedAt: KINI, lengkapHalaman: true, token: [...Array.from({ length: 10 }, () => terjual(100)), t13], kejadian: new Map() });
uji("ringkas: cakupan.unitTakTerlacak {1, $1.000}; bobot $1.000 ≤ 25 % × $1.000? tidak → DATA_KURANG", k13.cakupan.unitTakTerlacak.nToken === 1 && dekat(k13.cakupan.unitTakTerlacak.biayaUsd, 1000) && k13.vonis === "DATA_KURANG", k13);

// ── (14) bobot token tak dinilai & campuran debu ──
console.log("(14) bobot tak dinilai & campuran debu");
const besar14 = tok({ sym: "CATE", beli: 3, tin: 2, rp: 600_000 });
const k14 = ringkasWallet({ chain: "solana", wallet: "W14", fetchedAt: KINI, lengkapHalaman: true, token: [...Array.from({ length: 10 }, () => terjual(-10)), besar14], kejadian: new Map(), sebabTakDiambil: new Map([[String(besar14.token!.token_address), "kejadian buy terpotong"]]) });
uji("10 × −$10 + campuran +$600 rb tak diambil → DATA_KURANG (bukan RUGI dengan dataCukup.ok)", k14.vonis === "DATA_KURANG" && !k14.dataCukup.ok && k14.takDinilai.top[0]?.simbol === "CATE" && /terpotong/.test(k14.takDinilai.top[0]?.sebab ?? ""), k14);
const k14b = ringkasWallet({ chain: "solana", wallet: "W14b", fetchedAt: KINI, lengkapHalaman: true, token: [...Array.from({ length: 10 }, () => terjual(100)), tok({ beli: 1, tin: 1, rp: 100 })], kejadian: new Map() });
uji("token tak dinilai kecil ($100 vs $1.000 = 10 %) → vonis tetap UNTUNG, tercatat di alasan", k14b.vonis === "UNTUNG" && dekat(k14b.takDinilai.porsi, 0.1) && k14b.alasan.some((a) => /tidak dinilai/.test(a)), k14b);
const debu14 = tok({ sym: "ANSEM", beli: 1, tin: 1, tinAmt: 1, dibeli: 999, biaya: 1000, dijual: 1000, hasil: 3000, saldo: 0, rp: 2000 });
uji("campuran debu (transfer 0,1 % unit) terdeteksi", campuranDebu(debu14) && !campuranDebu(tok({ beli: 1, tin: 1, tinAmt: 100, dibeli: 900 })));
const k14c = ringkasWallet({ chain: "solana", wallet: "W14c", fetchedAt: KINI, lengkapHalaman: true, token: [debu14], kejadian: new Map() });
uji("campuran debu dinilai seperti bersih: 3000 × 0,999 − 1000 = +$1.997", k14c.cakupan.campuranDebuSebagaiBersih === 1 && k14c.cakupan.campuranTidakDiambil === 0 && dekat(k14c.terealisasiUsd, 1997, 0.01), k14c);

// ── (15) galat sementara kejadian → wallet gagal utuh; terpotong → token tak diambil ──
console.log("(15) galat sementara vs tetap pada kejadian");
const db15 = new Database(":memory:");
jalankanMigrasiKe(db15);
const W15 = "So1anaWa11et15";
const lama15: KontrakBukti = { ...kU1, chain: "solana", wallet: W15, fetchedAt: KINI - 3 * HARI };
simpanKontrak(db15, lama15);
const cmp15 = tok({ sym: "STONK", ca: "CA15", beli: 2, tin: 1, rp: 49_000 });
const holdings15 = { http: 200, body: { code: 0, data: { list: [...Array.from({ length: 10 }, () => terjual(-100)), cmp15], next: "" } } };
const opsi15 = (fetcher: FetcherGmgn, kini = KINI) => ({ db: db15, fetcher, jedaMs: 0, tidur: async () => {}, kini: () => kini, bucket: false, kandidat: [{ chain: "solana", wallet: W15 }] });
_setelUlangAntreanUntukUji();
const r15 = await nilaiDompetChainTick(undefined, opsi15(async (req) => req.jalur === JALUR_HOLDINGS ? holdings15 : { http: 502, body: null }));
const baris15 = db15.prepare("SELECT * FROM dompet_nilai_chain WHERE wallet = ?").get(W15) as { kontrak_json: string; vonis: string; fetched_at: number; gagal_terakhir: string | null };
uji("kejadian 502 → tick GAGAL, kontrak lama (UNTUNG_1_TOKEN) TIDAK ditimpa RUGI, gagal_terakhir terisi",
  r15.status === "GAGAL" && baris15.kontrak_json === JSON.stringify(lama15) && baris15.vonis === "UNTUNG_1_TOKEN" && baris15.fetched_at === KINI - 3 * HARI && /502/.test(baris15.gagal_terakhir ?? ""), { r15, baris15: { ...baris15, kontrak_json: undefined } });
_setelUlangAntreanUntukUji();
const akt15: FetcherGmgn = async (req) => ({ http: 200, body: { code: 0, data: { activities: [{ timestamp: 1, event_type: ({ transferIn: "transfer_in", transferOut: "transfer_out" } as Record<string, string>)[String(req.query.type)] ?? "buy", token_amount: "1", cost_usd: "1", tx_hash: `x${Math.random()}` }], next: "lagi" } } });
const r15b = await nilaiDompetChainTick(undefined, opsi15(async (req) => (req.jalur === JALUR_HOLDINGS ? holdings15 : akt15(req)), KINI + 2 * 3_600_000));
const v15b = vonisDompetChain("solana", W15, db15, KINI + 2 * 3_600_000);
uji("kejadian terpotong (> 20 halaman) → galat TETAP: wallet SELESAI, token campuranTidakDiambil, bobot $49 rb → DATA_KURANG (bukan RUGI)",
  r15b.status === "SELESAI" && !!v15b && v15b.kontrak.cakupan.campuranTidakDiambil === 1 && v15b.kontrak.vonis === "DATA_KURANG" && /terpotong/.test(v15b.kontrak.takDinilai.top[0]?.sebab ?? ""), { r15b, k: v15b?.kontrak.takDinilai });

// ── (16) bentuk respons salah → gagal, bukan "kosong lengkap" ──
console.log("(16) bentuk respons");
const db16 = new Database(":memory:");
jalankanMigrasiKe(db16);
const W16 = "So1anaWa11et16";
const lama16: KontrakBukti = { ...kU, chain: "solana", wallet: W16, fetchedAt: KINI - 3 * HARI };
const opsi16 = (fetcher: FetcherGmgn, kini = KINI) => ({ db: db16, fetcher, jedaMs: 0, tidur: async () => {}, kini: () => kini, bucket: false, kandidat: [{ chain: "solana", wallet: W16 }] });
for (const [nama, body] of [["data null", { code: 0, data: null }], ["list tidak ada", { code: 0, data: { next: "" } }]] as const) {
  db16.prepare("DELETE FROM dompet_nilai_chain").run();
  simpanKontrak(db16, lama16);
  _setelUlangAntreanUntukUji();
  const r = await nilaiDompetChainTick(undefined, opsi16(async () => ({ http: 200, body })));
  const b = db16.prepare("SELECT vonis, terealisasi_usd, modal_usd, kontrak_json, gagal_terakhir FROM dompet_nilai_chain WHERE wallet = ?").get(W16) as { vonis: string; terealisasi_usd: number; modal_usd: number; kontrak_json: string; gagal_terakhir: string | null };
  uji(`holdings ${nama} → GAGAL, kontrak UNTUNG lama tetap (bukan DATA_KURANG dengan $0)`, r.status === "GAGAL" && b.vonis === "UNTUNG" && b.kontrak_json === JSON.stringify(lama16) && /bentuk respons/.test(b.gagal_terakhir ?? ""), { r, b: { ...b, kontrak_json: undefined } });
}
_setelUlangAntreanUntukUji();
let gagalAkt16: unknown = null;
try { await ambilKejadian("solana", W16, "CA16", oUji(async () => ({ http: 200, body: { code: 0, data: { next: "" } } }))); } catch (e) { gagalAkt16 = e; }
uji("activities bukan array → Error biasa (wallet gagal utuh), bukan galat tetap", gagalAkt16 instanceof Error && !(gagalAkt16 instanceof GagalKejadianTetap) && /activities/.test((gagalAkt16 as Error).message), String(gagalAkt16));
// tak satu token dinilai → kolom NULL
db16.prepare("DELETE FROM dompet_nilai_chain").run();
_setelUlangAntreanUntukUji();
const r16 = await nilaiDompetChainTick(undefined, opsi16(async () => ({ http: 200, body: { code: 0, data: { list: [tok({ tin: 1, rp: 10 })], next: "" } } })));
const b16 = db16.prepare("SELECT vonis, terealisasi_usd, modal_usd, belum_usd FROM dompet_nilai_chain WHERE wallet = ?").get(W16) as { vonis: string; terealisasi_usd: number | null; modal_usd: number | null; belum_usd: number | null };
uji("hanya token transfer saja → SELESAI DATA_KURANG, terealisasi_usd/modal_usd/belum_usd NULL (bukan 0)", r16.status === "SELESAI" && b16.vonis === "DATA_KURANG" && b16.terealisasi_usd === null && b16.modal_usd === null && b16.belum_usd === null, b16);

// ── (17) event_type tak sesuai tipe yang diminta ──
console.log("(17) event_type");
_setelUlangAntreanUntukUji();
const fAbaikanType: FetcherGmgn = async () => ({ http: 200, body: { code: 0, data: { activities: [
  { timestamp: 1, event_type: "buy", token_amount: "100", cost_usd: "100", tx_hash: "b" }, { timestamp: 3, event_type: "sell", token_amount: "100", cost_usd: "400", tx_hash: "s" }], next: "" } } });
let gagal17: unknown = null;
try { await ambilKejadian("solana", "W17", "CA17", oUji(fAbaikanType)); } catch (e) { gagal17 = e; }
uji("API mengabaikan `type` (buy/sell dikembalikan untuk transferIn) → GagalKejadianTetap, bukan transfer hilang diam-diam (+$300 palsu)", gagal17 instanceof GagalKejadianTetap, String(gagal17));
_setelUlangAntreanUntukUji();
const kj17 = await ambilKejadian("solana", "W17", "CA17", oUji(async (req) => ({ http: 200, body: { code: 0, data: { activities: req.query.type === "transferIn" ? [{ timestamp: 2, event_type: "transferIn", token_amount: "100", tx_hash: "t" }] : [], next: "" } } })));
uji("ejaan \"transferIn\" dikenali sebagai transfer_in", kj17.length === 1 && kj17[0]!.event_type === "transfer_in", kj17);
_setelUlangAntreanUntukUji();
const kj17b = await ambilKejadian("solana", "W17", "CA17", oUji(async (req) => ({ http: 200, body: { code: 0, data: { activities: req.query.type === undefined ? [{ timestamp: 2, event_type: "sell", token_amount: "5", cost_usd: null, price_usd: "3", tx_hash: "s" }] : [], next: "" } } })));
uji("price_usd disimpan untuk cadangan cost_usd kosong", kj17b.length === 1 && kj17b[0]!.cost_usd === null && kj17b[0]!.price_usd === 3, kj17b);

// ── (18) ban di badan HTTP 200, jepit reset_at, penahan modul, ditahan/batal tanpa tulis ──
console.log("(18) ban & penahan");
const db18 = new Database(":memory:");
jalankanMigrasiKe(db18);
const W18 = "So1anaWa11et18";
const opsi18 = (fetcher: FetcherGmgn, kini = KINI, signal?: AbortSignal): [AbortSignal | undefined, OpsiTick] => [signal, { db: db18, fetcher, jedaMs: 0, tidur: async () => {}, kini: () => kini, bucket: false, kandidat: [{ chain: "solana", wallet: W18 }] }];
_lepasBanHostUntukUji(HOST_GMGN);
_setelUlangAntreanUntukUji();
const r18 = await nilaiDompetChainTick(...opsi18(async () => ({ http: 200, body: { code: 429, error: "RATE_LIMIT_BANNED", reset_at: Math.floor(Date.now() / 1000) + 300 } })));
uji("HTTP 200 dengan badan {code:429, RATE_LIMIT_BANNED, reset_at} → ban host terdaftar, BERHENTI", r18.status === "BERHENTI" && isHostBanned(HOST_GMGN), r18);
_lepasBanHostUntukUji(HOST_GMGN);
_setelUlangAntreanUntukUji();
const sebelum18 = Date.now();
await nilaiDompetChainTick(...opsi18(async () => ({ http: 429, body: { code: 429, error: "RATE_LIMIT_BANNED", reset_at: Date.now() + 600_000 } }), KINI + 2 * 3_600_000));
const sampai18 = banHostSampai(HOST_GMGN);
uji("reset_at dalam milidetik → ban dijepit ≤ 60 mnt (bukan tahun 58723)", sampai18 > sebelum18 && sampai18 <= Date.now() + BAN_HOST_MAKS_MS, { sampai18: new Date(sampai18).toISOString() });
_lepasBanHostUntukUji(HOST_GMGN);
uji("daftarBanHost: reset yang sudah lewat diabaikan", daftarBanHost(HOST_GMGN, Date.now() - 1000) === 0 && !isHostBanned(HOST_GMGN));
_setelUlangAntreanUntukUji();
db18.prepare("DELETE FROM dompet_nilai_chain").run();
let p18 = 0;
const r18c = await nilaiDompetChainTick(...opsi18(async () => { p18++; return { http: 429, body: { code: 429 } }; }));
let p18b = 0;
const r18d = await nilaiDompetChainTick(undefined, { db: db18, fetcher: async () => { p18b++; return { http: 200, body: { code: 0, data: { list: [], next: "" } } }; }, jedaMs: 0, tidur: async () => {}, kini: () => KINI + 60_000, bucket: false, kandidat: [{ chain: "solana", wallet: "WalletLain18" }] });
uji("3× 429 tanpa reset_at → modul diam 15 mnt: tick berikutnya (wallet LAIN) berhenti tanpa memanggil GMGN", r18c.status === "BERHENTI" && p18 === 3 && r18d.status === "BERHENTI" && p18b === 0 && /modul diam/.test(r18d.pesan ?? ""), { r18c, r18d, p18, p18b });
const r18e = await nilaiDompetChainTick(undefined, { db: db18, fetcher: async () => { p18b++; return { http: 200, body: { code: 0, data: { list: [], next: "" } } }; }, jedaMs: 0, tidur: async () => {}, kini: () => KINI + 16 * 60_000, bucket: false, kandidat: [{ chain: "solana", wallet: "WalletLain18" }] });
uji("sesudah 15 mnt modul jalan lagi", r18e.status === "SELESAI" && p18b === 1, r18e);
// ditahan (order live) di tengah wallet → tidak menulis apa pun
_setelUlangAntreanUntukUji();
db18.prepare("DELETE FROM dompet_nilai_chain").run();
const r18f = await nilaiDompetChainTick(...opsi18(async () => { mulaiOrderLive(); return { http: 200, body: { code: 0, data: { list: [terjual(10)], next: "hal2" } } }; }));
selesaiOrderLive();
const n18f = (db18.prepare("SELECT COUNT(*) n FROM dompet_nilai_chain").get() as { n: number }).n;
uji("order live di tengah wallet → BERHENTI tanpa catatGagal (wallet tidak ditunda 1 jam)", r18f.status === "BERHENTI" && n18f === 0, { r18f, n18f });
_setelUlangAntreanUntukUji();
const ac18 = new AbortController();
const r18g = await nilaiDompetChainTick(...opsi18(async () => { ac18.abort(); return { http: 200, body: { code: 0, data: { list: [terjual(10)], next: "hal2" } } }; }, KINI, ac18.signal));
const n18g = (db18.prepare("SELECT COUNT(*) n FROM dompet_nilai_chain").get() as { n: number }).n;
uji("dibatalkan watchdog di tengah wallet → BERHENTI tanpa menulis", r18g.status === "BERHENTI" && n18g === 0, { r18g, n18g });

// ── (19) P3 kecil: sisa floating, terbesar, tanpaTanggal, hold negatif ──
console.log("(19) P3: floating, terbesar, tanggal");
const h19 = nilaiTokenCampuran([kj(1, "buy", 0.1, 1), kj(2, "transfer_in", 0.2), kj(3, "sell", 0.3, 3)], null);
uji("beli 0,1 + transfer 0,2, jual 0,3, tanpa harga → sisa 0 → belum 0 (bukan null 'tanpa harga')", h19.status === "DINILAI" && h19.belumUsd === 0 && h19.sisaSendiri.qty === 0, h19);
uji("semua token rugi → terbesar null (bukan token paling sedikit rugi)", kR.terbesar === null && kR.porsiTerbesar === null, kR.terbesar);
const k19 = rk([...Array.from({ length: 9 }, () => terjual(10)), tok({ beli: 1, dibeli: 100, biaya: 100, dijual: 100, hasil: 120, mulai: 0 })]);
uji("start_holding_at 0 → dibuka30h.tanpaTanggal 1 (tidak diam-diam dianggap lama)", k19.dibuka30h.tanpaTanggal === 1 && k19.dibuka30h.n === 9, k19.dibuka30h);
const k19b = rk([...Array.from({ length: 10 }, () => terjual(10)), tok({ beli: 1, dibeli: 100, biaya: 100, dijual: 100, hasil: 110, mulai: 2000, akhir: 1000 })]);
uji("end < start tidak masuk holdMedianJam", dekat(k19b.holdMedianJam, 24), k19b.holdMedianJam);

// ── (20) beli+jual satu permintaan: transfer / event_type kosong → galat tetap; seri sama ──
console.log("(20) permintaan beli+jual tanpa type");
_setelUlangAntreanUntukUji();
let g20: unknown = null;
try { await ambilKejadian("solana", "W20", "CA20", oUji(async (req) => ({ http: 200, body: { code: 0, data: { activities: req.query.type === undefined ? [{ timestamp: 1, event_type: "transfer_in", token_amount: "5", tx_hash: "t" }] : [], next: "" } } }))); } catch (e) { g20 = e; }
uji("transfer di permintaan beli+jual → GagalKejadianTetap (transfer tidak dihitung ganda / diam-diam)", g20 instanceof GagalKejadianTetap && /buy\+sell/.test(String((g20 as Error).message)), String(g20));
_setelUlangAntreanUntukUji();
let g20b: unknown = null;
try { await ambilKejadian("solana", "W20", "CA20", oUji(async (req) => ({ http: 200, body: { code: 0, data: { activities: req.query.type === undefined ? [{ timestamp: 1, token_amount: "5", cost_usd: "5", tx_hash: "x" }] : [], next: "" } } }))); } catch (e) { g20b = e; }
uji("event_type kosong di permintaan beli+jual (jenis tak bisa disimpulkan) → GagalKejadianTetap", g20b instanceof GagalKejadianTetap, String(g20b));
_setelUlangAntreanUntukUji();
const kj20 = await ambilKejadian("solana", "W20", "CA20", oUji(async (req) => ({ http: 200, body: { code: 0, data: { activities: req.query.type === undefined
  ? [{ timestamp: 5, event_type: "sell", token_amount: "10", cost_usd: "30", tx_hash: "s" }, { timestamp: 5, event_type: "buy", token_amount: "10", cost_usd: "10", tx_hash: "b" }] : [], next: "" } } })));
const h20 = nilaiTokenCampuran(kj20, 1);
uji("jual & beli di detik yang sama (API: jual dulu) → beli diurutkan dulu → DINILAI +$20 (bukan TAK_LENGKAP palsu)", h20.status === "DINILAI" && dekat(h20.terealisasiUsd, 20), { kj20, h20 });

// ── (21) jeda dari config nilaiDompet.jedaMs ──
console.log("(21) jeda config");
uji("JEDA_MS bawaan 10 dtk (bukan 5 dtk); config bawaan nilaiDompet {aktif: true, jedaMs: 10000}", JEDA_MS === 10_000 && getConfig().nilaiDompet.aktif === true && getConfig().nilaiDompet.jedaMs === 10_000, getConfig().nilaiDompet);
uji("hanyaData.jobIzin bawaan memuat nilai-dompet-chain", getConfig().hanyaData.jobIzin.includes("nilai-dompet-chain"));
{
  const db21 = new Database(":memory:");
  jalankanMigrasiKe(db21);
  const cfgND = getConfig().nilaiDompet, lamaJeda = cfgND.jedaMs;
  cfgND.jedaMs = 7_777;
  try {
    _setelUlangAntreanUntukUji();
    const tidur21: number[] = [];
    const r21 = await nilaiDompetChainTick(undefined, { db: db21, fetcher: async (req) => ({ http: 200, body: { code: 0, data: { list: [terjual(10)], next: req.query.cursor ? "" : "hal2" } } }), tidur: async (ms) => { tidur21.push(ms); }, kini: () => KINI, bucket: false, kandidat: [{ chain: "solana", wallet: "W21" }] });
    uji("tanpa opsi.jedaMs: jeda antar panggilan = config nilaiDompet.jedaMs (7.777 ms)", r21.status === "SELESAI" && tidur21.length === 1 && tidur21[0] === 7_777, { r21, tidur21 });
  } finally { cfgND.jedaMs = lamaJeda; }
}

// ── (22) penilaianDompet: SATU sumber kualitas per chain ──
console.log("(22) penilaianDompet");
{
  const db22 = new Database(":memory:");
  jalankanMigrasiKe(db22);
  const WU = "0xUntung", WR = "SolRugiWallet", WD = "0xDataKurang";
  simpanKontrak(db22, { ...kU, chain: "bsc", wallet: WU.toLowerCase(), fetchedAt: KINI - 3_600_000 });
  simpanKontrak(db22, { ...kR, chain: "solana", wallet: WR, fetchedAt: KINI - 3_600_000 });
  simpanKontrak(db22, { ...kD, chain: "bsc", wallet: WD.toLowerCase(), fetchedAt: KINI - 3_600_000 });
  const pU = penilaianDompet("bsc", WU, db22, KINI);
  uji("UNTUNG segar → bagus, label ✅ dengan angka (+$1,0 rb gaya Indonesia, 10 token, tanpa terbaik), metode & dicekPada",
    pU.vonis === "UNTUNG" && pU.bagus && !pU.kedaluwarsa && pU.ikon === "✅" && pU.ringkas === "untung beli sendiri di bsc +$1,0 rb (10 token terjual, tanpa terbaik +$900)"
    && pU.metode === "BELI-SENDIRI-3" && pU.dicekPada === KINI - 3_600_000 && pU.angka?.nTokenTerjual === 10, pU);
  uji("hasil BSC TIDAK berlaku di chain lain (alamat sama di robinhood → belum dinilai)", penilaianDompet("robinhood", WU, db22, KINI).vonis === "BELUM_DINILAI" && !penilaianDompet("robinhood", WU, db22, KINI).bagus);
  const pK = penilaianDompet("bsc", WU, db22, KINI + 3 * HARI);
  uji("UNTUNG kedaluwarsa (> 48 jam) → BUKAN bagus, ikon ⌛, teks KEDALUWARSA", pK.vonis === "UNTUNG" && !pK.bagus && pK.kedaluwarsa && pK.ikon === "⌛" && /KEDALUWARSA/.test(pK.ringkas), pK);
  const pR = penilaianDompet("solana", WR, db22, KINI);
  uji("RUGI → bukan bagus, 📉 'rugi beli sendiri di solana'", pR.vonis === "RUGI" && !pR.bagus && pR.label.startsWith("📉 rugi beli sendiri di solana"), pR.label);
  const pD = penilaianDompet("bsc", WD, db22, KINI);
  uji("DATA_KURANG → 'belum ternilai' dengan alasan, bukan bagus", pD.vonis === "DATA_KURANG" && !pD.bagus && /^❔ belum ternilai di bsc \(data kurang: token terjual dinilai 3/.test(pD.label), pD.label);
  const pB = penilaianDompet("robinhood", "0xTidakAda", db22, KINI);
  uji("tanpa baris → BELUM_DINILAI '❔ belum dinilai di robinhood', angka null (bukan 0)", pB.vonis === "BELUM_DINILAI" && pB.label === "❔ belum dinilai di robinhood" && pB.angka === null && pB.dicekPada === null, pB);
  catatGagal(db22, "solana", "SolGagalSaja", "HTTP 502 /v1/user/wallet_holdings", KINI);
  const pG = penilaianDompet("solana", "SolGagalSaja", db22, KINI);
  uji("baris gagal tanpa kontrak → belum dinilai + kegagalan sumber TERLIHAT", pG.vonis === "BELUM_DINILAI" && /gagal: HTTP 502/.test(pG.ringkas) && pG.gagalTerakhir !== null, pG.ringkas);
  uji("chain tak didukung (arc) → belum dinilai, chain belum didukung", /chain arc belum didukung/.test(penilaianDompet("arc", "0x1", db22, KINI).ringkas));
  uji("UNTUNG_1_TOKEN → 🎯 bukan bagus, menyebut token terbesar", (() => { const p = susunPenilaian("solana", "W", { kontrak: kU1, umurMs: 0, kedaluwarsa: false, gagalTerakhir: null, gagalPada: null }); return p.ikon === "🎯" && !p.bagus && /BESAR \+\$5,0 rb/.test(p.ringkas); })());
  uji("BELUM_JUAL_UNTUNG → ⏳ bukan bagus", (() => { const p = susunPenilaian("solana", "W", { kontrak: kB, umurMs: 0, kedaluwarsa: false, gagalTerakhir: null, gagalPada: null }); return p.ikon === "⏳" && !p.bagus && /untung belum dijual \+\$1,0 rb/.test(p.ringkas); })());
  uji("DB tak terbaca → BELUM_DINILAI (tidak melempar)", (() => { const rusak = new Database(":memory:"); return penilaianDompet("solana", "X", rusak, KINI).vonis === "BELUM_DINILAI"; })());
}

// ── (23) temuan verifikasi 3 Okt: anggaran per wallet, watchdog, prioritas antre, tanpa harga, kandidat pra-pump ──
console.log("(23) anggaran, watchdog, prioritas, tanpa harga, kandidat pra-pump");
{
  const db23 = new Database(":memory:");
  jalankanMigrasiKe(db23);
  uji("anggaranPanggilan: jeda 10 dtk → 0,8 × 30 mnt ÷ 13 dtk = 110 panggilan; jeda 0 → ≥ 10", anggaranPanggilan(10_000) === 110 && anggaranPanggilan(0) >= 10 && BATAS_TICK_MS === 30 * 60_000, anggaranPanggilan(10_000));
  // holdings butuh 6 halaman, anggaran 3 → wallet SELESAI dengan DATA_KURANG (halaman terpotong), bukan macet
  _setelUlangAntreanUntukUji();
  let p23 = 0;
  const r23 = await nilaiDompetChainTick(undefined, { db: db23, fetcher: async () => { p23++; return { http: 200, body: { code: 0, data: { list: [terjual(10)], next: p23 < 6 ? `h${p23}` : "" } } }; },
    jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "solana", wallet: "W23a" }], maksPanggilan: 3 });
  const v23 = vonisDompetChain("solana", "W23a", db23, KINI);
  uji("anggaran habis di holdings → SELESAI, 3 panggilan, DATA_KURANG (halaman terpotong), kontrak tersimpan", r23.status === "SELESAI" && p23 === 3 && v23?.kontrak.vonis === "DATA_KURANG" && v23.kontrak.lengkapHalaman === false, { r23, p23 });
  // anggaran habis di tahap kejadian → token campuran sisanya "di luar anggaran" (bobot tak dinilai), wallet tetap selesai
  _setelUlangAntreanUntukUji();
  const campur = (ca: string) => tok({ sym: ca, ca, beli: 1, tin: 1, tinAmt: 100, dibeli: 100, biaya: 100, dijual: 100, hasil: 200, rp: 5000, saldo: 100, usd: 100, harga: 1 });
  let p23b = 0;
  const r23b = await nilaiDompetChainTick(undefined, { db: db23, fetcher: async (req) => {
    p23b++;
    if (req.jalur === JALUR_HOLDINGS) return { http: 200, body: { code: 0, data: { list: [...Array.from({ length: 10 }, () => terjual(10)), campur("CA23X"), campur("CA23Y")], next: "" } } };
    return { http: 200, body: { code: 0, data: { activities: [], next: "" } } };
  }, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "solana", wallet: "W23b" }], maksPanggilan: 4 });
  const v23b = vonisDompetChain("solana", "W23b", db23, KINI);
  uji("anggaran habis di kejadian → SELESAI; token campuran ke-2 'di luar anggaran', ikut bobot tak dinilai",
    r23b.status === "SELESAI" && p23b === 4 && !!v23b && v23b.kontrak.takDinilai.top.some((x) => /di luar anggaran/.test(x.sebab)), { r23b, p23b, top: v23b?.kontrak.takDinilai.top });
  // dibatalkan WATCHDOG → wallet dicatat gagal (ditunda 1 jam); tick berikutnya menilai wallet LAIN (dulu macet di wallet yang sama)
  _setelUlangAntreanUntukUji();
  const ac = new AbortController();
  const kand23 = [{ chain: "solana", wallet: "WalletBesarA" }, { chain: "solana", wallet: "WalletB" }];
  const dipanggil: string[] = [];
  const r23c = await nilaiDompetChainTick(ac.signal, { db: db23, fetcher: async (req) => { dipanggil.push(String(req.query.wallet_address)); ac.abort(new Error("watchdog nilai-dompet-chain: tick > 1200000 ms")); return { http: 200, body: { code: 0, data: { list: [terjual(10)], next: "lagi" } } }; },
    jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: kand23 });
  const g23 = db23.prepare("SELECT gagal_terakhir, gagal_pada FROM dompet_nilai_chain WHERE wallet = 'WalletBesarA'").get() as { gagal_terakhir: string | null; gagal_pada: number | null } | undefined;
  _setelUlangAntreanUntukUji();
  const r23d = await nilaiDompetChainTick(undefined, { db: db23, fetcher: async (req) => { dipanggil.push(String(req.query.wallet_address)); return { http: 200, body: { code: 0, data: { list: [], next: "" } } }; },
    jedaMs: 0, tidur: async () => {}, kini: () => KINI + 60_000, bucket: false, kandidat: kand23 });
  uji("watchdog membatalkan → gagal_terakhir 'dibatalkan watchdog' tercatat; tick berikutnya menilai WalletB",
    r23c.status === "BERHENTI" && /dibatalkan watchdog/.test(g23?.gagal_terakhir ?? "") && g23?.gagal_pada === KINI && r23d.status === "SELESAI" && r23d.wallet === "WalletB" && dipanggil.at(-1) === "WalletB", { r23c, g23, r23d, dipanggil });
  // prioritas antre: UNTUNG basi & pilihan didahulukan dari wallet yang belum pernah dinilai
  simpanKontrak(db23, { ...kU, chain: "solana", wallet: "WUntungBasi", fetchedAt: KINI - 30 * 3_600_000 });
  simpanKontrak(db23, { ...kR, chain: "solana", wallet: "WRugiBasi", fetchedAt: KINI - 40 * 3_600_000 });
  const a23 = antreDompetChain([{ chain: "solana", wallet: "WBaru1" }, { chain: "solana", wallet: "WRugiBasi" }, { chain: "solana", wallet: "WUntungBasi" }, { chain: "solana", wallet: "WPilihanBaru", prioritas: true }], KINI, db23);
  uji("bagusDompetChain (jalur cepat tanpa JSON) = penilaianDompet().bagus: UNTUNG 30 jam ya, 50 jam tidak, RUGI tidak, chain lain tidak",
    bagusDompetChain("solana", "WUntungBasi", db23, KINI) === penilaianDompet("solana", "WUntungBasi", db23, KINI).bagus && bagusDompetChain("solana", "WUntungBasi", db23, KINI)
    && !bagusDompetChain("solana", "WUntungBasi", db23, KINI + 20 * 3_600_000) && !bagusDompetChain("solana", "WRugiBasi", db23, KINI) && !bagusDompetChain("bsc", "WUntungBasi", db23, KINI));
  uji("antre: pilihan & UNTUNG basi dulu, lalu belum dinilai, lalu RUGI basi", a23.map((x) => x.wallet).join(",") === "WPilihanBaru,WUntungBasi,WBaru1,WRugiBasi", a23);
  // token dipegang tanpa harga: biaya sisanya ikut bobot tak dinilai → tidak diam-diam UNTUNG
  const k23 = ringkasWallet({ chain: "solana", wallet: "W23e", fetchedAt: KINI, lengkapHalaman: true, token: [...Array.from({ length: 10 }, () => terjual(10)), tok({ beli: 1, dibeli: 100, biaya: 1000, saldo: 100, usd: null, harga: null })], kejadian: new Map() });
  uji("10 × +$10 + token dipegang tanpa harga (biaya $1.000) → DATA_KURANG (bukan UNTUNG)", k23.vonis === "DATA_KURANG" && k23.belumTanpaHarga === 1 && k23.dataCukup.alasan.some((a) => /tanpa harga/.test(a)), k23.dataCukup);
  const k23b = ringkasWallet({ chain: "solana", wallet: "W23f", fetchedAt: KINI, lengkapHalaman: true, token: [...Array.from({ length: 10 }, () => terjual(100)), tok({ beli: 1, dibeli: 100, biaya: 10, saldo: 100, usd: null, harga: null })], kejadian: new Map() });
  uji("biaya tanpa harga kecil ($10 dari Σ $1.000) → tetap UNTUNG, alasan menyebut token tanpa harga", k23b.vonis === "UNTUNG" && k23b.alasan.some((a) => /dipegang tanpa harga/.test(a)), k23b.alasan);
  const pR23 = susunPenilaian("solana", "W", { kontrak: { ...kR, belumTerealisasiUsd: null }, umurMs: 0, kedaluwarsa: false, gagalTerakhir: null, gagalPada: null });
  uji("RUGI dengan belum terealisasi tak diketahui → 'total ?' (bukan angka terealisasi saja)", /total \? \(belum terealisasi tak diketahui\)/.test(pR23.ringkas), pR23.ringkas);
  // kandidat: dompet_skor INSIDER/ALPHA ikut (gerbang 🧬 kini vonis BELI-SENDIRI-2), BIASA tidak
  const insS = db23.prepare("INSERT INTO dompet_skor (chain, wallet, kelas, skor, as_of) VALUES (?, ?, ?, ?, ?)");
  insS.run("solana", "SolInsider23", "INSIDER", 0.9, KINI); insS.run("bsc", "0xalpha23", "ALPHA", 0.5, KINI); insS.run("solana", "SolBiasa23", "BIASA", 0.1, KINI);
  _resetCachePraPumpUntukUji();
  const kd23 = kandidatDompetChain(db23);
  uji("kandidat: dompet_skor INSIDER/ALPHA ikut dinilai (paling akhir), BIASA tidak", kd23.some((k) => k.wallet === "SolInsider23") && kd23.some((k) => k.chain === "bsc" && k.wallet === "0xalpha23") && !kd23.some((k) => k.wallet === "SolBiasa23"), kd23);
}

// =====================================================================================================================
// BELI-SENDIRI-3 (3 Okt 2026, koreksi boss & data nyata): relayer Fomo = beli, airdrop asing tidak dihitung, toleransi unit 10 %,
// hitungan transaksi tidak dibandingkan, honeypot/likuiditas rendah → nilai kini 0, EVM hide_airdrop=false, transferIn wallet.
// =====================================================================================================================
console.log("(24) BELI-SENDIRI-3: relayer Fomo, airdrop, toleransi, likuiditas");
{
  const REL = RELAYER_FOMO_BAWAAN, SCAM = "0x7b7b0ab1408d929b375d9bcc6fc3fa8e150f5605";
  const ag = (o: Partial<ReturnType<typeof agregatKosong>>) => ({ ...agregatKosong(), ...o });
  const twDari = (m: Record<string, ReturnType<typeof agregatKosong>>) => ({ perToken: new Map(Object.entries(m)), info: { diambil: true, halaman: 1, lengkap: true, alasan: null } });
  uji("config bawaan: relayer Fomo 0xb92f…4f4f untuk robinhood & bsc (huruf kecil), Solana kosong",
    relayerChain("robinhood").join() === REL && relayerChain("bsc").join() === REL && relayerChain("solana").length === 0 && REL === REL.toLowerCase(), { rh: relayerChain("robinhood"), sol: relayerChain("solana") });

  // relayer → token dinilai sebagai beli (GMGN tidak mencatat swap: beli 0, transfer masuk 1)
  const tRel = tok({ sym: "RELONLY", ca: "0xAbCRel1", tin: 1, tinAmt: 1000, dijual: 1000, hasil: 500, saldo: 0, rp: 480 });
  const klRel = klasifikasiToken(tRel, ag({ relayerQ: 1000, relayerUsd: 200, txRelayer: ["0xt1"] }));
  uji("klasifikasi: transfer HANYA dari relayer → kategori bersih (bukan transfer saja), asal wallet", klRel.kat === "bersih" && klRel.asal === "wallet" && klRel.relayerQ === 1000 && klRel.relayerUsd === 200, klRel);
  const bRel = nilaiTokenBersih(tRel, klRel);
  uji("relayer: biaya = USD relayer $200, jual $500 → terealisasi +$300, modal $200", bRel.status === "DINILAI" && dekat(bRel.terealisasiUsd, 300) && dekat(bRel.modalUsd, 200) && bRel.terjual, bRel);
  const kRel = ringkasWallet({ chain: "robinhood", wallet: "0xw24", fetchedAt: KINI, lengkapHalaman: true, token: [tRel], kejadian: new Map(), relayer: [REL.toUpperCase()], transferWallet: twDari({ "0xabcrel1": ag({ relayerQ: 1000, relayerUsd: 200 }) }) });
  uji("ringkas: alamat token EVM dicocokkan huruf kecil; cakupan.relayerToken {1, $200}; relayerDipakai huruf kecil; terealisasi +$300",
    kRel.nTokenDinilai === 1 && dekat(kRel.terealisasiUsd, 300) && kRel.cakupan.relayerToken?.nToken === 1 && dekat(kRel.cakupan.relayerToken?.usd, 200) && kRel.relayerDipakai?.join() === REL && kRel.transferWallet?.diambil === true, kRel);
  const kRelSol = ringkasWallet({ chain: "solana", wallet: "W24s", fetchedAt: KINI, lengkapHalaman: true, token: [tRel], kejadian: new Map() });
  uji("tanpa relayer (Solana) token yang sama tetap transfer saja (tidak dihitung)", kRelSol.nTokenDinilai === 0 && kRelSol.cakupan.transferSajaTerlihat === 1 && kRelSol.relayerDipakai?.length === 0 && kRelSol.transferWallet === null, kRelSol.cakupan);
  uji("relayer tanpa USD (cost_usd & price_usd kosong) → TAK_LENGKAP (bukan biaya 0)", nilaiTokenBersih(tRel, klasifikasiToken(tRel, ag({ relayerQ: 1000, relayerUsdHilang: 1 }))).status === "TAK_LENGKAP");
  const klTak = klasifikasiToken(tRel, ag({ relayerQ: 50 }));
  uji("agregat transfer wallet ≠ holdings (50 vs 1000, terpotong) → asal takCocok, transfer dianggap asing (transfer saja)", klTak.asal === "takCocok" && klTak.kat === "transferSaja" && klTak.relayerQ === 0, klTak);

  // airdrop MICRO dari alamat bukan relayer → tidak dihitung walau bernilai besar
  const tMicro = tok({ sym: "MICRO", ca: "0xmicro", tin: 1, tinAmt: 1_000_000, saldo: 1_000_000, usd: 2_600_000, up: 2_600_000, harga: 2.6 });
  const kMicro = ringkasWallet({ chain: "robinhood", wallet: "0xw24", fetchedAt: KINI, lengkapHalaman: true, token: [...Array.from({ length: 10 }, () => terjual(10)), tMicro], kejadian: new Map(),
    relayer: [REL], transferWallet: twDari({ "0xmicro": ag({ asingQ: 1_000_000, asingUsd: 2_600_000 }) }) });
  uji("airdrop MICRO $2,6 jt dari 0x7b7b… (bukan relayer) → transfer saja, tidak dinilai & tidak ikut bobot; vonis UNTUNG dari 10 × +$10",
    kMicro.cakupan.transferSajaTerlihat === 1 && kMicro.nTokenDinilai === 10 && dekat(kMicro.terealisasiUsd, 100) && kMicro.belumTerealisasiUsd === 0 && kMicro.vonis === "UNTUNG" && dekat(kMicro.takDinilai.bobotUsd, 0), { c: kMicro.cakupan, v: kMicro.vonis, tak: kMicro.takDinilai });
  void SCAM;

  // campuran relayer + asing, berurutan waktu
  const b0 = Math.floor((KINI - 5 * HARI) / 1000);
  const kjCmp: Kejadian[] = [
    { ...kj(b0 + 1, "buy", 100, 100), tx_hash: "0xb1" },
    { ...kj(b0 + 2, "transfer_in", 100, 100), from_address: REL.toUpperCase(), tx_hash: "0xr1" },
    { ...kj(b0 + 3, "sell", 200, 800), tx_hash: "0xs1" },
    { ...kj(b0 + 4, "transfer_in", 200, 500), from_address: "0xdead", tx_hash: "0xa1" },
  ];
  const tCmp = tok({ sym: "CMP", ca: "0xcmp", beli: 1, tin: 2, tinAmt: 300, dibeli: 100, biaya: 100, dijual: 200, hasil: 800, saldo: 200, usd: 400, harga: 2, rp: 5000 });
  const p24 = petakanRelayer("robinhood", kjCmp, [REL]);
  uji("petakanRelayer: transfer dari relayer (huruf besar) → buy; dari 0xdead tetap transfer_in", p24.relayerQ === 100 && p24.relayerN === 1 && p24.kejadian[1]!.event_type === "buy" && p24.kejadian[3]!.event_type === "transfer_in", p24);
  const p24tx = petakanRelayer("robinhood", kjCmp.map((k) => ({ ...k, from_address: null })), [REL], ["0xR1"]);
  uji("petakanRelayer: from_address kosong → dipetakan lewat tx_hash agregat wallet", p24tx.relayerQ === 100 && p24tx.kejadian[1]!.event_type === "buy", p24tx);
  const klCmp = klasifikasiToken(tCmp, ag({ relayerQ: 100, relayerUsd: 100, asingQ: 200, asingUsd: 500, txRelayer: ["0xr1"] }));
  uji("klasifikasi: relayer + asing material (50 % unit, $500) → campuran, bukan debu", klCmp.kat === "campuran" && !klCmp.asingDebu, klCmp);
  const kCmp = ringkasWallet({ chain: "robinhood", wallet: "0xw24", fetchedAt: KINI, lengkapHalaman: true, token: [tCmp], kejadian: new Map([["0xcmp", kjCmp]]),
    relayer: [REL], transferWallet: twDari({ "0xcmp": ag({ relayerQ: 100, relayerUsd: 100, asingQ: 200, asingUsd: 500, txRelayer: ["0xr1"] }) }) });
  uji("campuran berurutan: beli 100 + relayer 100 lalu jual 200 $800 SEBELUM airdrop 200 → +$600 (semua jual milik sendiri), belum 0, modal $200",
    kCmp.cakupan.campuranDinilai === 1 && dekat(kCmp.terealisasiUsd, 600) && kCmp.belumTerealisasiUsd === 0 && dekat(kCmp.modalUsd, 200), { r: kCmp.rincianTop, c: kCmp.cakupan, tak: kCmp.takDinilai.top });
  const kCmpBeda = ringkasWallet({ chain: "robinhood", wallet: "0xw24", fetchedAt: KINI, lengkapHalaman: true, token: [tCmp], kejadian: new Map([["0xcmp", kjCmp.map((k) => ({ ...k, from_address: null, tx_hash: null }))]]),
    relayer: [REL], transferWallet: twDari({ "0xcmp": ag({ relayerQ: 100, relayerUsd: 100, asingQ: 200, asingUsd: 500 }) }) });
  uji("kejadian token tak memuat relayer padahal agregat wallet 100 → TAK_LENGKAP (bukan relayer diam-diam jadi asing)", kCmpBeda.cakupan.campuranTakLengkap === 1 && /relayer/.test(kCmpBeda.takDinilai.top[0]?.sebab ?? ""), kCmpBeda.takDinilai.top);

  // asing debu ≤ $20 dengan unit asing ≤ 10 % → dinilai seperti bersih, dicatat asingDiabaikan
  const tDebuUsd = tok({ sym: "DBU", beli: 1, tin: 1, tinAmt: 8, tinCost: 5, dibeli: 92, biaya: 92, dijual: 100, hasil: 300, saldo: 0 });
  const kDebu = ringkasWallet({ chain: "solana", wallet: "W24d", fetchedAt: KINI, lengkapHalaman: true, token: [tDebuUsd], kejadian: new Map() });
  uji("asing $5 (8 % unit) = debu ≤ $20 → dinilai seperti bersih: 300 × 0,92 − 92 = +$184; asingDiabaikan {1, $5}",
    campuranDebu(tDebuUsd) && kDebu.cakupan.campuranDebuSebagaiBersih === 1 && dekat(kDebu.terealisasiUsd, 184) && kDebu.cakupan.asingDiabaikan?.nToken === 1 && dekat(kDebu.cakupan.asingDiabaikan?.usd, 5), kDebu.cakupan);
  // verifikasi S1: debu USD tanpa batas porsi unit = rumus proporsional agregat (transfer SESUDAH jual memotong untung jual lama)
  const tDustBig = tok({ sym: "DUSTBIG", ca: "CADUST", beli: 1, tin: 1, tinAmt: 10_000_000, tinCost: 5, dibeli: 1_000_000, biaya: 1000, dijual: 1_000_000, hasil: 3000, saldo: 10_000_000, usd: 5, harga: 5e-7, rp: 2000 });
  const klDust = klasifikasiToken(tDustBig);
  const kjDust = [kj(1, "buy", 1_000_000, 1000), kj(2, "sell", 1_000_000, 3000), kj(3, "transfer_in", 10_000_000, 5)];
  const kDust = ringkasWallet({ chain: "solana", wallet: "W24s1", fetchedAt: KINI, lengkapHalaman: true, token: [...Array.from({ length: 9 }, () => terjual(20)), tDustBig], kejadian: new Map([["CADUST", kjDust]]) });
  uji("S1: 10 jt unit asing bernilai $5 (91 % unit) SESUDAH jual → BUKAN debu (jalur kejadian): +$2.000 + 9 × $20 = +$2.180, UNTUNG (dulu −$727 → RUGI)",
    klDust.kat === "campuran" && !klDust.asingDebu && kDust.cakupan.campuranDinilai === 1 && dekat(kDust.terealisasiUsd, 2180) && kDust.vonis === "UNTUNG", { klDust, t: kDust.terealisasiUsd, v: kDust.vonis, c: kDust.cakupan });
  uji("history_transfer_in_cost \"0\" = tidak diketahui (bukan debu $0): 30 % unit asing → bukan debu",
    !klasifikasiToken(tok({ beli: 1, tin: 1, tinAmt: 30, tinCost: 0, dibeli: 70, biaya: 70 })).asingDebu && klasifikasiToken(tok({ beli: 1, tin: 1, tinAmt: 30, tinCost: 0, dibeli: 70 })).asingUsd === null);

  // toleransi unit tak terlacak 10 % (kasus NEARKAT RugDalio)
  const tNear = tok({ sym: "NEARKAT", beli: 3, dibeli: 9_675_936, biaya: 10_000, dijual: 9_370_436, hasil: 36_000, saldo: 0, rp: 26_000 });
  const bNear = nilaiTokenBersih(tNear);
  const porsiNear = 9_370_436 / 9_675_936;
  uji("NEARKAT: beli 9.675.936, jual 9.370.436, saldo 0 (3,2 % tak terlacak) → DINILAI, terealisasi = pendapatan − biaya × porsi ≈ +$26.316",
    bNear.status === "DINILAI" && dekat(bNear.terealisasiUsd, 36_000 - 10_000 * porsiNear, 0.01) && dekat(bNear.biayaTakTerlacakDikeluarkanUsd ?? null, 10_000 * (1 - porsiNear), 0.01) && dekat(bNear.modalUsd, 10_000 * porsiNear, 0.01), bNear);
  const kNear = ringkasWallet({ chain: "solana", wallet: "W24n", fetchedAt: KINI, lengkapHalaman: true, token: [tNear], kejadian: new Map() });
  uji("ringkas: unitTakTerlacakDikeluarkan {1, ≈$315,73}, unitTakTerlacak (TAK_LENGKAP) 0", kNear.cakupan.unitTakTerlacakDikeluarkan?.nToken === 1 && dekat(kNear.cakupan.unitTakTerlacakDikeluarkan?.biayaUsd, 315.73, 0.01) && kNear.cakupan.unitTakTerlacak.nToken === 0 && kNear.nTokenTerjual === 1, kNear.cakupan);
  const bLebih = nilaiTokenBersih(tok({ beli: 1, dibeli: 9_675_936, biaya: 10_000, dijual: 8_500_000, hasil: 30_000, saldo: 0 }));
  uji("unit tak terlacak 12,2 % (> 10 %) → TAK_LENGKAP dengan biaya terdampak", bLebih.status === "TAK_LENGKAP" && dekat(bLebih.biayaTakTerlacakUsd ?? null, 10_000 * (1 - 8_500_000 / 9_675_936), 0.01), bLebih);
  const hHilang = nilaiTokenCampuran([kj(1, "buy", 100, 100), kj(2, "transfer_in", 100), kj(3, "sell", 100, 300)], 1, 92);
  uji("campuran: persediaan terlacak 100 > balance 92 (4 % tak terlacak) → dikeluarkan proporsional (biaya $4), bukan rugi", hHilang.status === "DINILAI" && dekat(hHilang.biayaTakTerlacakDikeluarkanUsd ?? null, 4) && dekat(hHilang.sisaSendiri.qty, 46) && dekat(hHilang.modalUsd, 96), hHilang);

  // hitungan transaksi beda tidak membuang token (kasus STONK: sell 19 vs 16, buy 10 vs 3)
  const tStonk = tok({ sym: "STONK", ca: "CASTONK", beli: 10, jualN: 19, tin: 1, tinAmt: 100, dibeli: 100, biaya: 100, dijual: 200, hasil: 400, saldo: 0, rp: 5000 });
  const kjStonk = [kj(1, "buy", 50, 50), kj(2, "buy", 50, 50), kj(3, "transfer_in", 100), kj(4, "sell", 100, 200), kj(5, "sell", 100, 200)];
  const kStonk = ringkasWallet({ chain: "solana", wallet: "W24t", fetchedAt: KINI, lengkapHalaman: true, token: [tStonk], kejadian: new Map([["CASTONK", kjStonk]]) });
  uji("STONK: 2 beli & 2 jual di kejadian vs history_total_buys 10 / sells 19, unit & USD cocok → DINILAI (+$100), bukan dibuang", kStonk.cakupan.campuranDinilai === 1 && dekat(kStonk.terealisasiUsd, 100), { c: kStonk.cakupan, tak: kStonk.takDinilai.top });
  uji("unit kejadian beda > 5 % tetap tidak cocok", /unit sell/.test(rekonsiliasiKejadian(tStonk, [kj(1, "buy", 100, 100), kj(3, "transfer_in", 100), kj(4, "sell", 180, 360)]) ?? ""));

  // honeypot / likuiditas rendah → nilai kini 0
  const hp = (o: Parameters<typeof tok>[0]) => nilaiTokenBersih(tok({ beli: 1, dibeli: 100, biaya: 100, saldo: 100, usd: 5000, harga: 50, ...o }));
  const bLik = hp({ lik: 500 }), bHp = hp({ honeypot: true }), bTanpaLik = hp({ lik: null }), bLikOk = hp({});
  uji("likuiditas $500 / honeypot (belum pernah dijual, likuiditas $50 rb) → belum = −$100 (nilai kini 0, bukan +$4.900 harga GMGN); likuiditas $50 rb → +$4.900",
    dekat(bLik.belumUsd, -100) && dekat(bHp.belumUsd, -100) && dekat(bLikOk.belumUsd, 4900) && dekat(bLik.tanpaLikuiditas?.nilaiGmgnUsd ?? null, 5000) && !bLikOk.tanpaLikuiditas,
    { bLik, bHp, bLikOk });
  uji("verifikasi: field liquidity TIDAK ADA = tidak diketahui → belum null (bukan 0, bukan harga GMGN), biaya sisa $100 ikut bobot tak dinilai",
    bTanpaLik.status === "DINILAI" && bTanpaLik.belumUsd === null && dekat(bTanpaLik.biayaSisaTanpaHargaUsd ?? null, 100) && bTanpaLik.likuiditasTakDiketahui === true && !bTanpaLik.tanpaLikuiditas, bTanpaLik);
  uji("tokenTanpaLikuiditas: is_honeypot \"true\"/1 dikenali (belum dijual, likuiditas < $100 rb)", tokenTanpaLikuiditas({ token: { is_honeypot: "true", liquidity: "99999" } }) && tokenTanpaLikuiditas({ token: { is_honeypot: 1, liquidity: "99999" } }) && !tokenTanpaLikuiditas({ token: { is_honeypot: false, liquidity: "1000" } }));
  const bHpJual = nilaiTokenBersih(tok({ beli: 1, dibeli: 100, biaya: 100, dijual: 50, hasil: 300, saldo: 50, usd: 9999, honeypot: true }));
  uji("verifikasi S7: honeypot pada token yang PERNAH dijual wallet ini → flag diabaikan: terealisasi +$250, belum 9.999 − 50 = +$9.949", dekat(bHpJual.terealisasiUsd, 250) && dekat(bHpJual.belumUsd, 9949) && !bHpJual.tanpaLikuiditas, bHpJual);
  const bCbBtc = nilaiTokenBersih(tok({ sym: "cbBTC", beli: 1, dibeli: 0.5, biaya: 30_000, saldo: 0.5, usd: 32_000, honeypot: true, lik: 6_800_000 }));
  uji("verifikasi S7: cbBTC honeypot=true tetapi likuiditas $6,8 jt (belum dijual) → flag diabaikan: belum +$2.000 (bukan −$30.000)", dekat(bCbBtc.belumUsd, 2000) && !bCbBtc.tanpaLikuiditas, bCbBtc);
  uji("likuiditas $500 tetap nilai kini 0 walau pernah dijual", tokenTanpaLikuiditas(tok({ dijual: 5, lik: 500 })));
  const tCmpHp = tok({ sym: "CMPHP", ca: "CAHP", beli: 1, tin: 1, tinAmt: 100, dibeli: 100, biaya: 100, saldo: 200, usd: 10_000, harga: 50, rp: 9000, lik: 10 });
  const kHp = ringkasWallet({ chain: "solana", wallet: "W24h", fetchedAt: KINI, lengkapHalaman: true, token: [...Array.from({ length: 10 }, () => terjual(10)), tCmpHp, tok({ beli: 1, dibeli: 100, biaya: 100, saldo: 100, usd: 3000, lik: 100 })],
    kejadian: new Map([["CAHP", [kj(1, "buy", 100, 100), kj(2, "transfer_in", 100)]]]) });
  uji("ringkas: campuran & bersih tanpa likuiditas → belum −$100 − $100 = −$200 (bukan +$7.900), cakupan.tokenTanpaLikuiditas {2, $8.000}",
    dekat(kHp.belumTerealisasiUsd, -200) && kHp.cakupan.tokenTanpaLikuiditas?.nToken === 2 && dekat(kHp.cakupan.tokenTanpaLikuiditas?.nilaiGmgnUsd, 8000) && dekat(kHp.terealisasiUsd, 100), kHp.cakupan);

  // EVM hide_airdrop=false, Solana true
  _setelUlangAntreanUntukUji();
  const qHold: Array<Record<string, string | number>> = [];
  const fHold: FetcherGmgn = async (req) => { qHold.push(req.query); return { http: 200, body: { code: 0, data: { list: [], next: "" } } }; };
  await ambilHoldings("robinhood", "0xw", oUji(fHold)); await ambilHoldings("bsc", "0xw", oUji(fHold)); await ambilHoldings("solana", "W", oUji(fHold));
  uji("holdings: robinhood & bsc hide_airdrop=false (token dari relayer terlihat), solana hide_airdrop=true; batas 60 halaman",
    qHold[0]!.hide_airdrop === "false" && qHold[1]!.hide_airdrop === "false" && qHold[2]!.hide_airdrop === "true" && MAKS_HALAMAN_HOLDINGS === 60, qHold);

  // pagination transferIn tingkat wallet
  _setelUlangAntreanUntukUji();
  const qTw: PermintaanGmgn[] = [];
  const tsBaru = b0 + 100, batas = b0;
  const fTw: FetcherGmgn = async (req) => {
    qTw.push(req);
    const c = String(req.query.cursor ?? "");
    if (!c) return { http: 200, body: { code: 0, data: { activities: [
      { timestamp: tsBaru, event_type: "transfer_in", token_amount: "1000", cost_usd: "200", tx_hash: "0xT1", from_address: REL.toUpperCase(), token: { address: "0xAbCRel1" } },
      { timestamp: tsBaru - 1, event_type: "transferIn", token_amount: "1000000", cost_usd: "2600000", tx_hash: "0xT2", from_address: SCAM, token: { address: "0xmicro" } },
    ], next: "w2" } } };
    if (c === "w2") return { http: 200, body: { code: 0, data: { activities: [
      { timestamp: tsBaru - 2, token_amount: "100", cost_usd: null, price_usd: "1.5", tx_hash: "0xT3", from_address: REL, token: { address: "0xcmp" } },
      { timestamp: tsBaru - 3, token_amount: "200", tx_hash: "0xT4", from_address: "0xdead", token: { address: "0xcmp" } },
      { timestamp: batas - 10, token_amount: "5", cost_usd: "1", tx_hash: "0xT5", from_address: "0xdead", token: { address: "0xlama" } },
    ], next: "w3" } } };
    return { http: 200, body: { code: 0, data: { activities: [{ timestamp: batas - 20, token_amount: "1", tx_hash: "x", from_address: REL, token: { address: "0xjangan" } }], next: "" } } };
  };
  const tw24 = await ambilTransferMasukWallet("robinhood", "0xw24", batas, [REL], oUji(fTw));
  uji("transferIn wallet: tanpa token_address, type transferIn, limit 100, cursor = data.next; berhenti di halaman yang memuat kejadian lebih tua dari batas (2 panggilan, bukan 3)",
    qTw.length === 2 && qTw.every((r) => r.jalur === JALUR_AKTIVITAS && !r.bertandaTangan && r.query.type === "transferIn" && r.query.limit === 100 && r.query.token_address === undefined && r.query.chain === "robinhood")
    && qTw[1]!.query.cursor === "w2" && tw24.info.lengkap && tw24.info.halaman === 2 && !tw24.perToken.has("0xjangan"), { qTw, info: tw24.info });
  const gRel = tw24.perToken.get("0xabcrel1"), gMic = tw24.perToken.get("0xmicro"), gCmp = tw24.perToken.get("0xcmp");
  uji("agregat per token (alamat huruf kecil): relayer vs asing, USD cadangan price_usd, USD hilang dihitung, tx relayer huruf kecil",
    gRel?.relayerQ === 1000 && gRel.relayerUsd === 200 && gRel.txRelayer.join() === "0xt1" && gMic?.asingQ === 1_000_000 && gMic.relayerQ === 0
    && gCmp?.relayerQ === 100 && dekat(gCmp.relayerUsd, 150) && gCmp.asingQ === 200 && gCmp.asingUsdHilang === 1, { gRel, gMic, gCmp });
  _setelUlangAntreanUntukUji();
  let pTw = 0;
  const twPotong = await ambilTransferMasukWallet("bsc", "0xw", 0, [REL], oUji(async () => { pTw++; return { http: 200, body: { code: 0, data: { activities: [{ timestamp: 5, token_amount: "1", from_address: REL, tx_hash: `t${pTw}`, token: { address: "0xa" } }], next: `c${pTw}` } } }; }));
  uji(`transferIn wallet tanpa batas waktu berhenti di ${MAKS_HALAMAN_TRANSFER_WALLET} halaman → lengkap=false, agregat sebagian tetap`, pTw === MAKS_HALAMAN_TRANSFER_WALLET && !twPotong.info.lengkap && twPotong.perToken.get("0xa")?.relayerQ === MAKS_HALAMAN_TRANSFER_WALLET, { pTw, info: twPotong.info });
  _setelUlangAntreanUntukUji();
  let g24: unknown = null;
  try { await ambilTransferMasukWallet("bsc", "0xw", 0, [REL], oUji(async () => ({ http: 200, body: { code: 0, data: { activities: [{ timestamp: 5, event_type: "buy", token_amount: "1", token: { address: "0xa" } }], next: "" } } }))); } catch (e) { g24 = e; }
  uji("transferIn wallet berisi event_type beli (API abaikan type) → GagalKejadianTetap", g24 instanceof GagalKejadianTetap, String(g24));

  // tick ujung ke ujung (robinhood): relayer-only + airdrop MICRO + campuran relayer/asing + 9 bersih
  const db24 = new Database(":memory:");
  jalankanMigrasiKe(db24);
  _setelUlangAntreanUntukUji();
  const minta24: PermintaanGmgn[] = [];
  const tRelT = tok({ sym: "RELONLY", ca: "0xAbCRel1", tin: 1, tinAmt: 1000, dijual: 1000, hasil: 500, saldo: 0, rp: 480, mulai: b0 - 5 });
  const tMicT = tok({ sym: "MICRO", ca: "0xmicro", tin: 1, tinAmt: 1_000_000, saldo: 1_000_000, usd: 2_600_000, up: 2_600_000, harga: 2.6, mulai: b0 - 5 });
  const tCmpT = { ...tCmp, start_holding_at: b0 - 5 }; // batas transferIn wallet = b0 − 5 → halaman 2 (kejadian b0 − 10) berhenti
  const f24: FetcherGmgn = async (req) => {
    minta24.push(req);
    if (req.jalur === JALUR_HOLDINGS) return { http: 200, body: { code: 0, data: { list: [...Array.from({ length: 9 }, () => terjual(100)), tRelT, tMicT, tCmpT], next: "" } } };
    if (req.query.token_address === undefined) return fTw(req);
    const tp = req.query.type === undefined ? "" : String(req.query.type);
    const akt = tp === "" ? [{ timestamp: b0 + 1, event_type: "buy", token_amount: "100", cost_usd: "100", tx_hash: "0xb1" }, { timestamp: b0 + 3, event_type: "sell", token_amount: "200", cost_usd: "800", tx_hash: "0xs1" }]
      : tp === "transferIn" ? [{ timestamp: b0 + 2, event_type: "transfer_in", token_amount: "100", cost_usd: "100", tx_hash: "0xT3", from_address: REL.toUpperCase() }, { timestamp: b0 + 4, event_type: "transfer_in", token_amount: "200", cost_usd: "500", tx_hash: "0xT4", from_address: "0xdead" }]
      : [];
    return { http: 200, body: { code: 0, data: { activities: akt, next: "" } } };
  };
  const r24 = await nilaiDompetChainTick(undefined, { db: db24, fetcher: f24, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "robinhood", wallet: "0xW24" }] });
  const v24 = vonisDompetChain("robinhood", "0xw24", db24, KINI);
  const k24 = v24?.kontrak;
  uji("tick robinhood: holdings hide_airdrop=false → transferIn wallet (2 hal.) → kejadian token campuran (3) = 6 panggilan",
    r24.status === "SELESAI" && minta24.length === 6 && minta24[0]!.query.hide_airdrop === "false" && minta24.filter((r) => r.query.token_address === "0xcmp").length === 3, { r24, minta24: minta24.map((r) => r.query) });
  uji("tick robinhood: RELONLY +$300 (relayer = beli) + CMP +$600 + 9 × +$100 = +$1.800, MICRO tidak dihitung, UNTUNG, kontrak BELI-SENDIRI-3",
    !!k24 && dekat(k24.terealisasiUsd, 1800) && k24.nTokenTerjual === 11 && k24.cakupan.transferSajaTerlihat === 1 && k24.cakupan.relayerToken?.nToken === 2 && k24.vonis === "UNTUNG"
    && k24.metodeVersi === "BELI-SENDIRI-3" && k24.relayerDipakai?.join() === REL && k24.transferWallet?.lengkap === true && k24.transferWallet.halaman === 2 && k24.belumTerealisasiUsd === 0, k24 && { c: k24.cakupan, t: k24.terealisasiUsd, v: k24.vonis, tw: k24.transferWallet, tak: k24.takDinilai.top });
  // relayer dimatikan lewat opsi (mis. config []) → tidak ada transferIn wallet, RELONLY = transfer saja
  _setelUlangAntreanUntukUji();
  minta24.length = 0;
  const r24b = await nilaiDompetChainTick(undefined, { db: db24, fetcher: f24, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "robinhood", wallet: "0xW24b" }], relayer: { robinhood: [] } });
  const k24b = vonisDompetChain("robinhood", "0xw24b", db24, KINI)?.kontrak;
  uji("relayer kosong → transferIn wallet TIDAK diambil (hemat panggilan), RELONLY transfer saja, CMP lama (relayer = asing) → hasil berbeda",
    r24b.status === "SELESAI" && !minta24.some((r) => r.query.token_address === undefined && r.jalur === JALUR_AKTIVITAS) && k24b?.transferWallet === null && k24b.cakupan.transferSajaTerlihat === 2, k24b && { c: k24b.cakupan, t: k24b.terealisasiUsd });

  // kontrak lama BELI-SENDIRI-2 tetap terbaca, tetapi antre menyegarkannya walau < 24 jam
  const lama24: KontrakBukti = { ...kU, metodeVersi: "BELI-SENDIRI-2", chain: "solana", wallet: "WLama24", fetchedAt: KINI - 3_600_000 };
  delete (lama24 as Partial<KontrakBukti>).relayerDipakai; delete (lama24 as Partial<KontrakBukti>).transferWallet;
  simpanKontrak(db24, lama24);
  simpanKontrak(db24, { ...kU, chain: "solana", wallet: "WBaru24", fetchedAt: KINI - 3_600_000 });
  const pLama = penilaianDompet("solana", "WLama24", db24, KINI);
  const a24 = antreDompetChain([{ chain: "solana", wallet: "WLama24" }, { chain: "solana", wallet: "WBaru24" }], KINI, db24);
  uji("kontrak lama BELI-SENDIRI-2 terbaca (vonis UNTUNG, metode lama terlihat); antre menyegarkannya walau 1 jam, kontrak BELI-SENDIRI-3 segar dilewati",
    pLama.vonis === "UNTUNG" && pLama.bagus && pLama.metode === "BELI-SENDIRI-2" && a24.length === 1 && a24[0]!.wallet === "WLama24", { pLama: pLama.metode, a24 });
}

// =====================================================================================================================
// VERIFIKASI BELI-SENDIRI-3 (3 Okt 2026, dua peninjau): token relayer ber-asal tak terpastikan tidak hilang diam-diam, jual Fomo =
// transfer keluar ke relayer, quote, skala agregat, tx_hash, batas waktu & berhenti-dini transferIn, holdings dua tahap, antre, 429.
// =====================================================================================================================
console.log("(25) verifikasi BELI-SENDIRI-3: asal tak pasti, jual lewat relayer, holdings dua tahap, antre, 429");
{
  const REL = RELAYER_FOMO_BAWAAN;
  const ag = (o: Partial<ReturnType<typeof agregatKosong>>) => ({ ...agregatKosong(), ...o });
  const twDari = (m: Record<string, ReturnType<typeof agregatKosong>>, lengkap = true) =>
    ({ perToken: new Map(Object.entries(m)), info: { diambil: true, halaman: lengkap ? 1 : MAKS_HALAMAN_TRANSFER_WALLET, lengkap, alasan: lengkap ? null : "terpotong" } });
  const sepuluh20 = () => Array.from({ length: 10 }, () => terjual(20));
  const rh = (token: TokenHoldings[], tw: ReturnType<typeof twDari> | null, kejadian = new Map<string, Kejadian[]>(), extra: Partial<Parameters<typeof ringkasWallet>[0]> = {}) =>
    ringkasWallet({ chain: "robinhood", wallet: "0xw25", fetchedAt: KINI, lengkapHalaman: true, token, kejadian, relayer: [REL], transferWallet: tw, ...extra });

  // S2: token relayer-saja, agregat transfer wallet terpotong (takCocok), rugi besar → dulu UNTUNG +$200 diam-diam
  const tRugi = tok({ sym: "RELRUGI", ca: "0xrelrugi", tin: 1, tinAmt: 1000, dijual: 1000, hasil: 500, saldo: 0, rp: -49_500 });
  const twRugi = twDari({ "0xrelrugi": ag({ relayerQ: 100, relayerUsd: 5000, txRelayer: ["0xtr1"] }) }, false);
  const klRugi = klasifikasiToken(tRugi, twRugi.perToken.get("0xrelrugi"));
  uji("S2 klasifikasi: agregat 100 ≠ holdings 1000 → takCocok, relayer sebagian 100/$5.000 → jalur asalTakPasti", klRugi.asal === "takCocok" && klRugi.relayerQSebagian === 100 && jalurKejadian(tRugi, klRugi, true) === "asalTakPasti" && jalurKejadian(tRugi, klRugi, false) === null, klRugi);
  const kS2 = rh([...sepuluh20(), tRugi], twRugi);
  uji("S2 tanpa kejadian: token asal tak pasti (realized GMGN −$49.500) TIDAK hilang → bobot tak dinilai, DATA_KURANG (bukan UNTUNG +$200)",
    kS2.vonis === "DATA_KURANG" && kS2.cakupan.asalTransferTakPasti?.takDinilai === 1 && dekat(kS2.takDinilai.bobotUsd, 49_500) && /asal transfer tak terpastikan/.test(kS2.takDinilai.top[0]?.sebab ?? "")
    && kS2.alasan.some((a) => /transferIn wallet tidak lengkap/.test(a)) && kS2.alasan.some((a) => /agregat transferIn wallet ≠ holdings/.test(a)), { v: kS2.vonis, c: kS2.cakupan.asalTransferTakPasti, tak: kS2.takDinilai });
  const kjRugi = [{ ...kj(1, "transfer_in", 1000, 50_000), from_address: REL, tx_hash: "0xtr1" }, { ...kj(2, "sell", 1000, 500), tx_hash: "0xs" }];
  const kS2b = rh([...sepuluh20(), tRugi], twRugi, new Map([["0xrelrugi", kjRugi]]));
  uji("S2 dengan kejadian per token (from_address = relayer): beli $50.000 → jual $500 = −$49.500 → RUGI −$49.300 (sama dengan data lengkap)",
    kS2b.vonis === "RUGI" && dekat(kS2b.terealisasiUsd, -49_300) && kS2b.cakupan.asalTransferTakPasti?.dinilai === 1 && kS2b.nTokenTerjual === 11, { v: kS2b.vonis, t: kS2b.terealisasiUsd, c: kS2b.cakupan.asalTransferTakPasti });
  const kS2c = rh([...sepuluh20(), tRugi], twRugi, new Map([["0xrelrugi", [{ ...kjRugi[0]!, from_address: "0xdead", tx_hash: "0xlain" }, kjRugi[1]!]]]));
  uji("S2 kejadian membuktikan semua transfer dari alamat lain (airdrop dijual) → transfer saja, tidak dihitung, bobot 0 → UNTUNG +$200",
    kS2c.vonis === "UNTUNG" && dekat(kS2c.terealisasiUsd, 200) && kS2c.cakupan.asalTransferTakPasti?.asingTerbukti === 1 && kS2c.cakupan.transferSajaTerlihat === 1 && dekat(kS2c.takDinilai.bobotUsd, 0), { c: kS2c.cakupan, tak: kS2c.takDinilai });
  const kS2d = rh([...sepuluh20(), tRugi], twRugi, new Map([["0xrelrugi", [{ ...kjRugi[0]!, from_address: null, tx_hash: "0xtakdikenal" }, kjRugi[1]!]]]));
  uji("S2 kejadian tanpa from_address (tx tak dikenal) → asal tetap tak pasti → TAK_LENGKAP berbobot, DATA_KURANG", kS2d.vonis === "DATA_KURANG" && /from_address/.test(kS2d.takDinilai.top[0]?.sebab ?? ""), kS2d.takDinilai.top);
  const kS2e = rh([...sepuluh20(), tRugi], twRugi, new Map([["0xrelrugi", [{ ...kjRugi[0]!, from_address: null }, kjRugi[1]!]]]));
  uji("S2 from_address kosong tetapi tx_hash ada di agregat sebagian (relayer) → dipetakan beli → RUGI", kS2e.vonis === "RUGI" && dekat(kS2e.terealisasiUsd, -49_300), { v: kS2e.vonis, t: kS2e.terealisasiUsd });
  // MICRO: airdrop yang hanya dipegang (tidak dijual, tanpa relayer di agregat sebagian) tetap transfer saja walau agregat tak cocok
  const tMic = tok({ sym: "MICRO", ca: "0xmicro25", tin: 1, tinAmt: 1_000_000, saldo: 1_000_000, usd: 2_600_000, up: 2_600_000, harga: 2.6 });
  const kMic = rh([...sepuluh20(), tMic], twDari({ "0xmicro25": ag({ asingQ: 400_000 }) }, false));
  uji("airdrop MICRO dipegang, agregat terpotong (takCocok), tanpa relayer & tanpa jual → tetap transfer saja, bobot 0, UNTUNG",
    kMic.vonis === "UNTUNG" && kMic.cakupan.transferSajaTerlihat === 1 && dekat(kMic.takDinilai.bobotUsd, 0) && kMic.cakupan.asalTransferTakPasti?.nToken === 0, { c: kMic.cakupan, tak: kMic.takDinilai });

  // S3: jual lewat Fomo = transfer KELUAR ke relayer
  const keluar = (i: number) => tok({ sym: `OUT${i}`, ca: `0xout${i}`, tin: 1, tinAmt: 1000, tout: 1000, saldo: 0 });
  const tKeluar = [1, 2, 3, 4, 5].map(keluar);
  const twKeluar = twDari(Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`0xout${i}`, ag({ relayerQ: 1000, relayerUsd: 1000 })])));
  const klOut = klasifikasiToken(tKeluar[0]!, twKeluar.perToken.get("0xout1"));
  uji("S3 jalur: token relayer dengan transfer keluar > 2 % → keluarRelayer; bobot = biaya unit keluar $1.000", jalurKejadian(tKeluar[0]!, klOut, true) === "keluarRelayer" && dekat(bobotJalur(tKeluar[0]!, klOut, "keluarRelayer"), 1000), klOut);
  const kS3 = rh([...sepuluh20(), ...tKeluar], twKeluar);
  uji("S3 tanpa kejadian: biaya transfer keluar ($5.000) ikut bobot tak dinilai → DATA_KURANG (bukan UNTUNG +$200 dengan 'bukan rugi')",
    kS3.vonis === "DATA_KURANG" && kS3.cakupan.transferKeluarTakPasti?.nToken === 5 && dekat(kS3.cakupan.transferKeluarTakPasti?.biayaUsd, 5000) && dekat(kS3.takDinilai.bobotUsd, 5000)
    && kS3.dataCukup.alasan.some((a) => /transfer keluar token relayer/.test(a)), { v: kS3.vonis, c: kS3.cakupan.transferKeluarTakPasti, a: kS3.dataCukup.alasan });
  const kjOut = (i: number): Kejadian[] => [{ ...kj(1, "transfer_in", 1000, 1000), from_address: REL, tx_hash: `0xin${i}` }, { ...kj(2, "transfer_out", 1000, 100), to_address: REL.toUpperCase(), tx_hash: `0xout${i}` }];
  const kS3b = rh([...sepuluh20(), ...tKeluar], twKeluar, new Map([1, 2, 3, 4, 5].map((i) => [`0xout${i}`, kjOut(i)])));
  uji("S3 dengan kejadian: transfer keluar KE relayer (huruf besar) = JUAL $100 → 5 × −$900 + $200 = −$4.300 → RUGI; jualLewatRelayer 5",
    kS3b.vonis === "RUGI" && dekat(kS3b.terealisasiUsd, -4300) && kS3b.cakupan.jualLewatRelayer?.nToken === 5 && kS3b.nTokenTerjual === 15 && kS3b.cakupan.transferKeluarTakPasti?.nToken === 0, { v: kS3b.vonis, t: kS3b.terealisasiUsd, c: kS3b.cakupan });
  const pOut = petakanRelayer("robinhood", [{ ...kj(2, "transfer_out", 10, 5), to_address: "0xteman" }, { ...kj(3, "transfer_out", 10), cost_usd: null, to_address: REL }], [REL]);
  uji("petakanRelayer: transfer keluar ke alamat lain tetap transfer keluar; ke relayer → sell (USD kosong → nilaiTokenCampuran TAK_LENGKAP)",
    pOut.kejadian[0]!.event_type === "transfer_out" && pOut.kejadian[1]!.event_type === "sell" && pOut.jualN === 1
    && nilaiTokenCampuran([kj(1, "buy", 20, 20), ...pOut.kejadian], 1).status === "TAK_LENGKAP", pOut);
  _setelUlangAntreanUntukUji();
  const kjAmbil = await ambilKejadian("robinhood", "0xw", "0xtok", oUji(async (req) => ({ http: 200, body: { code: 0, data: { activities: req.query.type === "transferOut" ? [{ timestamp: 2, event_type: "transfer_out", token_amount: "5", cost_usd: "1", tx_hash: "o", to_address: REL }] : [], next: "" } } })));
  uji("ambilKejadian menyimpan to_address", kjAmbil[0]?.to_address === REL, kjAmbil);

  // quote: WETH/USDC dari relayer (hasil jual Fomo) bukan beli
  const tWeth = tok({ sym: "WETH", ca: "0xweth25", tin: 1, tinAmt: 2, saldo: 2, usd: 8000, up: 100 });
  const kWeth = rh([...sepuluh20(), tWeth], twDari({ "0xweth25": ag({ relayerQ: 2, relayerUsd: 8000 }) }));
  uji("quote WETH dari relayer → BUKAN beli (transfer saja, relayerToken 0); tokenQuote simbol & alamat BSC (WBNB)",
    kWeth.cakupan.transferSajaTerlihat === 1 && kWeth.cakupan.relayerToken?.nToken === 0 && dekat(kWeth.terealisasiUsd, 200) && tokenQuote("bsc", "0xBB4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", null) && !tokenQuote("bsc", "0xabc", "PEPE"), kWeth.cakupan);

  // S5: agregat 960 cocok 5 % dengan holdings 1000 → diskalakan; jual 1000 tidak TAK_LENGKAP palsu (cek persediaan 2 %)
  const tS5 = tok({ sym: "S5", ca: "0xs5", tin: 1, tinAmt: 1000, dijual: 1000, hasil: 3000, saldo: 0 });
  const klS5 = klasifikasiToken(tS5, ag({ relayerQ: 960, relayerUsd: 960 }));
  const bS5 = nilaiTokenBersih(tS5, klS5);
  uji("S5: agregat relayer 960 vs holdings 1000 → diskalakan ke 1000; jual 1000 → DINILAI +$2.040 (bukan TAK_LENGKAP palsu)", dekat(klS5.relayerQ, 1000) && bS5.status === "DINILAI" && dekat(bS5.terealisasiUsd, 2040), { klS5, bS5 });

  // S4: tx_hash hanya cadangan bila from_address kosong
  const pS4 = petakanRelayer("robinhood", [{ ...kj(1, "transfer_in", 100, 100), from_address: REL, tx_hash: "0xsatu" }, { ...kj(1, "transfer_in", 900, 0), from_address: "0xdead", tx_hash: "0xsatu" }], [REL], ["0xsatu"]);
  uji("S4: satu tx memuat transfer dari relayer & dari 0xdead → hanya 100 unit relayer dipetakan beli (bukan 1.000)", pS4.relayerQ === 100 && pS4.kejadian[1]!.event_type === "transfer_in", pS4);

  // transferIn wallet: berhenti-dini saat semua agregat target cocok; urutan naik → berhenti-dini dimatikan
  _setelUlangAntreanUntukUji();
  let pCocok = 0;
  const fCocok: FetcherGmgn = async () => { pCocok++; return { http: 200, body: { code: 0, data: { activities: [
    { timestamp: 2000 - pCocok, token_amount: "100", cost_usd: "10", from_address: REL, tx_hash: `c${pCocok}`, token: { address: "0xA25" } }], next: `n${pCocok}` } } }; };
  const twCocok = await ambilTransferMasukWallet("robinhood", "0xw", 0, [REL], oUji(fCocok), { target: new Map([["0xa25", 200]]) });
  uji("transferIn wallet: tanpa batas waktu tetapi agregat target 0xa25 cocok (200) di halaman 2 → berhenti (2 panggilan, bukan 10), lengkap",
    pCocok === 2 && twCocok.info.lengkap && twCocok.info.berhenti === "semuaCocok" && twCocok.perToken.get("0xa25")?.relayerQ === 200, { pCocok, info: twCocok.info });
  _setelUlangAntreanUntukUji();
  let pNaik = 0;
  const twNaik = await ambilTransferMasukWallet("robinhood", "0xw", 1500, [REL], oUji(async () => { pNaik++; return { http: 200, body: { code: 0, data: { activities: [
    { timestamp: 1000 + pNaik * 10, token_amount: "1", from_address: "0xdead", tx_hash: `a${pNaik}`, token: { address: "0xb" } },
    { timestamp: 1001 + pNaik * 10, token_amount: "1", from_address: "0xdead", tx_hash: `b${pNaik}`, token: { address: "0xb" } }], next: pNaik < 4 ? `n${pNaik}` : "" } } }; }));
  uji("transferIn wallet urutan NAIK (kejadian halaman 1 lebih tua dari batas) → tidak berhenti palsu; sampai cursor habis (4 halaman), alasan menyebut urutan",
    pNaik === 4 && twNaik.info.lengkap && twNaik.info.berhenti === "habis" && /urutan/.test(twNaik.info.alasan ?? ""), { pNaik, info: twNaik.info });

  // tick: batas waktu transferIn hanya dari start_holding_at > 0; token bertanggal 0 yang agregatnya terpotong → kejadian per token
  const db25 = new Database(":memory:");
  jalankanMigrasiKe(db25);
  _setelUlangAntreanUntukUji();
  const b0 = Math.floor((KINI - 5 * HARI) / 1000);
  const minta25: PermintaanGmgn[] = [];
  const tA = tok({ sym: "A25", ca: "0xa25", tin: 1, tinAmt: 100, dijual: 100, hasil: 300, saldo: 0, rp: 200, mulai: b0 });
  const tB = tok({ sym: "B25", ca: "0xb25", tin: 1, tinAmt: 50, dijual: 50, hasil: 2000, saldo: 0, rp: 1950, mulai: 0 });
  const f25: FetcherGmgn = async (req) => {
    minta25.push(req);
    if (req.jalur === JALUR_HOLDINGS) return { http: 200, body: { code: 0, data: { list: [...Array.from({ length: 9 }, () => terjual(20)), tA, tB], next: "" } } };
    if (req.query.token_address === undefined) return { http: 200, body: { code: 0, data: { activities: [
      { timestamp: b0 + 10, token_amount: "100", cost_usd: "100", from_address: REL, tx_hash: "ta", token: { address: "0xA25" } },
      { timestamp: b0 - 10, token_amount: "7", cost_usd: "1", from_address: "0xdead", tx_hash: "tz", token: { address: "0xlama" } }], next: "lagi" } } };
    if (req.query.token_address !== "0xb25") return { http: 200, body: { code: 0, data: { activities: [], next: "" } } };
    const tp = String(req.query.type ?? "");
    const akt = tp === "" ? [{ timestamp: b0 - 100, event_type: "sell", token_amount: "50", cost_usd: "2000", tx_hash: "sb" }]
      : tp === "transferIn" ? [{ timestamp: b0 - 200, event_type: "transfer_in", token_amount: "50", cost_usd: "50", tx_hash: "tb", from_address: REL }] : [];
    return { http: 200, body: { code: 0, data: { activities: akt, next: "" } } };
  };
  const r25 = await nilaiDompetChainTick(undefined, { db: db25, fetcher: f25, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "robinhood", wallet: "0xW25" }] });
  const k25 = vonisDompetChain("robinhood", "0xw25", db25, KINI)?.kontrak;
  const tinWallet25 = minta25.filter((r) => r.jalur === JALUR_AKTIVITAS && r.query.token_address === undefined).length;
  uji("S8: token start_holding_at 0 tidak menghapus batas waktu → transferIn wallet 1 halaman (dulu 10); B25 (agregat tak ada) → kejadian per token 3 panggilan",
    r25.status === "SELESAI" && tinWallet25 === 1 && minta25.filter((r) => r.query.token_address === "0xb25").length === 3 && minta25.length === 5 && k25?.transferWallet?.berhenti === "batasWaktu", { r25, q: minta25.map((r) => r.query), tw: k25?.transferWallet });
  uji("tick: B25 dibeli lewat relayer (from_address kejadian) $50 → jual $2.000 = +$1.950 dinilai; A25 +$200; 9 × $20 → +$2.330 UNTUNG",
    !!k25 && dekat(k25.terealisasiUsd, 2330) && k25.cakupan.asalTransferTakPasti?.dinilai === 1 && k25.vonis === "UNTUNG" && k25.holdingsSemuaTerlihat === true, k25 && { t: k25.terealisasiUsd, c: k25.cakupan, tak: k25.takDinilai.top });

  // holdings dua tahap: hide_airdrop=false terpotong (spam) → hide_airdrop=true; token relayer 30 hari tersembunyi → bobot / DATA_KURANG
  const jalankanSpam = async (wallet: string, aktTransfer: (c: string) => { activities: unknown[]; next: string }) => {
    _setelUlangAntreanUntukUji();
    const q: PermintaanGmgn[] = [];
    const r = await nilaiDompetChainTick(undefined, { db: db25, fetcher: async (req) => {
      q.push(req);
      if (req.jalur === JALUR_HOLDINGS) {
        if (req.query.hide_airdrop === "false") return { http: 200, body: { code: 0, data: { list: [tok({ sym: "SPAM", ca: `0xspam${q.length}`, tin: 1 })], next: `s${q.length}` } } };
        return { http: 200, body: { code: 0, data: { list: Array.from({ length: 10 }, (_, i) => tok({ sym: `OK${i}`, ca: `0xok${wallet}${i}`, beli: 1, dibeli: 100, biaya: 100, dijual: 100, hasil: 120, rp: 20 })), next: "" } } };
      }
      return { http: 200, body: { code: 0, data: aktTransfer(String(req.query.cursor ?? "")) } };
    }, jedaMs: 0, tidur: async () => {}, kini: () => KINI, bucket: false, kandidat: [{ chain: "bsc", wallet }] });
    return { r, q, k: vonisDompetChain("bsc", wallet, db25, KINI)?.kontrak };
  };
  const baru = Math.floor((KINI - 2 * HARI) / 1000);
  const s1 = await jalankanSpam("0xsp1", () => ({ activities: [{ timestamp: baru, token_amount: "500", cost_usd: "5000", from_address: REL, tx_hash: "h1", token: { address: "0xHidden", symbol: "HID" } }], next: "" }));
  const holdF = s1.q.filter((r) => r.jalur === JALUR_HOLDINGS && r.query.hide_airdrop === "false").length, holdT = s1.q.filter((r) => r.jalur === JALUR_HOLDINGS && r.query.hide_airdrop === "true").length;
  uji(`holdings dua tahap: hide_airdrop=false berhenti di ${MAKS_HALAMAN_HOLDINGS_AIRDROP} halaman → hide_airdrop=true (lengkap) digabung; lengkapHalaman true, holdingsSemuaTerlihat false`,
    s1.r.status === "SELESAI" && holdF === MAKS_HALAMAN_HOLDINGS_AIRDROP && holdT === 1 && s1.k?.lengkapHalaman === true && s1.k.holdingsSemuaTerlihat === false && s1.k.nTokenTerjual === 10, { r: s1.r, holdF, holdT, k: s1.k && { l: s1.k.lengkapHalaman, s: s1.k.holdingsSemuaTerlihat } });
  uji("token relayer 2 hari lalu ($5.000) tidak ada di holdings → relayerTanpaHoldings {1, $5.000} ikut bobot → DATA_KURANG (bukan UNTUNG +$200 diam-diam)",
    s1.k?.vonis === "DATA_KURANG" && s1.k.cakupan.relayerTanpaHoldings?.nToken === 1 && dekat(s1.k.cakupan.relayerTanpaHoldings?.usd, 5000) && s1.k.takDinilai.top.some((x) => x.simbol === "HID"), s1.k && { v: s1.k.vonis, c: s1.k.cakupan.relayerTanpaHoldings, a: s1.k.dataCukup.alasan });
  const s2 = await jalankanSpam("0xsp2", (c) => ({ activities: [{ timestamp: baru, token_amount: "1", from_address: c === "" ? REL : "0xdebu", tx_hash: `d${c}`, token: { address: c === "" ? "0xokdisini" : `0xdebu${c}` } }], next: `x${c}1` }));
  uji("transferIn tak mencapai 30 hari (10 halaman debu) padahal ada bukti relayer → DATA_KURANG 'token beli lewat relayer Fomo bisa tersembunyi'",
    s2.k?.vonis === "DATA_KURANG" && s2.k.dataCukup.alasan.some((a) => /bisa tersembunyi/.test(a)) && s2.k.dataCukup.alasan.some((a) => /USD transfernya kosong/.test(a)), s2.k?.dataCukup.alasan);
  const s3 = await jalankanSpam("0xsp3", (c) => ({ activities: [{ timestamp: baru, token_amount: "1", from_address: "0xdebu", tx_hash: `e${c}`, token: { address: `0xdebu${c}` } }], next: `y${c}1` }));
  uji("tanpa bukti relayer sama sekali (10 halaman debu saja) → wallet bukan pengguna Fomo: tidak dipaksa DATA_KURANG → UNTUNG +$200",
    s3.k?.vonis === "UNTUNG" && dekat(s3.k.terealisasiUsd, 200) && !s3.k.dataCukup.alasan.some((a) => /tersembunyi/.test(a)), s3.k && { v: s3.k.vonis, a: s3.k.dataCukup.alasan });
  const s4 = await jalankanSpam("0xsp4", (c) => ({ activities: c === "" ? [{ timestamp: baru, token_amount: "1", cost_usd: "5", from_address: REL, tx_hash: "f0", token: { address: "0xokdisini" } }]
    : [{ timestamp: Math.floor((KINI - 40 * HARI) / 1000), token_amount: "1", from_address: "0xdebu", tx_hash: `f${c}`, token: { address: "0xlama" } }], next: c === "" ? "p2" : "p3" }));
  uji("ada bukti relayer tetapi transferIn mencapai horizon 30 hari (halaman 2) → token relayer 30 hari terlihat semua → tidak DATA_KURANG karena tersembunyi",
    s4.k?.transferWallet?.lewatHorizon === true && !s4.k.dataCukup.alasan.some((a) => /tersembunyi/.test(a)) && s4.k.cakupan.relayerTanpaHoldings?.nToken === 1 && s4.k.vonis === "UNTUNG" && s4.q.filter((r) => r.jalur === JALUR_AKTIVITAS).length === 2, s4.k && { tw: s4.k.transferWallet, a: s4.k.dataCukup.alasan });

  // antre: kontrak versi lama (RUGI) didahulukan dari wallet yang belum pernah dinilai
  const lamaRugi: KontrakBukti = { ...kR, metodeVersi: "BELI-SENDIRI-2", chain: "solana", wallet: "WLamaRugi25", fetchedAt: KINI - 2 * 3_600_000 };
  simpanKontrak(db25, lamaRugi);
  const a25 = antreDompetChain([{ chain: "solana", wallet: "WBaru25" }, { chain: "solana", wallet: "WLamaRugi25" }], KINI, db25);
  uji("antre: kontrak BELI-SENDIRI-2 RUGI (2 jam) di lapis 1 → SEBELUM wallet yang belum pernah dinilai", a25.map((x) => x.wallet).join(",") === "WLamaRugi25,WBaru25", a25);

  // 429: mundur yang melewati batas waktu wallet → anggaran habis (kontrak tersimpan), bukan menunggu watchdog
  _setelUlangAntreanUntukUji();
  let jam = KINI, p429 = 0;
  const tidur429b: number[] = [];
  const r429 = await nilaiDompetChainTick(undefined, { db: db25, fetcher: async () => {
    p429++;
    if (p429 === 1) { jam = KINI + PORSI_ANGGARAN_TICK * BATAS_TICK_MS - 30_000; return { http: 200, body: { code: 0, data: { list: [terjual(10)], next: "h2" } } }; }
    return { http: 429, body: { code: 429 } };
  }, jedaMs: 0, tidur: async (ms) => { tidur429b.push(ms); }, kini: () => jam, bucket: false, kandidat: [{ chain: "solana", wallet: "W25t" }] });
  const v429 = vonisDompetChain("solana", "W25t", db25, jam);
  uji("429 tanpa reset_at 30 dtk sebelum batas waktu wallet (dihitung dari awal tick) → tidak mundur 60 dtk; SELESAI DATA_KURANG (halaman terpotong)",
    r429.status === "SELESAI" && p429 === 2 && !tidur429b.some((ms) => ms >= 60_000) && v429?.kontrak.vonis === "DATA_KURANG" && v429.kontrak.lengkapHalaman === false, { r429, p429, tidur429b });

  // batas watchdog index.ts = BATAS_TICK_MS (dua angka tak boleh berbeda)
  const indeks = fs.readFileSync(path.resolve("src2", "index.ts"), "utf8");
  const mBatas = indeks.match(/registerJob\("nilai-dompet-chain"[^\n]*batasMs:\s*([0-9_]+)\s*\*\s*60_000/);
  uji("index.ts registerJob nilai-dompet-chain batasMs = BATAS_TICK_MS (30 mnt)", !!mBatas && Number(mBatas[1]!.replace(/_/g, "")) * 60_000 === BATAS_TICK_MS, mBatas?.[0]);

  // config relayer: alamat tak sah dibuang (peringatan), huruf besar dinormalkan, ganda dibuang
  const cfgRel = getConfig().nilaiDompet.relayerFomo, lamaBsc = cfgRel.bsc;
  cfgRel.bsc = ["0xBAD", REL.toUpperCase(), REL, "bukan alamat"];
  try { uji("relayerChain: alamat EVM tak sah dibuang, huruf besar → kecil, unik", relayerChain("bsc").join() === REL, relayerChain("bsc")); } finally { cfgRel.bsc = lamaBsc; }
  uji("statusLikuiditas: likuiditas ≥ $1.000 tanpa honeypot → ok; field tidak ada → takDiketahui", statusLikuiditas(tok({ lik: 5000 })) === "ok" && statusLikuiditas(tok({ lik: null })) === "takDiketahui");
}

console.log(`${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
