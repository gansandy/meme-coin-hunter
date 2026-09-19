// PIPA FASE 2 — T4 RUNNER DETECTION (PIPA-RD-1, 19 Sep 2026). Urutan pemilik: STANDARD CHECK → DEEP ANALYSIS → RUNNER
// DETECTION (berkas ini: 8 cek mikro + skor entry per chain) → READY ENTRY → RUNNER STATE (pasca-entry, BELUM dikerjakan).
//
// • Mengambil token `PLAN` / `T4_ANTRE` (lolos T0–T3). Token TIDAK "sekali lewat": dievaluasi ulang tiap `intervalMenit`
//   (5) selama ≤ `jendelaJam` (6) sejak PLAN; tiap evaluasi = satu baris `pipa_rd` (deret skor as-of → AKSELERASI, hanya
//   antar-snapshot dengan himpunan komponen & cakupan SAMA) + nilai mentah SEMUA cek ke `pipa_nilai` (tahap 'T4').
// • Klaim ber-ID seperti tahap lain (`corong.klaim`): hasil hanya diterima bila `klaim_id` masih milik pemanggil; kartu
//   HANYA sesudah hasil diterima. ≤ `maksToken` (8) token dipantau sekaligus, `setImmediate` antar token, AbortSignal.
// • Aksi ≥ VALID_ENTRY (skor ≥ 75, cakupan ≥ 60 %, komponen wajib terukur) → status `SIAP` + kartu 📐 READY ENTRY yang
//   sesungguhnya + antre paper PA (`paperPa.ts`). 65–<75 = label "small probe" TANPA posisi. UNKNOWN ≠ lolos.
// • Tanpa posisi live, tanpa order. Modul beku hanya dipanggil.
// • PIPA-RD-2 (19 Sep malam, kasus $Wire): di atas skor ada VETO (reclaim BREAKDOWN → maks WATCH; BUKAN_ABSORPSI + DISTRIBUSI
//   → REJECT; MC di bawah invalidasi T3 → REJECT) dan SYARAT ★5 (READY ENTRY = ≥ 3 LOLOS, 0 GAGAL, ≤ 1 ❔) — `skorMasuk.
//   gerbangBintang5`. Kartu menampilkan nilai + bukti tiap cek, hitungan ★5, kontribusi komponen, veto, alasan aksi. Deret
//   akselerasi & "kartu terakhir" HANYA dari baris ber-`versi_aturan` sama (RD-1 tidak dicampur). Antre PA lama dibiarkan.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import type { Skenario } from "../belajar/penulisRencana.js";
import { yieldLoop } from "./alphaMasuk.js";
import { catatGalat, coba, klaim, type BarisPipa } from "./corong.js";
import { barisKodeStatus, kirimKartuPipa, type TopikPipa } from "./kartu.js";
import { cekAbsorpsi } from "./mikro/absorpsi.js";
import { cekReclaim } from "./mikro/reclaim.js";
import { cekEfisiensiTurun, periodeDariBin } from "./mikro/efisiensiTurun.js";
import { cekReakumulasi } from "./mikro/reakumulasi.js";
import { cekMemoriWallet } from "./mikro/memoriWallet.js";
import { cekRotasiWallet } from "./mikro/rotasiWallet.js";
import { cekMigrasiLikuiditas } from "./mikro/migrasiLikuiditas.js";
import { cekVolumeAgregat, cekVolumeTanpaHarga } from "./mikro/volumeTanpaHarga.js";
import type { BinArus } from "../keputusan/arusBin.js";
import type { JendelaEfektif } from "./arusPenuh.js";
import { EFEKTIF } from "./arusPenuh.js";
import { likuiditasDasar, memoriPasar, nilaiKonsentrasiRute, trenHolder, type HasilPelengkap, type KodePelengkap } from "./mikro/pelengkap.js";
import { alatKumpulBaku, kumpulMikro, pangkasPipaPool, type AlatKumpul, type DataMikro } from "./mikro/kumpul.js";
import { pangkasTrade } from "./arusPenuh.js";
import { berkode, takTerukur, URUTAN_MIKRO, type HasilMikro, type KodeMikro } from "./mikro/tipe.js";
import { akselerasiSkor, BOBOT_BAKU, gerbangBintang5, hitungLads, hitungSkorEntry, penaltiResponsHarga, URUTAN_AKSI, VERSI_RD, type AkselerasiRd, type AksiEntry, type HasilLads, type HasilSkorEntry, type KonteksGerbang, type SumberKomponen, type TitikSkorRd } from "./skorMasuk.js";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean => !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const STATUS_T4_JALAN = "T4_JALAN";
export const STATUS_SIAP = "SIAP";
export const STATUS_T4_HABIS = "T4_HABIS";
const STATUS_PANTAU = ["PLAN", "T4_ANTRE"];

// ═══════════════════════════ 1. Evaluasi MURNI ═══════════════════════════
export interface HasilRd { mikro: Record<KodeMikro, HasilMikro>; pelengkap: Record<KodePelengkap, HasilPelengkap>; skor: HasilSkorEntry; lads: HasilLads }

/** DataMikro → 8 cek + pelengkap + skor entry + LADS. Murni; `d` boleh memuat data masa depan (tiap cek memotong ≤ asOf). */
export function nilaiRunnerDetection(d: DataMikro, bobot?: Record<string, Record<string, number>> | null, konteks: KonteksGerbang = {}): HasilRd {
  const asOf = d.asOf; const evm = d.chain !== "solana";
  const periode = periodeDariBin(d.bin15, d.seri, asOf);
  // PIPA-RD-3 (ARUS-2): cek arus dihitung dari bin BAKU dulu; HANYA bila bin baku tidak terliput (token ramai: 300 trade Gecko < jendela)
  // dipakai JENDELA EFEKTIF (transaksi lengkap, ≥ 5 mnt & ≥ 100 trade) berlabel di bukti; kurang dari itu → WARMING_UP + perkiraan siap.
  const ef = pakaiEfektif(d);
  const volBaku = ef(cekVolumeTanpaHarga({ asOf, bin: d.bin15, seri: d.seri, tier: d.tier }), 120, (bin) => cekVolumeTanpaHarga({ asOf, bin, seri: d.seri, tier: d.tier }));
  const volAgregat = volBaku.nilai === null && KODE_KURANG.has(volBaku.status ?? "") && d.agregat ? cekVolumeAgregat({ asOf, agregat: d.agregat, seri: d.seri }) : null;
  const mikro: Record<KodeMikro, HasilMikro> = {
    absorpsi: ef(cekAbsorpsi({ asOf, bin: d.bin5, seri: d.seri, pembeli: d.pembeli }), 35, (bin) => cekAbsorpsi({ asOf, bin, seri: d.seri, pembeli: d.pembeli })),
    reclaim: cekReclaim({ asOf, lilin: d.lilin, bin: d.bin15 }),
    efisiensiTurun: ef(cekEfisiensiTurun({ asOf, periode }), 120, (bin) => cekEfisiensiTurun({ asOf, periode: periodeDariBin(bin, d.seri, asOf) })),
    reakumulasi: ef(cekReakumulasi({ asOf, lilin: d.lilin, seri: d.seri, periode, bin: d.bin15, tier: d.tier }), 120, (bin) => cekReakumulasi({ asOf, lilin: d.lilin, seri: d.seri, periode: periodeDariBin(bin, d.seri, asOf), bin, tier: d.tier }), EFEKTIF.minMenitReakumulasi),
    memoriWallet: cekMemoriWallet({ asOf, pembeli: d.pembeli }),
    rotasiWallet: ef(cekRotasiWallet({ asOf, bin: d.bin15, seri: d.seri, pemegangLama: d.pemegangLama, tier: d.tier }), 120, (bin) => cekRotasiWallet({ asOf, bin, seri: d.seri, pemegangLama: d.pemegangLama, tier: d.tier })),
    migrasiLikuiditas: d.chain === "solana"
      ? berkode("NOT_APPLICABLE", takTerukur("migrasiLikuiditas", asOf, "tidak berlaku di Solana (pemilik: Robinhood & BSC, juga Arc)", {}, "TAK_BERLAKU"))
      : cekMigrasiLikuiditas({ asOf, ca: d.ca, evm, lalu: d.potretLalu, kini: d.potretKini }),
    volumeTanpaHarga: volAgregat && volAgregat.nilai !== null ? volAgregat : volBaku,
  };
  const pelengkap: Record<KodePelengkap, HasilPelengkap> = {
    likuiditasDasar: likuiditasDasar(d.seri, asOf), trenHolder: trenHolder(d.seri, asOf), memoriPasar: memoriPasar(d.lilin, asOf),
    konsentrasiRute: nilaiKonsentrasiRute(d.potretKini?.pool.filter((p) => (evm ? p.baseToken.toLowerCase() === d.ca.toLowerCase() : p.baseToken === d.ca)) ?? null),
  };
  const nilai: Partial<Record<SumberKomponen, number | null>> = {};
  for (const k of Object.keys(mikro) as KodeMikro[]) nilai[k] = mikro[k].nilai;
  for (const k of Object.keys(pelengkap) as KodePelengkap[]) nilai[k] = pelengkap[k].nilai;
  const mcKini = konteks.mcKini ?? mcAsOf(d);
  const dariAgregat = new Set((Object.keys(mikro) as KodeMikro[]).filter((k) => mikro[k].mentah["sumber"] === "agregat"));
  const skor = gerbangBintang5(tandaiArusAgregat(tandaiArusParsial(hitungSkorEntry(d.chain, nilai, bobot), !!d.arusParsial), dariAgregat), mikro, { ...konteks, mcKini });
  const lads = hitungLads({
    demand: mikro.absorpsi.nilai, liquidity: mikro.migrasiLikuiditas.nilai ?? pelengkap.likuiditasDasar.nilai, smartWalletQuality: mikro.memoriWallet.nilai,
    walletRotation: mikro.rotasiWallet.nilai, runnerMemory: pelengkap.memoriPasar.nilai, volumeEfficiency: mikro.volumeTanpaHarga.nilai,
  }, penaltiResponsHarga(mikro.efisiensiTurun.mentah));
  return { mikro, pelengkap, skor, lads };
}

/** Status cek yang berarti "data arus kurang" (BUKAN "pola tidak ada") — hanya ini yang boleh dicoba ulang dengan jendela efektif/agregat. */
export const KODE_KURANG: ReadonlySet<string> = new Set(["FETCH_FAILED", "PARTIAL_COVERAGE", "WARMING_UP"]);
type HitungUlang = (bin: BinArus[]) => HasilMikro;
/**
 * Pembungkus jendela efektif. `baku` TERUKUR → dikembalikan apa adanya (jendela efektif tidak pernah "memilih jawaban"). `baku` ❔ karena
 * data kurang DAN sumber arus = Gecko yang jendela bakunya belum penuh → hitung ulang pada bin efektif; hasil terukur diberi label
 * jendela di bukti + `mentah.jendelaEfektif`, cakupan ≤ porsi jendela baku yang benar-benar terliput. Tidak ada jendela efektif →
 * status WARMING_UP + perkiraan siap (nilai TETAP null — UNKNOWN ≠ lolos).
 */
export function pakaiEfektif(d: DataMikro): (baku: HasilMikro, jendelaBakuMenit: number, hitung: HitungUlang, minMenit?: number) => HasilMikro {
  const st = d.efektif ?? null; const je: JendelaEfektif | null = st?.efektif ?? null;
  const bakuKurang = !!st && !d.arusParsial && !(d.cakupanArus?.penuh && d.cakupanArus5?.penuh);
  return (baku, jendelaBakuMenit, hitung, minMenit = 0) => {
    if (baku.nilai !== null || !bakuKurang || !KODE_KURANG.has(baku.status ?? "")) return baku;
    if (je && je.menit >= minMenit) {
      const h = hitung(je.bin);
      if (h.nilai !== null) return { ...h, cakupan: Math.min(h.cakupan, Math.round(Math.min(1, je.menit / jendelaBakuMenit) * 100) / 100), bukti: `[${je.label}] ${h.bukti}`.slice(0, 260), mentah: { ...h.mentah, jendelaEfektif: { menit: je.menit, nTrade: je.nTrade, binDetik: je.panjangBinMs / 1000, dari: je.dari, sampai: je.sampai, jendelaBakuMenit } } };
      return { ...baku, mentah: { ...baku.mentah, jendelaEfektifDicoba: { menit: je.menit, nTrade: je.nTrade, alasan: h.bukti } } };
    }
    if (!je && st) return { ...baku, status: "WARMING_UP", bukti: `${baku.bukti} · WARMING_UP: ${st.alasan ?? "jendela arus belum cukup"}${st.siapDalamMenit ? `, perkiraan siap ≈ ${st.siapDalamMenit} mnt` : ""}`.slice(0, 260), mentah: { ...baku.mentah, warmingUp: { alasan: st.alasan, siapDalamMenit: st.siapDalamMenit } } };
    return baku;
  };
}

/** MC as-of = penutupan lilin 15 m TERTUTUP terakhir (≤ asOf). */
export function mcAsOf(d: DataMikro): number | null {
  const l = d.lilin.filter((c) => c.ts + 900_000 <= d.asOf && c.close > 0);
  return l.length ? l[l.length - 1]!.close : null;
}
/** SL skenario T3 yang DIAMBIL (bahan veto INVALIDASI_T3). */
export const slSkenarioDiambil = (sk: ReadonlyArray<Skenario> | null | undefined): number[] => (sk ?? []).filter((x) => x.ambil && x.tp.length > 0 && x.entry > x.sl).map((x) => x.sl);

/** Komponen ARUS wajib per kelas bobot — tape parsial boleh TAMPIL tetapi tidak memenuhi syarat wajib (PIPA-RS-1). */
export const KOMPONEN_ARUS: Record<string, string> = { solana: "buySellFlow", bsc: "buySellFlow", robinhood: "volumeTvlEfficiency" };
export function tandaiArusParsial(s: HasilSkorEntry, parsial: boolean): HasilSkorEntry {
  if (!parsial) return s;
  const nama = KOMPONEN_ARUS[s.kelas]!;
  const wajibHilang = s.wajibHilang.includes(nama) ? s.wajibHilang : [...s.wajibHilang, nama];
  return { ...s, aksi: "UNKNOWN", vonis: "UNKNOWN", wajibHilang, alasan: `komponen WAJIB ${nama} hanya dari arus PARSIAL (tape wallet terpantau) — tidak memenuhi syarat; skor ${s.skor ?? "❔"} TIDAK boleh menjadi aksi` };
}

/** Komponen ARUS wajib yang nilainya HANYA berasal dari cek bersumber AGREGAT (tanpa transaksi/wallet) = tidak memenuhi syarat wajib. */
export function tandaiArusAgregat(s: HasilSkorEntry, dariAgregat: ReadonlySet<string>): HasilSkorEntry {
  if (!dariAgregat.size) return s;
  const nama = KOMPONEN_ARUS[s.kelas]!; const k = s.komponen.find((x) => x.nama === nama);
  const terukur = k?.sumber.filter((x) => x.nilai !== null) ?? [];
  if (!k || !terukur.length || !terukur.every((x) => dariAgregat.has(x.kode))) return s;
  const wajibHilang = s.wajibHilang.includes(nama) ? s.wajibHilang : [...s.wajibHilang, nama];
  return { ...s, aksi: "UNKNOWN", vonis: "UNKNOWN", wajibHilang, alasan: `komponen WAJIB ${nama} hanya terisi dari AGREGAT volume (tanpa transaksi/wallet) — tidak memenuhi syarat; skor ${s.skor ?? "❔"} TIDAK boleh menjadi aksi` };
}

/**
 * PENGAMAN RUNTIME: bobot config ≠ bobot BEKU PIPA-RD-1 → galat dicatat + bobot BEKU yang dipakai (tidak diam-diam).
 * Mengembalikan bobot yang boleh dipakai dan daftar selisih (kosong = sama).
 */
export function bobotRdSah(cfg: Record<string, Record<string, number>> | null | undefined): { bobot: Record<string, Record<string, number>>; selisih: string[] } {
  const selisih: string[] = [];
  for (const [kelas, baku] of Object.entries(BOBOT_BAKU)) {
    const c = cfg?.[kelas];
    if (!c) { selisih.push(`${kelas}: tidak ada di config`); continue; }
    for (const k of new Set([...Object.keys(baku), ...Object.keys(c)])) if ((baku as Record<string, number>)[k] !== c[k]) selisih.push(`${kelas}.${k}: config ${c[k] ?? "—"} ≠ beku ${(baku as Record<string, number>)[k] ?? "—"}`);
  }
  return { bobot: BOBOT_BAKU, selisih };
}

// ═══════════════════════════ 2. Kartu ═══════════════════════════
const NAMA_PELENGKAP: Record<KodePelengkap, string> = { likuiditasDasar: "likuiditas dasar", trenHolder: "tren holder", memoriPasar: "memori pasar", konsentrasiRute: "konsentrasi rute" };
const IKON: Record<HasilMikro["vonis"], string> = { LOLOS: "✅", WASPADA: "⚠️", GAGAL: "❌", UNKNOWN: "❔" };
const ikonCek = (m: HasilMikro): string => (m.status === "NOT_APPLICABLE" ? "➖" : IKON[m.vonis]);
/** Baris ringkas kode status seluruh cek mikro + pelengkap (kartu RD & READY ENTRY). */
export function barisKodeRd(h: HasilRd): string[] {
  const b = barisKodeStatus([...URUTAN_MIKRO.map((k) => ({ nama: `#${h.mikro[k].nomor}`, status: h.mikro[k].status ?? null })), ...(Object.keys(h.pelengkap) as KodePelengkap[]).map((k) => ({ nama: NAMA_PELENGKAP[k], status: h.pelengkap[k].status ?? null }))]);
  return b ? [b] : [];
}
const NAMA_AKSI: Record<AksiEntry, string> = { UNKNOWN: "❔ UNKNOWN (bukan lolos)", REJECT: "⛔ REJECT", WATCH: "👀 WATCH", SMALL_PROBE: "🧪 SMALL PROBE (label saja, tanpa posisi)", VALID_ENTRY: "✅ VALID ENTRY", HIGH_CONVICTION: "🔥 HIGH CONVICTION" };

/** Satu cek = ikon vonis + NILAI + label + bukti angka. ❔ selalu membawa PENYEBAB (bukti cek tak terukur = "❔ <alasan>"). */
function barisCek(m: HasilMikro): string {
  const bukti = m.vonis === "UNKNOWN" && !m.bukti.startsWith("❔") ? `❔ ${m.bukti}` : m.bukti;
  return `${ikonCek(m)} ${"★".repeat(m.bintang)} #${m.nomor} ${m.nama} [${m.nilai ?? "❔"}] ${m.label}${m.status ? ` ‹${m.status}›` : ""}\n   ${esc(bukti)}`;
}
/** Komponen berbobot + KONTRIBUSI ke skor (bobot × nilai ÷ bobot terukur) + sumbernya. */
function barisKomponen(s: HasilSkorEntry): string[] {
  const terukur = s.komponen.filter((k) => k.nilai !== null && k.bobot > 0).reduce((a, k) => a + k.bobot, 0);
  return s.komponen.map((k) => {
    const sumber = k.sumber.map((x) => `${x.kode} ${x.nilai === null ? "❔" : Math.round(x.nilai)}`).join(", ");
    return k.nilai === null ? `• ${k.nama}${k.wajib ? "*" : ""} (bobot ${k.bobot}): ❔ tidak terukur — ${sumber}`
      : `• ${k.nama}${k.wajib ? "*" : ""} ${Math.round(k.nilai)} × bobot ${k.bobot} → +${(k.bobot * k.nilai / (terukur || 1)).toFixed(1)}  (${sumber})`;
  });
}
function barisGerbang(s: HasilSkorEntry): string[] {
  const b = s.bintang5;
  return [
    ...(b ? [`★5: ${b.teks}${b.gagal.length ? `  (GAGAL: ${b.gagal.join(", ")})` : ""}${b.unknown.length ? `  (❔: ${b.unknown.join(", ")})` : ""} — syarat READY ENTRY ≥ 3 LOLOS · 0 GAGAL · ≤ 1 ❔`] : []),
    ...(s.veto?.length ? s.veto.map((v) => `🚫 VETO ${v.kode} (maks ${v.maks}): ${esc(v.alasan)}`) : ["Veto aktif: tidak ada"]),
    `Alasan aksi: ${esc(s.alasan)}${s.aksiSkor && s.aksiSkor !== s.aksi ? ` [dari skor saja: ${s.aksiSkor}]` : ""}`,
  ];
}

export function kartuRunnerDetection(t: { symbol: string | null; chain: string; ca: string }, h: HasilRd, ak: AkselerasiRd, sumberArus: string | null): string {
  const s = h.skor;
  const baris = [
    `🏃 <b>RUNNER DETECTION</b> — $${esc(t.symbol ?? "?")} (${t.chain})`,
    `<code>${esc(t.ca)}</code>`,
    `Skor ${s.skor ?? "❔"}${ak.arah ? ` ${ak.arah}${ak.delta !== null ? ` (${ak.delta >= 0 ? "+" : ""}${ak.delta})` : ""}` : ""} · cakupan ${s.cakupanPct} % · ${NAMA_AKSI[s.aksi]}`,
    ...(ak.deret.length >= 2 ? [`Deret sebanding: ${ak.deret.slice(-5).join(" → ")}`] : ak.catatan && ak.arah === null ? [`Arah: ❔ ${ak.catatan}`] : []),
    ...barisGerbang(s),
    "",
    ...URUTAN_MIKRO.map((k) => barisCek(h.mikro[k])),
    "",
    ...barisKodeRd(h),
    `Pelengkap: ${(Object.keys(h.pelengkap) as KodePelengkap[]).map((k) => { const p = h.pelengkap[k]; return `${NAMA_PELENGKAP[k]} [${p.nilai ?? "❔"}${p.tanpaSinyal ? " tanpa sinyal" : ""}] ${esc(p.bukti)}`; }).join(" · ")}`,
    "",
    `Komponen ${s.kelas} (* wajib) → skor ${s.skor ?? "❔"}:`,
    ...barisKomponen(s),
    `LADS v2 ${h.lads.lads ?? "❔"} (dasar ${h.lads.dasar ?? "❔"} − penalti ${h.lads.pengurang.toFixed(1)}; cakupan ${h.lads.cakupanPct} %)`,
    `Arus: ${esc(sumberArus ?? "❔ tidak ada")} · ${VERSI_RD} · skor ABSOLUT (titik awal walk-forward), BUKAN probabilitas`,
  ];
  return baris.join("\n").slice(0, 4000);
}

export interface SkenarioTerpilih extends Skenario { alasanPilih: string }
/** Skenario T3 terpilih untuk antre: `ambil`, SL masih di bawah MC kini, R:R tertinggi (seri → MAJOR dulu). */
export function pilihSkenario(skenario: ReadonlyArray<Skenario>, mcKini: number | null): SkenarioTerpilih | null {
  const layak = skenario.filter((s) => s.ambil && s.tp.length > 0 && s.entry > s.sl && (mcKini === null || mcKini > s.sl));
  if (!layak.length) return null;
  const p = [...layak].sort((a, b) => (b.rr ?? 0) - (a.rr ?? 0) || Number(b.major) - Number(a.major))[0]!;
  return { ...p, alasanPilih: `R:R tertinggi di antara ${layak.length} skenario layak${p.major ? " (zona MAJOR)" : ""}` };
}
const uang = (n: number): string => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)} jt` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`);

export function kartuReadyEntry(t: { symbol: string | null; chain: string; ca: string }, h: HasilRd, sk: SkenarioTerpilih | null, modalUsd: number): string {
  const b5 = URUTAN_MIKRO.map((k) => h.mikro[k]).filter((m) => m.bintang === 5);
  const b4 = URUTAN_MIKRO.map((k) => h.mikro[k]).filter((m) => m.bintang !== 5);
  return [
    `📐 <b>READY ENTRY</b> — $${esc(t.symbol ?? "?")} (${t.chain})`,
    `<code>${esc(t.ca)}</code>`,
    `Runner Detection: skor ${h.skor.skor} · ${NAMA_AKSI[h.skor.aksi]} · cakupan ${h.skor.cakupanPct} % · LADS ${h.lads.lads ?? "❔"}`,
    ...barisGerbang(h.skor),
    "",
    "Cek ★5 (penentu):",
    ...b5.map(barisCek),
    ...barisKodeRd(h),
    `Cek ★4: ${b4.map((m) => `${ikonCek(m)} #${m.nomor} [${m.nilai ?? "❔"}] ${m.label}${m.vonis === "UNKNOWN" ? ` (${esc(m.bukti.replace(/^❔\s*/, "").slice(0, 90))})` : ""}`).join(" · ")}`,
    "",
    `Komponen ${h.skor.kelas} (* wajib):`,
    ...barisKomponen(h.skor),
    "",
    sk ? `Rencana T3 skenario ${sk.kode} — ${esc(sk.nama)}\nZona ${uang(sk.zonaLo)}–${uang(sk.zonaHi)} MC · entry ${uang(sk.entry)} · SL ${uang(sk.sl)} · TP ${sk.tp.map(uang).join(" / ")} · R:R ${sk.rr?.toFixed(1) ?? "❔"}\nKonfirmasi: ${esc(sk.konfirmasi)}\n(${esc(sk.alasanPilih)})`
      : "❔ Tidak ada skenario T3 yang masih sah (SL sudah tertembus / rencana tak terbaca) — TANPA antre.",
    "",
    sk ? `🧾 PAPER PA: antre limit tiruan $${modalUsd} di entry — BUKAN order live.` : "",
    `${VERSI_RD} · skor = titik awal walk-forward, BUKAN probabilitas menang.`,
  ].filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n").slice(0, 4000);
}

// ═══════════════════════════ 3. Tick ═══════════════════════════
export interface RingkasTickRd { dievaluasi: number; siap: number; probe: number; unknown: number; habis: number; dilepas: number; ditolakKlaim: number; kartu: number; antre: number; galat: string[]; msMaks: number; panggilanMaks: number }
interface BarisRdLalu { pada: number; skor: number | null; aksi: string; himpunan: string; cakupan_pct: number; kartu: number; versi_aturan: string | null }

/** Perlu kartu? Pertama kali; atau aksi berubah (bolak-balik UNKNOWN↔REJECT diabaikan); atau skor bergeser ≥ `delta` sejak kartu terakhir. */
export function perluKartuRd(kini: { skor: number | null; aksi: AksiEntry }, kartuTerakhir: { skor: number | null; aksi: string } | null, delta: number): boolean {
  if (!kartuTerakhir) return true;
  const diam = new Set(["UNKNOWN", "REJECT"]);
  if (kini.aksi !== kartuTerakhir.aksi && !(diam.has(kini.aksi) && diam.has(kartuTerakhir.aksi))) return true;
  return kini.skor !== null && kartuTerakhir.skor !== null && Math.abs(kini.skor - kartuTerakhir.skor) >= delta;
}

export type KirimKartu = (db: Database.Database, topik: TopikPipa, chain: string, ca: string, teks: string, now: number) => boolean;
const kirimBaku: KirimKartu = (db, topik, chain, ca, teks, now) => kirimKartuPipa(db, topik, chain, ca, teks, now, { tanpaDedup: true });

let jalan = false;

export async function rdTick(now = Date.now(), signal?: AbortSignal, db: Database.Database = getDb(), alat?: AlatKumpul, kirim: KirimKartu = kirimBaku, kumpulFn: typeof kumpulMikro = kumpulMikro): Promise<RingkasTickRd | null> {
  if (!adaTabel(db, "pipa_token") || !adaTabel(db, "pipa_rd")) return null;
  const c = getConfig().pipa; const rd = c.rd;
  const ring: RingkasTickRd = { dievaluasi: 0, siap: 0, probe: 0, unknown: 0, habis: 0, dilepas: 0, ditolakKlaim: 0, kartu: 0, antre: 0, galat: [], msMaks: 0, panggilanMaks: 0 };
  // klaim T4 basi → kembali antre (evaluasi tidak punya efek samping di luar transaksi penutupnya)
  ring.dilepas = aman(() => db.prepare("UPDATE pipa_token SET status = 'T4_ANTRE', klaim_pada = NULL, klaim_id = NULL, diperbarui_pada = ? WHERE status = ? AND klaim_pada < ?").run(now, STATUS_T4_JALAN, now - c.klaimBasiMenit * 60_000).changes, 0);
  // jendela pantau habis
  ring.habis = aman(() => db.prepare(`UPDATE pipa_token SET status = ?, alasan = ?, diperbarui_pada = ? WHERE status IN ('PLAN', 'T4_ANTRE') AND COALESCE(pada_t3, dibuat_pada) < ?`)
    .run(STATUS_T4_HABIS, `Runner Detection: ${rd.jendelaJam} jam tanpa mencapai VALID ENTRY`, now, now - rd.jendelaJam * 3600e3).changes, 0);
  pangkasPipaPool(db, now);

  const aq = coba(db, "rd:antre", () => db.prepare(
    `SELECT id, chain, ca, ca_kunci, token_id, symbol, status, jalur, umur_jam, n_sumber FROM pipa_token WHERE status IN ('PLAN', 'T4_ANTRE') ORDER BY n_sumber DESC, COALESCE(pada_t3, dibuat_pada) LIMIT ?`).all(rd.maksToken) as BarisPipa[]);
  if (!aq.ok) { ring.galat.push(`antre: ${aq.galat}`); return ring; }
  const a = alat ?? await alatKumpulBaku();
  const bs = bobotRdSah(rd.bobot);
  if (bs.selisih.length) { ring.galat.push(`bobot config ≠ beku ${VERSI_RD}`); catatGalat(db, "rd:bobot", new Error(`config.pipa.rd.bobot berbeda dari bobot beku ${VERSI_RD} → bobot BEKU dipakai: ${bs.selisih.slice(0, 6).join("; ")}`), null, null, now); }
  aman(() => pangkasTrade(db, now), 0);
  for (const b of aq.nilai) {
    if (signal?.aborted) break;
    const lalu = aman(() => db.prepare("SELECT pada, skor, aksi, himpunan, cakupan_pct, kartu, versi_aturan FROM pipa_rd WHERE pipa_token_id = ? ORDER BY pada DESC LIMIT 30").all(b.id) as BarisRdLalu[], []);
    if (lalu[0] && now - lalu[0].pada < rd.intervalMenit * 60_000 - 5_000) continue;         // belum waktunya
    if (!STATUS_PANTAU.includes(b.status)) continue;
    const klaimId = klaim(db, b.id, b.status, STATUS_T4_JALAN, now);
    if (klaimId === null) continue;
    const t0 = Date.now();
    let h: HasilRd | null = null; let d: DataMikro | null = null; let galat: string | null = null;
    // rencana T3 (as-of T3) dibaca SEBELUM evaluasi: SL skenario = invalidasi untuk veto INVALIDASI_T3
    const r3 = aman(() => db.prepare("SELECT nilai_json FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T3' ORDER BY id DESC LIMIT 1").get(b.id) as { nilai_json: string } | undefined, undefined);
    const n3 = aman(() => JSON.parse(r3?.nilai_json ?? "null") as { skenario?: Skenario[] } | null, null);
    try {
      const batas = new Promise<never>((_, tolak) => { setTimeout(() => tolak(new Error(`batas ${rd.batasDetikPerToken} dtk per token`)), rd.batasDetikPerToken * 1000).unref?.(); });
      d = await Promise.race([kumpulFn(db, { chain: b.chain, ca: b.ca, tokenId: b.token_id }, now, a, { maksPanggilan: rd.maksPanggilanPerToken, signal }), batas]);
      h = nilaiRunnerDetection(d, bs.bobot, { slSkenario: slSkenarioDiambil(n3?.skenario) });
    } catch (err) { galat = String(err instanceof Error ? err.message : err).slice(0, 200); catatGalat(db, "rd:evaluasi", err, b.chain, b.ca); }
    const ms = Date.now() - t0;
    ring.msMaks = Math.max(ring.msMaks, ms); ring.panggilanMaks = Math.max(ring.panggilanMaks, d?.nPanggilan ?? 0);

    // deret & kartu terakhir HANYA dari versi aturan yang SAMA — skor RD-1 tidak sebanding dengan RD-2
    const seVersi = lalu.filter((r) => r.versi_aturan === VERSI_RD);
    const deret: TitikSkorRd[] = [...seVersi].reverse().map((r) => ({ ts: r.pada, skor: r.skor, himpunan: r.himpunan, cakupanPct: r.cakupan_pct }));
    if (h) deret.push({ ts: now, skor: h.skor.skor, himpunan: h.skor.himpunan, cakupanPct: h.skor.cakupanPct });
    const ak = akselerasiSkor(deret);
    const aksi: AksiEntry = h?.skor.aksi ?? "UNKNOWN";
    const siap = !!h && URUTAN_AKSI.indexOf(aksi) >= URUTAN_AKSI.indexOf("VALID_ENTRY");
    const kartuTerakhir = seVersi.find((r) => r.kartu === 1) ?? null;
    const mauKartu = !!h && perluKartuRd({ skor: h.skor.skor, aksi }, kartuTerakhir, rd.kartuUlangDeltaSkor);

    // READY ENTRY: rencana T3 dari pipa_nilai (as-of T3) + MC kini dari lilin terakhir
    let sk: SkenarioTerpilih | null = null;
    if (siap) {
      const mcKini = d && d.lilin.length ? d.lilin[d.lilin.length - 1]!.close : null;
      sk = pilihSkenario(n3?.skenario ?? [], mcKini);
    }
    const ke = siap ? STATUS_SIAP : "T4_ANTRE";
    const alasan = h ? `RD ${h.skor.skor ?? "❔"} ${aksi} (cakupan ${h.skor.cakupanPct} %; ★5 ${h.skor.bintang5?.teks ?? "❔"}${h.skor.veto?.length ? `; VETO ${h.skor.veto.map((v) => v.kode).join("+")}` : ""})` : `RD gagal: ${galat}`;
    let rdId = 0;
    const selesai = coba(db, "rd:selesai", () => db.transaction(() => {
      const u = db.prepare("UPDATE pipa_token SET status = ?, alasan = ?, klaim_pada = NULL, klaim_id = NULL, diperbarui_pada = ? WHERE id = ? AND status = ? AND klaim_id = ?").run(ke, alasan.slice(0, 400), now, b.id, STATUS_T4_JALAN, klaimId);
      if (u.changes !== 1) return false;
      rdId = Number(db.prepare("INSERT INTO pipa_rd (pipa_token_id, pada, as_of, skor, aksi, aksi_mentah, vonis, cakupan_pct, himpunan, wajib_hilang, lads, arah, delta, n_panggilan, ms, versi_aturan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(b.id, now, now, h?.skor.skor ?? null, aksi, h?.skor.aksiMentah ?? "UNKNOWN", h?.skor.vonis ?? "UNKNOWN", h?.skor.cakupanPct ?? 0, h?.skor.himpunan ?? "", h?.skor.wajibHilang.join(",") ?? null, h?.lads.lads ?? null, ak.arah, ak.delta, d?.nPanggilan ?? 0, ms, VERSI_RD).lastInsertRowid);
      db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, 'T4', ?, ?, ?, ?, ?, ?)")
        .run(b.id, now, now, siap ? "LOLOS" : h?.skor.vonis === "TERUKUR" ? "CATAT" : "UNKNOWN", alasan.slice(0, 400), JSON.stringify(h ? {
          skor: h.skor, lads: h.lads, akselerasi: ak, skenarioTerpilih: sk,
          mikro: Object.fromEntries(URUTAN_MIKRO.map((k) => [k, { nilai: h!.mikro[k].nilai, vonis: h!.mikro[k].vonis, status: h!.mikro[k].status ?? null, label: h!.mikro[k].label, cakupan: h!.mikro[k].cakupan, bukti: h!.mikro[k].bukti, mentah: h!.mikro[k].mentah }])),
          pelengkap: h.pelengkap, sumberArus: d?.sumberArus ?? null, catatan: d?.catatan ?? [], nPanggilan: d?.nPanggilan ?? 0, ms, normalisasi: "absolut, titik awal walk-forward",
        } : { galat, status: "FETCH_FAILED" }), VERSI_RD);
      if (siap && sk && adaTabel(db, "pipa_antre")) {
        const pa = getConfig().pipa.pa;
        const mcKini = d && d.lilin.length ? d.lilin[d.lilin.length - 1]!.close : null;
        const i = db.prepare(`INSERT OR IGNORE INTO pipa_antre (pipa_token_id, chain, ca, ca_kunci, symbol, varian, status, skenario, zona_lo, zona_hi, entry_mc, sl_mc, tp_mc, tp_json, modal_usd, skor, mc_antre, pada_antre, versi_aturan)
          VALUES (?, ?, ?, ?, ?, 'PA', 'ANTRE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(b.id, b.chain, b.ca, b.ca_kunci, b.symbol, sk.kode, sk.zonaLo, sk.zonaHi, sk.entry, sk.sl, sk.tp[0]!, JSON.stringify(sk.tp), pa.modalUsd, h!.skor.skor, mcKini, now, VERSI_RD);
        if (i.changes === 1) ring.antre++;
      }
      return true;
    })(), b.chain, b.ca);
    if (!selesai.ok || !selesai.nilai) { ring.ditolakKlaim++; await yieldLoop(); continue; }
    ring.dievaluasi++;
    if (siap) ring.siap++; else if (aksi === "SMALL_PROBE") ring.probe++; else if (aksi === "UNKNOWN") ring.unknown++;
    // Kartu HANYA sesudah hasil diterima.
    if (h && d && mauKartu && aman(() => kirim(db, "deteksiRunner", b.chain, b.ca, kartuRunnerDetection(b, h!, ak, d!.sumberArus), now), false)) {
      ring.kartu++; aman(() => db.prepare("UPDATE pipa_rd SET kartu = 1 WHERE id = ?").run(rdId), null);
    }
    if (h && siap && aman(() => kirim(db, "siapEntry", b.chain, b.ca, kartuReadyEntry(b, h!, sk, getConfig().pipa.pa.modalUsd), now), false)) ring.kartu++;
    await yieldLoop();
  }
  return ring;
}

/** Job `pipa-rd` (60 dtk): Runner Detection lalu antre/posisi paper PA. */
export async function pipaRdTick(signal?: AbortSignal): Promise<void> {
  const c = getConfig().pipa;
  if (!c.aktif || !c.rd.aktif || jalan) return;
  jalan = true;
  try {
    const r = await rdTick(Date.now(), signal);
    if (r && (r.dievaluasi || r.habis || r.dilepas || r.galat.length)) logger.debug(`PIPA RD: evaluasi ${r.dievaluasi} · SIAP ${r.siap} · probe ${r.probe} · unknown ${r.unknown} · habis ${r.habis} · kartu ${r.kartu} · antre PA ${r.antre} · maks ${r.msMaks} ms/${r.panggilanMaks} panggilan · galat ${r.galat.length}`);
    if (signal?.aborted || !c.pa.aktif) return;
    const m = await import("./paperPa.js");
    // Runner State aktif → posisi TERISI dikelola `runnerState.ts` (TSL struktural + TP parsial), bukan TP1/SL penuh.
    await m.paTick(Date.now(), signal, undefined, undefined, undefined, undefined, c.rs.aktif && c.rs.terapkanPa);
  } catch (err) {
    logger.warn({ err: String(err) }, "pipaRdTick gagal");
  } finally { jalan = false; }
}
