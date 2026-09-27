// PANTAU USEPAID / X MONEY (28 Sep 2026, boss: "kalau x money bagaimana"). Meta Ethan: fee token dikirim ke akun X seorang tokoh;
// reaksi tokoh = endorse → pump (p(doom): cuitan Yudkowsky 26 Sep 15:25 WIB → token baru $217rb → $1,24 jt dalam 1 jam → −90 % 3 jam).
// Sumber: halaman publik https://usepaid.app/explore (server-rendered, tanpa login/kunci) — tiap token: mint, venue (pump=Solana,
// pons=Robinhood), ticker, penerima {nama, handle, badge}, marketCap, sent, age. Tidak ada API resmi → pengurai longgar per objek.
// Tiap 5 mnt (1 permintaan ±1 MB): simpan/perbarui usepaid_token; KARTU MOMENTUM sekali per token bila MC ≥ ambang dalam umur ≤ N jam
// (topik conviction, maks per jam) + antre riset X (agen browser mencari reaksi tokoh). HANYA DATA & KARTU — tanpa posisi/uang.
import type Database from "better-sqlite3";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { getText } from "../util/http.js";
import { logger } from "../util/logger.js";
import { notifyPipa } from "../events.js";
import { denganTautan } from "../pipa/kartu.js";
import { antreXRiset } from "./xRiset.js";

const MENIT = 60_000, JAM = 60 * MENIT;
export const AMBANG_USEPAID = { mcKartuMin: 50_000, umurKartuMaksJam: 6, maksKartuPerJam: 4 } as const;

export interface TokenUsePaid { mint: string; venue: string | null; ticker: string | null; nama: string | null; handle: string | null; mc: number | null; sent: number | null; umurMnt: number | null }

/** FUNGSI MURNI: "$$7.8M" / "$3.4K" / "$56,162.43" / "-" → angka USD. */
export function uangUsePaid(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = s.replace(/\$/g, "").replace(/,/g, "").trim().match(/^([\d.]+)\s*([KMB])?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const k = (m[2] ?? "").toUpperCase();
  return n * (k === "K" ? 1e3 : k === "M" ? 1e6 : k === "B" ? 1e9 : 1);
}

/** FUNGSI MURNI: "30s" / "12m" / "3h" / "10d" → menit. */
export function umurUsePaid(s: string | null | undefined): number | null {
  const m = (s ?? "").trim().match(/^(\d+(?:\.\d+)?)\s*([smhdw])$/i);
  if (!m) return null;
  const n = Number(m[1]), u = m[2]!.toLowerCase();
  return u === "s" ? n / 60 : u === "m" ? n : u === "h" ? n * 60 : u === "d" ? n * 1440 : n * 10080;
}

/** FUNGSI MURNI: HTML usepaid.app/explore → token unik (urutan halaman). Longgar terhadap urutan field. */
export function uraiExplore(html: string): TokenUsePaid[] {
  const t = html.replace(/\\"/g, '"');
  const g = (s: string, k: string): string | null => s.match(new RegExp(`"${k}":"([^"]*)"`))?.[1] ?? null;
  const out = new Map<string, TokenUsePaid>();
  for (const p of t.split('{"id":"').slice(1)) {
    const s = p.slice(0, 1500);
    const mint = g(s, "mint");
    if (!mint || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$|^0x[0-9a-fA-F]{40}$/.test(mint) || out.has(mint)) continue;
    const r = s.match(/"recipient":\{"name":"([^"]*)","handle":"@?([^"]*)"/);
    out.set(mint, {
      mint, venue: g(s, "venue"), ticker: g(s, "ticker"), nama: r?.[1] ?? null, handle: r?.[2] ? r[2].toLowerCase() : null,
      mc: uangUsePaid(g(s, "marketCap")), sent: uangUsePaid(g(s, "sent")), umurMnt: umurUsePaid(g(s, "age")),
    });
  }
  return [...out.values()];
}

const k$ = (v: number | null) => (v === null ? "?" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}K`);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** FUNGSI MURNI: token → kartu momentum atau null. */
export function perluKartu(t: TokenUsePaid, sudahKartu: boolean): boolean {
  return !sudahKartu && t.mc !== null && t.mc >= AMBANG_USEPAID.mcKartuMin && t.umurMnt !== null && t.umurMnt <= AMBANG_USEPAID.umurKartuMaksJam * 60;
}

export function kartuUsePaid(t: TokenUsePaid, riwayatHandle: { n: number; mcMaks: number | null }): string {
  const chain = t.venue === "pons" ? "robinhood" : "solana";
  return denganTautan(chain, t.mint, [
    `💸 <b>X MONEY · $${esc(t.ticker ?? "?")}</b> · ${chain.toUpperCase()} · MC ${k$(t.mc)} · umur ${t.umurMnt !== null ? `${Math.round(t.umurMnt)} mnt` : "?"}`,
    `👤 fee dikirim ke ${esc(t.nama ?? "?")} (@${esc(t.handle ?? "?")}) lewat UsePaid/X Money · sudah terkirim ${t.sent !== null ? `$${t.sent.toFixed(0)}` : "?"}`,
    riwayatHandle.n > 0 ? `📚 token lain untuk @${esc(t.handle ?? "?")} yang kita lihat: ${riwayatHandle.n} (MC tertinggi ${k$(riwayatHandle.mcMaks)})` : "📚 token pertama untuk handle ini yang kita lihat",
    "🔎 pemicu terkuat = tokoh itu MENCUIT/membalas soal fee-nya (riset X menyusul). Pola 27 Sep: meledak ≤1 jam lalu −90 % → jual bertahap.",
    "⚠ Hanya data: bukan saran beli.",
    `<code>${t.mint}</code>`,
  ].join("\n"));
}

/** Job usepaid (5 mnt). */
export async function usepaidTick(sinyal?: AbortSignal | number, db: Database.Database = getDb(), ambil: (url: string) => Promise<string> = (u) => getText(u, { timeoutMs: 20_000, headers: { "user-agent": "Mozilla/5.0" } })): Promise<number> {
  if (sinyal instanceof AbortSignal && sinyal.aborted) return 0;
  const now = Date.now();
  let html: string;
  try { html = await ambil("https://usepaid.app/explore"); } catch (err) { logger.debug({ err: String(err) }, "usepaid: ambil explore gagal"); return 0; }
  const daftar = uraiExplore(html);
  if (!daftar.length) { logger.warn("usepaid: 0 token terurai — format halaman berubah?"); return 0; }
  const lama = db.prepare("SELECT mint, mc_puncak, kartu_pada FROM usepaid_token WHERE mint = ?");
  const sisip = db.prepare(`INSERT INTO usepaid_token (mint, venue, ticker, handle, nama, pertama_terlihat, umur_saat_terlihat_mnt, mc_pertama, mc_terakhir, mc_puncak, sent_terakhir, diperbarui)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const perbarui = db.prepare("UPDATE usepaid_token SET mc_terakhir = ?, mc_puncak = ?, sent_terakhir = ?, diperbarui = ? WHERE mint = ?");
  const tandai = db.prepare("UPDATE usepaid_token SET kartu_pada = ? WHERE mint = ?");
  const riwayat = db.prepare("SELECT count(*) n, max(mc_puncak) mx FROM usepaid_token WHERE handle = ? AND mint != ?");
  const jam = kvGetJson<number[]>("usepaid_kartu_jam", []).filter((x) => now - x < JAM);
  let nBaru = 0, nKartu = 0;
  for (const t of daftar) {
    const r = lama.get(t.mint) as { mint: string; mc_puncak: number | null; kartu_pada: number | null } | undefined;
    if (!r) { sisip.run(t.mint, t.venue, t.ticker, t.handle, t.nama, now, t.umurMnt, t.mc, t.mc, t.mc, t.sent, now); nBaru++; }
    else perbarui.run(t.mc, Math.max(r.mc_puncak ?? 0, t.mc ?? 0) || null, t.sent, now, t.mint);
    if (jam.length < AMBANG_USEPAID.maksKartuPerJam && perluKartu(t, !!r?.kartu_pada)) {
      const rw = riwayat.get(t.handle ?? "", t.mint) as { n: number; mx: number | null };
      notifyPipa("conviction", kartuUsePaid(t, { n: rw.n, mcMaks: rw.mx }));
      tandai.run(now, t.mint);
      antreXRiset({ chain: t.venue === "pons" ? "robinhood" : "solana", ca: t.mint, ticker: t.ticker, nama: t.nama, sumber: "narasi", mcKartu: t.mc, pada: now }, db);
      jam.push(now); nKartu++;
    }
  }
  kvSetJson("usepaid_kartu_jam", jam);
  if (nBaru || nKartu) logger.info(`usepaid: ${daftar.length} token di halaman · baru ${nBaru} · kartu ${nKartu}`);
  return nKartu;
}
