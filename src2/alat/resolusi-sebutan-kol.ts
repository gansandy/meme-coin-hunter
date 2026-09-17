// ============================================================================
// ALAT RISET (manual, di LAPTOP): resolusi sebutan KOL → CA → backfill harga → verifikasi ulang roster.
//
//   npx tsx src2/alat/resolusi-sebutan-kol.ts --ekspor <ekspor-kol.json> [--db <salinan.db>]
//                                             [--maks-req 300] [--tanpa-jaringan] [--keluar <hasil.json>]
//
// KENAPA DI LAPTOP: server produksi 1 core dan bot berjalan di core yang sama (pelajaran "indeks lower() &
// event loop"). Alat ini memuat SALINAN baca-saja dari server (ekspor JSON) ke DB sementara, lalu semua kerja
// jaringan + CPU terjadi di laptop. DB produksi tidak disentuh sama sekali.
//
// TIGA TAHAP:
//   1. RESOLUSI — tiap posting 14 hari dibaca parser kolCall; ticker/CA-nya diresolusi lewat
//      `resolusiSebutan` (tokens → cache → DexScreener → GeckoTerminal). Kandidat ambigu TIDAK dipilih.
//   2. BACKFILL — token call lama yang tak punya jalur harga diisi OHLCV jam GeckoTerminal ke `harga_backfill`.
//   3. VERIFIKASI — `susunRoster` dijalankan ulang di atas DB salinan itu; hasilnya angka untuk
//      docs/riset/kol-roster.md §"setelah resolusi".
//
// TIDAK membuka posisi, TIDAK mengirim kartu, TIDAK menulis ke hunter.db produksi maupun laptop.
// ============================================================================
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import {
  callDariPosting, nilaiCall, simpanRoster, susunRoster, type BarisRoster, type CallX,
} from "../belajar/kolRoster.js";
import { ekstrakCallTicker, pilihSebutan, resolusiSebutan, simpanResolusiSebutan, type HasilSebutan, type KandidatSebutan } from "../belajar/kolCall.js";
import { jalankanBackfill, targetDariKolCall, type TargetBackfill } from "../belajar/hargaBackfill.js";

const arg = (nama: string, baku: string | null = null): string | null => {
  const i = process.argv.indexOf(`--${nama}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : baku;
};
const bendera = (nama: string): boolean => process.argv.includes(`--${nama}`);

const EKSPOR = arg("ekspor");
if (!EKSPOR) { console.error("Wajib: --ekspor <ekspor-kol.json>"); process.exit(2); }
const JALUR_DB = arg("db", path.join(path.dirname(EKSPOR!), "salinan-kol.db"))!;
const MAKS_REQ = Number(arg("maks-req", "300"));
const TANPA_JARINGAN = bendera("tanpa-jaringan");
const KELUAR = arg("keluar", path.join(path.dirname(EKSPOR!), "hasil-resolusi.json"))!;

// ---------------------------------------------------------------------------
// 1. DB salinan
// ---------------------------------------------------------------------------
const SKEMA = [
  `CREATE TABLE IF NOT EXISTS tokens (id INTEGER PRIMARY KEY, chain TEXT NOT NULL, address TEXT NOT NULL,
     pair_address TEXT, symbol TEXT, name TEXT, first_seen_at INTEGER NOT NULL DEFAULT 0, last_updated_at INTEGER NOT NULL DEFAULT 0,
     pair_created_at INTEGER, price_usd REAL, mcap_usd REAL, liquidity_usd REAL, vol24h_usd REAL, vol1h_usd REAL,
     buys1h INTEGER, sells1h INTEGER, buys24h INTEGER, sells24h INTEGER, holder_count INTEGER, source TEXT,
     status TEXT NOT NULL DEFAULT 'NEW', reject_reason TEXT, security_json TEXT, holders_json TEXT, narrative_tags TEXT,
     last_score REAL, last_scored_at INTEGER, gmgn_json TEXT)`,
  "CREATE UNIQUE INDEX IF NOT EXISTS uq_tokens ON tokens(chain, address)",
  "CREATE TABLE IF NOT EXISTS token_snapshots (token_id INTEGER, ts INTEGER, price_usd REAL, mcap_usd REAL)",
  "CREATE INDEX IF NOT EXISTS idx_snap ON token_snapshots(token_id, ts)",
  "CREATE TABLE IF NOT EXISTS mikro_token (token_id INTEGER, ts INTEGER, harga REAL)",
  "CREATE INDEX IF NOT EXISTS idx_mikro ON mikro_token(token_id, ts)",
  "CREATE TABLE IF NOT EXISTS x_sebut (handle TEXT, tweet_id TEXT, waktu INTEGER, teks TEXT, url TEXT)",
  "CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS fomo_wallet (handle TEXT, chain TEXT, wallet TEXT, hits INTEGER)",
  "CREATE TABLE IF NOT EXISTS kol_fomo (handle TEXT, chain TEXT, wallet TEXT, aktif INTEGER DEFAULT 1, followers INTEGER)",
  "CREATE TABLE IF NOT EXISTS sumber_china (handle TEXT, chain TEXT, wallet TEXT)",
  "CREATE TABLE IF NOT EXISTS kol_alert (handle TEXT, arah TEXT, chain TEXT, ca TEXT, harga REAL, pada INTEGER)",
  `CREATE TABLE IF NOT EXISTS kol_call (id INTEGER PRIMARY KEY, pada INTEGER, handle TEXT, tweet_id TEXT, waktu INTEGER,
     teks TEXT, url TEXT, ticker TEXT, ticker_json TEXT, chain TEXT, ca TEXT, token_id INTEGER, jenis TEXT,
     zona_lo REAL, zona_hi REAL, zona_json TEXT, satuan TEXT, target REAL, alasan TEXT, mcap_saat REAL, harga_saat REAL,
     backfill INTEGER, kartu INTEGER, tesis_id INTEGER, zona_sentuh_pada INTEGER, zona_sentuh_mcap REAL,
     puncak_24j REAL, puncak_72j REAL, puncak_7h REAL, dasar_7h REAL, dasar_ukur REAL, dilabel_pada INTEGER, catatan TEXT)`,
  `CREATE TABLE IF NOT EXISTS kol_roster (id INTEGER PRIMARY KEY AUTOINCREMENT, handle_x TEXT NOT NULL, handle_fomo TEXT,
     wallet_json TEXT NOT NULL DEFAULT '{}', chain TEXT, sumber TEXT NOT NULL, x_terkonfirmasi INTEGER NOT NULL DEFAULT 0,
     n_call INTEGER NOT NULL DEFAULT 0, hit24 REAL, hit72 REAL, rug7 REAL, puncak_med REAL,
     n_zona INTEGER NOT NULL DEFAULT 0, n_zona_sentuh INTEGER NOT NULL DEFAULT 0, horizon TEXT, jam_puncak_med REAL,
     jam_2x_med REAL, hit_horizon REAL, hit7h REAL, tier_mcap TEXT, mcap_med REAL, dd_med REAL,
     n_rencana INTEGER NOT NULL DEFAULT 0, n_call_backfill INTEGER NOT NULL DEFAULT 0,
     n_alert INTEGER NOT NULL DEFAULT 0, alert_hit18 REAL, status TEXT NOT NULL DEFAULT 'belum', alasan TEXT,
     pertama INTEGER NOT NULL, diperbarui INTEGER NOT NULL,
     x_ada INTEGER NOT NULL DEFAULT 0, identitas_verif INTEGER NOT NULL DEFAULT 0, identitas_sumber TEXT,
     horizon_sumber TEXT, hit30h REAL, n_call_prospektif INTEGER NOT NULL DEFAULT 0,
     n_retrospektif INTEGER NOT NULL DEFAULT 0,
     n_eligible24 INTEGER NOT NULL DEFAULT 0, n_eligible7d INTEGER NOT NULL DEFAULT 0,
     n_eligible30d INTEGER NOT NULL DEFAULT 0, n_pending24 INTEGER NOT NULL DEFAULT 0,
     n_pending7d INTEGER NOT NULL DEFAULT 0, n_pending30d INTEGER NOT NULL DEFAULT 0,
     n_eligible_horizon INTEGER NOT NULL DEFAULT 0, n_pending_horizon INTEGER NOT NULL DEFAULT 0,
     hit_horizon_prospektif REAL, n_eligible_horizon_pro INTEGER NOT NULL DEFAULT 0,
     n_eligible_rug INTEGER NOT NULL DEFAULT 0, kelas_json TEXT NOT NULL DEFAULT '{}')`,
  "CREATE UNIQUE INDEX IF NOT EXISTS uq_kol_roster ON kol_roster(handle_x)",
  `CREATE TABLE IF NOT EXISTS harga_backfill (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, chain TEXT NOT NULL,
     ca TEXT NOT NULL, pool TEXT, ts INTEGER NOT NULL, harga REAL NOT NULL, tinggi REAL, rendah REAL, volume REAL,
     sumber TEXT NOT NULL, diambil_pada INTEGER NOT NULL)`,
  "CREATE UNIQUE INDEX IF NOT EXISTS uq_harga_backfill ON harga_backfill(chain, ca, ts, sumber)",
  "CREATE INDEX IF NOT EXISTS idx_harga_backfill_token ON harga_backfill(token_id, ts)",
  `CREATE TABLE IF NOT EXISTS kol_sebut_resolusi (id INTEGER PRIMARY KEY AUTOINCREMENT, handle TEXT NOT NULL,
     tweet_id TEXT NOT NULL, ticker TEXT NOT NULL DEFAULT '', ca_disebut TEXT, waktu INTEGER NOT NULL, chain TEXT,
     ca TEXT, token_id INTEGER, symbol TEXT, ambigu INTEGER NOT NULL DEFAULT 0, jalur TEXT NOT NULL, sebab TEXT,
     kandidat_json TEXT NOT NULL DEFAULT '[]', pada INTEGER NOT NULL)`,
  "CREATE UNIQUE INDEX IF NOT EXISTS uq_kol_sebut_resolusi ON kol_sebut_resolusi(handle, tweet_id, ticker)",
];

interface Ekspor {
  pada: number;
  kol_call: Array<Record<string, unknown>>;
  x_sebut: Array<{ handle: string; tweet_id: string; waktu: number; teks: string; url: string | null }>;
  tokens: Array<Record<string, unknown>>;
  token_snapshots: Array<{ token_id: number; ts: number; price_usd: number; mcap_usd: number | null }>;
  mikro_token: Array<{ token_id: number; ts: number; harga: number }>;
  fomo_wallet: Array<{ handle: string; chain: string; wallet: string; hits: number }> | null;
  kol_fomo: Array<{ handle: string; chain: string; wallet: string; aktif: number; followers: number | null }> | null;
  sumber_china: Array<{ handle: string; chain: string; wallet: string }> | null;
  kv_trader_inti: string | null;
}

function muat(): { db: Database.Database; e: Ekspor } {
  const e = JSON.parse(fs.readFileSync(EKSPOR!, "utf8")) as Ekspor;
  const baru = !fs.existsSync(JALUR_DB);
  const db = new Database(JALUR_DB);
  db.pragma("journal_mode = WAL");
  for (const s of SKEMA) db.prepare(s).run();
  if (!baru) { console.log(`DB salinan sudah ada (${JALUR_DB}) — dipakai ulang, isi ekspor tidak dimuat lagi.`); return { db, e }; }

  const tulisTok = db.prepare(
    `INSERT OR REPLACE INTO tokens (id, chain, address, pair_address, symbol, name, first_seen_at, last_updated_at,
       pair_created_at, price_usd, mcap_usd, liquidity_usd, vol24h_usd, status)
     VALUES (@id, @chain, @address, @pair_address, @symbol, @name, @first_seen_at, @last_updated_at,
       @pair_created_at, @price_usd, @mcap_usd, @liquidity_usd, @vol24h_usd, @status)`);
  db.transaction(() => { for (const t of e.tokens) tulisTok.run(t as never); })();

  const tulisSnap = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd) VALUES (?, ?, ?, ?)");
  db.transaction(() => { for (const s of e.token_snapshots) tulisSnap.run(s.token_id, s.ts, s.price_usd, s.mcap_usd); })();
  const tulisMikro = db.prepare("INSERT INTO mikro_token (token_id, ts, harga) VALUES (?, ?, ?)");
  db.transaction(() => { for (const m of e.mikro_token) tulisMikro.run(m.token_id, m.ts, m.harga); })();
  const tulisX = db.prepare("INSERT INTO x_sebut (handle, tweet_id, waktu, teks, url) VALUES (?, ?, ?, ?, ?)");
  db.transaction(() => { for (const x of e.x_sebut) tulisX.run(x.handle, x.tweet_id, x.waktu, x.teks, x.url); })();

  const kolom = ["id", "pada", "handle", "tweet_id", "waktu", "teks", "url", "ticker", "ticker_json", "chain", "ca", "token_id",
    "jenis", "zona_lo", "zona_hi", "zona_json", "satuan", "target", "alasan", "mcap_saat", "harga_saat", "backfill", "kartu",
    "tesis_id", "zona_sentuh_pada", "zona_sentuh_mcap", "puncak_24j", "puncak_72j", "puncak_7h", "dasar_7h", "dasar_ukur",
    "dilabel_pada", "catatan"];
  const tulisCall = db.prepare(`INSERT OR REPLACE INTO kol_call (${kolom.join(", ")}) VALUES (${kolom.map((k) => `@${k}`).join(", ")})`);
  db.transaction(() => {
    for (const c of e.kol_call) tulisCall.run(Object.fromEntries(kolom.map((k) => [k, c[k] ?? null])) as never);
  })();

  if (e.fomo_wallet) { const q = db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits) VALUES (?, ?, ?, ?)"); db.transaction(() => { for (const r of e.fomo_wallet!) q.run(r.handle, r.chain, r.wallet, r.hits); })(); }
  if (e.kol_fomo) { const q = db.prepare("INSERT INTO kol_fomo (handle, chain, wallet, aktif, followers) VALUES (?, ?, ?, ?, ?)"); db.transaction(() => { for (const r of e.kol_fomo!) q.run(r.handle, r.chain, r.wallet, r.aktif, r.followers); })(); }
  if (e.sumber_china) { const q = db.prepare("INSERT INTO sumber_china (handle, chain, wallet) VALUES (?, ?, ?)"); db.transaction(() => { for (const r of e.sumber_china!) q.run(r.handle, r.chain, r.wallet); })(); }
  if (e.kv_trader_inti) db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES ('trader_inti', ?)").run(e.kv_trader_inti);
  console.log(`DB salinan dibuat: ${JALUR_DB} — tokens ${e.tokens.length}, snapshot ${e.token_snapshots.length}, mikro ${e.mikro_token.length}, x_sebut ${e.x_sebut.length}, kol_call ${e.kol_call.length}`);
  return { db, e };
}

// ---------------------------------------------------------------------------
// 2. Tahap resolusi
// ---------------------------------------------------------------------------
interface CatatanSebutan {
  handle: string; tweetId: string; waktu: number; ticker: string | null; ca: string | null;
  jalur: string; ambigu: boolean; sebab: string | null; chain: string | null; caHasil: string | null; symbol: string | null;
  kandidatDidukung: number; kandidatAsing: number;
}

function tokenBaru(db: Database.Database, k: KandidatSebutan, now: number): number | null {
  const ada = db.prepare("SELECT id FROM tokens WHERE chain = ? AND address = ?").get(k.chain, k.ca) as { id: number } | undefined;
  if (ada) return ada.id;
  // upsert MINIMAL (bukan upsertToken repos: alat ini sengaja tidak menyentuh hunter.db)
  const r = db.prepare(
    `INSERT INTO tokens (chain, address, pair_address, symbol, name, first_seen_at, last_updated_at, pair_created_at,
       price_usd, mcap_usd, liquidity_usd, source, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'kol-sebutan', 'NEW')`,
  ).run(k.chain, k.ca, k.pair, k.symbol, k.symbol, now, now, k.pairCreatedAt, k.harga, k.mcap, k.liq);
  return Number(r.lastInsertRowid);
}

async function tahapResolusi(db: Database.Database, now: number): Promise<{ catatan: CatatanSebutan[]; tokenBaru: number }> {
  const posting = db.prepare("SELECT handle, tweet_id, waktu, teks FROM x_sebut ORDER BY waktu").all() as Array<{ handle: string; tweet_id: string; waktu: number; teks: string }>;
  const catatan: CatatanSebutan[] = [];
  let baru = 0;
  for (const p of posting) {
    const c = callDariPosting(p.teks, p.handle, p.tweet_id, p.waktu);
    if (!c) continue;
    const daftar: Array<string | null> = c.ticker.length ? c.ticker.slice(0, 3) : [null];
    for (const tick of daftar) {
      const eT = tick ? ekstrakCallTicker(p.teks, tick) : null;
      const ca = (eT?.ca[0] ?? c.ca[0]) ?? null;
      let h: HasilSebutan;
      if (TANPA_JARINGAN) {
        // hanya jalur DB — untuk membandingkan "sebelum" vs "sesudah" tanpa memanggil API
        const rows = db.prepare("SELECT chain, address, symbol, pair_address, liquidity_usd, mcap_usd, price_usd, pair_created_at FROM tokens WHERE UPPER(symbol) = ?").all((tick ?? "").toUpperCase()) as Array<Record<string, unknown>>;
        const kand: KandidatSebutan[] = rows.map((r) => ({
          chain: String(r["chain"]), chainDidukung: true, ca: String(r["address"]), symbol: (r["symbol"] as string) ?? null,
          pair: (r["pair_address"] as string) ?? null, liq: (r["liquidity_usd"] as number) ?? null, mcap: (r["mcap_usd"] as number) ?? null,
          harga: (r["price_usd"] as number) ?? null, pairCreatedAt: (r["pair_created_at"] as number) ?? null, sumber: "db",
        }));
        const pil = pilihSebutan(kand, { ticker: tick, chainPetunjuk: c.chain, zonaHi: eT?.zonaHi ?? null });
        h = { ticker: tick, caDisebut: ca, utama: pil.utama, kandidat: kand, ambigu: pil.ambigu, jalur: pil.utama ? "db" : "gagal", sebab: pil.sebab };
      } else {
        h = await resolusiSebutan(tick, ca, c.chain, { chainPasti: eT?.chainPasti, zonaHi: eT?.zonaHi ?? null, now, db });
      }
      let idBaru: number | null = null;
      if (h.utama && !h.ambigu) idBaru = tokenBaru(db, h.utama, now);
      if (idBaru && h.jalur !== "db" && h.jalur !== "ca") baru++;
      // resolusi DISIMPAN (termasuk gagal & ambigu) supaya cariToken sinkron bisa memakainya saat verifikasi
      simpanResolusiSebutan(db, { handle: c.handle, tweetId: p.tweet_id, ticker: tick, waktu: p.waktu, tokenId: idBaru, hasil: h }, now);
      catatan.push({
        handle: c.handle, tweetId: p.tweet_id, waktu: p.waktu, ticker: tick, ca,
        jalur: h.jalur, ambigu: h.ambigu, sebab: h.sebab,
        chain: h.utama?.chain ?? null, caHasil: h.utama?.ca ?? null, symbol: h.utama?.symbol ?? null,
        kandidatDidukung: h.kandidat.filter((k) => k.chainDidukung).length,
        kandidatAsing: h.kandidat.filter((k) => !k.chainDidukung).length,
      });
    }
  }
  return { catatan, tokenBaru: baru };
}

// ---------------------------------------------------------------------------
// 3. Verifikasi
// ---------------------------------------------------------------------------
function verifikasi(db: Database.Database, now: number): { baris: BarisRoster[]; call: Array<{ c: CallX; nilai: ReturnType<typeof nilaiCall> }> } {
  const rows = db.prepare("SELECT handle, tweet_id, waktu, teks FROM x_sebut ORDER BY waktu").all() as Array<{ handle: string; tweet_id: string; waktu: number; teks: string }>;
  const call: Array<{ c: CallX; nilai: ReturnType<typeof nilaiCall> }> = [];
  for (const r of rows) {
    const c = callDariPosting(r.teks, r.handle, r.tweet_id, r.waktu);
    if (!c) continue;
    call.push({ c, nilai: nilaiCall(c, db, now) });
  }
  const baris = susunRoster(14, db, now, new Map(), new Map());
  simpanRoster(baris, db, now);
  return { baris, call };
}

// ---------------------------------------------------------------------------
async function utama(): Promise<void> {
  const { db, e } = muat();
  const now = e.pada;     // waktu ekspor — supaya jendela 14 hari sama dengan di server

  console.log("\n=== SEBELUM (jalur DB saja) ===");
  const sebelum = verifikasi(db, now);
  const nSebelumTerpeta = sebelum.call.filter((x) => x.nilai !== null).length;
  console.log(`posting ber-token: ${sebelum.call.length} · call terverifikasi: ${nSebelumTerpeta}`);

  console.log("\n=== TAHAP 1: RESOLUSI SEBUTAN ===");
  const res = await tahapResolusi(db, now);
  const terpeta = res.catatan.filter((c) => c.caHasil && !c.ambigu).length;
  const ambigu = res.catatan.filter((c) => c.ambigu).length;
  const gagal = res.catatan.filter((c) => !c.caHasil && !c.ambigu);
  console.log(`sebutan: ${res.catatan.length} · terpetakan ${terpeta} · ambigu ${ambigu} · gagal ${gagal.length} · token baru ${res.tokenBaru}`);

  console.log("\n=== TAHAP 2: BACKFILL HARGA ===");
  let backfill = { target: 0, berhasil: 0, baris: 0, req: 0, gagal: [] as Array<{ chain: string; ca: string; sebab: string }> };
  if (!TANPA_JARINGAN) {
    const dariCall = targetDariKolCall(db, { horizonHari: 7 });
    // token hasil resolusi yang belum punya jalur harga apa pun
    // satu token sering disebut berkali-kali: jendela dibangun dari call PERTAMA sampai call TERAKHIR
    const perToken = new Map<string, TargetBackfill>();
    const lihat = new Set(dariCall.map((t) => `${t.chain}:${t.ca}`));
    for (const c of res.catatan) {
      if (!c.caHasil || !c.chain || c.ambigu) continue;
      const kunci = `${c.chain}:${c.caHasil}`;
      if (lihat.has(kunci)) continue;
      const ada = perToken.get(kunci);
      if (ada) { ada.waktu = Math.min(ada.waktu, c.waktu); ada.waktuAkhir = Math.max(ada.waktuAkhir ?? 0, c.waktu); continue; }
      const t = db.prepare("SELECT id, pair_address FROM tokens WHERE chain = ? AND address = ?").get(c.chain, c.caHasil) as { id: number; pair_address: string | null } | undefined;
      if (!t) continue;
      perToken.set(kunci, { tokenId: t.id, chain: c.chain, ca: c.caHasil, pool: t.pair_address, waktu: c.waktu, waktuAkhir: c.waktu });
    }
    // cakupan diperiksa di sekitar call PERTAMA dan TERAKHIR; satu snapshot di ujung jendela tidak cukup
    const adaHarga = (id: number | null, t: number): boolean => !!db.prepare(
      "SELECT 1 FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? LIMIT 1",
    ).get(id, t, t + 24 * 3600e3);
    const dariSebutan = [...perToken.values()].filter((t) => !(adaHarga(t.tokenId, t.waktu) && adaHarga(t.tokenId, t.waktuAkhir ?? t.waktu)));
    const target = [...dariCall, ...dariSebutan];
    console.log(`target backfill: ${target.length} token (${dariCall.length} dari kol_call, ${dariSebutan.length} dari sebutan)`);
    backfill = await jalankanBackfill(db, target, { maksReq: MAKS_REQ, horizonHari: 7, now });
    console.log(`backfill: berhasil ${backfill.berhasil}/${backfill.target}, ${backfill.baris} baris harga, ${backfill.req} permintaan`);
  } else {
    console.log("dilewati (--tanpa-jaringan)");
  }

  console.log("\n=== TAHAP 3: VERIFIKASI ULANG ===");
  const sesudah = verifikasi(db, now);
  const nSesudahTerpeta = sesudah.call.filter((x) => x.nilai !== null).length;
  const nBackfillPakai = sesudah.call.filter((x) => x.nilai?.dariBackfill).length;
  console.log(`call terverifikasi: ${nSebelumTerpeta} → ${nSesudahTerpeta} (${nBackfillPakai} memakai backfill)`);

  const perHandle = sesudah.baris.filter((b) => b.nCall > 0).sort((a, b) => b.nCall - a.nCall);
  console.log(`handle dengan ≥1 call terverifikasi: ${perHandle.length}; ≥5 call: ${perHandle.filter((b) => b.nCall >= 5).length}`);
  for (const b of perHandle.slice(0, 12)) {
    const p = (x: number | null): string => (x === null ? "–" : `${Math.round(x * 100)}%`);
    console.log(`  @${b.handleX}: ${b.nCall} call (${b.nCallBackfill} backfill / ${b.nCallProspektif} prospektif, ${b.nRetrospektif} retrospektif dibuang)`
      + ` · horizon ${b.horizon ?? "–"} (${b.horizonSumber ?? "–"}) · hitHorizon ${p(b.hitHorizon)} dari ${b.nEligibleHorizon} matang, ${b.nPendingHorizon} pending`
      + ` · 24j ${p(b.hit24)}/${b.j24.eligible} · 7h ${p(b.hit7h)}/${b.j7d.eligible} · 30h ${p(b.hit30h)}/${b.j30d.eligible}`
      + ` · rug ${p(b.rug7)}/${b.nEligibleRug} · tier ${b.tierMcap ?? "–"} · dd ${p(b.ddMed)} · ${b.status}: ${b.alasan}`);
  }

  // sebab tak terpetakan, dikelompokkan — inilah yang ditulis apa adanya ke dokumen
  const sebab = new Map<string, number>();
  for (const g of gagal) sebab.set(g.sebab ?? "tanpa sebab", (sebab.get(g.sebab ?? "tanpa sebab") ?? 0) + 1);
  console.log("\nsebab sebutan tetap tidak terpetakan:");
  for (const [k, v] of [...sebab].sort((a, b) => b[1] - a[1])) console.log(`  ${v}× ${k}`);

  fs.writeFileSync(KELUAR, JSON.stringify({
    pada: now, ekspor: EKSPOR, db: JALUR_DB,
    sebelum: { postingBerToken: sebelum.call.length, callTerverifikasi: nSebelumTerpeta },
    resolusi: { sebutan: res.catatan.length, terpetakan: terpeta, ambigu, gagal: gagal.length, tokenBaru: res.tokenBaru },
    backfill,
    sesudah: { callTerverifikasi: nSesudahTerpeta, pakaiBackfill: nBackfillPakai },
    sebabGagal: Object.fromEntries(sebab),
    handle: perHandle.map((b) => ({
      handle: b.handleX, nCall: b.nCall, nCallBackfill: b.nCallBackfill, nCallProspektif: b.nCallProspektif,
      nRetrospektif: b.nRetrospektif, kelas: b.kelas,
      horizon: b.horizon, horizonSumber: b.horizonSumber, hitHorizon: b.hitHorizon,
      nEligibleHorizon: b.nEligibleHorizon, nPendingHorizon: b.nPendingHorizon,
      hitHorizonProspektif: b.hitHorizonProspektif, nEligibleHorizonProspektif: b.nEligibleHorizonProspektif,
      j24: b.j24, j7d: b.j7d, j30d: b.j30d,
      hit24: b.hit24, hit7h: b.hit7h, hit30h: b.hit30h, rug7: b.rug7, nEligibleRug: b.nEligibleRug,
      tierMcap: b.tierMcap, mcapMed: b.mcapMed, ddMed: b.ddMed,
      jamPuncakMed: b.jamPuncakMed, nZona: b.nZona, nZonaSentuh: b.nZonaSentuh, nRencana: b.nRencana,
      xAda: b.xAda, identitasTerverifikasi: b.identitasTerverifikasi,
      status: b.status, alasan: b.alasan,
    })),
    catatan: res.catatan,
  }, null, 1));
  console.log(`\nHasil ditulis: ${KELUAR}`);
  db.close();
}

utama().catch((err) => { console.error(err); process.exit(1); });
