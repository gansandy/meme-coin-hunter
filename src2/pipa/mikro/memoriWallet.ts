// CEK MIKRO #5 — WALLET BEHAVIORAL MEMORY (★5). Definisi pemilik: pembeli token ini punya riwayat / sedang profit di
// token lain; riwayat perilaku > ukuran wallet. Koreksi PM: HANYA riwayat yang tersedia SEBELUM sinyal (profil as-of >
// asOf dibuang); transfer ≠ pembelian; satu klaster pendanaan = SATU pembeli; PnL terverifikasi vs perkiraan berlabel
// (Solana = perkiraan). Bahan: `walletMemori.pembeliToken/profilBanyak(AsOf)` (dibaca di `kumpul.ts`), bobot tier =
// `walletKonfirmasi` (A 10 / B 5 / C 1) — sejak PIPA-RD-2 poin tier HANYA dicatat di `mentah`, tidak membentuk nilai.
//
// RUMUS PIPA-RD-2 (19 Sep 2026, kasus $Wire: "1 dari 432 pembeli terbukti" bernilai 100 karena ratusan wallet tier C @1 poin
// menjumlah ke 25 poin = penuh — nilai TIDAK mencerminkan proporsi bukti). Kini:
//   w(p)   = ukuran beli USD dijepit [50, 5.000] (paus tidak mendominasi; < separuh pembeli ber-USD → semua w = 1)
//   pangsa = Σ w(pembeli TERBUKTI profit) ÷ Σ w(SEMUA pembeli independen)          ← penyebut = semua pembeli, bukan yang berprofil
//   TIPIS  = nTerbukti < 3  ATAU  pangsa < 5 %  → nilai = 10 + 25 × pangsa/5 %  (10..35, TIDAK PERNAH > 35), vonis WASPADA
//            (nTerbukti 0 padahal ≥ 50 % pembeli berprofil = bukti NEGATIF → 15 GAGAL "PEMBELI_TANPA_JEJAK")
//   CUKUP  = nilai = 40 + 60 × (pangsa − 5 %)/(25 % − 5 %)  (40..100); LOLOS bila nilai ≥ 60 (pangsa ≥ 11,7 %)
//   tier X ≥ 40 % dari yang berprofil → maks 30 GAGAL (tetap). Semua ambang = TITIK AWAL walk-forward.
import { hasil, kunciW, berkode, takTerukur, type HasilMikro, type PembeliMikro } from "./tipe.js";

export interface MasukanMemori { asOf: number; pembeli: ReadonlyArray<PembeliMikro> | null }
export const OPSI_MEMORI = { minPembeli: 3, minDinilai: 3, hitMin: 0.5, poinPenuh: 25, minTerbukti: 3, pangsaMin: 0.05, pangsaPenuh: 0.25, usdMin: 50, usdMaks: 5000, cakupanNegatif: 0.5, bobot: { A: 10, B: 5, C: 1, X: 0 } as Record<string, number>, porsiXBuruk: 0.4, cakupanMin: 0.2 };

export interface RiwayatPembeli { wallet: string; tier: string | null; hitRate: number | null; nDinilai: number | null; roiMedian: number | null; terbukti: boolean; labelPnl: string | null; klasterDana: string | null; usdBeli: number | null }

/** BARU (§2a): token X → pembelinya + rekam jejak mereka di token LAIN, as-of. Murni. */
export function riwayatPembeliToken(pembeli: ReadonlyArray<PembeliMikro>, asOf: number, o = OPSI_MEMORI): { independen: RiwayatPembeli[]; dibuangTransfer: number; dibuangLookAhead: number; dibuangKlaster: number; tanpaKlaster: number } {
  let dibuangTransfer = 0, dibuangLookAhead = 0, dibuangKlaster = 0, tanpaKlaster = 0;
  const perKunci = new Map<string, RiwayatPembeli>();
  for (const p of pembeli) {
    if (p.masukTs !== null && p.masukTs > asOf) { dibuangLookAhead++; continue; }
    if (p.viaTransfer || p.nBeli < 1) { dibuangTransfer++; continue; }
    const profilSah = p.profilAsOf !== null && p.profilAsOf <= asOf;
    if (p.profilAsOf !== null && !profilSah) dibuangLookAhead++;       // pembelinya tetap dihitung, PROFIL-nya yang dibuang
    if (!p.klasterDana) tanpaKlaster++;
    const r: RiwayatPembeli = {
      wallet: p.wallet, tier: profilSah ? p.tier : null, hitRate: profilSah ? p.hitRate : null, nDinilai: profilSah ? p.nDinilai : null, roiMedian: profilSah ? p.roiMedian : null,
      terbukti: profilSah && (p.nDinilai ?? 0) >= o.minDinilai && (p.hitRate ?? 0) >= o.hitMin && (p.roiMedian === null || p.roiMedian > 0),
      labelPnl: profilSah ? p.labelPnl : null, klasterDana: p.klasterDana, usdBeli: p.usdBeli,
    };
    const kunci = p.klasterDana ? `k:${p.klasterDana}` : `w:${kunciW(p.wallet)}`;
    const ada = perKunci.get(kunci);
    if (!ada) { perKunci.set(kunci, r); continue; }
    dibuangKlaster++;                                                   // satu klaster = satu suara: simpan wakil TERBAIK
    if ((o.bobot[r.tier ?? ""] ?? 0) > (o.bobot[ada.tier ?? ""] ?? 0)) perKunci.set(kunci, r);
  }
  return { independen: [...perKunci.values()], dibuangTransfer, dibuangLookAhead, dibuangKlaster, tanpaKlaster };
}

export function cekMemoriWallet(m: MasukanMemori, o = OPSI_MEMORI): HasilMikro {
  const K = "memoriWallet" as const;
  if (!m.pembeli) return berkode("UNSUPPORTED", takTerukur(K, m.asOf, "daftar pembeli per-wallet tidak tersedia untuk chain/token ini", {}));
  const r = riwayatPembeliToken(m.pembeli, m.asOf, o);
  const n = r.independen.length;
  const berprofil = r.independen.filter((x) => x.tier !== null || x.nDinilai !== null);
  const cakupan = n ? berprofil.length / n : 0;
  const terbukti = r.independen.filter((x) => x.terbukti);
  const nX = r.independen.filter((x) => x.tier === "X").length;
  const poin = r.independen.reduce((a, x) => a + (o.bobot[x.tier ?? ""] ?? 0), 0);
  const perkiraan = berprofil.filter((x) => x.labelPnl !== "terverifikasi").length;
  const labelPnl = !berprofil.length ? null : perkiraan === 0 ? "terverifikasi" : perkiraan === berprofil.length ? "perkiraan" : "campuran";
  const mentah = { nPembeliIndependen: n, nBerprofil: berprofil.length, nTerbukti: terbukti.length, nTierX: nX, poinTier: poin, labelPnl, dibuangTransfer: r.dibuangTransfer, dibuangLookAhead: r.dibuangLookAhead, dibuangKlaster: r.dibuangKlaster, tanpaKlaster: r.tanpaKlaster, contoh: terbukti.slice(0, 5) };
  if (n < o.minPembeli) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, `hanya ${n} pembeli independen teramati (minimum ${o.minPembeli})`, mentah, "UNKNOWN", cakupan));
  if (cakupan < o.cakupanMin && !terbukti.length) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, `${berprofil.length}/${n} pembeli punya profil — rekam jejak TIDAK DIKETAHUI (bukan berarti buruk/baik)`, mentah, "TANPA_PROFIL", cakupan));
  // pangsa pembeli terbukti, berbobot ukuran beli (dijepit)
  const berUsd = r.independen.filter((x) => x.usdBeli !== null && x.usdBeli > 0).length;
  const pakaiUsd = berUsd * 2 >= n;
  const w = (x: RiwayatPembeli): number => (!pakaiUsd ? 1 : x.usdBeli !== null && x.usdBeli > 0 ? Math.max(o.usdMin, Math.min(o.usdMaks, x.usdBeli)) : o.usdMin);
  const wSemua = r.independen.reduce((a, x) => a + w(x), 0);
  const pangsa = wSemua > 0 ? terbukti.reduce((a, x) => a + w(x), 0) / wSemua : 0;
  const tipis = terbukti.length < o.minTerbukti || pangsa < o.pangsaMin;
  const porsiX = berprofil.length ? nX / berprofil.length : 0;
  const negatif = terbukti.length === 0 && cakupan >= o.cakupanNegatif;
  let nilai = tipis ? Math.min(35, 10 + 25 * (pangsa / o.pangsaMin)) : 40 + 60 * Math.min(1, (pangsa - o.pangsaMin) / (o.pangsaPenuh - o.pangsaMin));
  if (negatif) nilai = 15;
  if (porsiX >= o.porsiXBuruk) nilai = Math.min(nilai, 30);
  const vonis: HasilMikro["vonis"] = porsiX >= o.porsiXBuruk || negatif ? "GAGAL" : tipis ? "WASPADA" : nilai >= 60 ? "LOLOS" : "WASPADA";
  const label = porsiX >= o.porsiXBuruk ? "PEMBELI_BURUK" : negatif ? "PEMBELI_TANPA_JEJAK" : tipis ? "JEJAK_TIPIS" : vonis === "LOLOS" ? "PEMBELI_BERJEJAK" : "JEJAK_SEDANG";
  Object.assign(mentah, { pangsaTerbukti: pangsa, bobotUkuran: pakaiUsd ? `usd dijepit ${o.usdMin}-${o.usdMaks}` : "rata (USD tidak cukup)", tipis, porsiX });
  return hasil(K, m.asOf, {
    nilai, vonis, label, cakupan, mentah,
    bukti: `${terbukti.length} dari ${n} pembeli independen terbukti profit di token lain (hit ≥ ${o.hitMin * 100} %, ≥ ${o.minDinilai} token) = pangsa ${(pangsa * 100).toFixed(1)} % berbobot ukuran${tipis ? ` — TIPIS (butuh ≥ ${o.minTerbukti} wallet & ≥ ${o.pangsaMin * 100} %)` : ""}, ${berprofil.length} berprofil, tier X ${nX}; PnL ${labelPnl ?? "❔"}${r.dibuangTransfer ? `; ${r.dibuangTransfer} transfer dibuang` : ""}${r.dibuangKlaster ? `; ${r.dibuangKlaster} se-klaster digabung` : ""}`,
  });
}
