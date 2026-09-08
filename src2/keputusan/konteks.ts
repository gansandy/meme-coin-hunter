import { getConfig, screenerFor, type Config, type ScreenerEfektif } from "../config.js";
import { getPersona, type Persona } from "./persona.js";
import type { Lajur } from "./jenis.js";

// Konteks penilaian: konfigurasi, setelan screener efektif untuk chain ini,
// dan persona yang sedang dipakai. Dibuat sekali per penilaian, dibaca semua gerbang.
export interface Konteks {
  cfg: Config;
  sc: ScreenerEfektif;
  persona: Persona;
  mode: "BAYANGAN" | "AKTIF";
  // Berapa kali berturut-turut token ini berakhir TIDAK_TAHU — dipakai gerbang
  // untuk memutuskan kapan "sementara" harus dianggap "struktural".
  gagalBerturut: number;
  lajur: Lajur;
}

export function buatKonteks(chain: string, mode: "BAYANGAN" | "AKTIF", gagalBerturut = 0, lajur: Lajur = "NORMAL"): Konteks {
  const cfg = getConfig();
  return { cfg, sc: screenerFor(chain), persona: getPersona(cfg.strategi.persona), mode, gagalBerturut, lajur };
}

// GMGN mengirim rasio 0–1 untuk sebagian field dan persen untuk sebagian lain.
// Tanpa penyeragaman, "top-10 17%" tampil sebagai "0.17%". Ambang 1.0 aman:
// rasio kepemilikan tidak pernah > 100%. null/undefined TETAP null (Number(null)
// adalah 0 — jebakan yang pernah membuat field kosong tampil sebagai "0%" = aman).
export function pct(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return n <= 1 ? n * 100 : n;
}

export function angka(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
