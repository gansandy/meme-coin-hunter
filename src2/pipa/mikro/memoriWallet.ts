// CEK MIKRO #5 — WALLET BEHAVIORAL MEMORY (★5). Definisi pemilik: pembeli token ini punya riwayat / sedang profit di
// token lain; riwayat perilaku > ukuran wallet. Koreksi PM: HANYA riwayat yang tersedia SEBELUM sinyal (profil as-of >
// asOf dibuang); transfer ≠ pembelian; satu klaster pendanaan = SATU pembeli; PnL terverifikasi vs perkiraan berlabel
// (Solana = perkiraan). Bahan: `walletMemori.pembeliToken/profilBanyak(AsOf)` (dibaca di `kumpul.ts`), bobot tier =
// `walletKonfirmasi` (A 10 / B 5 / C 1). Ukuran beli (USD) SENGAJA tidak masuk nilai.
import { hasil, kunciW, takTerukur, type HasilMikro, type PembeliMikro } from "./tipe.js";

export interface MasukanMemori { asOf: number; pembeli: ReadonlyArray<PembeliMikro> | null }
export const OPSI_MEMORI = { minPembeli: 3, minDinilai: 3, hitMin: 0.5, poinPenuh: 25, bobot: { A: 10, B: 5, C: 1, X: 0 } as Record<string, number>, porsiXBuruk: 0.4, cakupanMin: 0.2 };

export interface RiwayatPembeli { wallet: string; tier: string | null; hitRate: number | null; nDinilai: number | null; roiMedian: number | null; terbukti: boolean; labelPnl: string | null; klasterDana: string | null }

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
      labelPnl: profilSah ? p.labelPnl : null, klasterDana: p.klasterDana,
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
  if (!m.pembeli) return takTerukur(K, m.asOf, "daftar pembeli per-wallet tidak tersedia untuk chain/token ini", {});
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
  if (n < o.minPembeli) return takTerukur(K, m.asOf, `hanya ${n} pembeli independen teramati (minimum ${o.minPembeli})`, mentah, "UNKNOWN", cakupan);
  if (cakupan < o.cakupanMin && !terbukti.length) return takTerukur(K, m.asOf, `${berprofil.length}/${n} pembeli punya profil — rekam jejak TIDAK DIKETAHUI (bukan berarti buruk/baik)`, mentah, "TANPA_PROFIL", cakupan);
  let nilai = Math.min(100, (poin / o.poinPenuh) * 100);
  if (terbukti.length >= 2) nilai = Math.max(nilai, 65);
  const porsiX = berprofil.length ? nX / berprofil.length : 0;
  if (porsiX >= o.porsiXBuruk) nilai = Math.min(nilai, 30);
  const vonis: HasilMikro["vonis"] = porsiX >= o.porsiXBuruk ? "GAGAL" : terbukti.length >= 2 && nilai >= 60 ? "LOLOS" : terbukti.length >= 1 ? "WASPADA" : "GAGAL";
  return hasil(K, m.asOf, {
    nilai, vonis, label: vonis === "LOLOS" ? "PEMBELI_BERJEJAK" : porsiX >= o.porsiXBuruk ? "PEMBELI_BURUK" : "JEJAK_TIPIS", cakupan, mentah,
    bukti: `${terbukti.length} dari ${n} pembeli independen terbukti profit di token lain (hit ≥ ${o.hitMin * 100} %, ≥ ${o.minDinilai} token), tier X ${nX}; PnL ${labelPnl ?? "❔"}${r.dibuangTransfer ? `; ${r.dibuangTransfer} penerima transfer dibuang` : ""}${r.dibuangKlaster ? `; ${r.dibuangKlaster} wallet se-klaster digabung` : ""}`,
  });
}
