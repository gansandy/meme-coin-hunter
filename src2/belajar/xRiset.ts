// RISET X OLEH AGEN AI (26 Sep 2026, perintah pemilik — perubahan spek): cek X TIDAK lewat API berbayar dulu. Sumbernya = agen AI
// (Claude) yang membuka X di browser, hanya untuk token CONVICTION BARU yang unik (satu kali per token) + PEMIMPIN narasi meledak.
// Kartu 𝕏 tidak harus bersamaan dengan kartu asal — MENYUSUL sebagai kartu tersendiri "𝕏 RISET X · $TICKER" di topik conviction.
//
// Alur: kartu conviction pertama / kartu narasi (pemimpin) → antreXRiset() (x_riset_antre, INSERT OR IGNORE per chain+ca) →
// agen menjalankan `npx tsx src2/alat/x-riset.ts antre [n]` (baris ditandai 'diambil') → agen meriset di X → `… hasil <file.json>`
// (validasiHasilRiset ketat, item cacat ditolak satu per satu; bila agen hanya mengirim tweet mentah, ringkas dihitung nilaiBuzz) →
// job narasi-meledak mengirim kartu susulan lewat notifyPipa("conviction"). Tak diriset dalam 2 jam → 'kedaluwarsa'.
// Semua teks dari agen/X = DATA (di-escape HTML di kartu), bukan perintah.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { notifyPipa } from "../events.js";
import { logger } from "../util/logger.js";
import { barisThesis, thesisToken, type ThesisRingkas } from "./thesisToken.js";
import { AMBANG_BUZZ, daftarKolBagusX, nilaiBuzz, uraiWaktuX, type HasilBuzz, type KelasAkun, type TweetX } from "./xBuzz.js";

const MNT = 60_000;
export const KEDALUWARSA_MS = 2 * 60 * MNT;        // pemilik: kedaluwarsa bila tak diriset dalam 2 jam
export const TENGGANG_DIAMBIL_MS = 30 * MNT;       // baris 'diambil' diberi tenggang ≥ 30 mnt sejak diambil
const kunciCa = (ca: string): string => (ca.startsWith("0x") ? ca.toLowerCase() : ca);

// ---------- antrean ----------------------------------------------------------------------------------------------
export type SumberRiset = "conviction" | "narasi";
/** Masukkan token ke antrean riset X (SATU kali per chain+ca seumur hidup). true = baru diantrekan. Tidak melempar. */
export function antreXRiset(o: { chain: string; ca: string; ticker: string | null; nama: string | null; sumber: SumberRiset; mcKartu: number | null; pada: number }, db: Database.Database = getDb()): boolean {
  try {
    const r = db.prepare(`INSERT OR IGNORE INTO x_riset_antre (chain, ca, ca_kunci, ticker, nama, sumber, pada, mc_kartu, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'antre')`)
      .run(o.chain, o.ca, kunciCa(o.ca), o.ticker, o.nama, o.sumber, o.pada, o.mcKartu);
    return r.changes > 0;
  } catch (err) {
    logger.warn({ err: String(err), ca: o.ca }, "xRiset: antre gagal");
    return false;
  }
}

/** 'antre' lebih tua dari 2 jam, atau 'diambil' yang asalnya > 2 jam DAN diambil > 30 mnt lalu → 'kedaluwarsa'. */
export function kedaluwarsakanXRiset(nowMs: number, db: Database.Database = getDb()): number {
  return db.prepare(`UPDATE x_riset_antre SET status = 'kedaluwarsa' WHERE (status = 'antre' AND pada < ?) OR (status = 'diambil' AND pada < ? AND diambil_pada < ?)`)
    .run(nowMs - KEDALUWARSA_MS, nowMs - KEDALUWARSA_MS, nowMs - TENGGANG_DIAMBIL_MS).changes;
}

export interface BarisAntre { id: number; chain: string; ca: string; ticker: string | null; nama: string | null; sumber: string; pada: number; mc_kartu: number | null; status: string; diambil_pada: number | null; hasil_json: string | null; hasil_pada: number | null; kartu_terkirim_pada: number | null }

/** CLI `antre [n]`: n token antre TERBARU (yang masih hangat dulu), ditandai 'diambil'. */
export function ambilAntreanXRiset(n: number, nowMs: number, db: Database.Database = getDb()): Array<Record<string, unknown>> {
  kedaluwarsakanXRiset(nowMs, db);
  const rows = db.prepare("SELECT * FROM x_riset_antre WHERE status = 'antre' ORDER BY pada DESC LIMIT ?").all(Math.max(1, Math.min(50, n))) as BarisAntre[];
  const tandai = db.prepare("UPDATE x_riset_antre SET status = 'diambil', diambil_pada = ? WHERE id = ? AND status = 'antre'");
  return rows.map((r) => {
    tandai.run(nowMs, r.id);
    const ticker = r.ticker ? r.ticker.replace(/^\$/, "") : null;
    return {
      ca: r.ca, chain: r.chain, ticker, nama: r.nama, sumber: r.sumber, umurAntreMenit: Math.round((nowMs - r.pada) / MNT), mcKartu: r.mc_kartu,
      kartuPada: new Date(r.pada).toISOString(), batasRiset: new Date(r.pada + KEDALUWARSA_MS).toISOString(),
      dicariSaran: [r.ca, ...(ticker ? [`$${ticker}`] : [])],
      // pemilik 26 Sep: "data thesis kalo ada wajib dimasukkan" — thesis KOL yang sudah kita rekam (maks 3 terbaru), bahan agen riset X
      thesis: thesisToken(r.chain, r.ca, nowMs, 3, db).map((t) => ({ handle: t.handle, label: t.label || null, pada: new Date(t.pada).toISOString(), sumber: t.sumber, teks: t.teks.slice(0, 500) })),
    };
  });
}

// ---------- hasil riset: validasi ketat -------------------------------------------------------------------------
export type KelasRiset = "bagus" | "promo" | "bot" | "biasa";
export type Vonis = "KUAT" | "SEDANG" | "LEMAH" | "SEPI";
export interface AkunRiset { username: string; followers: number | null; umurHari: number | null; kelas: KelasRiset; tweet10m: number; tweet60m: number; catatan: string }
export interface RingkasRiset { nAkun: number; tweet10m: number; tweet60m: number; nBagus: number; nPromo: number; nBot: number; hangat: boolean; vonis: Vonis; alasan: string }
export interface HasilRiset { ca: string; dicari: string[]; akun: AkunRiset[]; ringkas: RingkasRiset; sumber: string[]; dihitung: boolean }

const KELAS: KelasRiset[] = ["bagus", "promo", "bot", "biasa"];
const VONIS: Vonis[] = ["KUAT", "SEDANG", "LEMAH", "SEPI"];
const bulat = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 10_000_000;
const teksPendek = (v: unknown, maks: number): v is string => typeof v === "string" && v.length <= maks;
const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** FUNGSI MURNI (pilihan awal, dikalibrasi): vonis dari hasil nilaiBuzz bila agen hanya mengirim tweet mentah. */
export function vonisDariBuzz(h: HasilBuzz): { vonis: Vonis; alasan: string } {
  const promoBot = h.kelas.PROMO + h.kelas.BOT;
  if (h.nTweet === 0) return { vonis: "SEPI", alasan: `0 tweet menyebut CA/ticker dalam ${AMBANG_BUZZ.jendelaMenit} mnt` };
  if ((h.kelas.BAGUS >= 2 && h.hangat) || h.kelas.BAGUS >= 3) return { vonis: "KUAT", alasan: `${h.kelas.BAGUS} akun bagus${h.hangat ? ", hangat 10 mnt" : ""}` };
  if (h.kelas.BAGUS >= 1 || (h.hangat && promoBot < h.nAkun / 2)) return { vonis: "SEDANG", alasan: `${h.kelas.BAGUS} akun bagus, ${promoBot}/${h.nAkun} promo/bot${h.hangat ? ", hangat" : ""}` };
  return { vonis: "LEMAH", alasan: `tanpa akun bagus, ${promoBot}/${h.nAkun} promo/bot` };
}

const petaKelas = (k: KelasAkun): KelasRiset => (k === "BAGUS" ? "bagus" : k === "PROMO" ? "promo" : k === "BOT" ? "bot" : "biasa");

/** Tweet mentah dari agen → TweetX (null bila cacat). waktu & penulis.dibuat: ISO / format klasik X / ms; penulis.umurHari boleh
 *  menggantikan dibuat. */
function tweetMentah(t: unknown, i: number, nowMs: number): TweetX | null {
  if (!obj(t) || !obj(t.penulis)) return null;
  const p = t.penulis;
  const waktu = uraiWaktuX(t.waktu);
  if (typeof t.teks !== "string" || t.teks.length > 2000 || waktu === null || typeof p.username !== "string" || !/^@?[A-Za-z0-9_]{1,15}$/.test(p.username)) return null;
  const n = (v: unknown): number | null => (bulat(v) ? v : null);
  const dibuat = uraiWaktuX(p.dibuat) ?? (typeof p.umurHari === "number" && p.umurHari >= 0 ? nowMs - p.umurHari * 86_400_000 : null);
  return { id: typeof t.id === "string" && t.id ? t.id : `agen-${i}`, teks: t.teks, waktu, penulis: {
    username: p.username.replace(/^@/, ""), id: null, followers: n(p.followers), following: n(p.following), tweets: n(p.tweets), dibuat,
  } };
}

/** FUNGSI MURNI: validasi ketat satu item hasil agen. Item dengan `ringkas` dipakai apa adanya (setelah konsisten); item tanpa
 *  `ringkas` tetapi dengan `tweets` mentah → ringkas & akun dihitung nilaiBuzz (dihitung = true). `nowMs` = waktu riset. */
export function validasiHasilRiset(item: unknown, nowMs: number, kolBagus: Set<string> = new Set(), ticker: string | null = null):
  { ok: true; hasil: HasilRiset } | { ok: false; alasan: string } {
  const tolak = (alasan: string) => ({ ok: false as const, alasan });
  if (!obj(item)) return tolak("item bukan objek");
  const ca = item.ca;
  if (typeof ca !== "string" || !/^(0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(ca)) return tolak("ca tidak sah");
  if (!Array.isArray(item.dicari) || !item.dicari.length || item.dicari.length > 10 || !item.dicari.every((d) => typeof d === "string" && d.trim() && d.length <= 100)) return tolak("dicari harus 1–10 teks");
  if (!Array.isArray(item.sumber) || !item.sumber.length || item.sumber.length > 20 || !item.sumber.every((u) => typeof u === "string" && /^https:\/\/\S+$/.test(u) && u.length <= 300)) return tolak("sumber harus 1–20 URL https");
  const dicari = (item.dicari as string[]).map((d) => d.trim());
  const sumber = item.sumber as string[];

  if (item.ringkas === undefined) {
    if (!Array.isArray(item.tweets) || item.tweets.length > 500) return tolak("tanpa ringkas wajib ada tweets mentah (≤ 500)");
    const tw: TweetX[] = [];
    for (let i = 0; i < item.tweets.length; i++) { const t = tweetMentah(item.tweets[i], i, nowMs); if (!t) return tolak(`tweets[${i}] cacat`); tw.push(t); }
    const h = nilaiBuzz(tw, ca, ticker, nowMs, kolBagus);
    const v = vonisDariBuzz(h);
    const n10 = new Map<string, number>();
    for (const t of tw) if (t.waktu >= nowMs - AMBANG_BUZZ.hangatMenit * MNT) n10.set(t.penulis.username.toLowerCase(), (n10.get(t.penulis.username.toLowerCase()) ?? 0) + 1);
    const akun: AkunRiset[] = h.akun.map((a) => {
      const p = tw.find((t) => t.penulis.username === a.username)?.penulis;
      return { username: a.username, followers: a.followers, umurHari: p?.dibuat ? Math.floor((nowMs - p.dibuat) / 86_400_000) : null, kelas: petaKelas(a.kelas),
        tweet10m: Math.min(n10.get(a.username.toLowerCase()) ?? 0, a.nTweet), tweet60m: a.nTweet, catatan: "" };
    });
    return { ok: true, hasil: { ca, dicari, sumber, akun, dihitung: true, ringkas: {
      nAkun: h.nAkun, tweet10m: h.n10, tweet60m: h.nTweet, nBagus: h.kelas.BAGUS, nPromo: h.kelas.PROMO, nBot: h.kelas.BOT, hangat: h.hangat, vonis: v.vonis, alasan: `dihitung nilaiBuzz: ${v.alasan}`,
    } } };
  }

  const r = item.ringkas;
  if (!obj(r)) return tolak("ringkas bukan objek");
  for (const k of ["nAkun", "tweet10m", "tweet60m", "nBagus", "nPromo", "nBot"]) if (!bulat(r[k])) return tolak(`ringkas.${k} harus bilangan bulat ≥ 0`);
  const R = r as unknown as RingkasRiset;
  if (R.tweet10m > R.tweet60m) return tolak("ringkas.tweet10m > tweet60m");
  if (R.nBagus + R.nPromo + R.nBot > R.nAkun) return tolak("ringkas: bagus+promo+bot > nAkun");
  if (typeof r.hangat !== "boolean") return tolak("ringkas.hangat harus boolean");
  if (!VONIS.includes(r.vonis as Vonis)) return tolak("ringkas.vonis harus KUAT|SEDANG|LEMAH|SEPI");
  if (typeof r.alasan !== "string" || !r.alasan.trim() || r.alasan.length > 500) return tolak("ringkas.alasan wajib (≤ 500)");
  if (R.vonis === "SEPI" && R.tweet60m > 0 && R.nAkun > 0) return tolak("vonis SEPI padahal ada tweet 60 mnt");
  if (!Array.isArray(item.akun) || item.akun.length > 50) return tolak("akun harus array ≤ 50");
  const akun: AkunRiset[] = [];
  for (let i = 0; i < item.akun.length; i++) {
    const a = item.akun[i];
    if (!obj(a)) return tolak(`akun[${i}] bukan objek`);
    if (typeof a.username !== "string" || !/^@?[A-Za-z0-9_]{1,15}$/.test(a.username)) return tolak(`akun[${i}].username tidak sah`);
    if (a.followers !== null && a.followers !== undefined && !bulat(a.followers)) return tolak(`akun[${i}].followers`);
    if (a.umurHari !== null && a.umurHari !== undefined && !(typeof a.umurHari === "number" && a.umurHari >= 0 && a.umurHari <= 8000)) return tolak(`akun[${i}].umurHari`);
    if (!KELAS.includes(a.kelas as KelasRiset)) return tolak(`akun[${i}].kelas harus bagus|promo|bot|biasa`);
    if (!bulat(a.tweet10m) || !bulat(a.tweet60m) || a.tweet10m > a.tweet60m) return tolak(`akun[${i}].tweet10m/tweet60m`);
    if (a.catatan !== undefined && !teksPendek(a.catatan, 300)) return tolak(`akun[${i}].catatan ≤ 300`);
    akun.push({ username: a.username.replace(/^@/, ""), followers: (a.followers as number | null | undefined) ?? null, umurHari: (a.umurHari as number | null | undefined) ?? null,
      kelas: a.kelas as KelasRiset, tweet10m: a.tweet10m, tweet60m: a.tweet60m, catatan: (a.catatan as string | undefined) ?? "" });
  }
  if (new Set(akun.map((a) => a.username.toLowerCase())).size !== akun.length) return tolak("akun ganda");
  if (akun.length > R.nAkun) return tolak("akun lebih banyak dari ringkas.nAkun");
  const nK = (k: KelasRiset) => akun.filter((a) => a.kelas === k).length;
  if (nK("bagus") > R.nBagus || nK("promo") > R.nPromo || nK("bot") > R.nBot) return tolak("jumlah kelas di akun melebihi ringkas");
  return { ok: true, hasil: { ca, dicari, sumber, akun, dihitung: false, ringkas: {
    nAkun: R.nAkun, tweet10m: R.tweet10m, tweet60m: R.tweet60m, nBagus: R.nBagus, nPromo: R.nPromo, nBot: R.nBot, hangat: R.hangat, vonis: R.vonis, alasan: R.alasan.trim(),
  } } };
}

/** CLI `hasil`: validasi & simpan semua item. Item cacat / tidak di antrean aktif ditolak satu per satu (yang lain tetap disimpan). */
export function terimaHasilXRiset(data: unknown, nowMs: number, db: Database.Database = getDb()): { diterima: string[]; ditolak: Array<{ indeks: number; ca: string | null; alasan: string }> } {
  const out = { diterima: [] as string[], ditolak: [] as Array<{ indeks: number; ca: string | null; alasan: string }> };
  kedaluwarsakanXRiset(nowMs, db);
  const items = Array.isArray(data) ? data : [data];
  const kolBagus = daftarKolBagusX();
  const cari = db.prepare("SELECT * FROM x_riset_antre WHERE ca_kunci = ? ORDER BY id DESC LIMIT 1");
  const simpan = db.prepare("UPDATE x_riset_antre SET status = 'selesai', hasil_json = ?, hasil_pada = ? WHERE id = ? AND status IN ('antre','diambil')");
  items.forEach((it, i) => {
    const caMentah = obj(it) && typeof it.ca === "string" ? it.ca : null;
    const baris = caMentah ? (cari.get(kunciCa(caMentah)) as BarisAntre | undefined) : undefined;
    if (!baris) { out.ditolak.push({ indeks: i, ca: caMentah, alasan: "CA tidak ada di antrean riset" }); return; }
    if (baris.status !== "antre" && baris.status !== "diambil") { out.ditolak.push({ indeks: i, ca: caMentah, alasan: `status ${baris.status} (bukan antre/diambil)` }); return; }
    const v = validasiHasilRiset(it, nowMs, kolBagus, baris.ticker);
    if (!v.ok) { out.ditolak.push({ indeks: i, ca: caMentah, alasan: v.alasan }); return; }
    if (simpan.run(JSON.stringify(v.hasil), nowMs, baris.id).changes > 0) out.diterima.push(v.hasil.ca);
    else out.ditolak.push({ indeks: i, ca: caMentah, alasan: "gagal simpan (status berubah)" });
  });
  return out;
}

// ---------- kartu susulan ---------------------------------------------------------------------------------------
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmtUsd = (v: number | null): string => (v === null ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}K`);
const fmtF = (v: number | null): string => (v === null ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(v));
const IKON: Record<Vonis, string> = { KUAT: "🟢", SEDANG: "🟡", LEMAH: "🟠", SEPI: "⚪" };

/** FUNGSI MURNI: kartu "𝕏 RISET X · $TICKER" (HTML). Semua teks dari agen di-escape. `thesis` = thesis KOL terekam (tanpa → tanpa baris). */
export function susunKartuXRiset(r: Pick<BarisAntre, "chain" | "ca" | "ticker" | "sumber" | "pada" | "mc_kartu">, h: HasilRiset, hasilPada: number, thesis: ThesisRingkas[] = [], nowMs = hasilPada): string {
  const s = h.ringkas;
  const selisih = Math.max(0, Math.round((hasilPada - r.pada) / MNT));
  const bagus = h.akun.filter((a) => a.kelas === "bagus").sort((a, b) => (b.followers ?? 0) - (a.followers ?? 0)).slice(0, 3);
  const baris = [
    `𝕏 <b>RISET X · $${esc((r.ticker ?? "?").replace(/^\$/, ""))}</b> · ${r.chain.toUpperCase()} · susulan kartu ${r.sumber === "narasi" ? "🌋 narasi" : "💎 conviction"} (+${selisih} mnt, MC kartu ${fmtUsd(r.mc_kartu)})`,
    `${IKON[s.vonis]} vonis <b>${s.vonis}</b>${s.hangat ? " · 🔥 hangat" : s.tweet60m === 0 ? " · sepi" : ""} — ${esc(s.alasan.slice(0, 300))}`,
    `${s.nAkun} akun · 10 mnt ${s.tweet10m} tweet · 60 mnt ${s.tweet60m} tweet · ${s.nBagus} bagus · ${s.nPromo} promo · ${s.nBot} bot`,
    bagus.length
      ? `⭐ akun bagus: ${bagus.map((a) => `@${esc(a.username)} (${fmtF(a.followers)} follower${a.umurHari !== null ? `, ${a.umurHari >= 365 ? `${(a.umurHari / 365).toFixed(1)} th` : `${a.umurHari} hr`}` : ""}, ${a.tweet60m} tweet)${a.catatan ? ` — ${esc(a.catatan.slice(0, 80))}` : ""}`).join("; ")}`
      : "⭐ akun bagus: tidak ada",
    ...barisThesis(thesis, nowMs),
    `🔎 dicari: ${h.dicari.slice(0, 4).map(esc).join(", ")} · sumber: ${h.sumber.slice(0, 2).map(esc).join(" ")}${h.sumber.length > 2 ? ` (+${h.sumber.length - 2})` : ""}`,
    `<code>${r.ca}</code>`,
    `<i>Riset agen AI di X (browser)${h.dihitung ? ", ringkas dihitung dari tweet mentah" : ""} — DATA, bukan saran beli.</i>`,
  ];
  return baris.join("\n");
}

/** Job (dipanggil tiap tick narasi-meledak): kirim kartu susulan untuk hasil yang sudah masuk. `kirim` bawaan = topik conviction. */
export function kirimKartuXRisetTertunda(nowMs: number, kirim: (teks: string) => void = (t) => notifyPipa("conviction", t), maks = 5, db: Database.Database = getDb()): number {
  kedaluwarsakanXRiset(nowMs, db);
  const rows = db.prepare("SELECT * FROM x_riset_antre WHERE status = 'selesai' AND kartu_terkirim_pada IS NULL AND hasil_json IS NOT NULL ORDER BY hasil_pada LIMIT ?").all(maks) as BarisAntre[];
  const tandai = db.prepare("UPDATE x_riset_antre SET kartu_terkirim_pada = ? WHERE id = ? AND kartu_terkirim_pada IS NULL");
  let n = 0;
  for (const r of rows) {
    if (tandai.run(nowMs, r.id).changes === 0) continue; // klaim dulu: tidak pernah terkirim dua kali
    try { kirim(susunKartuXRiset(r, JSON.parse(r.hasil_json!) as HasilRiset, r.hasil_pada ?? nowMs, thesisToken(r.chain, r.ca, nowMs, 3, db), nowMs)); n++; }
    catch (err) { logger.warn({ err: String(err), ca: r.ca }, "xRiset: kartu susulan gagal disusun"); }
  }
  return n;
}
