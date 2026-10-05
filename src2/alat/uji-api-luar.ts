// UJI API LUAR v1 (5 Okt 2026) — npx tsx src2/alat/uji-api-luar.ts
// Server dashboard asli (buatApp) + DB in-memory. Dijaga: indeks publik tanpa data; semua data butuh kunci (X-API-Key / Bearer / ?key=);
// login Basic dashboard tidak berlaku di /api/luar tetapi /api/v2 tetap terkunci; CORS preflight 204; batas per menit → 429;
// bentuk jawaban stabil (sinyal, alert-kol, thesis-kol, konfluensi top/semua, beli-wallet, cek dari cache); SSE mengirim objek lengkap.
import Database from "better-sqlite3";
import { loadConfig, getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSetJson } from "../db/database.js";
import { catatKartu, _resetKartuLogUntukUji } from "../belajar/kartuLog.js";
import { buatKunciApi, cocokKunci, _resetApiLuarUntukUji } from "../dashboard/apiLuar.js";
import { siarkan } from "../util/siaran.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci).slice(0, 600) : "")); } };
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); _resetKartuLogUntukUji(); _resetApiLuarUntukUji();
const cfg = getConfig();
const dash = cfg.dashboard as { pengguna?: string | null; kataSandi?: string | null };
dash.pengguna = "boss"; dash.kataSandi = "uji-rahasia"; // login dashboard aktif — API luar tetap harus jalan dengan kunci
const { kunci, baris } = buatKunciApi("appUji");
cfg.apiLuar.kunci = [baris]; cfg.apiLuar.aktif = true; cfg.apiLuar.batasPerMenit = 1000;

ok("kunci: format oxa_, hash cocok, kunci lain ditolak", kunci.startsWith("oxa_") && cocokKunci(kunci, [baris]) === "appUji" && cocokKunci(kunci + "x", [baris]) === null && cocokKunci(null, [baris]) === null);

// data contoh
const T = Date.now();
const SOL = "So1aNaApiLuar1111111111111111111111111pump", ETH = "0x1b54e762aa34cf6e28e9c082f2848e28e45da6b8";
kvSetJson("trader_inti", ["frankdegods", "orion"]);
const ins = d.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd, umur_menit, teks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
ins.run(T - 50 * 60_000, "frankdegods", "beli", "MEME", "solana", SOL, 2000, 120_000, 30, "");
ins.run(T - 30 * 60_000, "Orion", "beli", "MEME", "solana", SOL, 1500, 150_000, 50, "");
ins.run(T - 20 * 60_000, "randomkol", "beli", "MEME", "solana", SOL, 900, 160_000, 60, "");
ins.run(T - 10 * 60_000, "frankdegods", "jual", "MEME", "solana", SOL, 0, 0, 70, "🔴 frankdegods sold MEME\nbag sold 100%");
ins.run(T - 15 * 60_000, "rodotfun", "beli", "CLAUS", null, ETH, 6400, 1_750_000, 45, "⛓  chain  ethereum");
ins.run(T - 12 * 60_000, "randomkol", "beli", "CLAUS", null, ETH, 500, 1_800_000, 48, "⛓  chain  ethereum");
d.prepare("INSERT INTO tokens (chain, address, symbol, mcap_usd, first_seen_at, last_updated_at) VALUES ('solana', ?, 'MEME', 300000, ?, ?)").run(SOL, T, T);
d.prepare("INSERT INTO thesis_kol (dm_id, pada, handle, ca, symbol, chain, mcap_usd, teks, jenis, ke_n) VALUES (1, ?, 'Orion', ?, 'MEME', 'solana', 150000, 'dev aktif, komunitas kuat', 'baru', 1)").run(T - 25 * 60_000, SOL);
catatKartu("konfluensiTop", `🤝 <b>KONFLUENSI TOP TRADER · $MEME</b> · SOLANA — 2 top trader\n<code>${SOL}</code>`, {}, d);
catatKartu("early", `⚡ <b>EARLY · $MEME</b> · SOLANA\nMC $150K\n<code>${SOL}</code>`, {}, d);

const { buatApp } = await import("../dashboard/server.js");
const app = await buatApp();
const panggil = async (url: string, headers: Record<string, string> = {}, method: "GET" | "OPTIONS" = "GET") => {
  const r = await app.inject({ method, url, headers });
  let j: any = null; try { j = JSON.parse(r.body); } catch { /* bukan JSON */ }
  return { s: r.statusCode, j, h: r.headers };
};
const K = { "x-api-key": kunci };

const idx = await panggil("/api/luar/v1");
ok("indeks publik (tanpa kunci) memuat daftar endpoint, tanpa data", idx.s === 200 && Array.isArray(idx.j?.endpoint) && idx.j.endpoint.length >= 7, idx);
ok("tanpa kunci → 401 (bukan minta login Basic)", (await panggil("/api/luar/v1/sinyal")).s === 401);
ok("kunci salah → 401", (await panggil("/api/luar/v1/sinyal", { "x-api-key": "oxa_salah" })).s === 401);
ok("/api/v2 dashboard tetap terkunci login Basic", (await panggil("/api/v2/kartu")).s === 401 && (await panggil("/api/v2/kartu", K)).s === 401);
const pre = await panggil("/api/luar/v1/sinyal", { origin: "https://app.contoh", "access-control-request-method": "GET" }, "OPTIONS");
ok("CORS preflight 204 + Allow-Origin *", pre.s === 204 && pre.h["access-control-allow-origin"] === "*", pre);

const sin = await panggil("/api/luar/v1/sinyal", K);
ok("sinyal: 2 kartu, bentuk stabil (id, waktu, jenis, ca, tautan.gmgn referral, pembeli)", sin.s === 200 && sin.j.n === 2 && sin.j.data.every((x: any) => x.id && x.waktu && x.waktuIso && x.ca === SOL && x.tautan?.gmgn?.includes("0xalpha_"))
  && sin.j.data[0].pembeli?.n === 3, sin.j);
ok("Bearer & ?key= juga diterima", (await panggil("/api/luar/v1/sinyal", { authorization: "Bearer " + kunci })).s === 200 && (await panggil("/api/luar/v1/sinyal?key=" + kunci)).s === 200);
const sinTop = await panggil("/api/luar/v1/sinyal?jenis=toptrader", K);
ok("sinyal jenis=toptrader → hanya kartu konfluensi_top", sinTop.s === 200 && sinTop.j.n === 1 && sinTop.j.data[0].jenis === "konfluensi_top", sinTop.j);
ok("sinyal jenis salah → 400", (await panggil("/api/luar/v1/sinyal?jenis=ngawur", K)).s === 400);

const al = await panggil("/api/luar/v1/alert-kol", K);
const alFrank = al.j?.data?.find((x: any) => x.handle === "frankdegods" && x.arah === "beli");
const alEth = al.j?.data?.find((x: any) => x.ca === ETH);
ok("alert-kol: 6 alert, traderInti, mcKini dari tokens, nKolBeli2Jam", al.s === 200 && al.j.n === 6 && alFrank?.traderInti === true && alFrank?.mcKini === 300_000 && alFrank?.nKolBeli2Jam === 3, al.j);
ok("alert-kol: chain belum didukung → chain null, chainTeks 'ethereum', tanpa tautan", alEth?.chain === null && alEth?.chainTeks === "ethereum" && alEth?.tautan === null, alEth);
const alInti = await panggil("/api/luar/v1/alert-kol?inti=1&arah=beli", K);
ok("alert-kol inti=1&arah=beli → frankdegods & Orion saja", alInti.s === 200 && alInti.j.n === 2 && alInti.j.data.every((x: any) => x.traderInti && x.arah === "beli"), alInti.j);

const th = await panggil("/api/luar/v1/thesis-kol", K);
ok("thesis-kol: Orion ★, teks, MC thesis → kini", th.s === 200 && th.j.n === 1 && th.j.data[0].traderInti && th.j.data[0].mcSaatThesis === 150_000 && th.j.data[0].mcKini === 300_000 && th.j.data[0].teks.includes("dev aktif"), th.j);
const thCa = await panggil(`/api/luar/v1/thesis-kol/${SOL}`, K);
ok("thesis-kol/:ca → ringkasan token", thCa.s === 200 && thCa.j.data && typeof thCa.j.data.nCaller === "number", thCa.j);

cfg.konfluensiTop.tambahan = ["rodotfun"];
const kTop = await panggil("/api/luar/v1/konfluensi", K);
const kSem = await panggil("/api/luar/v1/konfluensi?tingkat=semua", K);
const meme = kTop.j?.data?.[0];
ok("konfluensi top: MEME (frankdegods keluar, Orion pegang); CLAUS hanya 1 top trader → tidak", kTop.s === 200 && kTop.j.n === 1 && meme?.nTrader === 2
  && meme.pembeli.find((p: any) => p.handle === "frankdegods")?.status === "keluar" && meme.pembeli.find((p: any) => p.handle === "Orion")?.status === "pegang" && meme.ubahPct === 150, kTop.j);
ok("konfluensi semua KOL: MEME 3 trader + CLAUS 2 trader (ethereum)", kSem.s === 200 && kSem.j.n === 2 && kSem.j.data.some((x: any) => x.ca === ETH && x.chainTeks === "ethereum" && x.nTrader === 2), kSem.j);

const bw = await panggil("/api/luar/v1/beli-wallet", K);
ok("beli-wallet: 200 + data array (roster kosong di DB uji)", bw.s === 200 && Array.isArray(bw.j?.data), bw.j);

ok("cek alamat tidak sah → 400", (await panggil("/api/luar/v1/cek/solana/abc", K)).s === 400);
const cekPalsu = { ca: SOL, chain: "solana", simbol: "MEME", nama: "Meme", pada: T, tokenId: null,
  pasar: { harga: 0.0003, mc: 300_000, liq: 40_000, umurMenit: 90, pairCreatedAt: null, vol24: 1e6, vol1: 1e5, turnover: null, volPerHolder: null, beli1: null, jual1: null, hargaH1Pct: 12, hargaH24Pct: 150, sumberHarga: "dexscreener" },
  keamanan: { adaData: true, honeypot: false, pajakBeliPct: 0, pajakJualPct: 0, mintable: false, openSource: null, lpLockedPct: 100, lpLockedOrBurned: true, freezeAuthority: false, mintAuthority: false, creatorPct: null, lockedRatio: null },
  distribusi: { holderCount: 1200, top10Pct: 22, bundlePct: 3, sniperPct: 1, devPct: 0, freshPct: 10, ratWalletPct: null, botDegenPct: null, smartMoney: 4, kol: 2, launchpad: null, launchpadProgress: null, holdersTop: [] },
  alert: { n: 2, nBeliInti: 2, hargaTraderPertama: null, daftar: [{ pada: T, handle: "frankdegods", inti: true, arah: "beli", sizeUsd: 2000, harga: null, kiniPct: 150 }], teks: "" },
  thesis: { ca: SOL, chain: "solana", jumlahCaller: 1, perCaller: [], konfluensi: { copyfomo: 2, alpha: 0, china: 0, rhTape: 0, total: 2, jendelaJam: 24 }, conviction: [], ringkasan: "1 caller" },
  filter: { lolos: true, nGagal: 0, nPeringatan: 1, nTidakTahu: 0, item: [{ kunci: "likuiditas", nama: "Likuiditas", hasil: "LOLOS", nilai: "$40K", alasan: [] }] },
  walletBagus: { nRoster: 0, ringkas: { nPegang: 1, nKeluar: 0, conviction: "SEDANG" }, daftar: [] }, sumber: [] };
kvSetJson(`cek_solana_${SOL}`, { pada: T, cek: cekPalsu });
const ck = await panggil(`/api/luar/v1/cek/solana/${SOL}`, K);
ok("cek dari cache (tanpa sumber luar): pasar/keamanan/distribusi/filter/alert/thesis + catatan bukan saran beli", ck.s === 200 && ck.j.dariCache === true && ck.j.data.pasar.mc === 300_000
  && ck.j.data.keamanan.honeypot === false && ck.j.data.distribusi.holder === 1200 && ck.j.data.filter.lolos === true && ck.j.data.alertKol.nBeliTraderInti === 2 && ck.j.data.thesis.konfluensi === 2
  && ck.j.data.catatan.includes("bukan saran beli") && ck.j.rinci === undefined, ck.j);
ok("cek rinci=1 → objek lengkap ikut", (await panggil(`/api/luar/v1/cek/solana/${SOL}?rinci=1`, K)).j?.rinci?.pasar?.liq === 40_000);

cfg.apiLuar.batasPerMenit = 3; _resetApiLuarUntukUji();
const s4 = [];
for (let i = 0; i < 4; i++) s4.push((await panggil("/api/luar/v1/sinyal?limit=" + (i + 1), K)).s);
const r429 = await panggil("/api/luar/v1/sinyal", K);
ok("batas 3/menit → permintaan ke-4 429 + Retry-After", s4.join(",") === "200,200,200,429" && r429.s === 429 && !!r429.h["retry-after"], s4);
cfg.apiLuar.batasPerMenit = 1000; _resetApiLuarUntukUji();
cfg.apiLuar.aktif = false;
ok("API dimatikan → 503", (await panggil("/api/luar/v1/sinyal", K)).s === 503);
cfg.apiLuar.aktif = true;

// SSE
await app.listen({ port: 0, host: "127.0.0.1" });
const port = (app.server.address() as { port: number }).port;
ok("aliran tanpa kunci → 401", (await fetch(`http://127.0.0.1:${port}/api/luar/v1/aliran`)).status === 401);
const ac = new AbortController();
const r = await fetch(`http://127.0.0.1:${port}/api/luar/v1/aliran?key=${kunci}`, { signal: ac.signal });
ok("aliran ?key= → 200 event-stream", r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("text/event-stream"));
const pembaca = r.body!.getReader(), dek = new TextDecoder();
let tampung = "";
let bacaan: ReturnType<typeof pembaca.read> | null = null;
const tungguIsi = async (pola: RegExp, ms = 3000): Promise<boolean> => {
  const batas = Date.now() + ms;
  while (Date.now() < batas) {
    if (pola.test(tampung)) return true;
    bacaan ??= pembaca.read();
    const x = await Promise.race([bacaan, new Promise<null>((res) => setTimeout(() => res(null), 200))]);
    if (x) { bacaan = null; if (!x.done && x.value) tampung += dek.decode(x.value, { stream: true }); }
  }
  return pola.test(tampung);
};
await tungguIsi(/tersambung/);
const idK = catatKartu("conviction", `💎 <b>CONVICTION · $MEME</b> · SOLANA\n<code>${SOL}</code>`, {}, d);
ok("kartu baru → event 'sinyal' berisi objek lengkap (judul, tautan)", await tungguIsi(new RegExp(`event: sinyal\\nid: k${idK}\\ndata: \\{"id":${idK},[^\\n]*"judul":"[^"]*CONVICTION[^\\n]*"tautan"`)), tampung.slice(-400));
const idA = Number(ins.run(Date.now(), "Orion", "beli", "MEME", "solana", SOL, 700, 310_000, 80, "").lastInsertRowid);
siarkan({ jenis: "alert", id: idA, pada: Date.now(), chain: "solana", ca: SOL, arah: "beli" });
ok("alert baru → event 'alert' (handle, traderInti, nKolBeli2Jam)", await tungguIsi(new RegExp(`event: alert\\nid: a${idA}\\ndata: \\{[^\\n]*"handle":"Orion","traderInti":true`)), tampung.slice(-400));
ac.abort();
await new Promise((res) => setTimeout(res, 300));
await app.close();
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
