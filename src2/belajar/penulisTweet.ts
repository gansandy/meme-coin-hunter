// PENULIS TWEET KATALIS (29 Sep 2026, boss: "kejar cara fundamental dulu").
// Pertanyaan fundamental untuk token katalis: SIAPA yang menulis tweet sumbernya, apakah dia persona atau media/organisasi,
// dan apakah tweet itu segar. Studi 261 posisi np_katalis tutup 24–29 Sep (docs/riset/katalis-fundamental-29sep.md):
//   tweet segar (<6 j) · penulis <1K follower  n 71 → ≥2× 4 %,  −62 %/posisi tanpa pemenang terbesar
//                       · penulis 100K–1 jt    n 23 → ≥2× 30 %, ±0 %/posisi tanpa pemenang terbesar (KARDASHEV @beffjezos 396×)
//                       · penulis ≥1 jt        n 34 → ≥2× 12 %, −51 % (Elon/media raksasa: terlalu banyak tiruan, berita tanpa meme)
// Pemenang: persona menengah yang MENAMAI sesuatu ("It's going to be called Kardashev Research", "p(doom)", "Cream").
// Aturan F1 di bawah DIPRAREGISTRASI dari data itu (in-sample, n kecil) dan diuji MAJU sebagai arm paper np_katalis_f1 —
// bukan bukti. Data penulis diambil dari api.fxtwitter.com (publik, tanpa login X, tanpa kuota) dan di-cache per tweet.
import { getDb } from "../db/database.js";
import { getJson } from "../util/http.js";
import { logger } from "../util/logger.js";

export interface PenulisTweet {
  tweetId: string; handle: string | null; follower: number | null; verifikasi: string | null;
  tweetPada: number | null; view: number | null; suka: number | null; teks: string | null; gagal: string | null;
}

const RE_STATUS = /(?:x\.com|twitter\.com)\/([A-Za-z0-9_]+)\/status(?:es)?\/(\d+)/i;
export function idTweet(url: string | null | undefined): { handle: string; id: string } | null {
  const m = (url ?? "").match(RE_STATUS);
  return m ? { handle: m[1]!, id: m[2]! } : null;
}

interface JawabFx { code?: number; tweet?: { text?: string; created_timestamp?: number; views?: number | null; likes?: number;
  author?: { screen_name?: string; followers?: number; verification?: { type?: string | null } | null } } }

/** FUNGSI MURNI: jawaban api.fxtwitter.com/<h>/status/<id> → PenulisTweet. */
export function petakanFx(tweetId: string, j: JawabFx | null): PenulisTweet {
  const t = j?.tweet;
  if (!t) return { tweetId, handle: null, follower: null, verifikasi: null, tweetPada: null, view: null, suka: null, teks: null, gagal: `fx code ${j?.code ?? "?"}` };
  return {
    tweetId, handle: t.author?.screen_name ?? null, follower: t.author?.followers ?? null, verifikasi: t.author?.verification?.type ?? null,
    tweetPada: t.created_timestamp ? t.created_timestamp * 1000 : null, view: t.views ?? null, suka: t.likes ?? null,
    teks: (t.text ?? "").slice(0, 280) || null, gagal: null,
  };
}

/** Penulis tweet dari cache tweet_penulis, atau ambil sekali dari fxtwitter (galat dicatat, tidak diulang < 1 jam). */
export async function ambilPenulisTweet(url: string | null | undefined, nowMs = Date.now()): Promise<PenulisTweet | null> {
  const t = idTweet(url);
  if (!t) return null;
  const db = getDb();
  const ada = db.prepare("SELECT * FROM tweet_penulis WHERE tweet_id = ?").get(t.id) as
    { handle: string | null; follower: number | null; verifikasi: string | null; tweet_pada: number | null; view: number | null; suka: number | null; teks: string | null; gagal: string | null; diambil_pada: number } | undefined;
  if (ada && (!ada.gagal || nowMs - ada.diambil_pada < 3_600_000)) {
    return { tweetId: t.id, handle: ada.handle, follower: ada.follower, verifikasi: ada.verifikasi, tweetPada: ada.tweet_pada, view: ada.view, suka: ada.suka, teks: ada.teks, gagal: ada.gagal };
  }
  let p: PenulisTweet;
  try {
    const j = await getJson<JawabFx>(`https://api.fxtwitter.com/${t.handle}/status/${t.id}`, { retries: 0, timeoutMs: 10_000 });
    p = petakanFx(t.id, j);
  } catch (err) {
    p = petakanFx(t.id, null);
    p.gagal = String(err).slice(0, 120);
    logger.debug(`penulis tweet ${t.id}: ${p.gagal}`);
  }
  db.prepare(`INSERT OR REPLACE INTO tweet_penulis (tweet_id, handle, follower, verifikasi, tweet_pada, view, suka, teks, gagal, diambil_pada)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(t.id, p.handle, p.follower, p.verifikasi, p.tweetPada, p.view, p.suka, p.teks, p.gagal, nowMs);
  return p;
}

// ---------- aturan F1 (praregistrasi 29 Sep 2026) ---------------------------------------------------------------
export const F1 = { followerMin: 100_000, followerMaks: 1_000_000, umurTweetMaksJam: 1, mcMaks: 30_000, verifikasiDitolak: ["organization", "business", "government"] };

export interface NilaiF1 { lolos: boolean; alasan: string }
/** FUNGSI MURNI: F1 = penulis persona (bukan organisasi/media) 100K–1 jt follower, tweet < 1 jam saat klaster terlihat, MC pemimpin < $30K. */
export function nilaiF1(p: PenulisTweet | null, mcPemimpin: number | null, pertamaMs: number): NilaiF1 {
  if (!p) return { lolos: false, alasan: "tanpa tweet sumber" };
  if (p.gagal || p.follower === null) return { lolos: false, alasan: `data penulis tak ada (${p.gagal ?? "follower null"})` };
  const tag = `@${p.handle} ${fmtFollower(p.follower)}`;
  if (p.follower < F1.followerMin || p.follower >= F1.followerMaks) return { lolos: false, alasan: `${tag} di luar 100K–1 jt` };
  if (p.verifikasi && F1.verifikasiDitolak.includes(p.verifikasi)) return { lolos: false, alasan: `${tag} akun ${p.verifikasi}` };
  if (p.tweetPada === null) return { lolos: false, alasan: `${tag} waktu tweet tak diketahui` };
  const umurJam = (pertamaMs - p.tweetPada) / 3_600_000;
  if (umurJam > F1.umurTweetMaksJam) return { lolos: false, alasan: `${tag} tweet ${umurJam.toFixed(1)} j sebelum klaster` };
  if (mcPemimpin !== null && mcPemimpin >= F1.mcMaks) return { lolos: false, alasan: `${tag} MC pemimpin $${Math.round(mcPemimpin / 1000)}K ≥ $30K` };
  return { lolos: true, alasan: `${tag}, tweet ${Math.max(0, Math.round(umurJam * 60))} mnt sebelum klaster` };
}

export const fmtFollower = (n: number | null): string => n === null ? "?" : n >= 1e6 ? `${(n / 1e6).toFixed(1)} jt` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n);

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Baris kartu: siapa penulis tweet katalis + penilaian F1. */
export function barisPenulis(p: PenulisTweet | null, f1: NilaiF1 | null, nowMs: number): string | null {
  if (!p || p.gagal) return null;
  const umur = p.tweetPada ? Math.max(0, Math.round((nowMs - p.tweetPada) / 60_000)) : null;
  const teks = p.teks ? ` — “${esc(p.teks.replace(/\s+/g, " ").slice(0, 90))}”` : "";
  return `✍️ penulis tweet: @${esc(p.handle ?? "?")} · ${fmtFollower(p.follower)} follower${p.verifikasi ? ` · ${p.verifikasi}` : ""}${umur !== null ? ` · ${umur} mnt lalu` : ""}${teks}` +
    (f1 ? `\n${f1.lolos ? "🟢 F1 (persona 100K–1 jt, segar, MC < $30K)" : `⚪ F1 tidak: ${esc(f1.alasan)}`}` : "");
}
