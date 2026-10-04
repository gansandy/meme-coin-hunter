// KARTU 📣 CALL BADI → topik EARLY (5 Okt 2026, boss: "boleh call badi masuk early. tapi kadang dia memberikan saran dari group ca
// member, tidak selalu di ca grade A"). Data 7 hari: Badidoyo menulis 91 pesan di topik CA DARI MEMBER (lebih banyak dari topik
// lain), mis. menempel CA sendiri lalu "Cek"/"Mau", atau membalas CA member dengan "deep check" — dulu TIDAK dihitung (BDY & early
// hanya CA grade A / First Call / 👍 pada pesan badidog). Kartu ini HANYA DATA (tanpa posisi): label kekuatan berbeda supaya boss
// tahu mana pilihan resmi dan mana sekadar disebut di topik member; komentar Badidoyo dikutip apa adanya, tidak ditafsir.
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { notifyPipa } from "../events.js";
import { logger } from "../util/logger.js";
import { REF_GMGN } from "../util/gmgnTautan.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { bacaPilihanJempol } from "../dagang/bdy.js";

export type JenisCallBadi = "grade_a" | "first_call" | "jempol" | "member_jempol" | "member_tempel" | "member_balas";
/** pesan MEMEBADI (badi_pesan) yang dibutuhkan pengurai */
export interface PesanBadi {
  id: number; pada_pesan: number; kanal: string | null; msg_id: number; pengirim: string | null; teks: string | null;
  ca_json: string | null; ca_konteks_json?: string | null; ticker: string | null; mcap_saat: number | null; balas_ke_msg_id?: number | null; backfill?: number | null;
}
export interface CallBadi { jenis: JenisCallBadi; ca: string; pada: number; msgId: number; mcPesan: number | null; ticker: string | null; komentar: string | null; teksAsal: string | null }

export const LABEL_CALL_BADI: Record<JenisCallBadi, string> = {
  grade_a: "🟣 PILIHAN RESMI — CA ditempel Badidoyo di topik CA grade A",
  first_call: "🟣 PILIHAN RESMI — First Call by mrbadidoyo (CA grade A)",
  jempol: "👍 Badidoyo memberi jempol pada pesan badidog",
  member_jempol: "👍 Badidoyo memberi jempol pada CA member di topik CA DARI MEMBER (bukan grade A)",
  member_tempel: "🟠 Badidoyo menempel CA di topik CA DARI MEMBER (bukan grade A)",
  member_balas: "🟠 Badidoyo membalas CA member di topik CA DARI MEMBER (bukan grade A)",
};
/** urutan kekuatan: kartu boleh dikirim ulang bila pilihan yang SAMA naik ke tingkat lebih kuat (mis. member → grade A) */
export const PERINGKAT_CALL_BADI: Record<JenisCallBadi, number> = { member_balas: 1, member_tempel: 2, member_jempol: 2, jempol: 3, grade_a: 4, first_call: 4 };

const caSah = (s: string): boolean => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
function caDari(p: Pick<PesanBadi, "ca_json" | "ca_konteks_json">): string[] {
  const out = new Set<string>();
  try { for (const c of JSON.parse(p.ca_json ?? "[]") as unknown[]) if (typeof c === "string" && caSah(c)) out.add(c); } catch { /* abaikan */ }
  if (!out.size && p.ca_konteks_json) {
    try { for (const k of JSON.parse(p.ca_konteks_json) as Array<{ ca?: unknown }>) if (typeof k?.ca === "string" && caSah(k.ca)) out.add(k.ca); } catch { /* abaikan */ }
  }
  return [...out];
}
const pendekkan = (t: string | null | undefined, n: number): string | null => { const s = String(t ?? "").replace(/\s+/g, " ").trim(); return s ? (s.length > n ? s.slice(0, n - 1) + "…" : s) : null; };

/** FUNGSI MURNI: satu pesan MEMEBADI baru → call Badi (atau []). `cariPesan` mengambil pesan yang dibalas (CA dari pesan member). */
export function uraiCallBadi(p: PesanBadi, pengirimBadi: Set<string>, cariPesan: (msgId: number) => PesanBadi | null): CallBadi[] {
  if (p.backfill) return [];
  const kanal = (p.kanal ?? "").trim().toLowerCase();
  const dariBadi = pengirimBadi.has(String(p.pengirim ?? "").toLowerCase());
  const ca = caDari(p);
  const dasar = { pada: p.pada_pesan, msgId: p.msg_id, mcPesan: p.mcap_saat && p.mcap_saat > 0 ? p.mcap_saat : null, ticker: p.ticker };
  if (kanal === "ca grade a") {
    if (/first call by mrbadidoyo/i.test(p.teks ?? "")) return ca.map((c) => ({ ...dasar, jenis: "first_call" as const, ca: c, komentar: null, teksAsal: null }));
    if (dariBadi) return ca.map((c) => ({ ...dasar, jenis: "grade_a" as const, ca: c, komentar: null, teksAsal: null }));
    return [];
  }
  if (!kanal.includes("member") || !dariBadi) return [];
  if (ca.length) return ca.map((c) => ({ ...dasar, jenis: "member_tempel" as const, ca: c, komentar: null, teksAsal: null }));
  if (p.balas_ke_msg_id) {
    const asal = cariPesan(p.balas_ke_msg_id);
    const caAsal = asal ? caDari(asal) : [];
    return caAsal.map((c) => ({ ...dasar, jenis: "member_balas" as const, ca: c, ticker: asal?.ticker ?? null, mcPesan: asal?.mcap_saat && asal.mcap_saat > 0 ? asal.mcap_saat : null,
      komentar: pendekkan(p.teks, 160), teksAsal: pendekkan(asal?.teks, 120) }));
  }
  return [];
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usdK = (x: number | null | undefined): string => x === null || x === undefined || !Number.isFinite(x) || x <= 0 ? "?" : x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}K` : `$${Math.round(x)}`;

/** FUNGSI MURNI: teks kartu (HTML Telegram). */
export function susunKartuCallBadi(c: CallBadi, pasar: { sym?: string | null; mc?: number | null; likuiditas?: number | null; vol1j?: number | null } | null): string {
  const sym = pasar?.sym ?? c.ticker ?? c.ca.slice(0, 6);
  const mcKini = pasar?.mc ?? null;
  const ubah = c.mcPesan && mcKini ? ` (${mcKini >= c.mcPesan ? "+" : ""}${Math.round((mcKini / c.mcPesan - 1) * 100)}%)` : "";
  return [
    `📣 <b>CALL BADI · $${esc(String(sym).toUpperCase())}</b> · SOLANA`,
    LABEL_CALL_BADI[c.jenis],
    c.komentar ? `💬 Badidoyo: "${esc(c.komentar)}"` : null,
    c.teksAsal ? `${c.jenis === "member_jempol" ? "👍 pada pesan member" : "↩️ membalas pesan member"}: "${esc(c.teksAsal)}"` : null,
    `MC ${c.mcPesan ? `di pesan ${usdK(c.mcPesan)} → kini ${usdK(mcKini)}${ubah}` : `kini ${usdK(mcKini)}`} · likuiditas ${usdK(pasar?.likuiditas)} · vol 1 j ${usdK(pasar?.vol1j)}`,
    `<code>${c.ca}</code>`,
    `https://gmgn.ai/sol/token/${REF_GMGN}_${c.ca}`,
    "<i>DATA dari grup MEMEBADI, bukan saran beli.</i>",
  ].filter((x): x is string => x !== null).join("\n");
}

/** 👍 Badidoyo BARU pada pesan ber-CA di topik CA DARI MEMBER (kursor rowid badi_reaksi sendiri; riwayat tidak diputar ulang). Syarat sama
 *  dengan jempol BDY: 👍, pemberi = pemilik grup, bukan tumpukan pindaian pertama, pesan ≤ 24 jam saat 👍 terlihat. */
export function bacaJempolMember(db = getDb()): CallBadi[] {
  const kunci = "call_badi_jempol_member";
  try {
    const k = kvGet(kunci);
    if (k === null || k === "") { kvSet(kunci, String((db.prepare("SELECT COALESCE(MAX(rowid), 0) m FROM badi_reaksi").get() as { m: number }).m)); return []; }
    const rows = db.prepare(`SELECT r.rowid rid, r.emoji, r.awal, r.pada_dilihat, p.id, p.pada_pesan, p.kanal, p.msg_id, p.pengirim, p.teks, p.ca_json, p.ca_konteks_json, p.ticker, p.mcap_saat
      FROM badi_reaksi r JOIN badi_pesan p ON p.chat_id = r.chat_id AND p.msg_id = r.msg_id
      WHERE r.rowid > ? AND r.pemilik = 1 ORDER BY r.rowid LIMIT 500`).all(Number(k)) as Array<PesanBadi & { rid: number; emoji: string; awal: number; pada_dilihat: number }>;
    if (!rows.length) return [];
    kvSet(kunci, String(rows[rows.length - 1]!.rid));
    const out: CallBadi[] = [];
    for (const r of rows) {
      if (r.awal === 1 || r.emoji.replace(/[️\u{1F3FB}-\u{1F3FF}]/gu, "") !== "👍" || (r.kanal ?? "").trim().toLowerCase() !== "ca dari member") continue;
      if (!(r.pada_dilihat >= r.pada_pesan) || r.pada_dilihat - r.pada_pesan > 24 * 3_600_000) continue;
      for (const ca of caDari(r)) out.push({ jenis: "member_jempol", ca, pada: r.pada_dilihat, msgId: r.msg_id, mcPesan: r.mcap_saat && r.mcap_saat > 0 ? r.mcap_saat : null, ticker: r.ticker, komentar: null, teksAsal: pendekkan(r.teks, 120) });
    }
    return out;
  } catch (err) { logger.debug({ err: String(err) }, "call badi: baca 👍 member gagal"); return []; }
}

/** Job `call-badi` (30 dtk): pesan MEMEBADI baru + 👍 Badidoyo → kartu 📣 CALL BADI di topik early. Riwayat tidak diputar ulang. */
export async function callBadiTick(nowMs = Date.now()): Promise<number> {
  const cfg = getConfig().callBadi;
  if (!cfg.aktif) return 0;
  const db = getDb();
  const kunciKursor = "call_badi_kursor";
  const k = kvGet(kunciKursor);
  if (k === null || k === "") { kvSet(kunciKursor, String((db.prepare("SELECT COALESCE(MAX(id), 0) m FROM badi_pesan").get() as { m: number }).m)); bacaPilihanJempol("call_badi_jempol", db); bacaJempolMember(db); return 0; }
  const rows = db.prepare(`SELECT id, pada_pesan, kanal, msg_id, pengirim, teks, ca_json, ca_konteks_json, ticker, mcap_saat, balas_ke_msg_id, backfill, chat_id
    FROM badi_pesan WHERE id > ? ORDER BY id LIMIT 300`).all(Number(k)) as Array<PesanBadi & { chat_id: string | null }>;
  const pengirimBadi = new Set([...getConfig().bdy.pengirim, "mrbadidoyo"].map((x) => x.toLowerCase()));
  const cari = db.prepare("SELECT id, pada_pesan, kanal, msg_id, pengirim, teks, ca_json, ca_konteks_json, ticker, mcap_saat FROM badi_pesan WHERE chat_id IS ? AND msg_id = ? ORDER BY id DESC LIMIT 1");
  const calls: CallBadi[] = [];
  for (const r of rows) calls.push(...uraiCallBadi(r, pengirimBadi, (m) => (cari.get(r.chat_id, m) as PesanBadi | undefined) ?? null));
  if (rows.length) kvSet(kunciKursor, String(rows[rows.length - 1]!.id));
  for (const j of bacaPilihanJempol("call_badi_jempol", db)) {
    for (const ca of j.aksi.ca) calls.push({ jenis: "jempol", ca, pada: j.pada, msgId: j.msgId, mcPesan: j.aksi.acuanMc, ticker: j.aksi.sym, komentar: null, teksAsal: null });
  }
  calls.push(...bacaJempolMember(db));
  if (!calls.length) return 0;
  // satu kartu per CA per dedupJam, kecuali tingkat naik (member → grade A)
  const kirim = calls.filter((c) => {
    const lalu = kvGet(`call_badi_ca_${c.ca}`);
    const [t, rk] = lalu ? lalu.split("|").map(Number) : [0, 0];
    return nowMs - (t ?? 0) > cfg.dedupJam * 3_600_000 || PERINGKAT_CALL_BADI[c.jenis] > (rk ?? 0);
  });
  if (!kirim.length) return 0;
  const pasar = new Map<string, { sym?: string | null; mc?: number | null; likuiditas?: number | null; vol1j?: number | null }>();
  try {
    for (const t of await fetchPairsForTokens("solana", [...new Set(kirim.map((c) => c.ca))], 0)) pasar.set(t.address, { sym: t.symbol ?? null, mc: t.mcapUsd ?? null, likuiditas: t.liquidityUsd ?? null, vol1j: t.vol1hUsd ?? null });
  } catch (err) { logger.debug({ err: String(err) }, "call badi: DexScreener gagal — kartu tanpa data pasar"); }
  let n = 0;
  const sudah = new Set<string>();
  for (const c of kirim) {
    if (sudah.has(c.ca)) continue; // satu kartu per CA per tick (pilih yang pertama di urutan pesan)
    sudah.add(c.ca);
    notifyPipa(cfg.topik, susunKartuCallBadi(c, pasar.get(c.ca) ?? null));
    kvSet(`call_badi_ca_${c.ca}`, `${nowMs}|${PERINGKAT_CALL_BADI[c.jenis]}`);
    n++;
  }
  if (n) logger.info({ n }, "call badi: kartu terkirim");
  return n;
}
