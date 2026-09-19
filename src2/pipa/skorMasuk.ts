// PIPA FASE 2 — T5 SKOR ENTRY PER CHAIN + LADS v2 + AKSELERASI (PIPA-RD-1, 19 Sep 2026). MURNI.
//
// • Bobot PER CHAIN dari dokumen pemilik (config `pipa.rd.bobot`, dibekukan di aturanVersi PIPA-RD-1). Robinhood = rata 20
//   ("titik awal" — pemilik hanya memberi lima fokus, bukan angka). Arc memakai tabel Robinhood; chain EVM lain = BSC.
// • PEMETAAN cek mikro → komponen bobot chain EKSPLISIT di bawah: tiap cek mikro masuk TEPAT SATU komponen. Bintang
//   ★5/★4/★2 = kepentingan LAPORAN & urutan tampil — TIDAK dikalikan lagi (kontrak PM A: jangan dihitung dua kali).
// • Komponen hilang TIDAK menaikkan conviction: skor = rata berbobot atas komponen TERUKUR, dilaporkan bersama
//   `cakupanPct` (bobot terukur ÷ bobot total). Cakupan < 60 % ATAU komponen WAJIB hilang → vonis UNKNOWN (aksi UNKNOWN).
// • Skor BUKAN probabilitas. Interval tanpa overlap: s<55 reject · 55≤s<65 watch · 65≤s<75 small probe · 75≤s<85 valid
//   entry · s≥85 high conviction. Nilai ABSOLUT — titik awal walk-forward; normalisasi persentil menyusul (Fase 3).
//
// PIPA-RD-2 (19 Sep 2026 malam, kasus $Wire: skor 76 VALID_ENTRY padahal reclaim = BREAKDOWN & absorpsi = BUKAN_ABSORPSI):
//   1. Robinhood/Arc: komponen `structure` (#2 reclaim + #4 reakumulasi) DITAMBAHKAN dan WAJIB; bobot disusun ulang
//      15/10/15/20/15/25 (titik awal). #1 absorpsi tetap di volumeTvlEfficiency. Semua kelas kini membobot absorpsi & struktur.
//   2. `gerbangBintang5`: VETO keras di atas skor + syarat jumlah cek ★5 untuk aksi ≥ SMALL_PROBE. Skor tinggi TIDAK bisa
//      menutup veto. Ambang (3 LOLOS / 0 GAGAL / ≤ 1 ❔; probe 2 LOLOS / 0 GAGAL) = TITIK AWAL.
//   3. Nilai "gratis" dihapus di sumbernya (memoriWallet proporsional, konsentrasiRute 1 pool = 50, holder datar = 50).
//   Bobot RD-1 dibekukan di `aturanVersi` (PIPA-RD-1, aktif: false); baris lama `pipa_rd` tetap terbaca lewat `versi_aturan`.
import type { KodeMikro, VonisMikro } from "./mikro/tipe.js";
import type { KodePelengkap } from "./mikro/pelengkap.js";

// PIPA-RD-3 (20 Sep 2026, ARUS-2): rumus, bobot, ambang, veto, syarat ★5 SAMA dengan RD-2. Yang berubah = dari data apa cek ARUS dihitung
// (jendela efektif token ramai, agregat volume untuk #8, USD rh_swap ber-quote WETH + cakupan per blok) — lihat aturanVersi PIPA-RD-3.
export const VERSI_RD = "PIPA-RD-3";
export type KelasBobot = "solana" | "bsc" | "robinhood";
export type SumberKomponen = KodeMikro | KodePelengkap;
export type AksiEntry = "REJECT" | "WATCH" | "SMALL_PROBE" | "VALID_ENTRY" | "HIGH_CONVICTION" | "UNKNOWN";

export const kelasBobot = (chain: string): KelasBobot => (chain === "solana" ? "solana" : chain === "robinhood" || chain === "arc" ? "robinhood" : "bsc");

export const BOBOT_BAKU: Record<KelasBobot, Record<string, number>> = {
  // SOLANA "early velocity + wallet quality"
  solana: { liquidity: 15, buySellFlow: 20, walletQuality: 20, holderDistribution: 15, volumeAcceleration: 10, structure: 10, marketMemory: 10 },
  // BSC "liquidity + holder rotation"
  bsc: { liquidityRegime: 25, holderRotation: 20, buySellFlow: 15, volumeExpansion: 15, walletQuality: 10, structure: 10, memory: 5 },
  // ROBINHOOD — lima fokus pemilik + `structure` (RD-2: cek ★5 #2/#4 harus menentukan). TITIK AWAL: flow/efisiensi (memuat ★5
  // #1 & #3) 20, structure (★5 #2 & #4) 25, wallet cohorts (★5 #5) 15, liquidity migration 15, new-wallet behavior 15,
  // route concentration 10 (paling sering "tanpa sinyal": mayoritas token RH hanya punya satu pool).
  robinhood: { liquidityMigration: 15, routeConcentration: 10, walletCohorts: 15, volumeTvlEfficiency: 20, newWalletBehavior: 15, structure: 25 },
};

/** Komponen ← sumber (rata sumber yang TERUKUR). Tiap cek mikro muncul tepat sekali per chain. */
export const PEMETAAN: Record<KelasBobot, Record<string, SumberKomponen[]>> = {
  solana: {
    liquidity: ["likuiditasDasar", "migrasiLikuiditas"], buySellFlow: ["absorpsi", "efisiensiTurun"], walletQuality: ["memoriWallet"],
    holderDistribution: ["rotasiWallet", "trenHolder"], volumeAcceleration: ["volumeTanpaHarga"], structure: ["reclaim", "reakumulasi"], marketMemory: ["memoriPasar"],
  },
  bsc: {
    liquidityRegime: ["migrasiLikuiditas", "likuiditasDasar"], holderRotation: ["rotasiWallet", "trenHolder"], buySellFlow: ["absorpsi", "efisiensiTurun"],
    volumeExpansion: ["volumeTanpaHarga"], walletQuality: ["memoriWallet"], structure: ["reclaim", "reakumulasi"], memory: ["memoriPasar"],
  },
  robinhood: {
    liquidityMigration: ["migrasiLikuiditas", "likuiditasDasar"], routeConcentration: ["konsentrasiRute"], walletCohorts: ["memoriWallet"],
    volumeTvlEfficiency: ["efisiensiTurun", "volumeTanpaHarga", "absorpsi"], newWalletBehavior: ["rotasiWallet"], structure: ["reclaim", "reakumulasi"],
  },
};
/** Robinhood: pelengkap trenHolder & memoriPasar tampil di kartu, tidak berbobot. (RD-1 juga tidak membobot #2/#4 — dicabut di RD-2.) */
export const TANPA_BOBOT: Record<KelasBobot, SumberKomponen[]> = { solana: [], bsc: [], robinhood: ["trenHolder", "memoriPasar"] };

/** Komponen WAJIB terukur sebelum aksi apa pun selain UNKNOWN boleh keluar. */
export const WAJIB: Record<KelasBobot, string[]> = {
  solana: ["buySellFlow", "liquidity", "structure"],
  bsc: ["buySellFlow", "liquidityRegime", "structure"],
  robinhood: ["volumeTvlEfficiency", "liquidityMigration", "structure"],
};
export const CAKUPAN_MIN_PCT = 60;
export const BATAS_AKSI = { watch: 55, probe: 65, valid: 75, high: 85 } as const;

export function aksiDari(skor: number): Exclude<AksiEntry, "UNKNOWN"> {
  return skor < BATAS_AKSI.watch ? "REJECT" : skor < BATAS_AKSI.probe ? "WATCH" : skor < BATAS_AKSI.valid ? "SMALL_PROBE" : skor < BATAS_AKSI.high ? "VALID_ENTRY" : "HIGH_CONVICTION";
}
export const URUTAN_AKSI: AksiEntry[] = ["UNKNOWN", "REJECT", "WATCH", "SMALL_PROBE", "VALID_ENTRY", "HIGH_CONVICTION"];

export interface KomponenSkor { nama: string; bobot: number; nilai: number | null; sumber: Array<{ kode: SumberKomponen; nilai: number | null }>; wajib: boolean }
export interface HasilSkorEntry {
  versi: string; kelas: KelasBobot;
  skor: number | null;               // 0–100 atas bobot TERUKUR; null = tidak satu pun komponen terukur
  aksiMentah: AksiEntry;             // dari skor saja (sebelum syarat cakupan/wajib) — untuk audit
  aksi: AksiEntry;
  vonis: "TERUKUR" | "UNKNOWN";
  cakupanPct: number;
  wajibHilang: string[];
  komponen: KomponenSkor[];
  /** himpunan komponen terukur (urut abjad) — akselerasi HANYA dibandingkan antar-snapshot dengan himpunan SAMA. */
  himpunan: string;
  alasan: string;
  /** PIPA-RD-2 — diisi `gerbangBintang5`; tanpa gerbang = undefined (uji rumus skor murni). */
  aksiSkor?: AksiEntry;
  bintang5?: RingkasBintang5;
  veto?: VetoRd[];
}

// ═══════════════════════════ PIPA-RD-2: VETO + syarat cek ★5 ═══════════════════════════
export const BINTANG5: KodeMikro[] = ["absorpsi", "reclaim", "efisiensiTurun", "reakumulasi", "memoriWallet"];
/** TITIK AWAL (perintah pemilik 19 Sep): READY ENTRY butuh ≥ 3 ★5 LOLOS, 0 GAGAL, ≤ 1 ❔; SMALL_PROBE ≥ 2 LOLOS, 0 GAGAL. */
export const SYARAT_B5 = { validLolosMin: 3, validUnknownMaks: 1, probeLolosMin: 2, gagalMaks: 0 } as const;
/** `tanpaPola` = cek ★5 berstatus NO_PATTERN (pola tidak terbentuk). INFORMASI SAJA: cek itu TETAP berada di keranjang vonisnya
 * (❔ / ⚠️) — tidak pernah dipindah ke LOLOS, tidak dihitung GAGAL, dan TIDAK dikeluarkan dari batas ≤ 1 ❔ (syarat RD-2 tidak dilonggarkan). */
export interface RingkasBintang5 { lolos: KodeMikro[]; waspada: KodeMikro[]; gagal: KodeMikro[]; unknown: KodeMikro[]; tanpaPola: KodeMikro[]; teks: string }
export interface VetoRd { kode: "BREAKDOWN" | "DISTRIBUSI" | "INVALIDASI_T3"; maks: "WATCH" | "REJECT"; alasan: string }
export type CekRingkas = Partial<Record<KodeMikro, { vonis: VonisMikro; label: string; nilai?: number | null; status?: string }>>;
export interface KonteksGerbang { mcKini?: number | null; slSkenario?: number[] | null }

export function ringkasBintang5(cek: CekRingkas): RingkasBintang5 {
  const r: RingkasBintang5 = { lolos: [], waspada: [], gagal: [], unknown: [], tanpaPola: [], teks: "" };
  for (const k of BINTANG5) {
    const v = cek[k]?.vonis ?? "UNKNOWN"; const polaNihil = cek[k]?.status === "NO_PATTERN";
    // Pengaman: NO_PATTERN yang (keliru) datang bervonis LOLOS/GAGAL diperlakukan ❔ — tidak pernah LOLOS, tidak pernah GAGAL.
    (polaNihil && (v === "LOLOS" || v === "GAGAL") ? r.unknown : v === "LOLOS" ? r.lolos : v === "WASPADA" ? r.waspada : v === "GAGAL" ? r.gagal : r.unknown).push(k);
    if (polaNihil) r.tanpaPola.push(k);
  }
  r.teks = `${r.lolos.length} LOLOS · ${r.gagal.length} GAGAL · ${r.waspada.length} ⚠️ · ${r.unknown.length} ❔${r.tanpaPola.length ? ` (pola tak terbentuk: ${r.tanpaPola.length} — bukan LOLOS, bukan GAGAL)` : ""}`;
  return r;
}
const turunkan = (a: AksiEntry, maks: AksiEntry): AksiEntry => (URUTAN_AKSI.indexOf(a) > URUTAN_AKSI.indexOf(maks) ? maks : a);

/**
 * Lapisan DI ATAS skor. (b) VETO: reclaim GAGAL (tutup di bawah support, belum/tidak direbut, atau direbut lalu jebol lagi)
 * → maks WATCH; absorpsi BUKAN_ABSORPSI + volume-tanpa-harga DISTRIBUSI → REJECT; MC as-of ≤ SL SEMUA skenario T3 yang
 * diambil → REJECT. (c) syarat jumlah ★5. Aksi UNKNOWN tetap UNKNOWN kecuali veto REJECT (bukti terukur bahwa tesis batal).
 */
export function gerbangBintang5(s: HasilSkorEntry, cek: CekRingkas, k: KonteksGerbang = {}): HasilSkorEntry {
  const b5 = ringkasBintang5(cek);
  const veto: VetoRd[] = [];
  const rc = cek.reclaim;
  if (rc && rc.vonis === "GAGAL") veto.push({ kode: "BREAKDOWN", maks: "WATCH", alasan: `reclaim(#2) = ${rc.label}: struktur JEBOL (tutup di bawah support, tidak direbut) — aksi maksimal WATCH berapa pun skornya` });
  if (cek.absorpsi?.label === "BUKAN_ABSORPSI" && cek.volumeTanpaHarga?.label === "DISTRIBUSI") veto.push({ kode: "DISTRIBUSI", maks: "REJECT", alasan: "absorpsi(#1) BUKAN_ABSORPSI bersamaan volume-tanpa-harga(#8) DISTRIBUSI (volume naik, smart wallet & likuiditas turun) — REJECT" });
  const sl = (k.slSkenario ?? []).filter((x) => Number.isFinite(x) && x > 0);
  if (typeof k.mcKini === "number" && k.mcKini > 0 && sl.length && sl.every((x) => k.mcKini! <= x)) veto.push({ kode: "INVALIDASI_T3", maks: "REJECT", alasan: `MC as-of ${Math.round(k.mcKini)} sudah di bawah invalidasi (SL) semua skenario T3 yang diambil (${sl.map((x) => Math.round(x)).join(" / ")}) — REJECT` });

  let aksi = s.aksi; const alasan: string[] = [];
  if (aksi !== "UNKNOWN") {
    const tinggi = URUTAN_AKSI.indexOf(aksi) >= URUTAN_AKSI.indexOf("VALID_ENTRY");
    if (tinggi && !(b5.lolos.length >= SYARAT_B5.validLolosMin && b5.gagal.length <= SYARAT_B5.gagalMaks && b5.unknown.length <= SYARAT_B5.validUnknownMaks)) {
      aksi = "SMALL_PROBE"; alasan.push(`skor ${s.skor} setara ${s.aksi} TETAPI syarat ★5 (≥ ${SYARAT_B5.validLolosMin} LOLOS, 0 GAGAL, ≤ ${SYARAT_B5.validUnknownMaks} ❔) tidak terpenuhi: ${b5.teks}`);
    }
    if (aksi === "SMALL_PROBE" && !(b5.lolos.length >= SYARAT_B5.probeLolosMin && b5.gagal.length <= SYARAT_B5.gagalMaks)) {
      aksi = "WATCH"; alasan.push(`SMALL_PROBE butuh ≥ ${SYARAT_B5.probeLolosMin} ★5 LOLOS & 0 GAGAL (${b5.teks}) → WATCH`);
    }
  }
  for (const v of veto) {
    if (aksi === "UNKNOWN" && v.maks !== "REJECT") continue;
    const baru = aksi === "UNKNOWN" ? "REJECT" : turunkan(aksi, v.maks);
    alasan.push(`VETO ${v.kode}: ${v.alasan}`);
    aksi = baru;
  }
  const berubah = aksi !== s.aksi;
  return { ...s, aksiSkor: s.aksi, aksi, vonis: aksi === "UNKNOWN" ? "UNKNOWN" : "TERUKUR", bintang5: b5, veto, alasan: alasan.length ? `${s.alasan} · ${alasan.join(" · ")}${berubah ? ` ⇒ ${aksi}` : ` (aksi dari skor sudah ${aksi})`}` : `${s.alasan} · ★5 ${b5.teks} · tanpa veto` };
}

export function hitungSkorEntry(chain: string, nilai: Partial<Record<SumberKomponen, number | null>>, bobotIn?: Record<string, Record<string, number>> | null): HasilSkorEntry {
  const kelas = kelasBobot(chain);
  const bobot = bobotIn?.[kelas] && Object.keys(bobotIn[kelas]!).length ? bobotIn[kelas]! : BOBOT_BAKU[kelas];
  const komponen: KomponenSkor[] = Object.entries(PEMETAAN[kelas]).map(([nama, sumber]) => {
    const s = sumber.map((kode) => ({ kode, nilai: nilai[kode] ?? null }));
    const terukur = s.filter((x): x is { kode: SumberKomponen; nilai: number } => x.nilai !== null && Number.isFinite(x.nilai));
    return { nama, bobot: bobot[nama] ?? 0, nilai: terukur.length ? terukur.reduce((a, x) => a + x.nilai, 0) / terukur.length : null, sumber: s, wajib: WAJIB[kelas].includes(nama) };
  });
  const total = komponen.reduce((a, k) => a + k.bobot, 0);
  const terukur = komponen.filter((k) => k.nilai !== null && k.bobot > 0);
  const bobotTerukur = terukur.reduce((a, k) => a + k.bobot, 0);
  const cakupanPct = total > 0 ? Math.round((bobotTerukur / total) * 1000) / 10 : 0;
  const skor = bobotTerukur > 0 ? Math.round((terukur.reduce((a, k) => a + k.bobot * k.nilai!, 0) / bobotTerukur) * 10) / 10 : null;
  const wajibHilang = komponen.filter((k) => k.wajib && k.nilai === null).map((k) => k.nama);
  const aksiMentah: AksiEntry = skor === null ? "UNKNOWN" : aksiDari(skor);
  const sah = skor !== null && cakupanPct >= CAKUPAN_MIN_PCT && wajibHilang.length === 0;
  const alasan = skor === null ? "tidak satu pun komponen terukur"
    : wajibHilang.length ? `komponen WAJIB tidak terukur: ${wajibHilang.join(", ")} — UNKNOWN (skor ${skor} atas cakupan ${cakupanPct} % tidak boleh menjadi aksi)`
      : cakupanPct < CAKUPAN_MIN_PCT ? `cakupan ${cakupanPct} % < ${CAKUPAN_MIN_PCT} % — UNKNOWN`
        : `skor ${skor} atas cakupan ${cakupanPct} % → ${aksiMentah}`;
  return { versi: VERSI_RD, kelas, skor, aksiMentah, aksi: sah ? aksiMentah : "UNKNOWN", vonis: sah ? "TERUKUR" : "UNKNOWN", cakupanPct, wajibHilang, komponen, himpunan: terukur.map((k) => k.nama).sort().join("+"), alasan };
}

// ═══════════════════════════ LADS v2 ═══════════════════════════
// Enam bobot positif = 1,00; Price Response penalizer 0,20 DIKURANGKAN (bukan komponen ke-7, bukan normalisasi 1,20).
// Domain: tiap komponen & penalti 0–100 (di-clamp), hasil di-clamp 0–100. Komponen null keluar dari penyebut DAN
// dilaporkan di `cakupanPct`. Penalti null = 0 poin (tidak ada bukti respons memburuk) — ditandai `penaltiTerukur`.
export const BOBOT_LADS = { demand: 0.25, liquidity: 0.20, smartWalletQuality: 0.20, walletRotation: 0.15, runnerMemory: 0.10, volumeEfficiency: 0.10 } as const;
export const BOBOT_PENALTI_LADS = 0.20;
export type KomponenLads = keyof typeof BOBOT_LADS;
export interface HasilLads { lads: number | null; dasar: number | null; penalti: number; penaltiTerukur: boolean; pengurang: number; cakupanPct: number }
const c100 = (x: number): number => Math.max(0, Math.min(100, x));

export function hitungLads(k: Partial<Record<KomponenLads, number | null>>, penaltiResponsHarga: number | null): HasilLads {
  let atas = 0, bawah = 0;
  for (const [nama, w] of Object.entries(BOBOT_LADS) as Array<[KomponenLads, number]>) { const v = k[nama]; if (v === null || v === undefined || !Number.isFinite(v)) continue; atas += w * c100(v); bawah += w; }
  const penalti = penaltiResponsHarga === null || !Number.isFinite(penaltiResponsHarga) ? 0 : c100(penaltiResponsHarga);
  const dasar = bawah > 0 ? atas / bawah : null;
  const pengurang = BOBOT_PENALTI_LADS * penalti;
  return { lads: dasar === null ? null : Math.round(c100(dasar - pengurang) * 10) / 10, dasar: dasar === null ? null : Math.round(dasar * 10) / 10, penalti, penaltiTerukur: penaltiResponsHarga !== null, pengurang, cakupanPct: Math.round(bawah * 1000) / 10 };
}

/**
 * Penalti Price Response 0–100 dari mentah cek #3. HANYA sisi JUAL yang memburuk yang dihukum (rasioJual > 1: jual yang
 * sama menekan harga lebih dalam). Ekspansi beli yang sehat (harga naik karena net beli) = 0 — tidak pernah dihukum.
 */
export function penaltiResponsHarga(mentahEfisiensi: Record<string, unknown> | null | undefined): number | null {
  if (!mentahEfisiensi) return null;
  const r = mentahEfisiensi["rasioJual"];
  if (typeof r === "number" && Number.isFinite(r)) return c100((r - 1) * 100);
  if ((mentahEfisiensi["nJual"] as number | undefined) === 0 && ((mentahEfisiensi["nBeli"] as number | undefined) ?? 0) > 0) return 0;   // hanya ekspansi beli
  return null;
}

// ═══════════════════════════ Akselerasi skor (42 → 47 → 51 …) ═══════════════════════════
export interface TitikSkorRd { ts: number; skor: number | null; himpunan: string; cakupanPct: number }
export interface AkselerasiRd { arah: "↑" | "↓" | "→" | null; delta: number | null; naikBerturut: number; nSebanding: number; deret: number[]; catatan: string }

/** Hanya snapshot BERURUTAN dengan himpunan komponen & cakupan yang SAMA dengan snapshot terakhir yang dibandingkan. */
export function akselerasiSkor(deret: ReadonlyArray<TitikSkorRd>, ambangDatar = 1): AkselerasiRd {
  const d = [...deret].filter((x) => x.skor !== null).sort((a, b) => a.ts - b.ts);
  const kini = d[d.length - 1];
  if (!kini) return { arah: null, delta: null, naikBerturut: 0, nSebanding: 0, deret: [], catatan: "belum ada skor" };
  const seb: TitikSkorRd[] = [kini];
  for (let i = d.length - 2; i >= 0; i--) { const x = d[i]!; if (x.himpunan === kini.himpunan && x.cakupanPct === kini.cakupanPct) seb.unshift(x); else break; }
  if (seb.length < 2) return { arah: null, delta: null, naikBerturut: 0, nSebanding: seb.length, deret: seb.map((x) => x.skor!), catatan: d.length >= 2 ? "himpunan komponen/cakupan berubah — skor tidak sebanding dengan snapshot sebelumnya" : "snapshot pertama" };
  const delta = Math.round((kini.skor! - seb[seb.length - 2]!.skor!) * 10) / 10;
  let naik = 0; for (let i = seb.length - 1; i >= 1; i--) { if (seb[i]!.skor! > seb[i - 1]!.skor!) naik++; else break; }
  return { arah: delta > ambangDatar ? "↑" : delta < -ambangDatar ? "↓" : "→", delta, naikBerturut: naik, nSebanding: seb.length, deret: seb.map((x) => x.skor!), catatan: `${seb.length} snapshot sebanding` };
}
