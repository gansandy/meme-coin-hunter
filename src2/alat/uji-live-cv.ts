// UJI VARIAN LIVE CV (kartu CONVICTION Solana, 24 Sep 2026) — npx tsx src2/alat/uji-live-cv.ts
//
// TANPA jaringan & TANPA order: DB SQLite in-memory (`_pakaiDbUntukUji`, data/hunter.db tidak disentuh), `fetch` global DIGANTI
// pagar yang MENOLAK semua permintaan, eksekusi (beliLive/jualLive/saldo on-chain/batal order GMGN), harga, jam, notify & simpan
// config DI-MOCK lewat `_pakaiDepsCvUntukUji`. Config hanya diubah DI MEMORI (simpanConfig tiruan, saveConfig tidak pernah dipanggil).
// Yang dijaga: saklar mati / hanyaData / chain robinhood / live mati / konfirmasi → TIDAK ada beli; satu beli per token; batas posisi
// (termasuk klaim yang sedang berjalan); rem chain yang sudah ada; rem rugi total (mematikan saklar + notify); kartu ulang;
// order GMGN CV tanpa loss_stop (varian lain tidak berubah); TP 3× menjual 1/3 tepat sekali (tick berulang & "restart");
// GMGN sudah menjual → bot tidak menjual ganda; moonbag 14×; horizon 7 hari; laporan /pm live vs kembar paper.
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSet } from "../db/database.js";
import { closeLivePosition, getLivePosition, insertLivePosition, insertLiveTrade, updateLivePositionAfterSell, updateLiveTrade, type LivePositionRow } from "../db/live.js";
import { beliLive, kondisiPengaman, type PermintaanBeli } from "../dagang/eksekutorLive.js";
import { _pakaiDepsCvUntukUji, aturanCv, tpsCv, barisPmCv, cvSetelahKartu, cvTick, nilaiKembar, pnlCvTotal, tautkanKembar, type KartuCv } from "../dagang/liveCv.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? ` — ${detail}` : ""}`); }
};

// ── pagar jaringan ──
const fetchAsli = globalThis.fetch;
let nFetch = 0;
globalThis.fetch = (async (masukan: unknown) => { nFetch++; throw new Error(`UJI: jaringan DILARANG (${String(masukan).slice(0, 80)})`); }) as typeof fetch;

// ── config di memori saja ──
const cfg = getConfig();
const cfgAwal = JSON.parse(JSON.stringify(cfg.gmgnTrade)) as typeof cfg.gmgnTrade;
const hdAwal = JSON.parse(JSON.stringify(cfg.hanyaData)) as typeof cfg.hanyaData;
function aturConfig(): void {
  Object.assign(cfg.gmgnTrade, JSON.parse(JSON.stringify(cfgAwal)));
  cfg.hanyaData.aktif = false;
  const g = cfg.gmgnTrade;
  g.aktif = true; g.konfirmasi = false; g.chains = ["solana", "robinhood"];
  g.cv = { aktif: true, chains: ["solana"], modalUsd: 10, maksPosisi: 5, batasRugiTotalUsd: 30, tpModalX: 3, moonbagTrailingPct: null, mcapMaksMasukUsd: null, jamWib: null, eksekutor: "gmgn", jupiter: { fileKunci: "config/solana-kunci.json", pubkeySimulasi: null, slippageBps: 300, maksPrioritasLamports: 200_000, batasWaktuKonfirmasiDetik: 60 } };
  g.maksPosisiLive = 20; g.maksBeliPerJam = 100; g.maksPosisiChain = { solana: 20 }; g.maksBeliPerJamChain = { solana: 100 }; g.maksBeliPerTokenPerHari = 1;
  // rem chain ASLI tetap diuji lewat kv live_jeda_chain_*; rem 7 hari dikosongkan supaya remChain tidak pernah memanggil saveConfig di uji
  g.maksRugiHarianChainUsd = {}; g.maksRugi7HariChainUsd = {};
  g.pengamanServer.aktif = true; g.pengamanServer.tanpaSl = false; g.pengamanServer.hanyaCadanganVarian = ["F4R"];
}

// ── mock eksekusi ──
let jam = Date.now();
let liveNyala = true;
let harga = 0.01;                       // harga kini (isi mock = 0,01)
const beliPanggil: PermintaanBeli[] = [];
const jualPanggil: Array<{ id: number; fraction: number; alasan: string }> = [];
const batalPanggil: number[] = [];
const notifs: string[] = [];
let simpan = 0;
const porsiAntrean: number[] = [];                      // jawaban saldo berurutan (dipakai dulu bila tidak kosong)
let porsiPaksa: number | null | undefined = undefined; // undefined = saldo on-chain mengikuti sisa_bps buku; angka = order GMGN sudah menjual
let beliPerilaku: "sukses" | "null" | "lempar" = "sukses";

function beliMock(p: PermintaanBeli): Promise<LivePositionRow | null> {
  beliPanggil.push(p);
  if (beliPerilaku === "null") return Promise.resolve(null);
  if (beliPerilaku === "lempar") return Promise.reject(new Error("uji: galat sesudah swap"));
  const lp = insertLivePosition({ positionId: null, chain: p.chain, tokenAddress: p.address, symbol: p.symbol, varian: p.varian, usdIn: p.usd, nativeIn: 0.05 });
  const tr = insertLiveTrade({ livePositionId: lp.id, positionId: null, chain: p.chain, tokenAddress: p.address, symbol: p.symbol, side: "BUY", bps: null, usd: p.usd, nativeAmount: 0.05, reason: `${p.varian}: ${p.alasan}`, status: "SUKSES" });
  updateLiveTrade(tr, { tokenAmount: String(Math.round((p.usd / 0.01) * 1e6)), priceUsd: 0.0095 }); // isi nyata = $10 / 1000 token = 0,01 (desimal 6)
  return Promise.resolve(lp);
}
function jualMock(lp0: LivePositionRow, fraction: number, alasan: string): Promise<boolean> {
  const lp = getLivePosition(lp0.id)!;
  if (lp.status !== "OPEN" || lp.sisa_bps <= 0) return Promise.resolve(false);
  jualPanggil.push({ id: lp.id, fraction, alasan });
  const bps = Math.round(fraction * 10_000);
  const sisaBaru = bps >= 9_990 ? 0 : Math.round(lp.sisa_bps * (1 - bps / 10_000));
  const usdOut = (lp.sisa_bps / 10_000) * fraction * lp.usd_in * (harga / 0.01);
  updateLivePositionAfterSell(lp.id, sisaBaru, usdOut, 0);
  if (sisaBaru === 0) { const s = getLivePosition(lp.id)!; closeLivePosition(lp.id, s.usd_out - s.usd_in, null); }
  return Promise.resolve(true);
}
_pakaiDepsCvUntukUji({
  sekarang: () => jam, liveAktif: () => liveNyala, adaKunciApi: () => true,
  beliLive: beliMock, jualLive: jualMock,
  porsiSaldo: async (lp) => (porsiAntrean.length ? porsiAntrean.shift()! : porsiPaksa !== undefined ? porsiPaksa : (getLivePosition(lp.id)?.sisa_bps ?? 0) / 10_000),
  batalkanPengaman: async (lp) => { batalPanggil.push(lp.id); },
  hargaKini: async () => harga, desimal: async () => 6,
  simpanConfig: () => { simpan++; }, notify: (t) => { notifs.push(t); },
});

function dbBaru(): Database.Database {
  const d = new Database(":memory:");
  jalankanMigrasiKe(d);
  _pakaiDbUntukUji(d);
  aturConfig();
  beliPanggil.length = 0; jualPanggil.length = 0; batalPanggil.length = 0; notifs.length = 0; simpan = 0;
  porsiPaksa = undefined; porsiAntrean.length = 0; beliPerilaku = "sukses"; liveNyala = true; harga = 0.01; jam = Date.now();
  return d;
}
const kartu = (ca: string, chain = "solana", kartuPada = jam): KartuCv => ({ chain, ca, symbol: ca.slice(0, 6).toUpperCase(), kartuPada, alasan: "conviction-konfluensi" });
const nLiveCv = (d: Database.Database): number => (d.prepare("SELECT COUNT(*) n FROM live_cv").get() as { n: number }).n;
const statusCv = (d: Database.Database, ca: string): string | undefined => (d.prepare("SELECT status FROM live_cv WHERE ca = ?").get(ca) as { status: string } | undefined)?.status;

console.log("\n1. SAKLAR — tidak ada beli, tidak ada baris");
{
  const d = dbBaru();
  cfg.gmgnTrade.cv.aktif = false;
  let r = await cvSetelahKartu(kartu("CAmati111"));
  ok("cv.aktif false → diam", r.hasil === "diam", JSON.stringify(r));
  cfg.gmgnTrade.cv.aktif = true; cfg.hanyaData.aktif = true;
  r = await cvSetelahKartu(kartu("CAhd11111"));
  ok("hanyaData aktif → diam", r.hasil === "diam" && /HANYA DATA/.test(r.alasan ?? ""), JSON.stringify(r));
  cfg.hanyaData.aktif = false;
  r = await cvSetelahKartu(kartu("0xrobinhood000000000000000000000000000001", "robinhood"));
  ok("chain robinhood → diam", r.hasil === "diam", JSON.stringify(r));
  liveNyala = false;
  r = await cvSetelahKartu(kartu("CAlivemati"));
  ok("gmgnTrade mati/jeda → diam", r.hasil === "diam", JSON.stringify(r));
  liveNyala = true; cfg.gmgnTrade.chains = ["robinhood"];
  r = await cvSetelahKartu(kartu("CAtanpaSol"));
  ok("solana tidak di gmgnTrade.chains → diam", r.hasil === "diam", JSON.stringify(r));
  cfg.gmgnTrade.chains = ["solana"]; cfg.gmgnTrade.konfirmasi = true;
  r = await cvSetelahKartu(kartu("CAkonfirm1"));
  ok("mode konfirmasi tombol → diam (belum didukung CV)", r.hasil === "diam", JSON.stringify(r));
  cfg.gmgnTrade.konfirmasi = false;
  // JAM WIB (24 Sep, docs/riset/skrip/konviksi-bt/HASIL-JAM-TAMBAH.md): cv.jamWib null → baku, semua jam boleh (diuji di
  // atas, tanpa jamWib diisi). Diisi → di luar jendela = diam "di luar jam", tanpa efek (sama seperti saklar lain di sini).
  const wibMidnightUtc = Date.UTC(2026, 0, 1, 0, 0, 0) - 7 * 3_600_000;
  const wibMs = (h: number, m = 0) => wibMidnightUtc + h * 3_600_000 + m * 60_000;
  cfg.gmgnTrade.cv.jamWib = { dari: 21, sampai: 7 };
  jam = wibMs(12, 0); // siang WIB → di luar jendela malam
  r = await cvSetelahKartu(kartu("CAjamsiang"));
  ok("jamWib diisi, siang WIB (di luar jendela) → diam 'di luar jam'", r.hasil === "diam" && r.alasan === "di luar jam", JSON.stringify(r));
  cfg.gmgnTrade.cv.jamWib = null; jam = Date.now();
  ok("TIDAK ada beliLive dipanggil", beliPanggil.length === 0, String(beliPanggil.length));
  ok("TIDAK ada baris live_cv (saklar = tanpa efek)", nLiveCv(d) === 0, String(nLiveCv(d)));
}

console.log("\n2. ORDER GMGN — CV tanpa loss_stop; varian lain tidak berubah");
{
  dbBaru();
  const k = kondisiPengaman({ posId: null, chain: "solana", address: "CAx", symbol: "X", usd: 10, varian: "CV", alasan: "u", slPct: null, tps: [{ naikPct: 200, jualPorsi: 1 / 3 }, { naikPct: 1300, jualPorsi: 1 }] }) ?? [];
  ok("CV: TP +200% jual 33% dan +1300% jual 100%", k.length === 2 && k[0]!.order_type === "profit_stop" && k[0]!.price_scale === "200" && k[0]!.sell_ratio === "33" && k[1]!.price_scale === "1300" && k[1]!.sell_ratio === "100", JSON.stringify(k));
  ok("CV: TIDAK ada loss_stop", !k.some((o) => o.order_type === "loss_stop"));
  ok("CV: TIDAK ada trailing bila moonbagTrailingPct null", !k.some((o) => o.order_type === "profit_stop_trace"));
  cfg.gmgnTrade.cv.moonbagTrailingPct = 40;
  const kt = kondisiPengaman({ posId: null, chain: "solana", address: "CAx", symbol: "X", usd: 10, varian: "CV", alasan: "u", slPct: null, tps: [{ naikPct: 200, jualPorsi: 1 / 3 }, { naikPct: 1300, jualPorsi: 1 }] }) ?? [];
  ok("CV + moonbagTrailingPct 40 → trailing sesudah +200%, masih tanpa loss_stop", kt.some((o) => o.order_type === "profit_stop_trace" && o.price_scale === "200" && o.drawdown_rate === "40") && !kt.some((o) => o.order_type === "loss_stop"), JSON.stringify(kt));
  cfg.gmgnTrade.cv.moonbagTrailingPct = null;
  const f4 = kondisiPengaman({ posId: 1, chain: "solana", address: "CAx", symbol: "X", usd: 10, varian: "F4", alasan: "u", slPct: 50, tps: [{ naikPct: 80, jualPorsi: 0.5 }] }) ?? [];
  ok("F4 tetap: TP + trailing + loss_stop SL+5 = 55", f4.some((o) => o.order_type === "profit_stop" && o.price_scale === "80") && f4.some((o) => o.order_type === "profit_stop_trace") && f4.some((o) => o.order_type === "loss_stop" && o.price_scale === "55"), JSON.stringify(f4));
  const f4r = kondisiPengaman({ posId: 1, chain: "solana", address: "CAx", symbol: "X", usd: 10, varian: "F4R", alasan: "u", slPct: 50, tps: [{ naikPct: 43, jualPorsi: 0.4 }] }) ?? [];
  ok("F4R tetap: tanpa TP (hanya cadangan) + loss_stop", !f4r.some((o) => o.order_type === "profit_stop") && f4r.some((o) => o.order_type === "loss_stop"), JSON.stringify(f4r));
}

console.log("\n3. BELI — satu beli per token, parameter benar, idempoten");
{
  const d = dbBaru();
  const r = await cvSetelahKartu(kartu("CAsatu111"));
  ok("kartu pertama → beli", r.hasil === "beli", JSON.stringify(r));
  const p = beliPanggil[0];
  ok("beliLive: varian CV, $10, posId null, tanpa SL", !!p && p.varian === "CV" && p.usd === 10 && p.posId === null && p.slPct === null, JSON.stringify(p));
  ok("beliLive: tps TP +200% jual 1/3, moonbag +1300% jual semua", !!p?.tps && Math.abs(p.tps[0]!.naikPct - 200) < 1e-9 && Math.abs(p.tps[0]!.jualPorsi - 1 / 3) < 1e-9 && Math.abs(p.tps[1]!.naikPct - 1300) < 1e-9 && p.tps[1]!.jualPorsi === 1, JSON.stringify(p?.tps));
  ok("beliLive: mcapMaksUsd tidak dikirim (ikut batas global) bila cv.mcapMaksMasukUsd null", p !== undefined && !("mcapMaksUsd" in p), JSON.stringify(p));
  ok("live_cv BELI + live_position_id", statusCv(d, "CAsatu111") === "BELI" && !!(d.prepare("SELECT live_position_id l FROM live_cv WHERE ca = 'CAsatu111'").get() as { l: number | null }).l);
  const r2 = await cvSetelahKartu(kartu("CAsatu111"));
  const r3 = await cvSetelahKartu(kartu("CAsatu111", "solana", jam + 3_600_000));
  const par = await Promise.all([cvSetelahKartu(kartu("CAsatu111")), cvSetelahKartu(kartu("CAsatu111"))]);
  ok("kartu yang sama / kartu ulang / dua tick bersamaan → 'sudah', beli tetap 1", r2.hasil === "sudah" && r3.hasil === "sudah" && par.every((x) => x.hasil === "sudah") && beliPanggil.length === 1, `${r2.hasil} ${r3.hasil} ${par.map((x) => x.hasil)} n=${beliPanggil.length}`);
  const dua = await Promise.all([cvSetelahKartu(kartu("CAbalap11")), cvSetelahKartu(kartu("CAbalap11"))]);
  ok("balapan dua pemanggil token baru → tepat satu beli", dua.filter((x) => x.hasil === "beli").length === 1 && beliPanggil.length === 2, JSON.stringify(dua));
  cfg.gmgnTrade.cv.mcapMaksMasukUsd = 0;
  await cvSetelahKartu(kartu("CAmcap000"));
  ok("cv.mcapMaksMasukUsd 0 → dikirim ke beliLive (tanpa batas mcap)", beliPanggil[2]?.mcapMaksUsd === 0, JSON.stringify(beliPanggil[2]));
}

console.log("\n4. GERBANG — kartu ulang, batas posisi, rem chain, beli gagal/galat");
{
  const d = dbBaru();
  d.prepare("INSERT INTO uji_kertas (grup, chain, ca, pengirim, pada, harga_masuk, tp_modal_x, moonbag_x) VALUES ('conv_kartu3x_semua', 'solana', 'CAulang11', 'x', ?, 0.01, 3, 14)").run(jam - 2 * 3_600_000);
  let r = await cvSetelahKartu(kartu("CAulang11"));
  ok("kembar paper tercatat di kartu SEBELUMNYA → LEWAT", r.hasil === "lewat" && statusCv(d, "CAulang11") === "LEWAT", JSON.stringify(r));
  cfg.gmgnTrade.cv.maksPosisi = 2;
  await cvSetelahKartu(kartu("CApos1111")); await cvSetelahKartu(kartu("CApos2222"));
  r = await cvSetelahKartu(kartu("CApos3333"));
  ok("maksPosisi 2 → kartu ke-3 LEWAT (posisi penuh)", r.hasil === "lewat" && /penuh/.test(r.alasan ?? "") && beliPanggil.length === 2, JSON.stringify(r));
  const d2 = dbBaru();
  cfg.gmgnTrade.cv.maksPosisi = 1;
  d2.prepare("INSERT INTO live_cv (chain, ca, kartu_pada, pada, status) VALUES ('solana', 'CAklaim11', ?, ?, 'KLAIM')").run(jam, jam);
  r = await cvSetelahKartu(kartu("CAklaim22"));
  ok("klaim lain yang SEDANG membeli ikut dihitung → LEWAT", r.hasil === "lewat" && beliPanggil.length === 0, JSON.stringify(r));
  jam += 11 * 60_000; tautkanKembar();
  ok("klaim basi > 10 mnt tanpa posisi → GAGAL (tidak diulang)", statusCv(d2, "CAklaim11") === "GAGAL", statusCv(d2, "CAklaim11"));
  const d3 = dbBaru();
  kvSet("live_jeda_chain_solana", String(Date.now() + 3_600_000));
  r = await cvSetelahKartu(kartu("CAremchn1"));
  ok("rem harian chain yang sudah ada dihormati → LEWAT", r.hasil === "lewat" && /rem harian solana/.test(r.alasan ?? "") && beliPanggil.length === 0, JSON.stringify(r));
  kvSet("live_jeda_chain_solana", "0");
  beliPerilaku = "null";
  r = await cvSetelahKartu(kartu("CAnull111"));
  ok("beliLive ditolak (null) → GAGAL", r.hasil === "gagal" && statusCv(d3, "CAnull111") === "GAGAL", JSON.stringify(r));
  beliPerilaku = "sukses";
  r = await cvSetelahKartu(kartu("CAnull111"));
  ok("token yang GAGAL tidak dibeli ulang di kartu berikutnya", r.hasil === "sudah" && beliPanggil.length === 1, JSON.stringify(r));
  beliPerilaku = "lempar";
  r = await cvSetelahKartu(kartu("CAlempar1"));
  ok("beliLive melempar → PERLU_CEK + notify, tidak diulang", r.hasil === "gagal" && statusCv(d3, "CAlempar1") === "PERLU_CEK" && notifs.some((t) => /PERLU_CEK/.test(t)), JSON.stringify(r));
}

console.log("\n5. REM RUGI TOTAL — terealisasi + belum ≤ −$30 → saklar mati + notify");
{
  const d = dbBaru();
  await cvSetelahKartu(kartu("CArugi111")); await cvSetelahKartu(kartu("CArugi222")); await cvSetelahKartu(kartu("CArugi333"));
  const [a, b, c] = (d.prepare("SELECT id FROM live_positions ORDER BY id").all() as Array<{ id: number }>).map((x) => x.id);
  closeLivePosition(a!, -10, null); closeLivePosition(b!, -10, null);
  kvSet(`live_cv_x_${c}`, JSON.stringify({ x: 0.05, pada: jam })); // posisi terbuka turun 95 % → belum terealisasi −9,5
  const p = pnlCvTotal();
  ok("pnlCvTotal: terealisasi −20, belum ≈ −9,5 → total −29,5", Math.abs(p.terealisasi + 20) < 1e-9 && Math.abs(p.belum + 9.5) < 1e-6, JSON.stringify(p));
  let r = await cvSetelahKartu(kartu("CArugi444"));
  ok("total −29,5 > −30 → masih boleh beli", r.hasil === "beli" && cfg.gmgnTrade.cv.aktif, JSON.stringify(r));
  kvSet(`live_cv_x_${c}`, JSON.stringify({ x: 0, pada: jam }));
  r = await cvSetelahKartu(kartu("CArugi555"));
  ok("total ≤ −30 → LEWAT rem CV", r.hasil === "lewat" && /rem CV/.test(r.alasan ?? ""), JSON.stringify(r));
  ok("saklar cv.aktif DIMATIKAN + simpanConfig + notify REM CV", !cfg.gmgnTrade.cv.aktif && simpan === 1 && notifs.some((t) => /REM LIVE CONVICTION/.test(t)), `aktif=${cfg.gmgnTrade.cv.aktif} simpan=${simpan}`);
  r = await cvSetelahKartu(kartu("CArugi666"));
  ok("sesudah rem: kartu berikutnya diam (butuh pemilik menyalakan lagi)", r.hasil === "diam" && beliPanggil.length === 4, JSON.stringify(r));
  ok("remCv tidak menyimpan config dua kali", simpan === 1, String(simpan));
}

console.log("\n6. EXIT — TP 3× jual 1/3 tepat sekali, moonbag 14×, horizon 7 hari");
{
  const d = dbBaru();
  await cvSetelahKartu(kartu("CAexit111"));
  const id = (d.prepare("SELECT id FROM live_positions").get() as { id: number }).id;
  harga = 0.0299; await cvTick(); await cvTick();
  ok("2,99× dua tick → tidak menjual", jualPanggil.length === 0, JSON.stringify(jualPanggil));
  harga = 0.03; await cvTick();
  ok("3× tick pertama → belum menjual (beri GMGN waktu)", jualPanggil.length === 0);
  await cvTick();
  ok("3× tick kedua (sisa masih penuh) → bot jual 1/3", jualPanggil.length === 1 && Math.abs(jualPanggil[0]!.fraction - 1 / 3) < 1e-9 && /CV_TP1/.test(jualPanggil[0]!.alasan), JSON.stringify(jualPanggil));
  ok("sesudah jual TP bot: order GMGN dibatalkan (tidak jual ganda)", batalPanggil.includes(id));
  const sisa = getLivePosition(id)!.sisa_bps;
  ok("sisa ≈ 66,7 %", sisa === 6_667, String(sisa));
  harga = 0.035; for (let i = 0; i < 4; i++) await cvTick();
  ok("tick berulang di atas 3× → TIDAK ada jual TP kedua", jualPanggil.length === 1, JSON.stringify(jualPanggil));
  // "restart": status TP tersimpan di DB/kv, bukan memori — hapus penanda kv, sisa_bps tetap mencegah jual ganda
  kvSet(`live_cv_tp1_${id}`, "");
  await cvTick(); await cvTick();
  ok("restart (penanda kv hilang) → sisa 66,7 % tetap mencegah jual TP kedua", jualPanggil.length === 1, JSON.stringify(jualPanggil));
  harga = 0.14; await cvTick();
  ok("14× tick pertama → belum jual moonbag", jualPanggil.length === 1);
  await cvTick();
  ok("14× tick kedua → jual semua sisa (moonbag)", jualPanggil.length === 2 && jualPanggil[1]!.fraction === 1 && /CV_MOON/.test(jualPanggil[1]!.alasan), JSON.stringify(jualPanggil));
  ok("posisi CLOSED", getLivePosition(id)!.status === "CLOSED");
  await cvTick(); await cvTick();
  ok("posisi tutup → tidak ada jual lagi", jualPanggil.length === 2);
}
{
  const d = dbBaru();
  await cvSetelahKartu(kartu("CAgmgn111"));
  const id = (d.prepare("SELECT id FROM live_positions").get() as { id: number }).id;
  // order TP GMGN terisi di server: saldo on-chain tinggal 67 % walau buku (sisa_bps) belum direkonsiliasi liveTick
  harga = 0.031; await cvTick();
  porsiAntrean.push(1, 0.67); await cvTick(); // tick ke-2: bacaan pertama penuh, bacaan ULANG tepat sebelum jual = 67 %
  porsiPaksa = 0.67;
  ok("GMGN mengisi TP di antara dua tick → baca ulang saldo sebelum jual → bot TIDAK menjual", jualPanggil.length === 0, JSON.stringify(jualPanggil));
  for (let i = 0; i < 4; i++) await cvTick();
  ok("saldo 67 % (buku belum direkonsiliasi) → tetap tidak ada jual TP", jualPanggil.length === 0 && getLivePosition(id)!.sisa_bps === 10_000, JSON.stringify(jualPanggil));
  ok("GMGN yang menjual → order GMGN tidak dibatalkan (moonbag GMGN tetap)", batalPanggil.length === 0);
  ok("cvTick TIDAK menulis pembukuan penjualan GMGN (satu penulis: liveTick)", getLivePosition(id)!.usd_out === 0);
  harga = 0.15; porsiPaksa = 0; await cvTick(); await cvTick();
  ok("saldo 0 (moonbag GMGN sudah menjual semua) → bot tidak mengirim jual", jualPanggil.length === 0, JSON.stringify(jualPanggil));
}
{
  const d = dbBaru();
  await cvSetelahKartu(kartu("CAhoriz11"));
  const id = (d.prepare("SELECT id FROM live_positions").get() as { id: number }).id;
  harga = 0.012; jam += 6 * 86_400_000; await cvTick();
  ok("hari ke-6 → tahan", jualPanggil.length === 0);
  jam += 86_400_000 + 60_000; await cvTick(); // +1 mnt: opened_at memakai jam nyata (bisa beberapa ms sesudah jam uji)
  ok("hari ke-7 → jual 100 % (horizon kembar paper)", jualPanggil.length === 1 && jualPanggil[0]!.fraction === 1 && /HORIZON/.test(jualPanggil[0]!.alasan), JSON.stringify(jualPanggil));
  ok("posisi CLOSED", getLivePosition(id)!.status === "CLOSED");
  harga = 0.0001; jam = Date.now();
  await cvSetelahKartu(kartu("CAjatuh11"));
  for (let i = 0; i < 5; i++) await cvTick();
  ok("harga −99 % (tanpa stop) → TIDAK dijual", jualPanggil.length === 1, JSON.stringify(jualPanggil));
}

console.log("\n7. LAPORAN /pm — live vs kembar paper kartu yang sama");
{
  const d = dbBaru();
  await cvSetelahKartu(kartu("CAlapor11"));
  d.prepare("INSERT INTO uji_kertas (grup, chain, ca, pengirim, pada, harga_masuk, tp_modal_x, moonbag_x, kena_tp_modal, kena_moonbag, harga_terakhir, hasil_x, status) VALUES ('conv_kartu3x_semua', 'solana', 'CAlapor11', 'x', ?, 0.01, 3, 14, 1, 0, 0.02, 2.5, 'aktif')").run(jam);
  harga = 0.03; await cvTick(); await cvTick(); // TP bot → 1/3 terjual di 3×
  harga = 0.02; await cvTick();
  const baris = barisPmCv();
  const teks = baris.join("\n");
  ok("baris CV memuat beli 1 & terbuka 1", /beli 1/.test(teks) && /terbuka 1/.test(teks), teks);
  ok("baris memuat pembanding kembar paper (1 kartu sama)", /vs kembar paper conv_kartu3x_semua \(1 kartu sama\)/.test(teks), teks);
  // live: 1/3 di 3× (= $10) + 2/3 di 2× (≈ $13,33) → +133 %; paper aturan live: 1/3×3 + 2/3×2 − 1 = +133 %; paper 50 %: 2,5 − 1 = +150 %
  ok("live +133 % · paper +150 % · paper aturan live +133 %", /live \+133%/.test(teks) && /paper \+150%/.test(teks) && /paper aturan live \+133%/.test(teks), teks);
  ok("nilaiKembar: moonbag kena → 1/3×3 + 2/3×14 = 10,33", Math.abs(nilaiKembar(true, true, 5, 3, 14, 1 / 3) - (1 + 28 / 3)) < 1e-9);
  ok("nilaiKembar porsi 0,5 = nilaiHasil paper (0,5×3 + 0,5×14)", Math.abs(nilaiKembar(true, true, 5, 3, 14, 0.5) - 8.5) < 1e-9);
  cfg.gmgnTrade.cv.aktif = false; dbBaru(); cfg.gmgnTrade.cv.aktif = false;
  ok("saklar mati & tanpa data → satu baris 'saklar MATI'", barisPmCv().length === 1 && /saklar MATI/.test(barisPmCv()[0]!), barisPmCv().join(" | "));
}

console.log("\n8. KEMBAR = BACKTEST: grup conv_kartu3x_semua (moonbag 3×) → jual SEMUA di 3×, satu order");
{
  const grupAwal = cfg.ujiKertas.grup;
  cfg.ujiKertas.grup = [...grupAwal.filter((g) => g.nama !== "conv_kartu3x_semua"), { ...(grupAwal[0] ?? {}), nama: "conv_kartu3x_semua", aktif: true, tpModalX: 3, moonbagX: 3 } as unknown as (typeof grupAwal)[number]];
  const a = aturanCv();
  ok("aturanCv: tpPorsi 1, moonX 3", a.tpPorsi === 1 && a.moonX === 3, JSON.stringify(a));
  const t = tpsCv(a);
  ok("tpsCv: satu order +200 % jual 100 %", t.length === 1 && Math.abs(t[0]!.naikPct - 200) < 1e-9 && t[0]!.jualPorsi === 1, JSON.stringify(t));
  cfg.ujiKertas.grup = grupAwal;
}

console.log("\n9. MODE HANYA DATA — hanya varian di varianIzin yang boleh beli live");
{
  dbBaru();
  cfg.hanyaData.aktif = true; cfg.hanyaData.varianIzin = ["CV"];
  const r = await cvSetelahKartu(kartu("CAizinCV1"));
  ok("hanyaData aktif + varianIzin CV → live conviction boleh beli", r.hasil === "beli" && beliPanggil.length === 1, JSON.stringify(r));
  const nF = nFetch;
  const lp = await beliLive({ posId: null, chain: "solana", address: "CAvarianLain", symbol: "LAIN", usd: 10, varian: "F4R", alasan: "uji" } as unknown as PermintaanBeli);
  ok("pintu pusat: varian F4R di MODE HANYA DATA → ditolak tanpa jaringan", lp === null && nFetch === nF, String(nFetch - nF));
  cfg.hanyaData.varianIzin = [];
  const r2 = await cvSetelahKartu(kartu("CAizinCV2"));
  ok("varianIzin kosong → live conviction diam", r2.hasil === "diam", JSON.stringify(r2));
  cfg.hanyaData.aktif = false;
}

ok("tidak ada permintaan jaringan sama sekali", nFetch === 0, String(nFetch));

_pakaiDepsCvUntukUji(null);
_pakaiDbUntukUji(null);
Object.assign(cfg.gmgnTrade, cfgAwal); Object.assign(cfg.hanyaData, hdAwal);
globalThis.fetch = fetchAsli;
console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA YANG GAGAL"} — ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
