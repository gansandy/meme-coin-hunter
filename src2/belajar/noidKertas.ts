// PAPER NOID (24 Sep 2026, pemilik: "setuju coba pasang. test.. 2 hari saja. kalau ga guna ya sampah di buang aja semua").
// Call CA admin noid (grup WA Moonchad, dibaca wa/klienWa.ts) → tiga aturan DIKUNCI sebelum data (docs/riset/wa-noid-24sep.md):
//   n_langsung : beli (quote) saat pesan masuk, jual semua bila quote jual ≥ 3× harga masuk
//   n_pk20     : quote tiap 3 dtk selama 60 dtk; beli bila quote ≤ 80 % puncak quote SEBELUMNYA sejak pesan; jual 2×
//   n_p50      : quote tiap 30 dtk selama 1 jam; beli bila quote ≤ 50 % quote pertama; jual 3×
// $5/posisi (ujiKertas.modalUsd), tanpa SL, tanpa batas waktu (posisi terbuka dinilai quote JUAL terakhir). Harga = quote Jupiter
// NYATA: beli $5 SOL→token, jual token mentah→SOL. Hanya Solana, call pertama per CA. Tidak mengirim kartu; ringkasan di /ujikertas.
// Berhenti menerima call sesudah ujiKertas.noid.sampaiMs.
import { getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";
import { quoteJup, metaJupiter, hargaSolUsd, SOL_MINT } from "./dipKonfluensi.js";
import { bersihPaper, bersihPraReg, putarRekening, REKENING_BAKU } from "./kontrakPaper.js";

export const ARM_NOID = {
  n_langsung: { tpX: 3, jendelaDtk: 0, tiapDtk: 0, acuan: null, turun: 0 },
  n_pk20: { tpX: 2, jendelaDtk: 60, tiapDtk: 3, acuan: "puncak", turun: 0.2 },
  n_p50: { tpX: 3, jendelaDtk: 3600, tiapDtk: 30, acuan: "awal", turun: 0.5 },
} as const;
export type ArmNoid = keyof typeof ARM_NOID;

export interface DepsNoid {
  beli: (ca: string, modalUsd: number) => Promise<{ harga: number | null; raw: string | null; gagal: string | null }>;
  jual: (ca: string, raw: string) => Promise<{ harga: number | null; gagal: string | null }>;
  tidur: (ms: number) => Promise<void>;
  now: () => number;
}

// Cache kecil supaya satu quote = satu permintaan Jupiter (harga SOL 60 dtk, desimal per mint selamanya).
let solCache: { v: number; t: number } | null = null;
const desimal = new Map<string, number>();
async function solUsd(): Promise<number | null> {
  if (solCache && Date.now() - solCache.t < 60_000) return solCache.v;
  const v = await hargaSolUsd();
  if (v) solCache = { v, t: Date.now() };
  // cadangan hanya bila ≤ 10 mnt (Astra 24 Sep: harga SOL basi tanpa batas = kelipatan salah diam-diam)
  return v ?? (solCache && Date.now() - solCache.t < 600_000 ? solCache.v : null);
}
async function desimalMint(ca: string): Promise<number | null> {
  if (desimal.has(ca)) return desimal.get(ca)!;
  const m = await metaJupiter(ca);
  if (m?.decimals == null) return null;
  desimal.set(ca, m.decimals);
  return m.decimals;
}
export const DEPS_ASLI: DepsNoid = {
  beli: async (ca, modal) => {
    const [sol, dec] = await Promise.all([solUsd(), desimalMint(ca)]);
    if (!sol || dec === null) return { harga: null, raw: null, gagal: "beli: harga SOL/desimal tidak ada" };
    try {
      const raw = await quoteJup(SOL_MINT, ca, String(Math.round((modal / sol) * 1e9)));
      return raw ? { harga: modal / (Number(raw) / 10 ** dec), raw, gagal: null } : { harga: null, raw: null, gagal: "beli: tanpa rute" };
    } catch (err) { return { harga: null, raw: null, gagal: `beli: ${String(err).slice(0, 60)}` }; }
  },
  jual: async (ca, raw) => {
    const [sol, dec] = await Promise.all([solUsd(), desimalMint(ca)]);
    if (!sol || dec === null) return { harga: null, gagal: "jual: harga SOL/desimal tidak ada" };
    try {
      const lam = await quoteJup(ca, SOL_MINT, raw);
      return lam ? { harga: ((Number(lam) / 1e9) * sol) / (Number(raw) / 10 ** dec), gagal: null } : { harga: null, gagal: "jual: tanpa rute" };
    } catch (err) { return { harga: null, gagal: `jual: ${String(err).slice(0, 60)}` }; }
  },
  tidur: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
};

const masukkan = (id: number, q: { harga: number; raw: string }, now: number): void => {
  getDb().prepare("UPDATE noid_kertas SET status = 'aktif', harga_masuk = ?, q_token_raw = ?, masuk_pada = ?, n_quote = n_quote + 1 WHERE id = ? AND status = 'pantau'")
    .run(q.harga, q.raw, now, id);
};

/** Pesan noid ber-CA diterima (dipanggil klienWa). Satu baris per arm per CA (call pertama saja). */
export async function catatCallNoid(ca: string, padaMs: number, deps: DepsNoid = DEPS_ASLI): Promise<boolean> {
  const cfg = getConfig().ujiKertas;
  if (!cfg.aktif || !cfg.noid.aktif || deps.now() > cfg.noid.sampaiMs || ca.startsWith("0x")) return false;
  const db = getDb();
  if (db.prepare("SELECT 1 FROM noid_kertas WHERE ca = ? LIMIT 1").get(ca)) return false;
  const q = await deps.beli(ca, cfg.modalUsd);
  const now = deps.now();
  const tambah = db.prepare("INSERT OR IGNORE INTO noid_kertas (arm, ca, pada, p0, puncak_masuk, status, alasan, q_gagal, n_quote) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)");
  const id: Partial<Record<ArmNoid, number>> = {};
  for (const arm of Object.keys(ARM_NOID) as ArmNoid[]) {
    const r = tambah.run(arm, ca, padaMs, q.harga, q.harga, q.harga ? "pantau" : "tidak_terisi", q.harga ? null : "quote beli pertama gagal", q.gagal);
    id[arm] = Number(r.lastInsertRowid);
  }
  if (!q.harga || !q.raw) return true;
  masukkan(id.n_langsung!, { harga: q.harga, raw: q.raw }, now); // n_langsung: isi = quote pertama
  void pantauPk20(id.n_pk20!, ca, padaMs, q.harga, deps).catch((err) => logger.warn({ err: String(err) }, "paper noid pk20 gagal"));
  logger.info(`paper noid: call ${ca.slice(0, 8)}… dicatat (quote $${q.harga.toPrecision(3)}/token)`);
  return true;
}

/** n_pk20: quote tiap 3 dtk sampai 60 dtk sejak pesan; masuk bila quote ≤ 80 % puncak quote sebelumnya. Di memori (restart = 'terputus'). */
export async function pantauPk20(id: number, ca: string, padaMs: number, p0: number, deps: DepsNoid = DEPS_ASLI): Promise<void> {
  const a = ARM_NOID.n_pk20;
  const modal = getConfig().ujiKertas.modalUsd;
  let puncak = p0;
  while (deps.now() + a.tiapDtk * 1000 <= padaMs + a.jendelaDtk * 1000) {
    await deps.tidur(a.tiapDtk * 1000);
    const q = await deps.beli(ca, modal);
    getDb().prepare("UPDATE noid_kertas SET n_quote = n_quote + 1, puncak_masuk = ?, q_gagal = COALESCE(?, q_gagal) WHERE id = ?").run(Math.max(puncak, q.harga ?? 0), q.gagal, id);
    if (!q.harga || !q.raw) continue;
    if (q.harga <= puncak * (1 - a.turun)) { masukkan(id, { harga: q.harga, raw: q.raw }, deps.now()); return; }
    puncak = Math.max(puncak, q.harga);
  }
  getDb().prepare("UPDATE noid_kertas SET status = 'tidak_terisi', alasan = ? WHERE id = ? AND status = 'pantau'").run(`tidak turun ${a.turun * 100} % dari puncak dalam ${a.jendelaDtk} dtk`, id);
}

/** Job 30 dtk: n_p50 menunggu −50 % dari quote pertama (≤ 1 jam); posisi aktif dicek quote JUAL → tutup bila ≥ tpX × harga masuk. */
export async function noidKertasTick(deps: DepsNoid = DEPS_ASLI, maks = 20): Promise<number> {
  const db = getDb();
  const modal = getConfig().ujiKertas.modalUsd;
  const now = deps.now();
  // n_pk20 yang masih 'pantau' lewat jendelanya = pemantau di memori hilang (restart) → dilaporkan terpisah, bukan diisi dari harga lampau
  db.prepare("UPDATE noid_kertas SET status = 'terputus', alasan = 'bot restart saat jendela 60 dtk' WHERE arm = 'n_pk20' AND status = 'pantau' AND pada < ?").run(now - 120_000);
  const rows = db.prepare("SELECT * FROM noid_kertas WHERE (status = 'aktif') OR (status = 'pantau' AND arm = 'n_p50') ORDER BY COALESCE(terakhir_pada, 0) LIMIT ?").all(maks) as Array<{
    id: number; arm: ArmNoid; ca: string; pada: number; p0: number; status: string; harga_masuk: number | null; q_token_raw: string | null; puncak_x: number | null }>;
  let n = 0;
  for (const r of rows) {
    n++;
    const a = ARM_NOID[r.arm];
    if (r.status === "pantau") {
      if (now > r.pada + a.jendelaDtk * 1000) {
        db.prepare("UPDATE noid_kertas SET status = 'tidak_terisi', alasan = ? WHERE id = ?").run(`tidak turun ${a.turun * 100} % dari quote pertama dalam ${a.jendelaDtk / 60} mnt`, r.id);
        continue;
      }
      const q = await deps.beli(r.ca, modal);
      db.prepare("UPDATE noid_kertas SET n_quote = n_quote + 1, terakhir_pada = ?, q_gagal = COALESCE(?, q_gagal) WHERE id = ?").run(now, q.gagal, r.id);
      if (q.harga && q.raw && q.harga <= r.p0 * (1 - a.turun)) masukkan(r.id, { harga: q.harga, raw: q.raw }, now);
      continue;
    }
    if (!r.q_token_raw || !r.harga_masuk) continue;
    const q = await deps.jual(r.ca, r.q_token_raw);
    if (!q.harga) {
      db.prepare("UPDATE noid_kertas SET n_quote = n_quote + 1, terakhir_pada = ?, q_gagal = ? WHERE id = ?").run(now, q.gagal, r.id);
      continue;
    }
    const x = q.harga / r.harga_masuk;
    db.prepare("UPDATE noid_kertas SET n_quote = n_quote + 1, terakhir_pada = ?, sukses_pada = ?, q_gagal = NULL, harga_terakhir = ?, puncak_x = MAX(COALESCE(puncak_x, 0), ?) WHERE id = ?").run(now, now, q.harga, x, r.id);
    if (x >= a.tpX) db.prepare("UPDATE noid_kertas SET status = 'tutup', harga_keluar = ?, keluar_pada = ?, alasan = ? WHERE id = ?").run(q.harga, now, `TP ${a.tpX}×`, r.id);
  }
  return n;
}

/** Ringkasan per arm untuk /ujikertas (kontrak paper v2, sama dengan riset new pair):
 *  - TERREALISASI (tutup) terpisah dari BELUM TERREALISASI (aktif, mark = quote jual SUKSES ≤ 30 mnt, tanpa kegagalan sesudahnya);
 *    mark basi / quote gagal / belum pernah di-quote = UNKNOWN (dihitung terpisah, tidak masuk angka belum terealisasi maupun praregistrasi),
 *    dinilai 0 pada baris STRES.
 *  - Biaya: bersihPaper (konservatif GMGN, fungsi yang sama dengan rekening) + baris praregistrasi bersihPraReg (biaya Jupiter
 *    (x·0,9875²·5 − 0,004)/5 − 1, satu-satunya rumus di wa-noid-24sep.md).
 *  - Rekening $50/10 slot DIPUTAR ULANG KRONOLOGIS (putarRekening) dan hanya DILAPORKAN: aturan noid dibekukan sebelum data tanpa batas kas,
 *    jadi entri tetap dibuka; baris ini menyebut berapa entri yang TIDAK akan terdanai oleh rekening $50. */
export function ringkasNoidKertas(nowMs = Date.now()): string {
  const cfg = getConfig().ujiKertas;
  const rows = getDb().prepare("SELECT arm, status, harga_masuk, harga_keluar, harga_terakhir, sukses_pada, q_gagal, masuk_pada, keluar_pada FROM noid_kertas").all() as Array<{ arm: ArmNoid; status: string;
    harga_masuk: number | null; harga_keluar: number | null; harga_terakhir: number | null; sukses_pada: number | null; q_gagal: string | null; masuk_pada: number | null; keluar_pada: number | null }>;
  if (!rows.length) return `\n<b>Paper noid</b> (WA, ${cfg.noid.aktif ? "aktif" : "mati"}): belum ada call.`;
  const m = cfg.modalUsd;
  const baris = [`\n<b>Paper noid</b> (WA Moonchad, $${m}/call, quote Jupiter, kontrak paper v2; sampai ${new Date(cfg.noid.sampaiMs + 7 * 3_600_000).toISOString().slice(5, 16).replace("T", " ")} WIB)`];
  for (const arm of Object.keys(ARM_NOID) as ArmNoid[]) {
    const a = rows.filter((r) => r.arm === arm);
    const st: Record<string, number> = {};
    for (const r of a) st[r.status] = (st[r.status] ?? 0) + 1;
    let real = 0, realPra = 0, belum = 0, belumPra = 0, stres = 0, unknown = 0;
    const kronologi: Array<{ masuk: number; keluar: number | null; nilaiKeluar: number | null }> = [];
    for (const r of a) {
      if (!r.harga_masuk || (r.status !== "aktif" && r.status !== "tutup")) continue;
      if (r.status === "tutup") {
        const x = r.harga_keluar! / r.harga_masuk;
        const v = m * bersihPaper(x) - m;
        real += v; stres += v; realPra += m * bersihPraReg(x) - m;
        kronologi.push({ masuk: r.masuk_pada ?? 0, keluar: r.keluar_pada ?? r.masuk_pada ?? 0, nilaiKeluar: m * bersihPaper(x) });
        continue;
      }
      kronologi.push({ masuk: r.masuk_pada ?? 0, keluar: null, nilaiKeluar: null });
      const segar = !!r.harga_terakhir && r.sukses_pada !== null && !r.q_gagal && nowMs - r.sukses_pada <= 30 * 60_000;
      stres += m * bersihPaper(segar ? r.harga_terakhir! / r.harga_masuk : 0) - m;
      if (!segar) { unknown++; continue; }
      const x = r.harga_terakhir! / r.harga_masuk;
      belum += m * bersihPaper(x) - m;
      belumPra += m * bersihPraReg(x) - m;
    }
    const k = putarRekening(kronologi, REKENING_BAKU, m);
    baris.push(`${arm} (TP ${ARM_NOID[arm].tpX}×): ${a.length} call · ${Object.entries(st).map(([kk, v]) => `${kk} ${v}`).join(", ")} · terealisasi $${real.toFixed(2)} · belum terealisasi (mark segar) $${belum.toFixed(2)}${unknown ? ` · ${unknown} UNKNOWN (mark basi/gagal)` : ""} · stres $${stres.toFixed(2)} · biaya Jupiter praregistrasi: terealisasi $${realPra.toFixed(2)}, belum $${belumPra.toFixed(2)} · rekening $50 kronologis: ${k.terdanai} terdanai${k.tidakTerdanai ? `, ${k.tidakTerdanai} TIDAK TERDANAI` : ""}, slot maks ${k.slotMaks}`);
  }
  return baris.join("\n");
}
