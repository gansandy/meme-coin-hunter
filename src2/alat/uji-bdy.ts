// UJI VARIAN BDY (ikuti pilihan Badidoyo, 26 Sep 2026) — npx tsx src2/alat/uji-bdy.ts
//
// TANPA jaringan & TANPA transaksi nyata: DB SQLite in-memory + migrasi asli (`_pakaiDbUntukUji`, data/hunter.db tidak disentuh),
// harga batch/teliti, lilin 1 m, beliLive/jualLive, jam & notify DI-MOCK lewat `_pakaiDepsBdyUntukUji`. Config hanya diubah DI
// MEMORI (saveConfig tidak pernah dipanggil).
//
// Yang dijaga: bawaan (paper nyala, live mati, $15, maks 2, pengirim anggota#ba34f5, duaLangkah, rata-rata 20 lilin); deteksi pilihan
// dari CA grade A anggota#ba34f5 & kartu First Call (acuan), abaikan pengirim/topik lain; satu posisi per token; TP 50 % tepat sekali
// di 2× (dua bacaan, bacaan teliti wajib setuju); tanpa SL sebelum 2× (−90 % tetap pegang); SL impas hanya sesudah TP; END OF RUN
// menjual habis sebelum/sesudah TP; live tidak jalan saat saklar mati / MODE HANYA DATA tanpa BDY; live Entry 1/TP/SL impas/END OF RUN;
// anti-kejar & maks terbuka; duaLangkah: Entry 1 = 1/3, Entry 2 hanya bila zona + hammer + volume (atau ZONA ENTRI KONFIRMASI),
// cut −20 % tanpa konfirmasi, rata-rata masuk dipakai untuk TP & SL impas (paper & live); simulasi replay; kartu lolos chat ringkas.
import Database from "better-sqlite3";
import { ConfigSchema, getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, getDb, kvSet } from "../db/database.js";
import { closeLivePosition, getLivePosition, insertLivePosition, insertLiveTrade, tambahModalLivePosition, updateLivePositionAfterSell, updateLiveTrade, type LivePositionRow } from "../db/live.js";
import { alasanTolakTambah, kondisiPengaman, type PermintaanBeli } from "../dagang/eksekutorLive.js";
import {
  _pakaiDepsBdyUntukUji, barisPmBdy, bdyTick, uraiLevelBadi, keputusanHargaBdy, lilinE2Ok, lilinHammer, mcFirstCall, simulasiBdy, teksBdy, uraiPesanBdy,
  JOB_BDY, VARIAN_LIVE_BDY, type BarisBdy, type BacaanHarga,
} from "../dagang/bdy.js";
import type { Candle } from "../collectors/types.js";
import { ekstrakCa } from "../util/ca.js";
import { registerJob, setIzinJob, daftarJobDitolak } from "../scheduler.js";
import { onNotify } from "../events.js";
import { _lolosChatUtamaUntukUji as lolos, kirimPenting } from "../telegram/bot.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? ` — ${detail}` : ""}`); }
};
const dekat = (a: number | null | undefined, b: number, eps = 1e-6): boolean => a !== null && a !== undefined && Math.abs(a - b) < eps;

// ── 0. BAWAAN ──
console.log("\n0. BAWAAN");
const cfg = getConfig();
const bdyAwal = JSON.parse(JSON.stringify(cfg.bdy)) as typeof cfg.bdy;
const hdAwal = JSON.parse(JSON.stringify(cfg.hanyaData)) as typeof cfg.hanyaData;
const gAwal = JSON.parse(JSON.stringify(cfg.gmgnTrade)) as typeof cfg.gmgnTrade;
{
  const b = ConfigSchema.shape.bdy.parse(undefined);
  ok("skema bawaan bdy: paper NYALA, live MATI, $15, maks 2 terbuka, pengirim [anggota#ba34f5], duaLangkah, rata-rata volume 20 lilin",
    b.aktif === true && b.liveAktif === false && b.modalUsd === 15 && b.maksTerbuka === 2 && b.pengirim.join(",") === "anggota#ba34f5" && b.modeMasuk === "duaLangkah" && b.volRataLilin === 20, JSON.stringify(b));
  ok("config yang dimuat (laptop): live BDY mati", cfg.bdy.liveAktif === false);
  const hd = ConfigSchema.shape.hanyaData.parse(undefined);
  ok("skema bawaan hanyaData: BDY TIDAK di varianIzin; job bdy di jobIzin bawaan (paper)", !hd.varianIzin.includes(VARIAN_LIVE_BDY) && hd.jobIzin.includes(JOB_BDY));
  ok("kondisiPengaman: varian BDY tanpa order server GMGN (tanpa SL/TP/trailing di server)", kondisiPengaman({ posId: null, chain: "solana", address: "x", symbol: null, usd: 5, varian: VARIAN_LIVE_BDY, alasan: "" }) === null);
  setIzinJob(["tangga-kol"]);
  registerJob(JOB_BDY, () => 20_000, async () => { throw new Error("UJI: job tidak boleh jalan"); });
  ok("scheduler MODE HANYA DATA: job bdy tanpa izin → TIDAK didaftarkan", daftarJobDitolak().includes(JOB_BDY));
  setIzinJob(null);
}

// ── CA tiruan (base58 sah, akhiran pump) ──
const ca = (s: string): string => (s + "pump").padStart(44, "2");
const CA = { A: ca("Aa"), B: ca("Bb"), C: ca("Cc"), D: ca("Dd"), E: ca("Ee"), F: ca("Ff"), G: ca("Gg"), H: ca("Hh"), J: ca("Jj"), K: ca("Kk"), M: ca("Mm"), N: ca("Nn"), P: ca("Pp"), Q: ca("Qq"), R: ca("Rr") };

// ── 1. PENGURAI (murni) ──
console.log("\n1. PENGURAI PESAN");
{
  const P = (o: Partial<{ kanal: string | null; pengirim: string; teks: string }>) => ({ id: 1, pada_pesan: 0, msg_id: 1, kanal: o.kanal ?? "CA grade A", pengirim: o.pengirim ?? "anggota#ba34f5", teks: o.teks ?? `${CA.A}\n\nMC 40k`, ca_json: JSON.stringify(ekstrakCa(o.teks ?? `${CA.A}\n\nMC 40k`)), mcap_saat: 40_000 });
  const peng = ["anggota#ba34f5"];
  const a = uraiPesanBdy(P({}), peng);
  ok("CA grade A dari anggota#ba34f5 → pilihan 'badidoyo', acuan MC di pesan 40K", a?.jenis === "pilih" && a.pemicu === "badidoyo" && a.acuanMc === 40_000 && a.ca[0] === CA.A, JSON.stringify(a));
  const kartu = `🔍‍ hiero.os ($HIERO)\n➰ MC:   $44.14K\n${CA.B}\n\n✨ First Call by mrbadidoyo @ 15.6K \n`;
  const b = uraiPesanBdy({ ...P({ pengirim: "anggota#d404af", teks: kartu }), ticker: "HIERO" }, peng);
  ok("kartu TokenScan 'First Call by mrbadidoyo @ 15.6K' di CA grade A → pilihan 'first_call', acuan 15.600, simbol", b?.jenis === "pilih" && b.pemicu === "first_call" && b.acuanMc === 15_600 && b.sym === "HIERO", JSON.stringify(b));
  ok("mcFirstCall: '@ 1.2M' → 1.200.000; tanpa baris → null", mcFirstCall("✨ First Call by mrbadidoyo @ 1.2M") === 1_200_000 && mcFirstCall("halo") === null);
  ok("pengirim lain di CA grade A → diabaikan", uraiPesanBdy(P({ pengirim: "anggota#123456" }), peng) === null);
  ok("anggota#ba34f5 di topik lain (General) → diabaikan", uraiPesanBdy(P({ kanal: "General" }), peng) === null);
  ok("First Call oleh caller lain → diabaikan", uraiPesanBdy(P({ pengirim: "anggota#d404af", teks: `${CA.B}\n✨ First Call by caller1 @ 248.36M` }), peng) === null);
  ok("First Call mrbadidoyo di topik lain (CA DARI MEMBER) → diabaikan", uraiPesanBdy(P({ kanal: "CA DARI MEMBER", pengirim: "anggota#d404af", teks: kartu }), peng) === null);
  ok("CA EVM (0x…) → diabaikan (Solana saja)", uraiPesanBdy(P({ teks: "0x1234567890abcdef1234567890abcdef12345678" }), peng) === null);
  const e = uraiPesanBdy(P({ kanal: "BADI ALPHA", pengirim: "badidogbot", teks: `🩸 TURUN — END OF RUN — MPAIR ⚡⚡\n${CA.A}\nharga -34.7% dari call` }), peng);
  ok("badidogbot 'END OF RUN' + CA (topik mana pun) → eor", e?.jenis === "eor" && e.ca[0] === CA.A);
  ok("'END OF RUN' dari anggota biasa → diabaikan (bukan pilihan juga karena topik)", uraiPesanBdy(P({ kanal: "BADI ALPHA", pengirim: "anggota#123456", teks: `END OF RUN ${CA.A}` }), peng) === null);
  ok("pengumuman 'END OF RUN' tanpa CA → diabaikan", uraiPesanBdy(P({ kanal: "BADI ALPHA", pengirim: "badidogbot", teks: "🩸 END OF RUN — struktur rusak" }), peng) === null);
  const z = uraiPesanBdy(P({ kanal: "BADI ALPHA", pengirim: "badidogbot", teks: `✅ ZONA ENTRI KONFIRMASI — XYZ\n${CA.C}` }), peng);
  ok("badidogbot 'ZONA ENTRI KONFIRMASI' + CA → zona", z?.jenis === "zona" && z.ca[0] === CA.C);
  ok("keputusan: sebelum TP tanpa SL (0,1× → null), 2× → TP; sesudah TP: 1,0× → SL_IMPAS, 1,01× → null",
    keputusanHargaBdy({ harga: 0.1, rata: 1, sudahTp: false, anchorCut: null }) === null && keputusanHargaBdy({ harga: 2, rata: 1, sudahTp: false, anchorCut: null }) === "TP"
    && keputusanHargaBdy({ harga: 1, rata: 1, sudahTp: true, anchorCut: null }) === "SL_IMPAS" && keputusanHargaBdy({ harga: 1.01, rata: 1, sudahTp: true, anchorCut: null }) === null);
  ok("keputusan duaLangkah tanpa konfirmasi: harga < 0,8 × anchor → CUT; = 0,8 × anchor → null",
    keputusanHargaBdy({ harga: 0.79, rata: 1, sudahTp: false, anchorCut: 1 }) === "CUT" && keputusanHargaBdy({ harga: 0.8, rata: 1, sudahTp: false, anchorCut: 1 }) === null);
}

// ── mock pasar & eksekusi ──
let jam = Date.UTC(2026, 8, 26, 3, 0, 0);
let liveNyala = true;
const SUPPLY = 100_000;                           // MC = harga × 100.000 (harga 1,0 ⇔ MC $100K)
const harga = new Map<string, number>();          // bacaan batch (DexScreener tiruan)
const telitiBeda = new Map<string, number>();     // bacaan teliti bila berbeda dari batch
const lilinMap = new Map<string, Candle[]>();
const notifs: string[] = [];
const beliPanggil: PermintaanBeli[] = [];
const jualPanggil: Array<{ id: number; fraction: number; alasan: string }> = [];
let nLilinPanggil = 0;
const bacaan = (c: string, h: number | undefined): BacaanHarga | null => (h === undefined ? null : { harga: h, mc: h * SUPPLY });

function beliMock(p: PermintaanBeli): Promise<LivePositionRow | null> {
  beliPanggil.push(p);
  if (alasanTolakTambah(p)) return Promise.resolve(null);
  const h = telitiBeda.get(p.address) ?? harga.get(p.address) ?? 1;
  const lp = p.tambahKeLpId !== undefined ? tambahModalLivePosition(p.tambahKeLpId, p.usd, 0.01)
    : insertLivePosition({ positionId: null, chain: p.chain, tokenAddress: p.address, symbol: p.symbol, varian: p.varian, usdIn: p.usd, nativeIn: 0.01 });
  const tr = insertLiveTrade({ livePositionId: lp.id, positionId: null, chain: p.chain, tokenAddress: p.address, symbol: p.symbol, side: "BUY", bps: null, usd: p.usd, nativeAmount: 0.01, reason: `${p.varian}: ${p.alasan}`, status: "SUKSES" });
  updateLiveTrade(tr, { tokenAmount: String(Math.round((p.usd / h) * 1e6)), priceUsd: h });
  return Promise.resolve(getLivePosition(lp.id)!);
}
function jualMock(lp0: LivePositionRow, fraction: number, alasan: string): Promise<boolean> {
  const lp = getLivePosition(lp0.id)!;
  if (lp.status !== "OPEN" || lp.sisa_bps <= 0) return Promise.resolve(false);
  jualPanggil.push({ id: lp.id, fraction, alasan });
  const h = telitiBeda.get(lp.token_address) ?? harga.get(lp.token_address) ?? 1;
  const tok = (getDb().prepare("SELECT SUM(usd / price_usd) t FROM live_trades WHERE live_position_id = ? AND side = 'BUY'").get(lp.id) as { t: number }).t;
  const dipegang = tok * (lp.sisa_bps / 10_000);
  const terima = dipegang * fraction * h;
  insertLiveTrade({ livePositionId: lp.id, positionId: null, chain: lp.chain, tokenAddress: lp.token_address, symbol: lp.symbol, side: "SELL", bps: Math.round(fraction * 10_000), usd: terima, nativeAmount: null, reason: alasan, status: "SUKSES" });
  if (fraction < 1) { updateLivePositionAfterSell(lp.id, Math.round(lp.sisa_bps * (1 - fraction)), terima, 0); return Promise.resolve(true); }
  updateLivePositionAfterSell(lp.id, 0, terima, 0);
  const s = getLivePosition(lp.id)!;
  closeLivePosition(lp.id, s.usd_out - s.usd_in, null);
  return Promise.resolve(true);
}
const depsMock = {
  sekarang: () => jam, liveAktif: () => liveNyala,
  hargaBatch: async (cas: string[]) => { const m = new Map<string, BacaanHarga>(); for (const c of cas) { const b = bacaan(c, harga.get(c)); if (b) m.set(c, b); } return m; },
  hargaTeliti: async (c: string) => bacaan(c, telitiBeda.get(c) ?? harga.get(c)),
  lilin1m: async (c: string, dari: number, sampai: number) => { nLilinPanggil++; return (lilinMap.get(c) ?? []).filter((k) => k.ts * 1000 >= dari && k.ts * 1000 <= sampai); },
  beliLive: beliMock, jualLive: jualMock, batasLive: () => null, notify: (t: string) => { notifs.push(t); },
};
_pakaiDepsBdyUntukUji(depsMock);

function aturConfig(mode: "langsung" | "duaLangkah" = "langsung"): void {
  cfg.bdy = { aktif: true, liveAktif: false, modalUsd: 15, maksTerbuka: 2, pengirim: ["anggota#ba34f5"], modeMasuk: mode, volRataLilin: 20, tungguLevel: false, tungguLevelJam: 6, tungguReaksiJam: 12 };
  cfg.hanyaData.aktif = true; cfg.hanyaData.varianIzin = []; cfg.hanyaData.jobIzin = [...hdAwal.jobIzin.filter((j) => j !== JOB_BDY), JOB_BDY];
  Object.assign(cfg.gmgnTrade, JSON.parse(JSON.stringify(gAwal)));
  cfg.gmgnTrade.aktif = true; cfg.gmgnTrade.konfirmasi = false; cfg.gmgnTrade.chains = ["solana"]; cfg.gmgnTrade.antiKejarPct = 40; cfg.gmgnTrade.mcapMaksMasukUsd = 500_000;
}
function liveNyalakan(): void { cfg.bdy.liveAktif = true; cfg.hanyaData.varianIzin = [VARIAN_LIVE_BDY]; }
let msgId = 100;
function pesan(o: { kanal?: string; pengirim?: string; teks: string; ticker?: string | null; mcap?: number | null }): void {
  getDb().prepare(`INSERT INTO badi_pesan (pada_pesan, pada_terima, chat, chat_id, top_id, kanal, msg_id, pengirim, jenis, ticker, mcap_saat, ca_json, teks)
    VALUES (?, ?, 'memebadi', '-100', NULL, ?, ?, ?, 'sinyal', ?, ?, ?, ?)`).run(jam, jam, o.kanal ?? "CA grade A", ++msgId, o.pengirim ?? "anggota#ba34f5", o.ticker ?? null, o.mcap ?? null, JSON.stringify(ekstrakCa(o.teks)), o.teks);
}
const pilihBadi = (c: string, mc: number | null = null): void => pesan({ teks: `${c}\n\n${mc ? `MC ${Math.round(mc / 1000)}k` : ""}`, mcap: mc });
const kartuFc = (c: string, mcK: number, sym: string): void => pesan({ pengirim: "anggota#d404af", ticker: sym, teks: `🔍‍ ${sym.toLowerCase()} ($${sym})\n${c}\n\n✨ First Call by mrbadidoyo @ ${mcK}K \n` });
const eor = (c: string): void => pesan({ kanal: "BADI ALPHA", pengirim: "badidogbot", teks: `🩸 TURUN — END OF RUN — X\n${c}\nharga -50% dari call` });
const zonaBot = (c: string): void => pesan({ kanal: "BADI ALPHA", pengirim: "badidogbot", teks: `✅ ZONA ENTRI KONFIRMASI — X\n${c}` });
const row = (c: string): BarisBdy | undefined => getDb().prepare("SELECT * FROM bdy_posisi WHERE ca = ?").get(c) as BarisBdy | undefined;
const nBaris = (): number => (getDb().prepare("SELECT COUNT(*) n FROM bdy_posisi").get() as { n: number }).n;
async function tick(n = 1, majuDetik = 20): Promise<void> { for (let i = 0; i < n; i++) { jam += majuDetik * 1000; await bdyTick(); } }
function dbBaru(mode: "langsung" | "duaLangkah" = "langsung"): void {
  const d = new Database(":memory:");
  jalankanMigrasiKe(d);
  _pakaiDbUntukUji(d);
  aturConfig(mode);
  harga.clear(); telitiBeda.clear(); lilinMap.clear(); notifs.length = 0; beliPanggil.length = 0; jualPanggil.length = 0; liveNyala = true; nLilinPanggil = 0;
}

// ── 2. PAPER mode langsung ──
console.log("\n2. PAPER (langsung)");
{
  dbBaru("langsung");
  pesan({ kanal: "General", teks: "halo" });
  await tick(); // kursor pertama = id terakhir (riwayat tidak diputar ulang)
  ok("tick pertama: kursor dimulai di akhir riwayat — pesan lama tidak menjadi pilihan", nBaris() === 0);
  harga.set(CA.A, 1.0);
  pilihBadi(CA.A, 40_000); kartuFc(CA.A, 44.14, "AAA");
  await tick();
  const a = row(CA.A);
  ok("CA grade A anggota#ba34f5 → satu posisi paper TERBUKA $15 di harga 1,0", a?.status === "TERBUKA" && dekat(a.usd_masuk, 15) && dekat(a.harga_masuk, 1) && a.pemicu === "badidoyo" && a.mode_masuk === "langsung", JSON.stringify(a));
  ok("acuan = MC First Call ($44,14K; kartu datang sesudah CA) — bukan 'MC 40k' di pesan", dekat(a?.harga_acuan_mc, 44_140) && a?.acuan_sumber === "first_call" && a?.sym === "AAA", `${a?.harga_acuan_mc} ${a?.acuan_sumber}`);
  ok("kartu 🟣 BDY BELI terkirim (sym, MC masuk, acuan First Call, $)", notifs.some((t) => t.includes("BDY BELI $AAA") && t.includes("First Call $44.1K") && t.includes("$15.00")), notifs.join("\n---\n"));
  ok("saklar live mati → TIDAK ada beli live; live_status MATI", beliPanggil.length === 0 && a?.live_status === "MATI");

  pesan({ pengirim: "anggota#123456", teks: `${CA.B}` });
  pesan({ kanal: "General", teks: `${CA.C}` });
  pesan({ pengirim: "anggota#d404af", teks: `${CA.D}\n✨ First Call by caller1 @ 12.29M` });
  pesan({ kanal: "CA DARI MEMBER", pengirim: "anggota#d404af", teks: `${CA.E}\n✨ First Call by mrbadidoyo @ 20K` });
  pilihBadi(CA.A); // Badidoyo menempel ulang CA yang sama
  await tick();
  ok("pengirim lain / topik lain / First Call caller lain / First Call di topik lain → tidak ada posisi", nBaris() === 1);
  ok("satu posisi per token: CA yang sama ditempel ulang → tetap 1 baris", (getDb().prepare("SELECT COUNT(*) n FROM bdy_posisi WHERE ca = ?").get(CA.A) as { n: number }).n === 1);

  harga.set(CA.F, 2.0); kartuFc(CA.F, 200, "FFF");
  await tick();
  ok("kartu First Call saja (tanpa pesan Badidoyo terekam) → pilihan 'first_call'", row(CA.F)?.status === "TERBUKA" && row(CA.F)?.pemicu === "first_call");

  // TP tepat sekali di 2× (dua bacaan)
  harga.set(CA.A, 1.9); await tick(2);
  ok("1,9× dua tick → belum TP", row(CA.A)?.status === "TERBUKA");
  harga.set(CA.A, 2.0); await tick();
  ok("2,0× satu bacaan → belum TP (butuh dua bacaan berturut)", row(CA.A)?.status === "TERBUKA");
  await tick();
  let r = row(CA.A)!;
  ok("2,0× bacaan kedua → TP: jual 50 %, terima $15 (0,5 × 15 token × 2), sisa 0,5", r.status === "TP" && dekat(r.sisa, 0.5) && dekat(r.realisasi_usd, 15), JSON.stringify(r));
  ok("kartu 💰 BDY TP 2× terkirim", notifs.some((t) => t.includes("BDY TP 2× $AAA") && t.includes("paper")));
  harga.set(CA.A, 2.5); await tick(3);
  r = row(CA.A)!;
  ok("TP hanya SEKALI: 2,5× tiga tick → realisasi tetap $15, sisa 0,5", r.status === "TP" && dekat(r.realisasi_usd, 15) && dekat(r.sisa, 0.5));

  // bacaan teliti wajib setuju
  harga.set(CA.G, 1.0); pilihBadi(CA.G); await tick();
  harga.set(CA.G, 2.2); telitiBeda.set(CA.G, 1.5); await tick(3);
  ok("batch 2,2× tetapi bacaan teliti 1,5× → TIDAK TP (umpan harga palsu)", row(CA.G)?.status === "TERBUKA");
  telitiBeda.delete(CA.G); await tick(2);
  ok("bacaan teliti setuju (2,2×) dua tick → TP", row(CA.G)?.status === "TP");

  // tanpa SL sebelum 2×
  harga.set(CA.B, 1.0); pilihBadi(CA.B); await tick();
  harga.set(CA.B, 0.1); await tick(5);
  ok("−90 % sebelum 2× → TETAP dipegang (tanpa SL, tanpa time stop)", row(CA.B)?.status === "TERBUKA" && dekat(row(CA.B)?.sisa, 1));
  jam += 3 * 86_400_000; await tick(2);
  ok("3 hari kemudian di −90 % → tetap TERBUKA (tanpa time stop)", row(CA.B)?.status === "TERBUKA");

  // SL impas hanya sesudah TP
  harga.set(CA.A, 1.0); await tick();
  ok("sesudah TP: 1,0× satu bacaan → belum keluar", row(CA.A)?.status === "TP");
  await tick();
  r = row(CA.A)!;
  ok("sesudah TP: 1,0× dua bacaan → SL impas, sisa habis, realisasi $22,50 (PnL +$7,50)", r.status === "TUTUP" && /SL impas/.test(r.alasan_keluar ?? "") && dekat(r.realisasi_usd, 22.5) && dekat(r.sisa, 0), JSON.stringify(r));
  ok("kartu 🏁 BDY KELUAR (SL impas, PnL)", notifs.some((t) => t.includes("BDY KELUAR $AAA") && t.includes("SL impas") && t.includes("+$7.50")));

  // END OF RUN sebelum TP
  eor(CA.B); await tick();
  r = row(CA.B)!;
  ok("END OF RUN sebelum TP → jual habis di harga kini (0,1×): realisasi $1,50", r.status === "TUTUP" && r.alasan_keluar === "END OF RUN" && dekat(r.realisasi_usd, 1.5), JSON.stringify(r));
  // END OF RUN sesudah TP
  harga.set(CA.G, 1.5); eor(CA.G); await tick();
  r = row(CA.G)!;
  ok("END OF RUN sesudah TP → sisa 50 % dijual habis (tanpa menunggu SL impas)", r.status === "TUTUP" && r.alasan_keluar === "END OF RUN" && dekat(r.realisasi_usd, 0.5 * 15 * 2.2 + 0.5 * 15 * 1.5), String(r.realisasi_usd));
  // END OF RUN dari anggota biasa diabaikan
  pesan({ kanal: "BADI ALPHA", pengirim: "anggota#123456", teks: `END OF RUN ${CA.F}` }); await tick();
  ok("'END OF RUN' dari anggota biasa → posisi tetap", row(CA.F)?.status === "TERBUKA");

  const pm = barisPmBdy().join("\n");
  ok("/pm: baris BDY dengan PnL terealisasi + belum", pm.includes("BDY ikuti Badidoyo") && pm.includes("terealisasi") && pm.includes("belum"), pm);
  const tb = teksBdy();
  ok("/bdy: ringkasan memuat posisi & total", tb.includes("$AAA") && tb.includes("$FFF") && tb.includes("PnL paper"), tb);
}

// ── 3. LIVE mode langsung ──
console.log("\n3. LIVE (langsung)");
{
  dbBaru("langsung");
  await tick();
  cfg.bdy.liveAktif = true; // MODE HANYA DATA aktif, BDY TIDAK di varianIzin
  harga.set(CA.H, 1.0); pilihBadi(CA.H); kartuFc(CA.H, 100, "HHH"); await tick();
  ok("liveAktif tetapi MODE HANYA DATA tanpa BDY di varianIzin → tidak beli, live_status MATI", beliPanggil.length === 0 && row(CA.H)?.live_status === "MATI" && /varianIzin/.test(row(CA.H)?.live_alasan ?? ""));
  liveNyalakan(); cfg.hanyaData.jobIzin = cfg.hanyaData.jobIzin.filter((j) => j !== JOB_BDY);
  harga.set(CA.J, 1.0); pilihBadi(CA.J); kartuFc(CA.J, 100, "JJJ"); await tick();
  ok("job bdy tidak di hanyaData.jobIzin → tidak beli live", beliPanggil.length === 0 && /jobIzin/.test(row(CA.J)?.live_alasan ?? ""));
  cfg.hanyaData.jobIzin.push(JOB_BDY); cfg.gmgnTrade.konfirmasi = true;
  harga.set(CA.K, 1.0); pilihBadi(CA.K); kartuFc(CA.K, 100, "KKK"); await tick();
  ok("gmgnTrade.konfirmasi → tidak beli live", beliPanggil.length === 0 && row(CA.K)?.live_status === "MATI");
  cfg.gmgnTrade.konfirmasi = false; liveNyala = false;
  harga.set(CA.M, 1.0); pilihBadi(CA.M); kartuFc(CA.M, 100, "MMM"); await tick();
  ok("live GMGN mati/dijeda → tidak beli live", beliPanggil.length === 0 && row(CA.M)?.live_status === "MATI");
  liveNyala = true;
  harga.set(CA.N, 1.0); pilihBadi(CA.N); kartuFc(CA.N, 100, "NNN"); await tick();
  const n = row(CA.N)!;
  ok("saklar lengkap → beli live SEKALI $15 varian BDY, mcapMaksUsd = acuan $100K × 1,4", beliPanggil.length === 1 && beliPanggil[0]!.usd === 15 && beliPanggil[0]!.varian === VARIAN_LIVE_BDY && dekat(beliPanggil[0]!.mcapMaksUsd ?? 0, 140_000) && n.live_status === "BELI" && n.live_position_id !== null, JSON.stringify(beliPanggil[0]));
  ok("kartu BELI memuat baris live 🟢", notifs.some((t) => t.includes("BDY BELI $NNN") && t.includes("Live: 🟢")));
  await tick(2);
  ok("tick berikut: tidak ada beli ulang (keputusan live sekali)", beliPanggil.length === 1);
  // anti-kejar: acuan $50K, MC saat masuk $100K (> 50K × 1,4)
  harga.set(CA.P, 1.0); pilihBadi(CA.P); kartuFc(CA.P, 50, "PPP"); await tick();
  ok("anti-kejar: MC masuk $100K > acuan $50K × 1,4 → live LEWAT tanpa memanggil beliLive (paper tetap masuk)", beliPanggil.length === 1 && row(CA.P)?.live_status === "LEWAT" && /anti-kejar/.test(row(CA.P)?.live_alasan ?? "") && row(CA.P)?.status === "TERBUKA");
  harga.set(CA.Q, 1.0); pilihBadi(CA.Q); kartuFc(CA.Q, 100, "QQQ"); await tick();
  harga.set(CA.R, 1.0); pilihBadi(CA.R); kartuFc(CA.R, 100, "RRR"); await tick();
  ok("maks 2 live terbuka: pilihan ke-2 dibeli, ke-3 LEWAT (paper tetap jalan)", beliPanggil.length === 2 && row(CA.Q)?.live_status === "BELI" && row(CA.R)?.live_status === "LEWAT" && /penuh/.test(row(CA.R)?.live_alasan ?? "") && row(CA.R)?.status === "TERBUKA");
  // live TP & SL impas
  harga.set(CA.N, 2.1); await tick(2);
  ok("live: 2,1× dua bacaan → jualLive 50 % SEKALI", jualPanggil.filter((j) => j.id === n.live_position_id && j.fraction === 0.5).length === 1 && row(CA.N)?.live_tp_pada !== null);
  ok("paper ikut TP di tick yang sama", row(CA.N)?.status === "TP");
  harga.set(CA.N, 3); await tick(3);
  ok("live: TP tidak diulang", jualPanggil.filter((j) => j.id === n.live_position_id).length === 1);
  harga.set(CA.N, 0.99); await tick(2);
  const lpN = getLivePosition(n.live_position_id!)!;
  ok("live: sesudah TP 0,99× dua bacaan → jualLive 100 %, posisi live CLOSED", jualPanggil.some((j) => j.id === lpN.id && j.fraction === 1 && /SL_IMPAS/.test(j.alasan)) && lpN.status === "CLOSED");
  ok("kartu 🏁 BDY KELUAR LIVE", notifs.some((t) => t.includes("BDY KELUAR $NNN") && t.includes("LIVE #")));
  // live END OF RUN sebelum TP
  const q = row(CA.Q)!;
  harga.set(CA.Q, 0.3); eor(CA.Q); await tick();
  ok("live: END OF RUN sebelum TP → jualLive 100 %", jualPanggil.some((j) => j.id === q.live_position_id && j.fraction === 1 && /END_OF_RUN/.test(j.alasan)) && getLivePosition(q.live_position_id!)!.status === "CLOSED");
  const pm = barisPmBdy().join("\n");
  ok("/pm: baris live BDY (tutup 2, PnL)", /tutup 2 PnL/.test(pm), pm);
}

// ── 4. duaLangkah ──
console.log("\n4. duaLangkah (panduan badidog)");
const M1 = 60;
const lilinPada = (mulaiMs: number, menit: number, o: Partial<Candle>): Candle => ({ ts: Math.floor(mulaiMs / 60_000) * 60 + menit * M1, open: 1, high: 1.02, low: 0.99, close: 1, volume: 100, ...o });
{
  // pure: syarat lilin
  const dasar = Array.from({ length: 5 }, (_, i) => lilinPada(0, i, {}));
  const cek = (c: Partial<Candle>) => { const l = [...dasar, lilinPada(0, 5, c)]; return lilinE2Ok(l, 5, { anchorHarga: 1, volRata: 20, mulaiMs: 0 }); };
  ok("lilin di zona tetapi BUKAN hammer → tidak", !cek({ open: 1, close: 0.95, low: 0.9, volume: 300 }).ok);
  ok("hammer tetapi low di luar zona (0,97 > 0,95 × acuan) → tidak", !cek({ open: 1, close: 1, low: 0.97, volume: 300 }).ok);
  ok("hammer tetapi low tembus di bawah zona (0,79 < 0,80 × acuan) → tidak", !cek({ open: 0.99, close: 1, low: 0.79, volume: 300 }).ok);
  ok("hammer di zona tetapi volume 1,2× rata-rata → tidak", !cek({ open: 0.99, close: 1, low: 0.85, volume: 120 }).ok);
  ok("hammer di zona + volume 1,5× rata-rata → YA", cek({ open: 0.99, close: 1, low: 0.85, volume: 150 }).ok);
  ok("hammer badan 0 dengan sumbu bawah > 0 → hammer; tanpa sumbu → bukan", lilinHammer({ ts: 0, open: 1, close: 1, high: 1, low: 0.9, volume: 1 }) && !lilinHammer({ ts: 0, open: 1, close: 1, high: 1.1, low: 1, volume: 1 }));
  ok("rata-rata volume hanya dari lilin SEJAK pilihan (lilin sebelum pilihan diabaikan)",
    lilinE2Ok([lilinPada(0, 0, { volume: 10_000 }), lilinPada(0, 1, {}), lilinPada(0, 2, { open: 0.99, close: 1, low: 0.85, volume: 150 })], 2, { anchorHarga: 1, volRata: 20, mulaiMs: 60_000 }).ok);
  ok("tanpa lilin sebelumnya sejak pilihan → tidak (rata-rata tak terhitung)", !lilinE2Ok([lilinPada(0, 0, { open: 0.99, close: 1, low: 0.85, volume: 999 })], 0, { anchorHarga: 1, volRata: 20, mulaiMs: 0 }).ok);
}
{
  dbBaru("duaLangkah");
  await tick();
  // token C: acuan First Call $100K, Entry 1 di harga 1,0 (MC $100K) → anchor harga 1,0
  harga.set(CA.C, 1.0); pilihBadi(CA.C); kartuFc(CA.C, 100, "CCC");
  const tPilih = jam;
  await tick();
  let c = row(CA.C)!;
  ok("Entry 1 = 1/3 modal ($5,00), anchor harga = 1,0 (MC acuan ÷ supply)", c.status === "TERBUKA" && dekat(c.e1_usd, 5) && dekat(c.usd_masuk, 5) && dekat(c.anchor_harga, 1) && c.mode_masuk === "duaLangkah", JSON.stringify(c));
  ok("kartu BELI duaLangkah: Entry 1 (1/3) + syarat Entry 2 & cut", notifs.some((t) => t.includes("BDY BELI $CCC") && t.includes("Entry 1 (1/3) $5.00") && t.includes("hammer") && t.includes("cut")));
  const t0 = c.masuk_pada!;
  const L: Candle[] = [];
  // 12 lilin tenang sesudah Entry 1 (tutup sesudah Entry 1)
  for (let i = 1; i <= 12; i++) L.push(lilinPada(t0, i, {}));
  L.push(lilinPada(t0, 13, { open: 1, close: 0.95, low: 0.9, volume: 300 }));       // zona, bukan hammer
  L.push(lilinPada(t0, 14, { open: 1, close: 1, low: 0.97, volume: 300 }));         // hammer di luar zona
  L.push(lilinPada(t0, 15, { open: 0.99, close: 1, low: 0.85, volume: 120 }));      // hammer di zona, volume kurang
  lilinMap.set(CA.C, L);
  harga.set(CA.C, 0.92);
  jam = t0 + 17 * 60_000; await bdyTick();
  c = row(CA.C)!;
  ok("tiga lilin yang masing-masing gagal satu syarat → TIDAK ada Entry 2 (di luar zona / bukan hammer / volume)", c.e2_pada === null && c.e2_sinyal_pada === null && dekat(c.usd_masuk, 5), JSON.stringify({ s: c.e2_sinyal_pada }));
  ok("harga 0,92 (di zona, di atas −20 %) tanpa konfirmasi → tidak cut", c.status === "TERBUKA");
  const nL = nLilinPanggil;
  jam += 20_000; await bdyTick();
  ok("paper saja: lilin dibaca paling sering tiap 60 dtk (tick 20 dtk berikutnya tidak membaca)", nLilinPanggil === nL);
  L.push(lilinPada(t0, 17, { open: 0.99, close: 1, low: 0.85, volume: 300 }));      // KETIGA syarat
  harga.set(CA.C, 0.9);
  jam = t0 + 19 * 60_000; await bdyTick();
  c = row(CA.C)!;
  const tokHarap = 5 / 1 + 10 / 0.9, rataHarap = 15 / tokHarap;
  ok("lilin tutup di zona + hammer + volume ≥ 1,5× → Entry 2 $10 di harga teliti 0,9; rata-rata = $15 ÷ token", c.e2_pemicu === "lilin" && dekat(c.e2_usd, 10) && dekat(c.usd_masuk, 15) && dekat(c.tok_beli, tokHarap) && dekat(c.harga_masuk, rataHarap), JSON.stringify(c));
  ok("kartu 🟣 BDY ENTRY 2 terkirim", notifs.some((t) => t.includes("BDY ENTRY 2 $CCC") && t.includes("lilin 1 m")));
  // TP di 2× RATA-RATA (1,9 < 2× Entry 1 = 2,0 tetapi ≥ 2 × 0,931)
  harga.set(CA.C, 1.9); await tick(2);
  c = row(CA.C)!;
  ok("TP memakai harga masuk RATA-RATA: 1,9 (≥ 2 × 0,931) dua tick → TP", c.status === "TP" && dekat(c.realisasi_usd, 0.5 * tokHarap * 1.9), JSON.stringify(c));
  harga.set(CA.C, 0.95); await tick(2);
  ok("SL impas memakai rata-rata: 0,95 (> 0,931) → tetap moonbag", row(CA.C)?.status === "TP");
  harga.set(CA.C, 0.93); await tick(2);
  c = row(CA.C)!;
  ok("0,93 (≤ rata-rata 0,931) dua tick → SL impas", c.status === "TUTUP" && /SL impas/.test(c.alasan_keluar ?? ""));
  void tPilih;

  // CUT −20 % tanpa konfirmasi
  harga.set(CA.D, 1.0); pilihBadi(CA.D); kartuFc(CA.D, 100, "DDD"); await tick();
  harga.set(CA.D, 0.85); await tick(3);
  ok("0,85 × acuan (di zona) tanpa konfirmasi → tidak cut, tidak Entry 2", row(CA.D)?.status === "TERBUKA" && row(CA.D)?.e2_pada === null);
  harga.set(CA.D, 0.79); await tick();
  ok("0,79 × acuan satu bacaan → belum cut", row(CA.D)?.status === "TERBUKA");
  await tick();
  const d = row(CA.D)!;
  ok("0,79 × acuan dua bacaan TANPA konfirmasi → CUT Entry 1 (jual habis $5 × 0,79), posisi selesai, tanpa average down", d.status === "TUTUP" && /^cut/.test(d.alasan_keluar ?? "") && dekat(d.realisasi_usd, 5 * 0.79) && d.e2_pada === null, JSON.stringify(d));
  // ZONA ENTRI KONFIRMASI → Entry 2, lalu tanpa cut
  harga.set(CA.E, 1.0); pilihBadi(CA.E); kartuFc(CA.E, 100, "EEE"); await tick();
  harga.set(CA.E, 1.05); zonaBot(CA.E); await tick();
  const e = row(CA.E)!;
  ok("badidogbot ZONA ENTRI KONFIRMASI → Entry 2 $10 (pemicu zona_bot)", e.e2_pemicu === "zona_bot" && dekat(e.usd_masuk, 15), JSON.stringify(e));
  harga.set(CA.E, 0.1); await tick(4);
  ok("sesudah konfirmasi Entry 2: −90 % → tidak ada cut (tanpa SL)", row(CA.E)?.status === "TERBUKA");

  // LIVE duaLangkah
  liveNyalakan();
  harga.set(CA.F, 1.0); pilihBadi(CA.F); kartuFc(CA.F, 100, "FFF"); await tick();
  const f0 = row(CA.F)!;
  ok("live duaLangkah: Entry 1 live $5 (1/3)", beliPanggil.length === 1 && beliPanggil[0]!.usd === 5 && f0.live_status === "BELI");
  const t1 = f0.masuk_pada!;
  lilinMap.set(CA.F, [...Array.from({ length: 5 }, (_, i) => lilinPada(t1, i + 1, {})), lilinPada(t1, 6, { open: 0.99, close: 1, low: 0.85, volume: 300 })]);
  harga.set(CA.F, 0.9);
  jam = t1 + 7 * 60_000 + 5_000; const nL2 = nLilinPanggil; await bdyTick();
  const f1 = row(CA.F)!;
  ok("kaki live terbuka → lilin dibaca tiap tick; Entry 2 live MENAMBAH ke posisi yang sama $10", nLilinPanggil === nL2 + 1 && beliPanggil.length === 2 && beliPanggil[1]!.usd === 10 && beliPanggil[1]!.tambahKeLpId === f0.live_position_id && f1.live_e2_status === "BELI", JSON.stringify(beliPanggil[1]));
  const lpF = getLivePosition(f0.live_position_id!)!;
  const rataLive = 15 / (5 / 1 + 10 / 0.9);
  ok("posisi live: masuk $15 total", dekat(lpF.usd_in, 15));
  harga.set(CA.F, 2 * rataLive + 0.001); await tick(2);
  ok("live TP di 2× harga isi live RATA-RATA (bukan 2× Entry 1)", jualPanggil.some((j) => j.id === lpF.id && j.fraction === 0.5) && row(CA.F)?.live_tp_pada !== null);
  // live cut tanpa konfirmasi
  harga.set(CA.G, 1.0); pilihBadi(CA.G); kartuFc(CA.G, 100, "GGG"); await tick();
  const g = row(CA.G)!;
  harga.set(CA.G, 0.7); await tick(2);
  ok("live duaLangkah: tembus −20 % acuan tanpa konfirmasi → jualLive 100 % (cut) & paper cut", jualPanggil.some((j) => j.id === g.live_position_id && j.fraction === 1 && /CUT/.test(j.alasan)) && row(CA.G)?.status === "TUTUP");
}

// ── 5. SIMULASI (replay bdy-susul) ──
console.log("\n5. SIMULASI REPLAY");
{
  const pick = Date.UTC(2026, 8, 25, 1, 0, 30);
  const L = (xs: Array<Partial<Candle>>): Candle[] => xs.map((o, i) => lilinPada(pick, i, o));
  const s1 = simulasiBdy(L([{ close: 1 }, { close: 1.5 }, { close: 2.1, high: 2.2 }, { close: 1.5 }, { close: 0.9 }, { close: 5 }]), { mode: "langsung", modal: 10, pickMs: pick, acuanMc: null, supply: null, volRata: 20, eorMs: null, zonaMs: null });
  ok("langsung: masuk 1,0; TP di close 2,1 (50 %); SL impas di close 0,9 → PnL +$5,00; lilin sesudahnya tidak dihitung", s1.tp && s1.keluar === "SL impas" && dekat(s1.pnl, 5), JSON.stringify(s1));
  const s2 = simulasiBdy(L([{ close: 1 }, { close: 0.2 }, { close: 0.1 }]), { mode: "langsung", modal: 10, pickMs: pick, acuanMc: null, supply: null, volRata: 20, eorMs: null, zonaMs: null });
  ok("langsung: −90 % tanpa SL → dinilai harga terakhir (PnL −$9,00)", !s2.keluar && dekat(s2.pnl, -9));
  const s3 = simulasiBdy(L([{ close: 1 }, { close: 1.2 }, { close: 1.3 }]), { mode: "langsung", modal: 10, pickMs: pick, acuanMc: null, supply: null, volRata: 20, eorMs: pick + 90_000, zonaMs: null });
  ok("END OF RUN (pesan 01:02:00): jual habis di close lilin yang memuat pesan (lilin 01:02, close 1,3)", s3.keluar === "END OF RUN" && dekat(s3.usdKeluar, 13), JSON.stringify(s3));
  const cutL = L([{ close: 1 }, { close: 0.9 }, { close: 0.79 }, { close: 3 }]);
  const s4 = simulasiBdy(cutL, { mode: "duaLangkah", modal: 10, pickMs: pick, acuanMc: 100_000, supply: 100_000, volRata: 20, eorMs: null, zonaMs: null });
  ok("duaLangkah: close 0,79 < 0,8 × acuan tanpa konfirmasi → cut Entry 1 ($3,33) — kenaikan sesudahnya tidak ikut", s4.keluar === "cut −20 % acuan" && dekat(s4.usdMasuk, 3.33) && dekat(s4.pnl, 3.33 * 0.79 - 3.33, 1e-6), JSON.stringify(s4));
  const e2L = L([{ close: 1 }, {}, {}, { open: 0.99, close: 1, low: 0.85, volume: 300 }, { close: 2.5 }, { close: 2.5 }]);
  const s5 = simulasiBdy(e2L, { mode: "duaLangkah", modal: 10, pickMs: pick, acuanMc: 100_000, supply: 100_000, volRata: 20, eorMs: null, zonaMs: null });
  ok("duaLangkah: lilin hammer di zona + volume → Entry 2 $6,67 di close; TP 2× rata-rata", s5.e2 === "lilin" && dekat(s5.usdMasuk, 10) && s5.tp, JSON.stringify(s5));
  const s6 = simulasiBdy(e2L, { mode: "duaLangkah", modal: 10, pickMs: pick, acuanMc: 100_000, supply: 100_000, volRata: 20, eorMs: null, zonaMs: pick + 60_000 });
  ok("duaLangkah: pesan ZONA ENTRI KONFIRMASI → Entry 2 lebih awal (zona_bot)", s6.e2 === "zona_bot" && s6.e2Menit !== null && s6.e2Menit < (s5.e2Menit ?? 0));
}

// ── 6. KARTU lolos CHAT RINGKAS (notify ASLI = notifyPenting) ──
console.log("\n6. CHAT RINGKAS");
{
  dbBaru("langsung");
  const { notify: _n, ...tanpaNotify } = depsMock; void _n;
  _pakaiDepsBdyUntukUji(tanpaNotify);
  kvSet("chat_ringkas", "1");
  const diterima: Array<{ p: string; lolos: boolean }> = [];
  onNotify((p, opsi) => { diterima.push({ p, lolos: opsi?.penting ? kirimPenting(() => lolos(p)) : lolos(p) }); });
  await tick();
  harga.set(CA.K, 1.0); pilihBadi(CA.K); kartuFc(CA.K, 100, "KKK"); await tick();
  harga.set(CA.K, 2.0); await tick(2);
  eor(CA.K); await tick();
  const bdyKartu = diterima.filter((x) => /BDY (BELI|TP 2×|KELUAR)/.test(x.p));
  ok("kartu 🟣 BELI, 💰 TP 2×, 🏁 KELUAR lewat notifyPenting → lolos chat utama walau RINGKAS", bdyKartu.length === 3 && bdyKartu.every((x) => x.lolos), JSON.stringify(bdyKartu.map((x) => [x.p.split("\n")[0], x.lolos])));
  ok("pembanding: kartu biasa (bukan penting) disaring saat RINGKAS", !lolos("🐺 SWING PEMENANG BELI $TOK"));
  _pakaiDepsBdyUntukUji(depsMock);
}

// ── 7. MODE LEVEL (27 Sep 2026, ALX: CA 15:17 di MC 727k, "Tidak ada entri sebelum ada reaksi di MC 300k" 16:07) ──
console.log("\n7. MODE LEVEL");
{
  const lv = (t: string) => uraiLevelBadi(t);
  ok("'Tidak ada entri sebelum ada reaksi di MC 300k' → 300k", lv("Tidak ada entri sebelum ada reaksi di MC 300k")?.atas === 300_000);
  ok("'Area entri 185k-210k' → 185k–210k", lv("Area entri 185k-210k")?.bawah === 185_000 && lv("Area entri 185k-210k")?.atas === 210_000);
  ok("'Entry: MC $700–800K' → 700k–800k (satuan dari angka kedua)", lv("Buy the pullback | Entry: MC $700–800K (S2 kuat)")?.bawah === 700_000 && lv("Entry: MC $700–800K")?.atas === 800_000);
  ok("'Optimal entri di 230k' → 230k", lv("Optimal entri di 230k")?.atas === 230_000);
  ok("kilas balik 'Kalau masuk di 15k udah 2X' → null", lv("Kalau masuk di 15k udah 2X") === null);
  ok("obrolan tanpa level → null", lv("Gas lah. Mc masih 9k") === null && lv("halo bang") === null);

  dbBaru("langsung"); cfg.bdy.tungguLevel = true;
  pesan({ kanal: "General", teks: "awal" }); await tick();
  const SUP = SUPPLY;                                   // MC = harga × 100.000
  harga.set(CA.M, 7.27); pilihBadi(CA.M); kartuFc(CA.M, 727, "ALX"); await tick(3);
  ok("CA polos (MC 727k) → TIDAK dibeli, menunggu level", row(CA.M)?.status === "MENUNGGU" && beliPanggil.length === 0, JSON.stringify(row(CA.M)));
  jam += 50 * 60_000;
  pesan({ teks: "Tidak ada entri sebelum ada reaksi di MC 300k" });
  const tLevel = jam;
  harga.set(CA.M, 4.3); await tick(4, 30);
  ok("level terbaca tetapi harga 430k belum bereaksi di zona → masih menunggu, acuan = 300k", row(CA.M)?.status === "MENUNGGU" && row(CA.M)?.harga_acuan_mc === 300_000 && row(CA.M)?.mode_masuk === "level", JSON.stringify(row(CA.M)));
  // lilin: 20 lilin datar di 3,3 (MC 330k) lalu hammer: low 2,6 (260k, di zona 252k–300k), close 2,95, volume 3×
  const L: Candle[] = Array.from({ length: 20 }, (_, i) => lilinPada(tLevel, i + 1, { open: 3.3, high: 3.35, low: 3.25, close: 3.3, volume: 100 }));
  L.push(lilinPada(tLevel, 21, { open: 2.9, high: 2.97, low: 2.6, close: 2.95, volume: 300 }));
  lilinMap.set(CA.M, L);
  harga.set(CA.M, 2.95); jam = tLevel + 23 * 60_000; await tick(2, 61);
  const m = row(CA.M)!;
  ok("reaksi hammer + volume di zona level → MASUK PENUH $15 di MC ±295k (mode level)", m.status === "TERBUKA" && m.mode_masuk === "level" && dekat(m.usd_masuk, 15) && Math.abs((m.mc_masuk ?? 0) - 295_000) < 1, JSON.stringify(m));
  ok("kartu BELI menyebut level entri Badidoyo", notifs.some((t) => t.includes("BDY BELI") && t.includes("level entri Badidoyo")), notifs.slice(-1).join(""));
  void SUP;
  // tanpa pesan level 6 j → tidak dibeli
  harga.set(CA.N, 1); pilihBadi(CA.N); await tick();
  jam += 6 * 3_600_000 + 60_000; await tick();
  ok("tanpa level entri 6 jam → TUTUP tidak dibeli", row(CA.N)?.status === "TUTUP" && /tanpa level/.test(row(CA.N)?.alasan_keluar ?? "") && !row(CA.N)?.harga_masuk, JSON.stringify(row(CA.N)));
  // CA lain diposting sesudahnya → level sesudahnya bukan untuk CA pertama
  harga.set(CA.P, 1); harga.set(CA.Q, 1); pilihBadi(CA.P); await tick(); pilihBadi(CA.Q); await tick();
  pesan({ teks: "Area entri 50k-60k" }); await tick(3, 61);
  ok("level sesudah CA berikutnya → milik CA terbaru, bukan CA sebelumnya", row(CA.P)?.harga_acuan_mc !== 60_000 && row(CA.Q)?.harga_acuan_mc === 60_000, `${row(CA.P)?.harga_acuan_mc} ${row(CA.Q)?.harga_acuan_mc}`);
  // level HANYA di gambar (teks_gambar dari belajar/gambarBadi.ts)
  harga.set(CA.R, 1); pilihBadi(CA.R); await tick();
  pesan({ teks: "" });
  getDb().prepare("UPDATE badi_pesan SET teks_gambar = '[gambar] area entri 15k' WHERE id = (SELECT MAX(id) FROM badi_pesan)").run();
  await tick(2, 61);
  ok("level dari GAMBAR (label kuning 15k) → acuan 15k, mode level", row(CA.R)?.harga_acuan_mc === 15_000 && row(CA.R)?.mode_masuk === "level", JSON.stringify(row(CA.R)));
  cfg.bdy.tungguLevel = false;
}

_pakaiDepsBdyUntukUji(null);
_pakaiDbUntukUji(null);
cfg.bdy = bdyAwal; Object.assign(cfg.hanyaData, hdAwal); Object.assign(cfg.gmgnTrade, gAwal);
console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA YANG GAGAL"} — ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
