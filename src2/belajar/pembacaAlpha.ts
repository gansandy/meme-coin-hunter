import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import {
  ekstrakBatch,
  formatWaktuWib,
  type ChainAlpha,
  type HasilEkstrak,
  type PesanMasuk,
} from "./pembacaAlphaInti.js";

// ============================================================================
// PEMBACA GRUP ALPHA & NARASI TELEGRAM (10 Sep 2026, docs/RENCANA-RUNNER-ENGINE.md bagian C butir 1).
//
// Tiap beberapa menit: ambil pesan dm_pantau BARU dari chat yang dikonfigurasi (pembacaAlpha.chats;
// pesannya sudah direkam sesiPengguna.ts lewat telegram.chatCatatSaja/chatPantau), kirim per chat
// sebagai satu batch ke model NVIDIA ringan, dan simpan hasil ekstraksi per pesan ke narasi_pesan:
// CA, simbol, chain, narasi 1 kalimat, tema, jenis (call/thesis/news/chatter), caller, sentimen.
// Dari situ dibangun rekam jejak caller (caller_ca → caller_stat): tiap (caller, CA) dinilai "lari"
// = harga puncak 60 mnt sesudah post / harga saat post, dari token_snapshots. Token yang belum pernah
// masuk tabel tokens dicatat 'belum ada' dan dicek ulang sampai 24 jam.
//
// Tidak memicu keputusan beli/jual apa pun. DM copyfomo_bot tidak dibaca di sini (sudah punya parser).
// ============================================================================

const KV_KURSOR = "pembaca_alpha_kursor_"; // + nama chat → id dm_pantau terakhir yang diproses

// kv lewat koneksi yang diberikan (bukan kvGet/kvSet global) supaya skrip uji bisa memakai DB salinan
function kvBaca(db: Database.Database, key: string): string | null {
  const r = db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined;
  return r?.value ?? null;
}
function kvTulis(db: Database.Database, key: string, value: string): void {
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}
const JENDELA_LARI_MS = 60 * 60_000;
const TUNGGU_NILAI_MS = 65 * 60_000; // nilai sesudah jendela 60 mnt + margin snapshot
const BATAS_BELUM_ADA_MS = 24 * 3_600_000; // token tak kunjung masuk tokens → 'tidak dikenal'

interface BarisDm { id: number; pada: number; dari: string | null; teks: string | null; ca_json: string | null }

function pengirimDari(dari: string | null): string {
  const s = dari ?? "";
  const i = s.indexOf("/");
  return i >= 0 ? s.slice(i + 1) : "";
}

export function normalNamaChat(c: string): string {
  return c.replace(/^@/, "").trim().toLowerCase();
}

// Pesan baru satu chat sesudah kursor. Saat pertama nyala (tanpa kursor) mulai dari `mundurJamAwal` ke belakang.
export function ambilPesanBaru(db: Database.Database, chat: string, batas: number, mundurJamAwal: number): PesanMasuk[] {
  const kursorRaw = kvBaca(db, KV_KURSOR + chat);
  let kursor = kursorRaw ? Number(kursorRaw) : null;
  if (kursor == null || !Number.isFinite(kursor)) {
    const awal = db
      .prepare("SELECT COALESCE(MAX(id), 0) AS id FROM dm_pantau WHERE dari LIKE ? AND pada < ?")
      .get(chat + "/%", Date.now() - mundurJamAwal * 3_600_000) as { id: number };
    kursor = awal.id;
  }
  const rows = db
    .prepare("SELECT id, pada, dari, teks, ca_json FROM dm_pantau WHERE dari LIKE ? AND id > ? ORDER BY id ASC LIMIT ?")
    .all(chat + "/%", kursor, batas) as BarisDm[];
  // LAG EVENT LOOP (4 Okt 2026): kursor dulu hanya maju lewat simpanHasilBatch — chat yang SEPI (topfomoalerts: pesan
  // terakhir ribuan id lalu) tidak pernah punya kursor, jadi TIAP tick (5 mnt) mengulang MAX(id) … dari LIKE (pindai
  // dm_pantau ±3 dtk, event loop berhenti) lalu memindai ulang semua id sesudahnya. Bila tidak ada yang perlu diproses,
  // kursor dimajukan di sini: tanpa baris cocok → ke MAX(id) dm_pantau (semua id sesudah kursor sudah terbukti bukan
  // milik chat ini; better-sqlite3 sinkron, jadi tidak ada sisipan di antara dua kueri); hanya baris berteks kosong
  // (yang memang selalu dibuang filter di bawah) → ke id terakhirnya. Hasil yang dikembalikan tidak berubah.
  if (rows.length === 0 || rows.every((r) => (r.teks ?? "").trim().length === 0)) {
    const maju = rows.length === 0
      ? ((db.prepare("SELECT MAX(id) AS m FROM dm_pantau").get() as { m: number | null }).m ?? kursor)
      : rows[rows.length - 1]!.id;
    if (maju > kursor || kursorRaw == null) kvTulis(db, KV_KURSOR + chat, String(Math.max(maju, kursor)));
    return [];
  }
  return rows
    .filter((r) => (r.teks ?? "").trim().length > 0)
    .map((r) => ({
      id: r.id,
      pada: r.pada,
      chat,
      pengirim: pengirimDari(r.dari),
      teks: r.teks ?? "",
      caRegex: bacaJsonArray(r.ca_json),
    }));
}

function bacaJsonArray(s: string | null): string[] {
  try {
    const p = JSON.parse(s ?? "[]") as unknown;
    return Array.isArray(p) ? p.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// Alamat EVM terpotong ("0x50ec3b…cfdb9b") → alamat lengkap dari tabel tokens (chain bila diketahui,
// simbol sebagai pemutus bila hasilnya lebih dari satu). Ambigu → dilewati (jangan menebak).
export function resolusiCaTerpotong(
  db: Database.Database,
  potong: { awal: string; akhir: string },
  chain: ChainAlpha | null,
  simbol: string | null,
): { address: string; chain: string } | null {
  const pola = potong.awal + "%" + potong.akhir;
  const rows = (chain
    ? db.prepare("SELECT address, chain, symbol FROM tokens WHERE chain = ? AND address LIKE ? LIMIT 5").all(chain, pola)
    : db.prepare("SELECT address, chain, symbol FROM tokens WHERE address LIKE ? LIMIT 5").all(pola)) as Array<{ address: string; chain: string; symbol: string | null }>;
  if (rows.length === 0) return null;
  if (rows.length === 1) return { address: rows[0]!.address.toLowerCase(), chain: rows[0]!.chain };
  const cocok = simbol ? rows.filter((r) => (r.symbol ?? "").toLowerCase() === simbol.toLowerCase()) : [];
  if (cocok.length === 1) return { address: cocok[0]!.address.toLowerCase(), chain: cocok[0]!.chain };
  return null;
}

// Tanpa petunjuk chain (4 Okt 2026, lag event loop): `WHERE lower(address) = lower(?)` saja tidak bisa memakai indeks
// mana pun (indeksnya (chain, lower(address))) → PINDAI PENUH tokens (±10 jt baris, 3,7–8,4 dtk event loop berhenti per
// CA, beberapa kali tiap tick pembaca-alpha, dan mengusir cache halaman OS untuk kueri lain). chain NOT NULL, jadi
// "chain IN (semua chain yang ada)" setara persis; daftar chain diambil lewat lompatan indeks (MIN(chain) > x, beberapa
// pencarian indeks), lalu tiap chain satu pencarian idx_tokens_chain_lower_address.
export const SQL_TOKEN_TANPA_CHAIN =
  `WITH RECURSIVE c(x) AS (SELECT (SELECT MIN(chain) FROM tokens) UNION ALL SELECT (SELECT MIN(chain) FROM tokens WHERE chain > c.x) FROM c WHERE c.x IS NOT NULL)
   SELECT id, chain FROM tokens WHERE chain IN (SELECT x FROM c WHERE x IS NOT NULL) AND lower(address) = lower(?) ORDER BY id ASC LIMIT 2`;

function cariTokenId(db: Database.Database, ca: string, chain: ChainAlpha | null): { id: number; chain: string } | null {
  const evm = ca.startsWith("0x");
  const rows = (chain
    ? db.prepare("SELECT id, chain FROM tokens WHERE chain = ? AND lower(address) = lower(?) LIMIT 1").all(chain, ca)
    : db.prepare(SQL_TOKEN_TANPA_CHAIN).all(ca)) as Array<{ id: number; chain: string }>;
  if (rows.length === 0) return null;
  // EVM tanpa petunjuk chain: alamat sama bisa ada di beberapa chain (deploy CREATE2) — ambil yang pertama tercatat
  if (!chain && evm && rows.length > 1) logger.debug(`pembaca alpha: ${ca.slice(0, 10)}… ada di >1 chain, dipakai ${rows[0]!.chain}`);
  return rows[0]!;
}

// Simpan hasil ekstraksi satu batch: narasi_pesan (1 baris/pesan) + caller_ca (1 baris per caller × CA).
export function simpanHasilBatch(
  db: Database.Database,
  chat: string,
  pesan: PesanMasuk[],
  items: HasilEkstrak[],
  model: string,
  gagal: boolean,
): { nPesan: number; nCa: number; nCallerCa: number; nResolusi: number } {
  const now = Date.now();
  const byId = new Map(items.map((it) => [it.id, it]));
  const insPesan = db.prepare(
    `INSERT OR REPLACE INTO narasi_pesan (dm_id, pada, chat, ca_json, simbol, chain, narasi, tema, jenis, caller, callers_json, sentimen, model, status, diproses_pada)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insCallerCa = db.prepare(
    `INSERT OR IGNORE INTO caller_ca (caller, ca, chain, simbol, chat, dm_id, pertama_pada, token_id, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  // caller_post (10 Sep 2026, thesis KOL §7): SETIAP post caller×CA direkam (caller_ca hanya post pertama) →
  // akumulasi berulang & konfluensi alpha (thesisKol.ts). ke_n = urutan post caller itu untuk CA tersebut.
  const insCallerPost = db.prepare(
    `INSERT OR IGNORE INTO caller_post (caller, ca, chain, chat, dm_id, pada, ke_n)
     VALUES (?, ?, ?, ?, ?, ?, (SELECT COUNT(*) + 1 FROM caller_post WHERE lower(caller) = lower(?) AND ca = ?))`,
  );
  let nCa = 0;
  let nCallerCa = 0;
  let nResolusi = 0;
  const tx = db.transaction(() => {
    // Kursor maju bersama penyimpanan (satu transaksi): batch gagal pun tidak diulang
    if (pesan.length > 0) kvTulis(db, KV_KURSOR + chat, String(Math.max(...pesan.map((p) => p.id))));
    for (const p of pesan) {
      const it = byId.get(p.id);
      if (!it) {
        // Tidak dijawab model (atau batch gagal): catat supaya tidak diulang; CA regex tetap disimpan
        insPesan.run(p.id, p.pada, chat, JSON.stringify(p.caRegex), null, null, null, null, null, null, "[]", null, model, gagal ? "gagal" : "kosong", now);
        continue;
      }
      const ca = new Set(it.ca);
      let chain: ChainAlpha | null = it.chain;
      for (const pot of it.caTerpotong) {
        const r = resolusiCaTerpotong(db, pot, chain, it.simbol);
        if (r) { ca.add(r.address); chain = chain ?? (r.chain as ChainAlpha); nResolusi++; }
      }
      const caArr = [...ca];
      nCa += caArr.length;
      insPesan.run(p.id, p.pada, chat, JSON.stringify(caArr), it.simbol, chain, it.narasi, it.tema, it.jenis, it.caller, JSON.stringify(it.callers), it.sentimen, model, "ok", now);
      // Rekam jejak caller: hanya pesan bermuatan CA dan bernada beli/call/thesis (jual = negatif, bukan call)
      if (caArr.length === 0 || it.callers.length === 0 || it.sentimen === "negatif" || it.jenis === "news") continue;
      for (const caller of it.callers) {
        for (const alamat of caArr) {
          const tok = cariTokenId(db, alamat, chain);
          const r = insCallerCa.run(caller, alamat, tok?.chain ?? chain, it.simbol, chat, p.id, p.pada, tok?.id ?? null, tok ? "menunggu" : "belum ada");
          if (r.changes > 0) nCallerCa++;
          insCallerPost.run(caller, alamat, tok?.chain ?? chain, chat, p.id, p.pada, caller, alamat);
        }
      }
    }
  });
  tx();
  return { nPesan: pesan.length, nCa, nCallerCa, nResolusi };
}

// ---------------------------------------------------------------------------
// PENILAIAN "LARI" per (caller, CA)
// ---------------------------------------------------------------------------
export function nilaiLari(
  db: Database.Database,
  tokenId: number,
  pada: number,
): { hargaPost: number | null; puncak: number | null; lari: number | null } {
  // Harga saat post: snapshot terakhir ≤ 15 mnt sebelum post; bila tidak ada, snapshot pertama ≤ 10 mnt sesudah
  const seb = db
    .prepare("SELECT price_usd FROM token_snapshots WHERE token_id = ? AND ts <= ? AND ts >= ? AND price_usd > 0 ORDER BY ts DESC LIMIT 1")
    .get(tokenId, pada, pada - 15 * 60_000) as { price_usd: number } | undefined;
  const ses = seb
    ? undefined
    : (db
        .prepare("SELECT price_usd FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd > 0 ORDER BY ts ASC LIMIT 1")
        .get(tokenId, pada, pada + 10 * 60_000) as { price_usd: number } | undefined);
  const hargaPost = seb?.price_usd ?? ses?.price_usd ?? null;
  const pk = db
    .prepare("SELECT MAX(price_usd) AS p FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd > 0")
    .get(tokenId, pada, pada + JENDELA_LARI_MS) as { p: number | null };
  const puncak = pk.p ?? null;
  const lari = hargaPost && puncak ? puncak / hargaPost : null;
  return { hargaPost, puncak, lari };
}

export function nilaiCallerTick(db: Database.Database, batas = 300): { dinilai: number; tanpaData: number; belumAda: number; tidakDikenal: number } {
  const now = Date.now();
  const rows = db
    .prepare(
      `SELECT caller, ca, chain, token_id, pertama_pada, status FROM caller_ca
       WHERE status IN ('menunggu', 'belum ada') AND pertama_pada <= ? ORDER BY pertama_pada ASC LIMIT ?`,
    )
    .all(now - TUNGGU_NILAI_MS, batas) as Array<{ caller: string; ca: string; chain: string | null; token_id: number | null; pertama_pada: number; status: string }>;
  const upd = db.prepare(
    "UPDATE caller_ca SET token_id = ?, chain = COALESCE(?, chain), harga_post = ?, harga_puncak60 = ?, lari = ?, status = ?, dinilai_pada = ? WHERE caller = ? AND ca = ?",
  );
  const hasil = { dinilai: 0, tanpaData: 0, belumAda: 0, tidakDikenal: 0 };
  const tx = db.transaction(() => {
    for (const r of rows) {
      let tokenId = r.token_id;
      let chain = r.chain;
      if (tokenId == null) {
        const tok = cariTokenId(db, r.ca, (r.chain as ChainAlpha | null) ?? null);
        if (!tok) {
          if (now - r.pertama_pada > BATAS_BELUM_ADA_MS) { upd.run(null, null, null, null, null, "tidak dikenal", now, r.caller, r.ca); hasil.tidakDikenal++; }
          else hasil.belumAda++;
          continue;
        }
        tokenId = tok.id;
        chain = tok.chain;
      }
      const n = nilaiLari(db, tokenId, r.pertama_pada);
      if (n.lari == null) {
        // Token ada tapi tidak ada snapshot di jendela (belum dipantau saat itu) → tanpa data, tidak dihitung
        upd.run(tokenId, chain, n.hargaPost, n.puncak, null, "tanpa data", now, r.caller, r.ca);
        hasil.tanpaData++;
        continue;
      }
      upd.run(tokenId, chain, n.hargaPost, n.puncak, n.lari, "selesai", now, r.caller, r.ca);
      hasil.dinilai++;
    }
  });
  tx();
  if (rows.length > 0) segarkanCallerStat(db);
  return hasil;
}

export function segarkanCallerStat(db: Database.Database): number {
  const ambang = getConfig().pembacaAlpha.ambangLari;
  const now = Date.now();
  const rows = db
    .prepare("SELECT caller, status, lari, pertama_pada FROM caller_ca")
    .all() as Array<{ caller: string; status: string; lari: number | null; pertama_pada: number }>;
  const agg = new Map<string, { n: number; dinilai: number; lari: number; belum: number; laris: number[]; pertama: number; terakhir: number }>();
  for (const r of rows) {
    const a = agg.get(r.caller) ?? { n: 0, dinilai: 0, lari: 0, belum: 0, laris: [], pertama: r.pertama_pada, terakhir: r.pertama_pada };
    a.n++;
    a.pertama = Math.min(a.pertama, r.pertama_pada);
    a.terakhir = Math.max(a.terakhir, r.pertama_pada);
    if (r.status === "selesai" && r.lari != null) { a.dinilai++; a.laris.push(r.lari); if (r.lari >= ambang) a.lari++; }
    else if (r.status === "belum ada" || r.status === "tidak dikenal") a.belum++;
    agg.set(r.caller, a);
  }
  const up = db.prepare(
    `INSERT OR REPLACE INTO caller_stat (caller, n_ca, n_dinilai, n_lari, n_belum_ada, hit_rate, lari_median, lari_maks, pertama_pada, terakhir_pada, diperbarui_pada)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const tx = db.transaction(() => {
    for (const [caller, a] of agg) {
      const s = [...a.laris].sort((x, y) => x - y);
      const median = s.length === 0 ? null : s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
      up.run(caller, a.n, a.dinilai, a.lari, a.belum, a.dinilai > 0 ? a.lari / a.dinilai : null, median, s.length ? s[s.length - 1] : null, a.pertama, a.terakhir, now);
    }
  });
  tx();
  return agg.size;
}

// ---------------------------------------------------------------------------
// JOB
// ---------------------------------------------------------------------------
let sedangJalan = false;

export async function pembacaAlphaTick(): Promise<void> {
  const cfg = getConfig();
  const pa = cfg.pembacaAlpha;
  if (!pa.aktif) return;
  const apiKey = cfg.dewanAi.nvidiaApiKey;
  if (!apiKey) { logger.warn("pembaca alpha aktif tapi dewanAi.nvidiaApiKey kosong — dilewati"); return; }
  if (sedangJalan) return;
  sedangJalan = true;
  try {
    const db = getDb();
    let batch = 0;
    for (const chatRaw of pa.chats) {
      if (batch >= pa.maksBatchPerTick) break;
      const chat = normalNamaChat(chatRaw);
      if (!chat || chat === "copyfomo_bot") continue; // alert copyfomo punya parser sendiri (alertFomo.ts)
      const pesan = ambilPesanBaru(db, chat, pa.maksPesanPerBatch, pa.mundurJamAwal);
      if (pesan.length === 0) continue;
      batch++;
      const opsi = { timeoutMs: pa.timeoutDetik * 1000, matiPikir: pa.matiPikir };
      let model = pa.model;
      let r = await ekstrakBatch(apiKey, model, pesan, opsi);
      if (r.gagal && pa.modelCadangan && pa.modelCadangan !== pa.model) {
        logger.warn(`pembaca alpha ${chat}: ${model} gagal (${r.alasan}) — coba model cadangan ${pa.modelCadangan}`);
        model = pa.modelCadangan;
        r = await ekstrakBatch(apiKey, model, pesan, opsi);
      }
      const s = simpanHasilBatch(db, chat, pesan, r.items, model, r.gagal);
      const tok = r.jawaban.reduce((a, j) => a + (j.tokenMasuk ?? 0) + (j.tokenKeluar ?? 0), 0);
      if (r.gagal) {
        logger.warn(`pembaca alpha ${chat}: batch ${pesan.length} pesan GAGAL (${r.alasan}) — dilewati, kursor maju`);
      } else {
        logger.info(
          `pembaca alpha ${chat}: ${r.items.length}/${pesan.length} pesan terbaca, ${s.nCa} CA (${s.nResolusi} dari alamat terpotong), ${s.nCallerCa} pasangan caller-CA baru` +
            `${r.alasan ? ` · ${r.alasan}` : ""} · ${tok} token, ${r.percobaan}× panggil`,
        );
      }
    }
    const n = nilaiCallerTick(db);
    if (n.dinilai + n.tanpaData + n.tidakDikenal > 0) {
      logger.info(`pembaca alpha: nilai lari ${n.dinilai} selesai, ${n.tanpaData} tanpa data, ${n.belumAda} belum ada token, ${n.tidakDikenal} tidak dikenal`);
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "pembaca alpha gagal");
  } finally {
    sedangJalan = false;
  }
}

// ---------------------------------------------------------------------------
// LAPORAN TELEGRAM: /caller [minCA] dan /narasi [jam]
// ---------------------------------------------------------------------------
export function laporanCaller(minDinilai = 3, db: Database.Database = getDb()): string {
  const ambang = getConfig().pembacaAlpha.ambangLari;
  const rows = db
    .prepare("SELECT caller, n_ca, n_dinilai, n_lari, n_belum_ada, hit_rate, lari_median, lari_maks, terakhir_pada FROM caller_stat")
    .all() as Array<{ caller: string; n_ca: number; n_dinilai: number; n_lari: number; n_belum_ada: number; hit_rate: number | null; lari_median: number | null; lari_maks: number | null; terakhir_pada: number | null }>;
  if (rows.length === 0) return "Belum ada rekam jejak caller (pembaca alpha belum menghasilkan data).";
  const totalCa = rows.reduce((a, r) => a + r.n_ca, 0);
  const totalDinilai = rows.reduce((a, r) => a + r.n_dinilai, 0);
  const totalLari = rows.reduce((a, r) => a + r.n_lari, 0);
  const totalBelum = rows.reduce((a, r) => a + r.n_belum_ada, 0);
  const cukup = rows.filter((r) => r.n_dinilai >= minDinilai && r.hit_rate != null);
  const urut = [...cukup].sort((a, b) => (b.hit_rate ?? 0) - (a.hit_rate ?? 0) || b.n_dinilai - a.n_dinilai);
  const pct = (x: number | null) => (x == null ? "?" : Math.round(x * 100) + "%");
  const kali = (x: number | null) => (x == null ? "?" : x.toFixed(2) + "×");
  const baris = (r: (typeof rows)[number]) =>
    `${r.caller}: ${r.n_lari}/${r.n_dinilai} lari (${pct(r.hit_rate)}), median ${kali(r.lari_median)}, maks ${kali(r.lari_maks)}, ${r.n_ca} CA${r.n_belum_ada ? ` (${r.n_belum_ada} tak dikenal)` : ""}`;
  const out = [
    `🎯 Rekam jejak caller — "lari" = puncak 60 mnt ≥ ${ambang}× harga saat post`,
    `${rows.length} caller, ${totalCa} pasangan caller-CA, ${totalDinilai} dinilai, ${totalLari} lari (${totalDinilai ? Math.round((totalLari / totalDinilai) * 100) : 0}%), ${totalBelum} CA tak dikenal bot`,
  ];
  if (urut.length === 0) {
    out.push(`\nBelum ada caller dengan ≥${minDinilai} CA ternilai. Terbanyak sejauh ini:`);
    for (const r of [...rows].sort((a, b) => b.n_ca - a.n_ca).slice(0, 8)) out.push("· " + baris(r));
    return out.join("\n");
  }
  out.push(`\n🏆 Terbaik (≥${minDinilai} CA ternilai):`);
  for (const r of urut.slice(0, 10)) out.push("★ " + baris(r));
  if (urut.length > 10) {
    out.push(`\n🪦 Terburuk:`);
    for (const r of urut.slice(-5).reverse()) out.push("☆ " + baris(r));
  }
  return out.join("\n").slice(0, 3900);
}

export function laporanNarasi(jam = 6, db: Database.Database = getDb()): string {
  const sejak = Date.now() - jam * 3_600_000;
  const rows = db
    .prepare("SELECT pada, chat, ca_json, simbol, chain, narasi, tema, jenis, caller, sentimen, status FROM narasi_pesan WHERE pada > ? ORDER BY pada DESC")
    .all(sejak) as Array<{ pada: number; chat: string | null; ca_json: string | null; simbol: string | null; chain: string | null; narasi: string | null; tema: string | null; jenis: string | null; caller: string | null; sentimen: string | null; status: string }>;
  if (rows.length === 0) return `Belum ada pesan alpha yang dibaca dalam ${jam} jam terakhir.`;
  const ok = rows.filter((r) => r.status === "ok");
  const gagal = rows.length - ok.length;
  const kelompok = new Map<string, { n: number; ca: Set<string>; simbol: Set<string>; jenis: Map<string, number>; contoh: string; chats: Set<string>; terakhir: number }>();
  for (const r of ok) {
    const tema = (r.tema ?? "").trim() || "(tanpa tema)";
    const g = kelompok.get(tema) ?? { n: 0, ca: new Set<string>(), simbol: new Set<string>(), jenis: new Map<string, number>(), contoh: r.narasi ?? "", chats: new Set<string>(), terakhir: r.pada };
    g.n++;
    for (const c of bacaJsonArray(r.ca_json)) g.ca.add(c);
    if (r.simbol) g.simbol.add(r.simbol);
    if (r.chat) g.chats.add(r.chat);
    g.jenis.set(r.jenis ?? "chatter", (g.jenis.get(r.jenis ?? "chatter") ?? 0) + 1);
    kelompok.set(tema, g);
  }
  const urut = [...kelompok.entries()].sort((a, b) => b[1].ca.size - a[1].ca.size || b[1].n - a[1].n);
  const jenisTotal = new Map<string, number>();
  for (const r of ok) jenisTotal.set(r.jenis ?? "chatter", (jenisTotal.get(r.jenis ?? "chatter") ?? 0) + 1);
  const semuaCa = new Set<string>();
  for (const r of ok) for (const c of bacaJsonArray(r.ca_json)) semuaCa.add(c);
  const out = [
    `🗞 Narasi ${jam} jam terakhir: ${ok.length} pesan (${[...jenisTotal.entries()].map(([k, v]) => `${k} ${v}`).join(", ")}), ${semuaCa.size} CA unik, ${kelompok.size} tema${gagal ? `, ${gagal} pesan gagal dibaca` : ""}`,
  ];
  for (const [tema, g] of urut.slice(0, 15)) {
    const jenisUtama = [...g.jenis.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
    const simbol = [...g.simbol].slice(0, 6).map((s) => "$" + s).join(" ");
    out.push(`\n• ${tema} — ${g.ca.size} CA, ${g.n} pesan (${jenisUtama}${g.chats.size ? `, ${[...g.chats].join("/")}` : ""})${simbol ? `\n  ${simbol}` : ""}\n  ${g.contoh.slice(0, 160)}`);
  }
  const terbaru = ok[0];
  if (terbaru) out.push(`\nPesan terakhir dibaca: ${formatWaktuWib(terbaru.pada)}`);
  return out.join("\n").slice(0, 3900);
}
