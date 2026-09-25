// TANGGA PILIHAN PEMILIK (25 Sep 2026 malam) — pemilik: "saat ini karena modal kecil aku maunya kamu bisa ambil posisi di support dulu
// untuk conviction yang kupilih". Token DIPILIH PEMILIK lewat Telegram `/uji20 <CA> [chain]` (bukan kartu conviction otomatis —
// backtest 25 Sep: siklus S/R pada semua kartu conviction rugi, nilai metode ada pada pemilihan token). Bot lalu:
//   1. membaca harga/MC & lilin (tanggaLive.resolusiSr, bawaan 1H) → zona SUPPORT (belajar/levelSupport.ts, parameter baku);
//   2. membuat baris tangga_kol sumber "pemilik" (porsi DCA 10/20/70, berlaku 7 hari) — paper mengisi level saat harga menyentuh,
//      live TJ (dagang/liveTj.ts) membeli level yang baru terisi bila saklar menyala;
//   3. mengirim kartu 🪜 RENCANA (support tempat beli, resistance tempat jual) ke chat utama.
// Tanpa zona support / lilin kurang → TIDAK ada tangga, alasannya dikembalikan apa adanya (tidak ada level karangan).
import type { Chain } from "../collectors/types.js";
import { fetchTokenInfo } from "../collectors/gmgnOpen.js";
import { getConfig } from "../config.js";
import { kirimRencanaTj } from "../dagang/liveTj.js";
import { levelSupport, type DepsLevelSr } from "./levelSupport.js";
import { adaTanggaAktif, tambahTanggaKol } from "./tanggaKol.js";
import { logger } from "../util/logger.js";

export const SUMBER_PEMILIK = "pemilik";
const RE_EVM = /^0x[0-9a-fA-F]{40}$/, RE_SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** FUNGSI MURNI: chain dari bentuk alamat (+ pilihan eksplisit untuk EVM). null = bukan alamat. */
export function chainDariCa(ca: string, pilihan?: string): Chain | null {
  if (RE_SOL.test(ca)) return "solana";
  if (!RE_EVM.test(ca)) return null;
  const p = (pilihan ?? "").toLowerCase();
  return p === "bsc" || p === "base" || p === "arc" ? p : "robinhood";
}

export interface HasilTanggaPemilik { ok: boolean; pesan: string; levelMc?: number[]; porsi?: number[] }

/** Buat tangga pilihan pemilik + kartu RENCANA. `deps` = lilin/harga tiruan untuk uji; `simbolUji` melewati GMGN token info. */
export async function buatTanggaPemilik(
  o: { ca: string; chainPilihan?: string; catatan: string; nowMs?: number },
  deps: Partial<DepsLevelSr> = {},
  simbolUji?: string | null,
): Promise<HasilTanggaPemilik> {
  const now = o.nowMs ?? Date.now();
  const chain = chainDariCa(o.ca.trim(), o.chainPilihan);
  if (!chain) return { ok: false, pesan: "bukan alamat token (Solana base58 atau EVM 0x…)" };
  const tl = getConfig().tanggaLive;
  if (!tl.chains.includes(chain)) return { ok: false, pesan: `chain ${chain} tidak ada di tanggaLive.chains (${tl.chains.join("/") || "kosong"})` };
  if (adaTanggaAktif(SUMBER_PEMILIK, chain, o.ca)) return { ok: false, pesan: "tangga pilihan pemilik untuk token ini masih aktif" };
  try {
    const h = await levelSupport({ chain, ca: o.ca, waktuMs: now }, deps);
    if (!h.ok) return { ok: false, pesan: `tidak ada tangga — ${h.alasan}` };
    let simbol: string | null = simbolUji ?? null;
    if (simbolUji === undefined) { try { { const raw = ((await fetchTokenInfo(chain, o.ca, 60_000))?.raw ?? {}) as Record<string, unknown>; simbol = typeof raw.symbol === "string" ? raw.symbol : null; } } catch { simbol = null; } }
    const ok = tambahTanggaKol({ sumber: SUMBER_PEMILIK, chain, ca: o.ca, simbol, levelMc: h.levelMc, porsi: h.porsi, mcAwal: h.mc, berlakuHari: 7, catatan: `${o.catatan} · ${h.teks}`, nowMs: now });
    if (!ok) return { ok: false, pesan: "tambahTanggaKol menolak (sudah ada / galat)" };
    logger.info({ ca: o.ca, chain, level: h.levelMc.map((x) => Math.round(x)), porsi: h.porsi }, `tangga pemilik dibuat — ${h.teks}`);
    await kirimRencanaTj({ chain, ca: o.ca, sym: simbol, harga: h.harga, mcKini: h.mc, alasan: o.catatan, levelMc: h.levelMc, porsi: h.porsi, berlakuHari: 7, nLilin: h.nLilin, semuaZona: h.semuaZona, tf: h.tf });
    return { ok: true, pesan: h.teks, levelMc: h.levelMc, porsi: h.porsi };
  } catch (err) {
    logger.warn({ err: String(err), ca: o.ca }, "tangga pemilik gagal");
    return { ok: false, pesan: `galat: ${String(err).slice(0, 160)}` };
  }
}
