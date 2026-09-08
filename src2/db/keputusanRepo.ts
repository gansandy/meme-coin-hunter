import { getDb } from "./database.js";
import type { Hasil, JejakKeputusan, NamaGerbang } from "../keputusan/jenis.js";

// Penyimpan JEJAK KEPUTUSAN dan UKURAN KESEHATAN (tabel dari migrasi 007).

export interface KeputusanRow {
  id: number;
  token_id: number;
  pada: number;
  mode: string;
  hasil: Hasil;
  gerbang_penahan: NamaGerbang | null;
  skor: number | null;
  persona: string | null;
  jejak_json: string;
  fakta_json: string | null;
  coba_lagi_pada: number | null;
}

export function simpanKeputusan(j: JejakKeputusan): number {
  const res = getDb()
    .prepare(
      `INSERT INTO keputusan (token_id, pada, mode, hasil, gerbang_penahan, skor, persona, jejak_json, fakta_json, coba_lagi_pada)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      j.tokenId,
      j.pada,
      j.mode,
      j.hasil,
      j.gerbangPenahan,
      j.skor,
      j.persona,
      JSON.stringify({ gerbang: j.gerbang, checklist: j.checklist, bendera: j.bendera, jalur: j.jalur, lajur: j.lajur }),
      JSON.stringify(j.faktaRingkas),
      j.cobaLagiPada,
    );
  return Number(res.lastInsertRowid);
}

export function keputusanTerakhir(tokenId: number): KeputusanRow | undefined {
  return getDb()
    .prepare("SELECT * FROM keputusan WHERE token_id = ? ORDER BY pada DESC LIMIT 1")
    .get(tokenId) as KeputusanRow | undefined;
}

export function daftarKeputusanToken(tokenId: number, limit = 20): KeputusanRow[] {
  return getDb()
    .prepare("SELECT * FROM keputusan WHERE token_id = ? ORDER BY pada DESC LIMIT ?")
    .all(tokenId, limit) as KeputusanRow[];
}

export function daftarKeputusanTerbaru(limit = 100, hasil?: Hasil): KeputusanRow[] {
  if (hasil) {
    return getDb()
      .prepare("SELECT * FROM keputusan WHERE hasil = ? ORDER BY pada DESC LIMIT ?")
      .all(hasil, limit) as KeputusanRow[];
  }
  return getDb().prepare("SELECT * FROM keputusan ORDER BY pada DESC LIMIT ?").all(limit) as KeputusanRow[];
}

// Keputusan per LAJUR (EARLY/NORMAL), disaring di SQL — pada 200 keputusan/12 menit,
// menyaring setelah mengambil N baris terakhir membuat baris early tergeser keluar.
export function daftarKeputusanLajur(lajur: "EARLY" | "NORMAL", limit = 100, hasil?: Hasil): KeputusanRow[] {
  const pola = `%"lajur":"${lajur}"%`;
  if (hasil) {
    return getDb()
      .prepare("SELECT * FROM keputusan WHERE jejak_json LIKE ? AND hasil = ? ORDER BY pada DESC LIMIT ?")
      .all(pola, hasil, limit) as KeputusanRow[];
  }
  return getDb().prepare("SELECT * FROM keputusan WHERE jejak_json LIKE ? ORDER BY pada DESC LIMIT ?").all(pola, limit) as KeputusanRow[];
}

// Berapa kali berturut-turut token ini berakhir TIDAK_TAHU — untuk jadwal coba-lagi.
export function kegagalanBerturut(tokenId: number): number {
  const rows = getDb()
    .prepare("SELECT hasil FROM keputusan WHERE token_id = ? ORDER BY pada DESC LIMIT 8")
    .all(tokenId) as Array<{ hasil: Hasil }>;
  let n = 0;
  for (const r of rows) {
    if (r.hasil === "TIDAK_TAHU") n++;
    else break;
  }
  return n;
}

// Token yang sudah waktunya dinilai ulang (TAHAN/TIDAK_TAHU dengan coba_lagi_pada lewat).
export function tokenSiapDinilaiUlang(limit = 40): number[] {
  const rows = getDb()
    .prepare(
      `SELECT k.token_id FROM keputusan k
       JOIN (SELECT token_id, MAX(pada) pada FROM keputusan GROUP BY token_id) t
         ON t.token_id = k.token_id AND t.pada = k.pada
       WHERE k.hasil IN ('TAHAN', 'TIDAK_TAHU')
         AND k.coba_lagi_pada IS NOT NULL AND k.coba_lagi_pada <= ?
       ORDER BY k.coba_lagi_pada ASC
       LIMIT ?`,
    )
    .all(Date.now(), limit) as Array<{ token_id: number }>;
  return rows.map((r) => r.token_id);
}

// Token yang BELUM WAKTUNYA dinilai lagi: jadwal coba-lagi belum jatuh tempo, atau
// baru saja dinilai (< jeda minimal). Tanpa ini, di mode bayangan (yang tidak
// menyentuh last_scored_at) token yang sama diambil lagi tiap siklus — WAGMI dinilai
// 4× dalam 8 menit, menghabiskan kuota untuk jawaban yang sama.
export function tokenBelumWaktunya(jedaMinimalMs = 15 * 60_000): Set<number> {
  const now = Date.now();
  const rows = getDb()
    .prepare(
      `SELECT k.token_id, k.pada, k.coba_lagi_pada FROM keputusan k
       JOIN (SELECT token_id, MAX(pada) pada FROM keputusan WHERE pada >= ? GROUP BY token_id) m
         ON m.token_id = k.token_id AND m.pada = k.pada`,
    )
    .all(now - 6 * 3_600_000) as Array<{ token_id: number; pada: number; coba_lagi_pada: number | null }>;
  const out = new Set<number>();
  for (const r of rows) {
    if (r.coba_lagi_pada !== null && r.coba_lagi_pada > now) out.add(r.token_id);
    else if (now - r.pada < jedaMinimalMs) out.add(r.token_id);
  }
  return out;
}

// Token SANGAT MUDA untuk lajur early: umur ≤ N menit, sudah ada likuiditas, belum
// dibuang. Penyaringan "wallet pintar sudah masuk" dilakukan di JS (gmgn_json).
export function listTokenMuda(umurMaksMenit: number, liqMinUsd: number, limit = 150): import("./repos.js").TokenRow[] {
  const now = Date.now();
  return getDb()
    .prepare(
      `SELECT * FROM tokens
       WHERE status IN ('NEW', 'WATCHING')
         AND price_usd > 0
         AND pair_created_at IS NOT NULL
         AND pair_created_at >= ?
         AND COALESCE(liquidity_usd, 0) >= ?
       ORDER BY pair_created_at DESC
       LIMIT ?`,
    )
    .all(now - umurMaksMenit * 60_000, liqMinUsd, limit) as import("./repos.js").TokenRow[];
}

// ---------- Kesehatan ----------
export interface CorongSiklus {
  pada: number;
  durasiMs: number;
  kandidat: number;
  penuh: number;
  hemat: number;
  early?: number; // kandidat lajur early yang dinilai
  earlyLolos?: number;
  perHasil: Record<Hasil, number>;
  perGerbang: Partial<Record<NamaGerbang, number>>; // gerbang penahan
  tidakTahuKarena: Record<string, number>; // fakta hilang paling sering
  proposal: number;
}

export function catatKesehatan(jenis: "siklus" | "corong" | "api", data: unknown): void {
  getDb()
    .prepare("INSERT INTO kesehatan (pada, jenis, data_json) VALUES (?, ?, ?)")
    .run(Date.now(), jenis, JSON.stringify(data));
}

export function kesehatanTerbaru(jenis: "siklus" | "corong" | "api", limit = 30): Array<{ pada: number; data: unknown }> {
  return (
    getDb()
      .prepare("SELECT pada, data_json FROM kesehatan WHERE jenis = ? ORDER BY pada DESC LIMIT ?")
      .all(jenis, limit) as Array<{ pada: number; data_json: string }>
  ).map((r) => ({ pada: r.pada, data: JSON.parse(r.data_json) as unknown }));
}

// Ringkasan corong N jam terakhir — untuk kartu kesehatan di dashboard.
export function ringkasanCorong(jamTerakhir = 6): {
  siklus: number;
  kandidat: number;
  perHasil: Record<string, number>;
  perGerbang: Record<string, number>;
  tidakTahuKarena: Record<string, number>;
  proposal: number;
  siklusTerakhirPada: number | null;
} {
  const sejak = Date.now() - jamTerakhir * 3_600_000;
  const rows = getDb()
    .prepare("SELECT pada, data_json FROM kesehatan WHERE jenis = 'siklus' AND pada >= ? ORDER BY pada DESC")
    .all(sejak) as Array<{ pada: number; data_json: string }>;
  const out = {
    siklus: rows.length,
    kandidat: 0,
    perHasil: {} as Record<string, number>,
    perGerbang: {} as Record<string, number>,
    tidakTahuKarena: {} as Record<string, number>,
    proposal: 0,
    siklusTerakhirPada: rows[0]?.pada ?? null,
  };
  for (const r of rows) {
    const d = JSON.parse(r.data_json) as CorongSiklus;
    out.kandidat += d.kandidat;
    out.proposal += d.proposal;
    for (const [k, v] of Object.entries(d.perHasil ?? {})) out.perHasil[k] = (out.perHasil[k] ?? 0) + v;
    for (const [k, v] of Object.entries(d.perGerbang ?? {})) out.perGerbang[k] = (out.perGerbang[k] ?? 0) + (v ?? 0);
    for (const [k, v] of Object.entries(d.tidakTahuKarena ?? {})) out.tidakTahuKarena[k] = (out.tidakTahuKarena[k] ?? 0) + v;
  }
  return out;
}
