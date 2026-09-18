// ============================================================================================================
// SCREENING LOG — penyebut keputusan yang selama ini hanya ada di DB, dibuka untuk pemilik (`/log [n]`).
//
// LATAR. Bot grup MEMEBADI memasang halaman "ALPHA / SCREENING LOG — keputusan dan gerbang": tiap baris satu
// token dengan VERDICT, SKOR dan NAMA GERBANG yang gagal, plus catatan kaki "skor tinggi tidak membatalkan
// hard FAIL". Desain itu sama dengan milik kita (`keputusan/pipa.ts`: satu TOLAK mengalahkan skor berapa pun),
// tetapi milik KITA tidak pernah terlihat — pemilik hanya menerima KARTU, yaitu subset kecil yang LULUS.
// Modul ini mencetak penyebutnya: apa saja yang dinilai, dan di gerbang mana ia berhenti.
//
// SUMBER (tiga jalur keputusan yang berbeda, digabung menurut waktu — bukan tiga versi dari hal yang sama):
//   • `keputusan`          — pipa gerbang v2 (LOLOS/TAHAN/TOLAK/TIDAK_TAHU) + `jejak_json` berisi SETIAP gerbang
//                            yang dievaluasi, sehingga "berapa gerbang tercatat" adalah hitungan nyata.
//   • `observasi_ledger`   — shadow ledger kandidat SW/AB/MP/TS/BG, termasuk yang tidak pernah menjadi kartu.
//   • `peluang_percobaan`  — keputusan rekening paper per kebijakan (filled/rejected/…): di sini "ditolak"
//                            berarti modal/slot/quote, bukan kualitas token. Dibedakan supaya tidak tercampur.
//
// ATURAN ISI (disamakan dengan halaman mereka dan dengan aturan kita sendiri):
//   • TANPA HARGA MENTAH. Tidak ada harga masuk, tidak ada mcap, tidak ada quote, tidak ada nilai USD posisi.
//     Yang dicetak hanya VERDICT, SKOR, NAMA gerbang penahan dan CACAH gerbang. Alasan gerbang dipangkas
//     menjadi label pendek (`labelAlasan`) supaya angka mentah di dalamnya tidak ikut bocor.
//   • CA DITULIS PENUH di dalam <code> — pemilik harus bisa menyalinnya, dan alamat yang dipotong adalah
//     alamat yang salah.
//   • TIDAK MENYARING. Baris diambil urut waktu apa adanya, termasuk yang membosankan (`syaratPasar` menahan
//     ribuan token receh). Menyaring "yang menarik saja" akan mengulang persis kesalahan kartu pamer yang
//     kita tolak di `docs/riset/sumber-badi.md` §2.
//   • `null` bukan `0`: skor yang tidak ada dicetak `—`.
//
// MURNI-BACA: tidak menulis satu baris pun ke DB. Diuji sintetis: `src2/alat/uji-screening-log.ts`.
// ============================================================================================================
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";

const JAM = 3_600_000;

export type VerdictLog = "LULUS" | "OBSERVASI" | "TOLAK" | "TIDAK_TAHU";

export interface BarisLog {
  pada: number;
  /** pipa | shadow | rekening — jalur keputusan yang menghasilkan baris ini */
  jalur: "pipa" | "shadow" | "rekening";
  sumber: string;
  chain: string;
  ca: string;
  symbol: string | null;
  verdict: VerdictLog;
  skor: number | null;
  /** nama gerbang yang menahan/menolak; null = tidak ada penahan (lulus) */
  gerbang: string | null;
  /** label pendek alasan, TANPA angka harga */
  alasan: string | null;
  /** berapa gerbang benar-benar dievaluasi & tercatat untuk baris ini; null = jalur tanpa gerbang bernama */
  nGerbang: number | null;
}

/** Jam:menit WIB (UTC+7) dari ms UTC. */
export function jamWib(ms: number): string {
  const d = new Date(ms + 7 * JAM);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/**
 * Pangkas alasan gerbang menjadi label yang AMAN dicetak: buang setiap angka berdesimal, nominal dolar,
 * persen dan pemisah ribuan. "likuiditas $9,474 < $20,000" → "likuiditas < syarat". Kalau tidak ada pola yang
 * dikenal, ambil 6 kata pertama dan buang token yang memuat digit.
 */
export function labelAlasan(alasan: string | null | undefined): string | null {
  if (!alasan) return null;
  const t = String(alasan).trim();
  if (!t) return null;
  const kata = t
    .split(/\s+/)
    .filter((w) => !/[\d$%]/.test(w))
    // buang operator pembanding yang tertinggal setelah angkanya hilang ("likuiditas < volume <" → "likuiditas volume")
    .filter((w) => !/^[<>≥≤=~+\-–—]+$/.test(w))
    .slice(0, 7)
    .join(" ")
    .replace(/[<>(),.;:]+$/g, "")
    .trim();
  return (kata || t.split(/\s+/).slice(0, 3).join(" ")).slice(0, 48);
}

const VERDICT_PIPA: Record<string, VerdictLog> = {
  LOLOS: "LULUS",
  TAHAN: "OBSERVASI",
  TOLAK: "TOLAK",
  TIDAK_TAHU: "TIDAK_TAHU",
};

const VERDICT_SHADOW: Record<string, VerdictLog> = {
  lulus: "LULUS",
  observasi: "OBSERVASI",
  ditolak: "TOLAK",
};

function adaTabel(db: Database.Database, nama: string): boolean {
  return !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(nama);
}

/** Hitung gerbang yang tercatat di `jejak_json` (bentuk: {"gerbang":[{nama,hasil,…}]}). */
export function cacahGerbang(jejakJson: string | null): number | null {
  if (!jejakJson) return null;
  try {
    const j = JSON.parse(jejakJson) as { gerbang?: unknown[] };
    return Array.isArray(j.gerbang) ? j.gerbang.length : null;
  } catch {
    return null;
  }
}

/** Ambil `alasan` gerbang penahan dari jejak (tanpa membaca kolom harga apa pun). */
export function alasanPenahan(jejakJson: string | null, penahan: string | null): string | null {
  if (!jejakJson || !penahan) return null;
  try {
    const j = JSON.parse(jejakJson) as { gerbang?: Array<{ nama?: string; alasan?: string }> };
    const g = (j.gerbang ?? []).find((x) => x?.nama === penahan);
    return labelAlasan(g?.alasan ?? null);
  } catch {
    return null;
  }
}

/** Kumpulkan n keputusan terakhir dari tiga jalur, urut waktu turun. */
export function ambilScreeningLog(db: Database.Database = getDb(), n = 20, now = Date.now()): BarisLog[] {
  const batas = Math.max(1, Math.min(50, Math.floor(n)));
  const out: BarisLog[] = [];

  if (adaTabel(db, "keputusan")) {
    const rows = db
      .prepare(
        `SELECT k.pada, k.mode, k.hasil, k.gerbang_penahan, k.skor, k.persona, k.jejak_json,
                t.chain, t.address, t.symbol
           FROM keputusan k LEFT JOIN tokens t ON t.id = k.token_id
          WHERE k.pada <= ? ORDER BY k.pada DESC LIMIT ?`,
      )
      .all(now, batas) as Array<{
      pada: number; mode: string | null; hasil: string; gerbang_penahan: string | null; skor: number | null;
      persona: string | null; jejak_json: string | null; chain: string | null; address: string | null; symbol: string | null;
    }>;
    for (const r of rows) {
      out.push({
        pada: r.pada,
        jalur: "pipa",
        sumber: `pipa/${(r.persona ?? r.mode ?? "?").toString().toLowerCase()}`,
        chain: r.chain ?? "?",
        ca: r.address ?? "?",
        symbol: r.symbol,
        verdict: VERDICT_PIPA[r.hasil] ?? "TIDAK_TAHU",
        skor: typeof r.skor === "number" ? r.skor : null,
        gerbang: r.gerbang_penahan,
        alasan: alasanPenahan(r.jejak_json, r.gerbang_penahan),
        nGerbang: cacahGerbang(r.jejak_json),
      });
    }
  }

  if (adaTabel(db, "observasi_ledger")) {
    const rows = db
      .prepare(
        `SELECT pada, varian, chain, ca, symbol, status, observed_score, observed_max, alasan, missing_required
           FROM observasi_ledger WHERE pada <= ? ORDER BY pada DESC LIMIT ?`,
      )
      .all(now, batas) as Array<{
      pada: number; varian: string; chain: string; ca: string; symbol: string | null; status: string;
      observed_score: number | null; observed_max: number | null; alasan: string | null; missing_required: string | null;
    }>;
    for (const r of rows) {
      let nMissing: number | null = null;
      try { const m = JSON.parse(r.missing_required ?? "[]"); nMissing = Array.isArray(m) ? m.length : null; } catch { nMissing = null; }
      out.push({
        pada: r.pada,
        jalur: "shadow",
        sumber: `shadow/${r.varian}`,
        chain: r.chain,
        ca: r.ca,
        symbol: r.symbol,
        verdict: VERDICT_SHADOW[r.status] ?? "TIDAK_TAHU",
        // skor shadow dinormalkan ke % dari maksimum fitur yang DIKETAHUI (observed_max), bukan skala pipa
        skor:
          typeof r.observed_score === "number" && typeof r.observed_max === "number" && r.observed_max > 0
            ? Math.round((100 * r.observed_score) / r.observed_max)
            : null,
        gerbang: nMissing ? `syarat_hilang(${nMissing})` : null,
        alasan: labelAlasan(r.alasan),
        nGerbang: null,
      });
    }
  }

  if (adaTabel(db, "peluang_percobaan")) {
    const rows = db
      .prepare(
        `SELECT pada, kebijakan, varian, sumber, chain, ca, symbol, status, alasan
           FROM peluang_percobaan WHERE pada <= ? ORDER BY pada DESC LIMIT ?`,
      )
      .all(now, batas) as Array<{
      pada: number; kebijakan: string; varian: string; sumber: string; chain: string; ca: string;
      symbol: string | null; status: string; alasan: string | null;
    }>;
    for (const r of rows) {
      out.push({
        pada: r.pada,
        jalur: "rekening",
        sumber: `${r.kebijakan}←${r.sumber}`,
        chain: r.chain,
        ca: r.ca,
        symbol: r.symbol,
        verdict: r.status === "filled" ? "LULUS" : r.status === "rejected" ? "TOLAK" : "TIDAK_TAHU",
        skor: null,
        gerbang: r.status === "filled" ? null : `rekening:${r.status}`,
        alasan: labelAlasan(r.alasan),
        nGerbang: null,
      });
    }
  }

  out.sort((a, b) => b.pada - a.pada);
  return out.slice(0, batas);
}

/** Ringkasan penyebut: berapa yang dinilai dan di gerbang mana mereka berhenti (24 jam terakhir). */
export function ringkasPenyebut(db: Database.Database = getDb(), now = Date.now(), jam = 24): {
  total: number; perHasil: Record<string, number>; perGerbang: Array<{ gerbang: string; n: number }>;
} {
  if (!adaTabel(db, "keputusan")) return { total: 0, perHasil: {}, perGerbang: [] };
  const sejak = now - jam * JAM;
  const perHasil: Record<string, number> = {};
  for (const r of db.prepare("SELECT hasil, count(*) c FROM keputusan WHERE pada >= ? AND pada <= ? GROUP BY 1").all(sejak, now) as Array<{ hasil: string; c: number }>) {
    perHasil[VERDICT_PIPA[r.hasil] ?? r.hasil] = r.c;
  }
  const perGerbang = (db
    .prepare(
      "SELECT gerbang_penahan g, count(*) c FROM keputusan WHERE pada >= ? AND pada <= ? AND gerbang_penahan IS NOT NULL GROUP BY 1 ORDER BY c DESC LIMIT 8",
    )
    .all(sejak, now) as Array<{ g: string; c: number }>).map((r) => ({ gerbang: r.g, n: r.c }));
  const total = Object.values(perHasil).reduce((a, b) => a + b, 0);
  return { total, perHasil, perGerbang };
}

const escHtml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Teks HTML untuk Telegram (`/log [n]`). Tanpa satu pun harga mentah. */
export function teksScreeningLog(db: Database.Database = getDb(), n = 20, now = Date.now()): string {
  const baris = ambilScreeningLog(db, n, now);
  if (!baris.length) return "Belum ada keputusan yang tercatat (tabel keputusan/observasi_ledger/peluang_percobaan kosong).";
  const r = ringkasPenyebut(db, now, 24);
  const out: string[] = [
    `🧾 <b>SCREENING LOG</b> — ${baris.length} keputusan terakhir (WIB)`,
    `Keputusan &amp; gerbang, tanpa harga mentah. Satu TOLAK mengalahkan skor berapa pun.`,
    ``,
  ];
  for (const b of baris) {
    const ikon = b.verdict === "LULUS" ? "🟢" : b.verdict === "OBSERVASI" ? "🟡" : b.verdict === "TOLAK" ? "🔴" : "⚪";
    const skor = b.skor == null ? "—" : `${b.skor}`;
    const gerbang = b.gerbang ? escHtml(b.gerbang) : "—";
    const cacah = b.nGerbang == null ? "" : ` · ${b.nGerbang} gerbang tercatat`;
    const alasan = b.alasan ? ` · ${escHtml(b.alasan)}` : "";
    out.push(
      `${ikon} ${jamWib(b.pada)} · <b>${escHtml(b.symbol ?? "?")}</b> · ${escHtml(b.chain)} · ${escHtml(b.sumber)}`,
    );
    out.push(`<code>${escHtml(b.ca)}</code>`);
    out.push(`${b.verdict} · skor ${skor} · gerbang: ${gerbang}${cacah}${alasan}`);
    out.push(``);
  }
  if (r.total) {
    out.push(`<b>Penyebut 24 jam</b> (jalur pipa): ${r.total} keputusan —`);
    out.push(
      Object.entries(r.perHasil)
        .map(([k, v]) => `${k} ${v}`)
        .join(" · "),
    );
    out.push(`Gerbang penahan terbanyak: ${r.perGerbang.map((g) => `${escHtml(g.gerbang)} ${g.n}`).join(" · ") || "—"}`);
  }
  out.push(``);
  out.push(`<i>Baris diambil apa adanya menurut waktu — tidak ada penyaringan "yang menarik saja".</i>`);
  return out.join("\n");
}
