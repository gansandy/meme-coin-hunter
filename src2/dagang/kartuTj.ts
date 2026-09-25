// ============================================================================
// KARTU RENCANA & UPDATE UJI $20 (varian live TJ) — 25 Sep 2026, pemilik: "support di berapa yang akan diambil posisinya harus
// kamu laporkan. dan rencana jual di resisten berapa harus ada updatenya.. seperti di topik conviction".
//
// Semua kartu = PESAN PENTING (notifyPenting → tetap masuk chat utama saat CHAT RINGKAS). Angka di kartu = angka yang SAMA yang
// dipakai mesin (level tangga_kol dari zona support 4H, zona resistance dari zonaSr, porsi & bag inti dari config) — kartu tidak
// menghitung aturan sendiri, hanya menampilkan.
//   🪜 RENCANA  — saat kartu conviction menjadi tangga (level beli di SUPPORT + zona RESISTANCE di atas harga kini).
//   🟢 TERISI   — beli level live sukses (masuk, rata-rata, level tersisa, rencana jual).
//   💰 JUAL     — jual sepotong di resistance (terima, sisa bag, resistance berikutnya).
//   🔁 UPDATE RENCANA JUAL — zona resistance dihitung ulang (tiap ≤ 1 jam) dan BERBEDA dari yang terakhir dilaporkan.
// ============================================================================
import { kvGetJson, kvSetJson } from "../db/database.js";
import { notifyPenting } from "../events.js";

export interface ZonaMc { lo: number; hi: number; kekuatan: number }

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const fmtMcTj = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "?" : v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(2)}M` : v >= 1000 ? `$${Math.round(v / 1000)}K` : `$${Math.round(v)}`;
const usd = (v: number): string => `$${v.toFixed(2)}`;
const pct = (x: number): string => `${Math.round(x * 100)} %`;
const pitaMc = (z: ZonaMc): string => `MC ${fmtMcTj(z.lo)}–${fmtMcTj(z.hi)} (kekuatan ${z.kekuatan})`;

/** Zona harga → zona MC (supply = MC ÷ harga dari SATU pembacaan GMGN). */
export function zonaKeMc(zona: ReadonlyArray<{ lo: number; hi: number; kekuatan: number }>, harga: number, mc: number): ZonaMc[] {
  if (!(harga > 0) || !(mc > 0)) return [];
  const s = mc / harga;
  return zona.map((z) => ({ lo: z.lo * s, hi: z.hi * s, kekuatan: z.kekuatan }));
}

function barisJual(res: readonly ZonaMc[], porsiJual: number, bagIntiMin: number, acuan: string, tf: string): string[] {
  const kepala = `📤 <b>Jual di RESISTANCE ${tf}</b> — ${pct(porsiJual)} sisa per zona, bag inti ≥ ${pct(bagIntiMin)} dari puncak ditahan:`;
  if (!res.length) return [kepala, `  • belum ada zona resistance ${tf} di atas ${acuan} (harga di atas semua atap lama) — bag ditahan, zona dihitung ulang berkala`];
  return [kepala, ...res.slice(0, 4).map((z) => `  • ${pitaMc(z)}`)];
}

/** FUNGSI MURNI: kartu RENCANA saat tangga dibuat. `tf` = timeframe S/R ("1H"/"4H", tanggaLive.resolusiSr). */
export function teksRencanaTj(o: {
  sym: string; chain: string; ca: string; mcKini: number; alasan: string | null;
  levelMc: readonly number[]; porsi: readonly number[]; modalUsd: number; berlakuHari: number;
  resistance: readonly ZonaMc[]; porsiJual: number; bagIntiMin: number; nLilin: number; saklar: string | null; tf: string;
}): string {
  return [
    `🪜 <b>RENCANA UJI $20 · $${esc(o.sym)}</b> · ${o.chain.toUpperCase()} · MC kini ${fmtMcTj(o.mcKini)}`,
    o.alasan ? `Sumber: kartu conviction — ${esc(o.alasan.slice(0, 160))}` : `Sumber: kartu conviction`,
    `📥 <b>Beli di SUPPORT ${o.tf}</b> (limit, berlaku ${o.berlakuHari} hari, ${o.nLilin} lilin ${o.tf}):`,
    ...o.levelMc.map((m, i) => `  ${i + 1}) MC ${fmtMcTj(m)} · ${pct(o.porsi[i] ?? 0)} = ${usd((o.porsi[i] ?? 0) * o.modalUsd)}`),
    ...barisJual(o.resistance, o.porsiJual, o.bagIntiMin, "harga kini", o.tf),
    `Tanpa stop loss. ${o.saklar ? `⚠️ Beli live tertahan: ${esc(o.saklar)}` : "Beli live: 🟢 menunggu harga menyentuh support."}`,
    `<code>${o.ca}</code>`,
  ].join("\n");
}

/** FUNGSI MURNI: kartu TERISI (beli level live sukses). `tf` = timeframe S/R ("1H"/"4H"). */
export function teksTerisiTj(o: {
  sym: string; chain: string; ca: string; level: number; nLevel: number; mcIsi: number | null; usdMasuk: number; totalMasuk: number;
  mcRata: number | null; sisaLevel: ReadonlyArray<{ mc: number; porsi: number }>; modalUsd: number;
  resistance: readonly ZonaMc[]; porsiJual: number; bagIntiMin: number; tf: string;
}): string {
  return [
    `🟢 <b>UJI $20 · BELI $${esc(o.sym)}</b> · level ${o.level}/${o.nLevel} di MC ${fmtMcTj(o.mcIsi)} · ${usd(o.usdMasuk)}`,
    `Total masuk ${usd(o.totalMasuk)} · rata-rata beli MC ${fmtMcTj(o.mcRata)}`,
    o.sisaLevel.length ? `📥 Level support tersisa: ${o.sisaLevel.map((l) => `MC ${fmtMcTj(l.mc)} (${usd(l.porsi * o.modalUsd)})`).join(" · ")}` : `📥 Semua level support terisi.`,
    ...barisJual(o.resistance, o.porsiJual, o.bagIntiMin, "rata-rata beli", o.tf),
    `<code>${o.ca}</code>`,
  ].join("\n");
}

/** FUNGSI MURNI: kartu JUAL sepotong di resistance. `tf` = timeframe S/R ("1H"/"4H"). */
export function teksJualTj(o: {
  sym: string; ca: string; mcJual: number | null; zona: ZonaMc | null; porsiDijual: number; usdDiterima: number | null;
  sisaPct: number | null; totalMasuk: number; totalKeluar: number; resistanceBerikut: readonly ZonaMc[]; bagIntiMin: number; tf: string;
}): string {
  const bersih = o.totalKeluar - o.totalMasuk;
  return [
    `💰 <b>UJI $20 · JUAL $${esc(o.sym)}</b> ${pct(o.porsiDijual)} sisa di resistance${o.zona ? ` ${pitaMc(o.zona)}` : ""} · MC ${fmtMcTj(o.mcJual)}${o.usdDiterima !== null ? ` · terima ${usd(o.usdDiterima)}` : ""}`,
    `Masuk ${usd(o.totalMasuk)} · sudah kembali ${usd(o.totalKeluar)} (${bersih >= 0 ? "+" : "−"}${usd(Math.abs(bersih))} terealisasi) · sisa bag ${o.sisaPct !== null ? pct(o.sisaPct) : "?"} (inti ≥ ${pct(o.bagIntiMin)})`,
    o.resistanceBerikut.length ? `📤 Resistance berikutnya: ${o.resistanceBerikut.slice(0, 3).map(pitaMc).join(" · ")}` : `📤 Belum ada resistance ${o.tf} berikutnya — bag ditahan.`,
    `<code>${o.ca}</code>`,
  ].join("\n");
}

/** FUNGSI MURNI: kartu UPDATE RENCANA JUAL. `tf` = timeframe S/R ("1H"/"4H"). */
export function teksUpdateJualTj(o: { sym: string; ca: string; mcKini: number | null; mcRata: number | null; sisaPct: number | null; resistance: readonly ZonaMc[]; porsiJual: number; bagIntiMin: number; tf: string }): string {
  return [
    `🔁 <b>UPDATE RENCANA JUAL · $${esc(o.sym)}</b> · MC kini ${fmtMcTj(o.mcKini)} · rata-rata beli MC ${fmtMcTj(o.mcRata)}${o.sisaPct !== null ? ` · sisa bag ${pct(o.sisaPct)}` : ""}`,
    ...barisJual(o.resistance, o.porsiJual, o.bagIntiMin, "rata-rata beli", o.tf),
    `<code>${o.ca}</code>`,
  ].join("\n");
}

/** Sidik zona (dibulatkan 5 %) — update hanya dikirim bila susunan resistance BERUBAH berarti. */
export function sidikZona(res: readonly ZonaMc[]): string {
  const b = (v: number) => Math.round(Math.log(Math.max(v, 1e-12)) / Math.log(1.05));
  return res.slice(0, 4).map((z) => `${b(z.lo)}-${b(z.hi)}`).join("|");
}

/** Kirim UPDATE RENCANA JUAL bila susunan zona berubah sejak laporan terakhir posisi ini. true = terkirim. */
export function kirimUpdateJualBilaBerubah(lpId: number, o: Parameters<typeof teksUpdateJualTj>[0], kirim: (t: string) => void = notifyPenting): boolean {
  const kunci = `kartu_tj_sidik_${lpId}`;
  const sidik = sidikZona(o.resistance);
  if (kvGetJson<string | null>(kunci, null) === sidik) return false;
  kvSetJson(kunci, sidik);
  kirim(teksUpdateJualTj(o));
  return true;
}

/** Catat sidik yang SUDAH dilaporkan lewat kartu lain (rencana/terisi/jual) supaya update tidak mengulang isi yang sama. */
export function tandaiSidikTj(lpId: number, res: readonly ZonaMc[]): void { kvSetJson(`kartu_tj_sidik_${lpId}`, sidikZona(res)); }
