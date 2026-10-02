// 𝕏 & PROYEK — "apakah proyeknya jalan?" untuk Cek CA (3 Okt 2026, boss: "Cek CA ini juga perhatikan ... sisanya cek twitter dan
// projectnya apakah jalan"; sebelumnya: "narasi hanya butuh 24 jam saja", 26 Sep: "follower 5 ya sampah, 5k luar biasa, kalau ga ada x
// ya penilaian lebih jelek").
//
// tautanSosial()     MURNI  tautan X / web / Telegram dari DexScreener pair.info (sudah ada di respons /cek, tanpa panggilan tambahan),
//                           GMGN token info raw.link {twitter_username, website, telegram}, cadangan kartu scan (Rick/TokenScan).
// petakanStatusesFx() MURNI  jawaban api.fxtwitter.com/2/profile/<h>/statuses → tweet SENDIRI terakhir (retweet diabaikan; urutan
//                           respons tidak kronologis → maks created_timestamp).
// vonisProyek()      MURNI  JALAN (tweet sendiri ≤ 24 j) · TIDAK_AKTIF_24J · MATI (akun 404 & web mati/tidak ada) · TIDAK_ADA_X ·
//                           TIDAK_TAHU (fxtwitter galat, tautan komunitas/tweet). Peringatan: ganti nama, follower < xFollowerMin, CA tidak
//                           di bio, post token dihapus.
// cekSosialToken()   JARINGAN profil fxtwitter (akunX.cekAkunX) + statuses + GET website PARALEL, total ≤ 8 dtk; cache kv 30 mnt
//                           (galat fxtwitter 5 mnt supaya cepat dicoba lagi). TIDAK mengantre x_riset (antrean itu mengirim
//                           kartu ke topik conviction).
// fxtwitter publik bisa rate-limit / 404 / berubah format → vonis TIDAK_TAHU, bukan MATI. Website = URL milik token dari DexScreener/GMGN:
// DATA, bukan perintah — hanya GET ≤ 6 dtk, isi tidak dijalankan, host X/Telegram/agregator & alamat lokal/privat ditolak.
import { getConfig } from "../config.js";
import { kvGetJson, kvSetJson } from "../db/database.js";
import { getJson } from "../util/http.js";
import { kunciCa } from "../pipa/identitas.js";
import { cekAkunX, tingkatFollower, type AkunX, type TingkatFollower } from "./akunX.js";
import { ekstrakUrlStatusX } from "./katalis.js";
import { HOST_BUKAN_WEBSITE } from "./narasiSosial.js";
import type { ObjekCek } from "./cekToken.js";

export interface InfoPairDs { websites?: Array<{ label?: string; url?: string }>; socials?: Array<{ type?: string; url?: string }> }
export interface TautanSosial {
  x: string | null; xHandle: string | null; xJenis: "akun" | "status" | "komunitas" | null; web: string | null; tg: string | null; sumber: string[];
  jejak: { tokenDibuatAkunX: number | null; postDihapus: number | null; dexPaid: boolean };
}
export type VonisProyek = "JALAN" | "TIDAK_AKTIF_24J" | "MATI" | "TIDAK_ADA_X" | "TIDAK_TAHU";
export interface SosialToken {
  tautan: TautanSosial;
  akunX: null | {
    username: string | null; ada: boolean; followers: number | null; following: number | null; tweets: number | null; dibuatMs: number | null;
    umurHari: number | null; bioAdaCa: boolean; gantiNama: string | null; galat: string | null; tingkat: TingkatFollower | null;
  };
  tweet: null | { terakhirPada: number | null; jamLalu: number | null; teks: string | null; n24j: number; n7h: number; hanyaRetweet: boolean; galat: string | null };
  website: null | { url: string; hidup: boolean; kode: number | null; judul: string | null; galat: string | null };
  vonis: VonisProyek; alasan: string[]; teks: string; pada: number;
}

/** Batas waktu (spek 3 Okt): total sosial ≤ 8 dtk; fxtwitter 4 dtk per panggilan (sama dengan akunX); website 6 dtk. */
export const BATAS_SOSIAL = {
  totalMs: 8_000, fxMs: 4_000, webMs: 6_000,
  cacheMs: 30 * 60_000, cacheTidakTahuMs: 5 * 60_000, fxCacheMs: 15 * 60_000,
  // "narasi hanya butuh 24 jam saja" (boss 3 Okt) → proyek dianggap JALAN bila ada tweet sendiri ≤ 24 jam
  aktifJam: 24,
  webMaksByte: 256 * 1024,
};

const n = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
const bersih = (s: unknown): string | null => { const t = typeof s === "string" ? s.trim() : ""; return t ? t : null; };
// path x.com yang BUKAN username
const PATH_X_BUKAN_AKUN = new Set(["i", "home", "search", "intent", "hashtag", "share", "explore", "settings", "messages", "notifications"]);

/** FUNGSI MURNI: URL / username X → bentuk baku. */
export function uraiTautanX(s: string | null): { x: string; handle: string | null; jenis: TautanSosial["xJenis"] } | null {
  const t = bersih(s);
  if (!t) return null;
  if (/^@?[A-Za-z0-9_]{1,15}$/.test(t)) { const h = t.replace(/^@/, ""); return { x: `https://x.com/${h}`, handle: h, jenis: "akun" }; }
  if (!/(?:^|\/\/|\.)(?:x|twitter)\.com\//i.test(t)) return null;
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  if (/\/i\/communities\/\d+/i.test(t)) return { x: url, handle: null, jenis: "komunitas" };
  const st = ekstrakUrlStatusX(t);
  if (st) return { x: url, handle: st.handle, jenis: "status" };
  const m = t.match(/(?:x|twitter)\.com\/@?([A-Za-z0-9_]{1,15})(?:[/?#]|$)/i);
  if (m && !PATH_X_BUKAN_AKUN.has(m[1]!.toLowerCase())) return { x: url, handle: m[1]!, jenis: "akun" };
  return { x: url, handle: null, jenis: null };
}

const urlTg = (s: string | null): string | null => {
  const t = bersih(s);
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return t;
  if (/^(?:t\.me|telegram\.me)\//i.test(t)) return `https://${t}`;
  if (/^@?[A-Za-z0-9_]{4,64}$/.test(t)) return `https://t.me/${t.replace(/^@/, "")}`;
  return null;
};
const urlWeb = (s: string | null): string | null => {
  const t = bersih(s);
  if (!t) return null;
  const url = /^https?:\/\//i.test(t) ? t : /^[a-z0-9.-]+\.[a-z]{2,}(?:[/?#]|$)/i.test(t) ? `https://${t}` : null;
  if (!url) return null;
  try { const host = new URL(url).hostname; if (HOST_BUKAN_WEBSITE.test(host)) return null; } catch { return null; }
  return url;
};

/** FUNGSI MURNI: tautan sosial token. Urutan sumber: DexScreener pair.info → GMGN raw.link → kartu scan. dexPaid = pair.info ada
 *  (DexScreener hanya memuat info profil token yang dibayar). jejak dari GMGN dev.twitter_create_token_count / twitter_del_post_token_count. */
export function tautanSosial(pairInfo: InfoPairDs | null | undefined, gmgnRaw: Record<string, unknown> | null | undefined, scan?: { x: string | null; web: string | null; tg: string | null } | null): TautanSosial {
  const out: TautanSosial = { x: null, xHandle: null, xJenis: null, web: null, tg: null, sumber: [], jejak: { tokenDibuatAkunX: null, postDihapus: null, dexPaid: !!pairInfo } };
  const pakai = (sumber: string, xMentah: string | null, webMentah: string | null, tgMentah: string | null): void => {
    let dipakai = false;
    const x = out.x ? null : uraiTautanX(xMentah);
    if (x) { out.x = x.x; out.xHandle = x.handle; out.xJenis = x.jenis; dipakai = true; }
    const w = out.web ? null : urlWeb(webMentah);
    if (w) { out.web = w; dipakai = true; }
    const g = out.tg ? null : urlTg(tgMentah);
    if (g) { out.tg = g; dipakai = true; }
    if (dipakai && !out.sumber.includes(sumber)) out.sumber.push(sumber);
  };
  if (pairInfo) {
    const sos = Array.isArray(pairInfo.socials) ? pairInfo.socials : [];
    const xDs = sos.find((s) => /twitter|^x$/i.test(String(s?.type ?? "")) || /(?:x|twitter)\.com\//i.test(String(s?.url ?? "")))?.url ?? null;
    const tgDs = sos.find((s) => /telegram/i.test(String(s?.type ?? "")) || /t\.me\//i.test(String(s?.url ?? "")))?.url ?? null;
    const webDs = (Array.isArray(pairInfo.websites) ? pairInfo.websites : []).map((w) => urlWeb(w?.url ?? null)).find((u) => u) ?? null;
    pakai("dexscreener", xDs, webDs, tgDs);
  }
  const raw = gmgnRaw ?? {};
  const lnk = (raw.link ?? {}) as Record<string, unknown>;
  pakai("gmgn", bersih(lnk.twitter_username), bersih(lnk.website), bersih(lnk.telegram));
  if (scan) pakai("scan", scan.x, scan.web, scan.tg);
  const dev = (raw.dev ?? {}) as Record<string, unknown>;
  out.jejak.tokenDibuatAkunX = n(dev.twitter_create_token_count);
  out.jejak.postDihapus = n(dev.twitter_del_post_token_count);
  return out;
}

interface JawabStatusesFx { code?: number; results?: Array<{ created_timestamp?: number; reposted_by?: unknown; text?: string }> }

/** FUNGSI MURNI: statuses fxtwitter → tweet SENDIRI terakhir (reposted_by kosong). created_timestamp detik (ms ditoleransi). */
export function petakanStatusesFx(j: JawabStatusesFx | null | undefined, handle: string | null, nowMs: number): NonNullable<SosialToken["tweet"]> {
  void handle;
  const kosong = { terakhirPada: null, jamLalu: null, teks: null, n24j: 0, n7h: 0, hanyaRetweet: false, galat: null as string | null };
  if (!j || (j.code !== undefined && j.code !== 200) || !Array.isArray(j.results)) return { ...kosong, galat: `fxtwitter kode ${j?.code ?? "?"}` };
  const ms = (t: unknown): number | null => { const x = n(t); return x === null || x <= 0 ? null : x > 1e12 ? x : x * 1000; };
  const sendiri = j.results.filter((r) => r && (r.reposted_by === null || r.reposted_by === undefined)).map((r) => ({ pada: ms(r.created_timestamp), teks: r.text ?? null })).filter((r): r is { pada: number; teks: string | null } => r.pada !== null);
  if (!sendiri.length) return { ...kosong, hanyaRetweet: j.results.length > 0 };
  const terakhir = sendiri.reduce((a, b) => (b.pada > a.pada ? b : a));
  const teks = terakhir.teks ? terakhir.teks.replace(/\s+/g, " ").trim() : null;
  return {
    terakhirPada: terakhir.pada, jamLalu: Math.max(0, (nowMs - terakhir.pada) / 3_600_000), teks: teks ? (teks.length > 160 ? teks.slice(0, 159) + "…" : teks) : null,
    n24j: sendiri.filter((r) => nowMs - r.pada <= 24 * 3_600_000).length, n7h: sendiri.filter((r) => nowMs - r.pada <= 7 * 86_400_000).length, hanyaRetweet: false, galat: null,
  };
}

/** Host lokal/privat ditolak (URL website berasal dari data token — jangan sampai server memanggil jaringan internalnya sendiri). */
export function hostTerlarang(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h.includes(":")) return true; // literal IPv6
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
}

/** GET website ≤ 6 dtk (redirect diikuti manual ≤ 3×, tiap host dicek). hidup = HTTP 2xx dan isi HTML. Judul dari <title>. */
export async function cekWebsite(url: string, ambil: typeof fetch = fetch): Promise<NonNullable<SosialToken["website"]>> {
  const hasil = { url, hidup: false, kode: null as number | null, judul: null as string | null, galat: null as string | null };
  let kini = url;
  try {
    const batas = AbortSignal.timeout(BATAS_SOSIAL.webMs);
    for (let lompat = 0; lompat <= 3; lompat++) {
      const u = new URL(kini);
      if (!/^https?:$/.test(u.protocol)) return { ...hasil, galat: "bukan http(s)" };
      if (HOST_BUKAN_WEBSITE.test(u.hostname)) return { ...hasil, galat: "host bukan website proyek" };
      if (hostTerlarang(u.hostname)) return { ...hasil, galat: "host lokal/privat ditolak" };
      const res = await ambil(u.toString(), { signal: batas, redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (compatible; MemeCoinHunter/2.0)", accept: "text/html,*/*" } });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { kini = new URL(res.headers.get("location")!, u).toString(); try { await res.body?.cancel(); } catch { /* abaikan */ } continue; }
      hasil.kode = res.status;
      const jenis = res.headers.get("content-type") ?? "";
      let isi = "";
      if (res.body) {
        const baca = res.body.getReader();
        const dek = new TextDecoder();
        let total = 0;
        while (total < BATAS_SOSIAL.webMaksByte) {
          const { done, value } = await baca.read();
          if (done || !value) break;
          total += value.byteLength;
          isi += dek.decode(value, { stream: true });
          if (/<\/title>/i.test(isi)) break;
        }
        try { await baca.cancel(); } catch { /* abaikan */ }
      }
      const html = /html/i.test(jenis) || /<html|<title/i.test(isi);
      const judul = isi.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, " ").trim() ?? null;
      return { ...hasil, url: kini, hidup: res.ok && html, judul: judul ? judul.slice(0, 80) : null, galat: res.ok ? (html ? null : "bukan HTML") : `HTTP ${res.status}` };
    }
    return { ...hasil, galat: "redirect terlalu banyak" };
  } catch (err) {
    return { ...hasil, galat: String(err).replace(/^Error:\s*/, "").slice(0, 60) };
  }
}

/** FUNGSI MURNI: vonis proyek + alasan (peringatan). */
export function vonisProyek(d: { akun: SosialToken["akunX"]; tweet: SosialToken["tweet"]; web: SosialToken["website"]; tautan: TautanSosial }, followerMin = getConfig().early.bendera.xFollowerMin): { vonis: VonisProyek; alasan: string[] } {
  const { akun, tweet, web, tautan } = d;
  const alasan: string[] = [];
  if (akun?.ada) {
    if (akun.gantiNama) alasan.push(`ganti nama (${akun.gantiNama})`);
    if ((akun.followers ?? 0) < followerMin) alasan.push(`follower ${akun.followers ?? 0} < ${followerMin}`);
    if (!akun.bioAdaCa && tautan.xJenis === "akun") alasan.push("CA tidak di bio");
  }
  if ((tautan.jejak.postDihapus ?? 0) > 0) alasan.push(`post token dihapus ${tautan.jejak.postDihapus}× (jejak rug)`);
  if (!tautan.x) return { vonis: "TIDAK_ADA_X", alasan: ["tanpa tautan X (penilaian lebih jelek)", ...alasan] };
  if (tautan.xJenis === "komunitas") return { vonis: "TIDAK_TAHU", alasan: ["tautan X = komunitas, bukan akun proyek", ...alasan] };
  if (tautan.xJenis === "status") return { vonis: "TIDAK_TAHU", alasan: [`tautan X = tweet @${tautan.xHandle ?? "?"} (token narasi), bukan akun proyek`, ...alasan] };
  if (!tautan.xHandle) return { vonis: "TIDAK_TAHU", alasan: ["tautan X tak terurai", ...alasan] };
  if (!akun || akun.galat) return { vonis: "TIDAK_TAHU", alasan: [`profil X tak terbaca${akun?.galat ? ` (${akun.galat})` : ""}`, ...alasan] };
  if (!akun.ada) {
    if (web?.hidup) return { vonis: "TIDAK_ADA_X", alasan: [`@${tautan.xHandle} tidak ditemukan (404), website masih hidup`, ...alasan] };
    return { vonis: "MATI", alasan: [`@${tautan.xHandle} tidak ditemukan (404)${tautan.web ? ", website mati" : ", tanpa website"}`, ...alasan] };
  }
  if (!tweet || tweet.galat) return { vonis: "TIDAK_TAHU", alasan: [`tweet tak terbaca${tweet?.galat ? ` (${tweet.galat})` : ""}`, ...alasan] };
  if (tweet.jamLalu !== null && tweet.jamLalu <= BATAS_SOSIAL.aktifJam) return { vonis: "JALAN", alasan };
  const lalu = tweet.jamLalu === null ? (tweet.hanyaRetweet ? "hanya retweet, tanpa tweet sendiri" : "belum ada tweet sendiri") : `tweet sendiri terakhir ${tweet.jamLalu < 48 ? `${Math.round(tweet.jamLalu)} jam` : `${Math.round(tweet.jamLalu / 24)} hari`} lalu`;
  return { vonis: "TIDAK_AKTIF_24J", alasan: [lalu, ...alasan] };
}

const IKON_VONIS: Record<VonisProyek, string> = { JALAN: "🟢 JALAN", TIDAK_AKTIF_24J: "🟡 TIDAK AKTIF 24 J", MATI: "🔴 MATI", TIDAK_ADA_X: "❌ TIDAK ADA X", TIDAK_TAHU: "❔ TIDAK TAHU" };
const IKON_TINGKAT: Record<TingkatFollower, string> = { "luar biasa": "🟢🟢", bagus: "🟢", kecil: "🟡", "sangat kecil": "🔴" };
const ribuan = (v: number): string => v.toLocaleString("id-ID");

/** Teks 1–3 baris (teks biasa) untuk /cek. */
export function teksSosial(s: Omit<SosialToken, "teks">): string {
  const a = s.akunX, t = s.tweet, w = s.website;
  const bagian: string[] = [];
  if (a?.ada) {
    bagian.push(`@${a.username} ${ribuan(a.followers ?? 0)} follower${a.tingkat ? ` ${IKON_TINGKAT[a.tingkat]}` : ""}`);
    if (a.umurHari !== null) bagian.push(`akun ${a.umurHari < 1 ? `${Math.round(a.umurHari * 24)} jam` : `${Math.round(a.umurHari)} hari`}`);
  } else if (s.tautan.xHandle) bagian.push(`@${s.tautan.xHandle}${a && !a.ada && !a.galat ? " tidak ditemukan" : ""}`);
  if (t && !t.galat) bagian.push(t.jamLalu !== null ? `tweet sendiri ${t.jamLalu < 1 ? `${Math.round(t.jamLalu * 60)} mnt` : t.jamLalu < 48 ? `${Math.round(t.jamLalu)} j` : `${Math.round(t.jamLalu / 24)} hari`} lalu (${t.n24j}/24 j)` : t.hanyaRetweet ? "hanya retweet" : "belum ada tweet");
  if (w) bagian.push(w.hidup ? `web hidup${w.judul ? ` "${w.judul}"` : ""}` : `web mati (${w.galat ?? w.kode ?? "?"})`);
  else if (!s.tautan.web) bagian.push("tanpa website");
  if (a?.ada && a.bioAdaCa) bagian.push("✅ CA di bio");
  const baris = [`𝕏 & PROYEK: ${IKON_VONIS[s.vonis]}${bagian.length ? ` — ${bagian.join(" · ")}` : ""}`];
  if (s.alasan.length) baris.push(`   ${s.vonis === "JALAN" ? "⚠ " : ""}${s.alasan.join(" · ")}`);
  const tautan = [s.tautan.x, s.tautan.web, s.tautan.tg].filter(Boolean).map((u) => String(u).replace(/^https?:\/\/(www\.)?/, ""));
  if (tautan.length) baris.push(`   ${tautan.join(" · ")}`);
  return baris.join("\n");
}

export const kunciCacheSosial = (chain: string, ca: string): string => `cek_sosial_${chain}_${kunciCa(chain, ca)}`;
/** Hasil sosial tersimpan (kv, ≤ 30 mnt; galat fxtwitter ≤ 5 mnt) atau null. */
export function bacaSosialCache(chain: string, ca: string, nowMs = Date.now()): SosialToken | null {
  const c = kvGetJson<{ sampai: number; sosial: SosialToken } | null>(kunciCacheSosial(chain, ca), null);
  return c && c.sampai > nowMs && c.sosial ? c.sosial : null;
}

/** `p` atau `cadangan` sesudah `ms` (juga bila `p` gagal). Timer dibersihkan begitu `p` selesai — tidak menahan proses CLI. */
export function denganBatas<T>(p: Promise<T>, ms: number, cadangan: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const t = setTimeout(() => resolve(cadangan), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(cadangan); });
  });
}
const ambilFx = <T>(url: string): Promise<T> => getJson<T>(url, { timeoutMs: BATAS_SOSIAL.fxMs, retries: 0, cacheTtlMs: BATAS_SOSIAL.fxCacheMs, headers: { "User-Agent": "Mozilla/5.0" } });

export interface DepsSosial {
  profil: (u: string) => Promise<{ code?: number; user?: Record<string, unknown> }>;
  statuses: (u: string) => Promise<JawabStatusesFx>;
  website: (url: string) => Promise<NonNullable<SosialToken["website"]>>;
  scan: (ca: string) => Promise<{ x: string | null; web: string | null; tg: string | null } | null>;
}
export const DEPS_SOSIAL_ASLI: DepsSosial = {
  // Profil lewat /2/profile/<h> (dicek 3 Okt 2026): akun tidak ada → HTTP 404 {"code":404,"message":"User not found"}; endpoint v1
  // /<h> untuk akun tidak ada malah redirect 302 ke GitHub (HTML) → terbaca galat, bukan "tidak ditemukan". v2 menamai jumlah tweet
  // "statuses" (v1 "tweets") → dipetakan ke bentuk v1 yang dibaca cekAkunX. 404 → {code: 404} = "tidak ditemukan" (bisa jadi MATI).
  profil: async (u) => {
    try {
      const j = await ambilFx<{ code?: number; user?: Record<string, unknown> }>(`https://api.fxtwitter.com/2/profile/${encodeURIComponent(u)}`);
      return j?.user ? { ...j, user: { ...j.user, tweets: j.user.tweets ?? j.user.statuses } } : j;
    } catch (err) { if (/HTTP 404/.test(String(err))) return { code: 404 }; throw err; }
  },
  statuses: (u) => ambilFx<JawabStatusesFx>(`https://api.fxtwitter.com/2/profile/${encodeURIComponent(u)}/statuses`),
  website: (url) => cekWebsite(url),
  scan: async (ca) => { try { const m = await import("./scanGrup.js"); return m.scanSegar(ca)?.data.sosial ?? null; } catch { return null; } },
};

/** JARINGAN: profil X + tweet + website paralel, total ≤ 8 dtk (bagian yang belum selesai → galat "batas waktu"), cache kv 30 mnt. */
export async function cekSosialToken(o: Pick<ObjekCek, "ca" | "chain"> & { sosialTautan?: TautanSosial }, deps: DepsSosial = DEPS_SOSIAL_ASLI, nowMs = Date.now()): Promise<SosialToken> {
  const ada = bacaSosialCache(o.chain, o.ca, nowMs);
  if (ada) return ada;
  let tautan: TautanSosial = o.sosialTautan ?? tautanSosial(null, null);
  if (!tautan.x || !tautan.web || !tautan.tg) {
    const sc = await denganBatas(deps.scan(o.ca), 500, null); // scan tersimpan = bacaan DB, ≤ 0,5 dtk
    if (sc) { const isi = tautanSosial(null, null, sc); tautan = { ...tautan, x: tautan.x ?? isi.x, xHandle: tautan.x ? tautan.xHandle : isi.xHandle, xJenis: tautan.x ? tautan.xJenis : isi.xJenis, web: tautan.web ?? isi.web, tg: tautan.tg ?? isi.tg, sumber: [...new Set([...tautan.sumber, ...((isi.x && !tautan.x) || (isi.web && !tautan.web) || (isi.tg && !tautan.tg) ? ["scan"] : [])])] }; }
  }
  const sisa = BATAS_SOSIAL.totalMs;
  const handle = tautan.xHandle;
  const pakaiAkun = !!handle && (tautan.xJenis === "akun" || tautan.xJenis === "status");
  const GALAT_WAKTU = "batas waktu";
  const akunGalat = (galat: string): AkunX => ({ username: handle, ada: false, followers: null, following: null, tweets: null, dibuatMs: null, id: null, bioAdaCa: false, gantiNama: null, galat });
  const pAkun: Promise<AkunX | null> = pakaiAkun
    ? denganBatas(cekAkunX(handle, o.ca, deps.profil as never).catch((err): AkunX => akunGalat(String(err).slice(0, 80))), sisa, akunGalat(GALAT_WAKTU))
    : Promise.resolve(null);
  const pTweet: Promise<SosialToken["tweet"]> = handle && tautan.xJenis === "akun"
    ? denganBatas(deps.statuses(handle).then((j) => petakanStatusesFx(j, handle, nowMs)).catch((err) => ({ ...petakanStatusesFx(null, handle, nowMs), galat: String(err).replace(/^Error:\s*/, "").slice(0, 60) })),
      sisa, { ...petakanStatusesFx(null, handle, nowMs), galat: GALAT_WAKTU })
    : Promise.resolve(null);
  const pWeb: Promise<SosialToken["website"]> = tautan.web
    ? denganBatas(deps.website(tautan.web).catch((err) => ({ url: tautan.web!, hidup: false, kode: null, judul: null, galat: String(err).slice(0, 60) })),
      sisa, { url: tautan.web, hidup: false, kode: null, judul: null, galat: GALAT_WAKTU })
    : Promise.resolve(null);
  const [ax, tweet, website] = await Promise.all([pAkun, pTweet, pWeb]);
  const followerMin = getConfig().early.bendera.xFollowerMin;
  const akunX: SosialToken["akunX"] = ax ? {
    username: ax.username, ada: ax.ada, followers: ax.followers, following: ax.following, tweets: ax.tweets, dibuatMs: ax.dibuatMs,
    umurHari: ax.dibuatMs ? Math.max(0, (nowMs - ax.dibuatMs) / 86_400_000) : null, bioAdaCa: ax.bioAdaCa, gantiNama: ax.gantiNama, galat: ax.galat,
    tingkat: ax.ada ? tingkatFollower(ax.followers ?? 0, followerMin) : null,
  } : null;
  const v = vonisProyek({ akun: akunX, tweet, web: website, tautan }, followerMin);
  const tanpaTeks: Omit<SosialToken, "teks"> = { tautan, akunX, tweet, website, vonis: v.vonis, alasan: v.alasan, pada: nowMs };
  const hasil: SosialToken = { ...tanpaTeks, teks: teksSosial(tanpaTeks) };
  // galat sementara (fxtwitter/jaringan/batas waktu) → cache pendek supaya /cek berikutnya mencoba lagi
  const galatSementara = hasil.vonis === "TIDAK_TAHU" && !!(akunX?.galat || tweet?.galat);
  try { kvSetJson(kunciCacheSosial(o.chain, o.ca), { sampai: nowMs + (galatSementara ? BATAS_SOSIAL.cacheTidakTahuMs : BATAS_SOSIAL.cacheMs), sosial: hasil }); } catch { /* cache opsional */ }
  return hasil;
}
