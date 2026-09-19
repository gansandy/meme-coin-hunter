// PIPA FASE 1 — T-ALPHA (PIPA-1, 19 Sep 2026): satukan semua sumber alpha ke `pipa_alpha`, terapkan ATURAN MASUK
// topik ALPHA, dan antrekan token yang layak ke corong (`pipa_token` status T0_ANTRE).
//
// ATURAN MASUK (config `pipa.alpha`, dibekukan di aturanVersi PIPA-1):
//   (i)  ≥ 2 KELUARGA sumber berbeda dalam 24 jam, ATAU
//   (ii) 1 sumber KUAT: call grade A MEMEBADI · KOL roster valid / handleKuat · trader daftar hijau beli ≥ $450 ·
//        konfluensi ≥ 3 caller.
// Sisanya DICATAT (penyebut lengkap) tetapi tidak berkartu dan tidak masuk corong.
// Tidak ada logika strategi di sini — hanya lem. Tidak ada `lower(kolom)`: huruf kecil di memori.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import { bacaJejakAlphaRinci, type JejakAlpha, type KeluargaAlpha, type NamaSumberPipa } from "./semestaAlpha.js";
import { kunciCa } from "./identitas.js";
import { kartuAlpha, kirimKartuPipa } from "./kartu.js";

export const VERSI_PIPA = "PIPA-1";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean =>
  !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);
const kecil = (s: string | null | undefined): string => (s ?? "").trim().replace(/^@/, "").toLowerCase();
export const yieldLoop = (): Promise<void> => new Promise((r) => { setImmediate(r); });
export const emberPipa = (pada: number, jam: number): number => Math.floor(pada / (jam * 3600e3)) * (jam * 3600e3);

export interface SumberRingkas { sumber: NamaSumberPipa; keluarga: KeluargaAlpha; n: number; pertama: number; handle: string[]; usdMaks: number | null }

export interface RingkasAlpha {
  ca: string; caKunci: string; symbol: string | null;
  sumber: SumberRingkas[];
  nSumber: number; nKeluarga: number; keluarga: KeluargaAlpha[];
  pertama: number; terakhir: number;
  kuat: string | null;
  layak: boolean; alasanLayak: string;
}

export interface KonteksAturan {
  minKeluarga: number; hijauMinUsd: number; konfluensiMinCaller: number;
  hijau: Set<string>; rosterValid: Set<string>; handleKuat: Set<string>; kanalGradeA: string[];
}

/** MURNI: jejak mentah → ringkasan per token + vonis aturan masuk. Tanpa DB, tanpa jaringan. */
export function ringkasAlpha(jejak: JejakAlpha[], k: KonteksAturan, chain: string | null = null): RingkasAlpha[] {
  const peta = new Map<string, { ca: string; symbol: string | null; per: Map<NamaSumberPipa, SumberRingkas>; pertama: number; terakhir: number; jejak: JejakAlpha[] }>();
  for (const j of jejak) {
    const kunci = kunciCa(chain, j.ca);   // EVM huruf kecil; Solana APA ADANYA — beda huruf = token berbeda, TIDAK digabung
    let a = peta.get(kunci);
    if (!a) { a = { ca: j.ca, symbol: null, per: new Map(), pertama: j.pada, terakhir: j.pada, jejak: [] }; peta.set(kunci, a); }
    if (a.symbol === null && j.symbol) a.symbol = j.symbol;
    a.pertama = Math.min(a.pertama, j.pada); a.terakhir = Math.max(a.terakhir, j.pada);
    a.jejak.push(j);
    let s = a.per.get(j.sumber);
    if (!s) { s = { sumber: j.sumber, keluarga: j.keluarga, n: 0, pertama: j.pada, handle: [], usdMaks: null }; a.per.set(j.sumber, s); }
    s.n++; s.pertama = Math.min(s.pertama, j.pada);
    const h = kecil(j.handle);
    if (h && !s.handle.includes(h) && s.handle.length < 12) s.handle.push(h);
    if (j.usd !== null && Number.isFinite(j.usd)) s.usdMaks = s.usdMaks === null ? j.usd : Math.max(s.usdMaks, j.usd);
  }
  const gradeA = new Set(k.kanalGradeA.map((x) => x.toLowerCase()));
  const out: RingkasAlpha[] = [];
  for (const [caKunci, a] of peta) {
    const sumber = [...a.per.values()].sort((x, y) => x.pertama - y.pertama);
    const keluarga = [...new Set(sumber.map((s) => s.keluarga))].sort();
    // ── sumber KUAT (urutan = urutan di rencana pemilik) ──
    let kuat: string | null = null;
    const badiA = a.jejak.find((j) => (j.sumber === "badi_plan" && j.tanda === "call_grade_a") || (j.sumber === "badi_call" && gradeA.has((j.tanda ?? "").toLowerCase())));
    if (badiA) kuat = "call grade A MEMEBADI";
    if (!kuat) {
      const r = a.jejak.find((j) => j.sumber === "kol_call" && (k.rosterValid.has(kecil(j.handle)) || k.handleKuat.has(kecil(j.handle))));
      if (r) kuat = `KOL roster @${kecil(r.handle)}`;
    }
    if (!kuat) {
      const h = a.jejak.find((j) => j.sumber === "kol_alert" && j.usd !== null && j.usd >= k.hijauMinUsd && k.hijau.has(kecil(j.handle)));
      if (h) kuat = `daftar hijau ${kecil(h.handle)} beli $${Math.round(h.usd ?? 0)}`;
    }
    if (!kuat) {
      const caller = new Set(a.jejak.filter((j) => j.sumber === "kol_alert" && kecil(j.handle)).map((j) => kecil(j.handle)));
      if (caller.size >= k.konfluensiMinCaller) kuat = `konfluensi ${caller.size} caller`;
    }
    const duaKeluarga = keluarga.length >= k.minKeluarga;
    const layak = duaKeluarga || kuat !== null;
    const alasanLayak = duaKeluarga ? `${keluarga.length} keluarga (${keluarga.join("+")})${kuat ? ` + ${kuat}` : ""}`
      : kuat !== null ? `sumber kuat: ${kuat}` : `hanya ${keluarga.length} keluarga (${keluarga.join("+")}), tanpa sumber kuat — dicatat saja`;
    out.push({ ca: a.ca, caKunci, symbol: a.symbol, sumber, nSumber: sumber.length, nKeluarga: keluarga.length, keluarga, pertama: a.pertama, terakhir: a.terakhir, kuat, layak, alasanLayak });
  }
  return out.sort((x, y) => Number(y.layak) - Number(x.layak) || y.nSumber - x.nSumber || y.terakhir - x.terakhir);
}

/** Handle roster berstatus valid (huruf kecil). Tabel kecil; dibaca sekali per putaran. */
export function rosterValid(db: Database.Database): Set<string> {
  if (!adaTabel(db, "kol_roster")) return new Set();
  const r = aman(() => db.prepare("SELECT handle_x FROM kol_roster WHERE status = 'valid'").all() as Array<{ handle_x: string }>, []);
  return new Set(r.map((x) => kecil(x.handle_x)).filter(Boolean));
}

/** Cari baris `tokens` TANPA collate/lower: ejaan asli dulu, lalu huruf kecil (EVM). Memakai UNIQUE(chain,address). */
export function cariToken(db: Database.Database, chain: string, ca: string): { id: number; address: string; symbol: string | null } | null {
  const q = aman(() => db.prepare("SELECT id, address, symbol FROM tokens WHERE chain = ? AND address = ?"), null);
  if (!q) return null;
  const a = aman(() => q.get(chain, ca) as { id: number; address: string; symbol: string | null } | undefined, undefined);
  if (a) return a;
  if (ca.startsWith("0x") && ca !== ca.toLowerCase()) return aman(() => q.get(chain, ca.toLowerCase()) as { id: number; address: string; symbol: string | null } | undefined, undefined) ?? null;
  return null;
}

export interface RingkasPutaranAlpha { chain: string; nToken: number; nLayak: number; nAntreBaru: number; nKartu: number; /** kueri sumber yang GAGAL (≠ sumber kosong) */ galat: string[] }

export interface OpsiAlpha {
  /** uji: ganti daftar hijau (produksi: `daftarHijauEfektif`). */
  hijau?: (chain: string) => Set<string>;
  /** uji: ganti pengirim kartu. */
  kartu?: typeof kirimKartuPipa;
  /** false = chain DITUNDA pemilik: tetap dicatat di pipa_alpha, baris pipa_token berstatus CHAIN_DITUNDA, TANPA kartu. Default true. */
  corong?: boolean;
}
export const STATUS_CHAIN_DITUNDA = "CHAIN_DITUNDA";

/** Satu putaran satu chain: baca sumber → `pipa_alpha` → antrekan yang layak (klaim atomik via UNIQUE kunci). */
export async function alphaMasukChain(db: Database.Database, chain: string, now: number, opsi: OpsiAlpha = {}): Promise<RingkasPutaranAlpha> {
  const cfg = getConfig().pipa;
  const ring: RingkasPutaranAlpha = { chain, nToken: 0, nLayak: 0, nAntreBaru: 0, nKartu: 0, galat: [] };
  const catat = (tempat: string, err: unknown): void => {
    const pesan = String(err instanceof Error ? err.message : err).slice(0, 300);
    ring.galat.push(`${tempat}: ${pesan}`);
    logger.warn(`PIPA galat [alpha:${tempat}] ${chain}: ${pesan}`);
    try { db.prepare("INSERT INTO pipa_galat (pada, tempat, chain, ca, pesan) VALUES (?, ?, ?, NULL, ?)").run(now, `alpha:${tempat}`, chain, pesan); } catch { /* migrasi 100 belum ada */ }
  };
  let hijau = new Set<string>();
  try {
    if (opsi.hijau) hijau = opsi.hijau(chain);
    else { const m = await import("../belajar/daftarHijau.js"); hijau = m.daftarHijauEfektif(chain).handles; }
  } catch { /* daftar hijau tidak tersedia → aturan hijau tidak pernah terpenuhi (bukan dianggap lolos) */ }
  const k: KonteksAturan = {
    minKeluarga: cfg.alpha.minKeluarga, hijauMinUsd: cfg.alpha.hijauMinUsd, konfluensiMinCaller: cfg.alpha.konfluensiMinCaller,
    hijau, rosterValid: rosterValid(db), handleKuat: new Set(cfg.alpha.handleKuat.map(kecil)), kanalGradeA: cfg.alpha.kanalGradeA,
  };
  const baca = bacaJejakAlphaRinci(db, chain, now, cfg.alpha.jendelaJam);
  for (const g of baca.galat) catat(g.sumber, g.pesan);          // sumber GAGAL dibaca ≠ sumber tidak punya token
  const ringkas = ringkasAlpha(baca.jejak, k, chain);
  ring.nToken = ringkas.length;
  await yieldLoop();

  const upsert = db.prepare(
    `INSERT INTO pipa_alpha (chain, ca, ca_kunci, symbol, n_sumber, n_keluarga, keluarga, pertama_terlihat, terakhir_terlihat,
                             sumber_json, kuat, layak, alasan_layak, layak_pada, diperbarui_pada, versi_aturan)
     VALUES (@chain, @ca, @caKunci, @symbol, @nSumber, @nKeluarga, @keluarga, @pertama, @terakhir, @sumberJson, @kuat, @layak, @alasan, @layakPada, @now, @versi)
     ON CONFLICT(chain, ca_kunci) DO UPDATE SET
       symbol = COALESCE(excluded.symbol, pipa_alpha.symbol), n_sumber = excluded.n_sumber, n_keluarga = excluded.n_keluarga,
       keluarga = excluded.keluarga, pertama_terlihat = excluded.pertama_terlihat, terakhir_terlihat = excluded.terakhir_terlihat,
       sumber_json = excluded.sumber_json, kuat = excluded.kuat, layak = excluded.layak, alasan_layak = excluded.alasan_layak,
       layak_pada = COALESCE(pipa_alpha.layak_pada, excluded.layak_pada), diperbarui_pada = excluded.diperbarui_pada,
       versi_aturan = excluded.versi_aturan`);
  // Tulis per potongan 100 baris supaya satu transaksi sinkron tidak menahan event loop lama.
  for (let i = 0; i < ringkas.length; i += 100) {
    const potong = ringkas.slice(i, i + 100);
    try { db.transaction(() => {
      for (const r of potong) upsert.run({
        chain, ca: r.ca, caKunci: r.caKunci, symbol: r.symbol, nSumber: r.nSumber, nKeluarga: r.nKeluarga, keluarga: r.keluarga.join("+"),
        pertama: r.pertama, terakhir: r.terakhir, sumberJson: JSON.stringify(r.sumber), kuat: r.kuat, layak: r.layak ? 1 : 0,
        alasan: r.alasanLayak, layakPada: r.layak ? now : null, now, versi: VERSI_PIPA,
      });
    })(); } catch (err) { catat("tulis pipa_alpha", err); }
    await yieldLoop();
  }

  // ── antrekan yang layak ──
  const kirim = opsi.kartu ?? kirimKartuPipa;
  const baruSaja = db.prepare("SELECT 1 FROM pipa_token WHERE chain = ? AND ca_kunci = ? AND asal = 'alpha' AND dibuat_pada >= ? LIMIT 1");
  const sisip = db.prepare(
    `INSERT OR IGNORE INTO pipa_token (kunci, chain, ca, ca_kunci, token_id, symbol, asal, n_sumber, n_keluarga, status, dibuat_pada, diperbarui_pada, versi_aturan)
     VALUES (?, ?, ?, ?, ?, ?, 'alpha', ?, ?, ?, ?, ?, ?)`);
  const keCorong = opsi.corong !== false;
  const nilai = db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, 'ALPHA', ?, ?, 'LOLOS', ?, ?, ?)");
  for (const r of ringkas) {
    if (!r.layak) continue;
    ring.nLayak++;
    if (ring.nAntreBaru >= cfg.alpha.maksAntreBaruPerPutaran) continue;
    if (aman(() => baruSaja.get(chain, r.caKunci, now - cfg.dedupJam * 3600e3), undefined)) continue;
    const tok = cariToken(db, chain, r.ca);
    const ca = tok?.address ?? r.ca;
    const kunci = `${chain}|${r.caKunci}|${emberPipa(now, cfg.dedupJam)}`;
    let h: Database.RunResult | null = null;
    try { h = sisip.run(kunci, chain, ca, r.caKunci, tok?.id ?? null, tok?.symbol ?? r.symbol, r.nSumber, r.nKeluarga, keCorong ? "T0_ANTRE" : STATUS_CHAIN_DITUNDA, now, now, VERSI_PIPA); } catch (err) { catat("antre pipa_token", err); }
    if (!h || h.changes !== 1) continue;            // proses lain sudah mengantrekan token ini
    if (!keCorong) { aman(() => db.prepare("UPDATE pipa_token SET alasan = ? WHERE id = ?").run(`chain ${chain} ditunda pemilik (corong: ${cfg.chains.join(", ")}) — dicatat, tidak diproses, tanpa kartu`, Number(h!.lastInsertRowid)), undefined); continue; }
    ring.nAntreBaru++;
    aman(() => nilai.run(Number(h.lastInsertRowid), now, now, r.alasanLayak, JSON.stringify({ sumber: r.sumber, keluarga: r.keluarga, kuat: r.kuat, pertama: r.pertama, terakhir: r.terakhir }), VERSI_PIPA), undefined);
    if (kirim(db, "alpha", chain, ca, kartuAlpha({ ...r, ca, symbol: tok?.symbol ?? r.symbol, chain }), now)) ring.nKartu++;
  }
  return ring;
}

const KV_ALPHA_TERAKHIR = { pada: 0 };

/** Dipanggil job `pipa` tiap tick; putaran alpha sendiri hanya jalan tiap `pipa.alpha.intervalDetik`. */
export async function alphaMasukTick(now = Date.now(), signal?: AbortSignal, db: Database.Database = getDb()): Promise<RingkasPutaranAlpha[] | null> {
  const cfg = getConfig().pipa;
  if (now - KV_ALPHA_TERAKHIR.pada < cfg.alpha.intervalDetik * 1000) return null;
  if (!adaTabel(db, "pipa_alpha")) return null;
  KV_ALPHA_TERAKHIR.pada = now;
  const out: RingkasPutaranAlpha[] = [];
  for (const chain of [...new Set([...cfg.chains, ...cfg.chainsCatat])]) {
    if (signal?.aborted) break;
    try { out.push(await alphaMasukChain(db, chain, now, { corong: cfg.chains.includes(chain) })); }
    catch (err) { logger.debug(`pipa alpha ${chain} gagal — ${String(err)}`); }
    await yieldLoop();
  }
  logger.debug(`PIPA alpha: ${out.map((r) => `${r.chain} ${r.nToken} tok/${r.nLayak} layak/${r.nAntreBaru} antre/${r.nKartu} kartu${r.galat.length ? `/${r.galat.length} GALAT` : ""}`).join(" · ")}`);
  return out;
}
