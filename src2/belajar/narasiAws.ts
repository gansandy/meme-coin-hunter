// NARASI JALAN × CALL AWSNUM (25 Sep 2026, pemilik: "kalau ada narasi yang sedang berlangsung coba di-aped… kita bisa
// lebih early dari noid"). Call awsnum (bot GMGN, ±1–2 mnt umur token) hanya di-ape bila token itu bagian dari narasi
// yang SUDAH berjalan SEBELUM call — tanpa look-ahead:
//   E  nama/simbol SAMA sudah keluar ≥ minNamaSama token lain dalam jamJendela (call awsnum lain, radar katalis_token,
//      alert beli KOL Solana) — "banyak token nama sama keluar";
//   B  kata di nama/simbol ramai: ≥ minTema token berbeda dengan kata itu dalam jendela yang sama (mis. meta kucing);
//   A  klaster katalis dengan simbol sama sudah terdeteksi ≤ 24 jam sebelum call.
// Backtest 24–25 Sep (docs/riset/metode-trader/noid-saringan-dompet.md §8): semua call TP30 −10,8 %/posisi; narasi +
// MC ≥ $20K +1,3 % (TP30) / +2,0 % (2×), tanpa narasi −11,3 % / −18,4 % — membantu, BELUM terbukti untung → paper dulu.
// Nama diambil dari TEKS pesan awsnum (tanpa panggilan GMGN tambahan); pengecekan = 3 kueri berindeks per call.
import { getDb } from "../db/database.js";

const STOP = new Set("the of and a to in on for is it my this that coin token sol solana pump fun official by with just you your we our not no its are was be at as or new first".split(" "));
export const normNama = (s: string | null | undefined): string => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
export const kataNama = (s: string | null | undefined): string[] =>
  [...new Set(String(s ?? "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)))];

export interface PesanAws { nama: string; simbol: string; ca: string | null; mcUsd: number | null }
/** FUNGSI MURNI: bongkar pesan sinyal awsnum ("🎯 GMGN · pump.fun · Amish Coin\n$Amishcoin · 1m … MC $25,311 … 📋 CA\n<ca>"). */
export function bacaPesanAws(teks: string | null | undefined): PesanAws | null {
  const t = String(teks ?? "");
  if (!t.startsWith("🎯")) return null;
  const nama = (t.match(/^🎯 [^\n]*·[^\n]*· ([^\n]+)/u) ?? [])[1]?.trim() ?? "";
  const simbol = (t.match(/\n\$([^\s·]+)/u) ?? [])[1] ?? "";
  const ca = (t.match(/📋 CA\n([1-9A-HJ-NP-Za-km-z]{32,44})/u) ?? [])[1] ?? null;
  const mcM = t.match(/\n\s*MC\s+\$([\d,\.]+)/u);
  const mcUsd = mcM ? Number(mcM[1]!.replace(/,/g, "")) : null;
  return { nama, simbol, ca, mcUsd: mcUsd !== null && Number.isFinite(mcUsd) ? mcUsd : null };
}

export interface TokenPembanding { ca: string; simbol: string; nama: string }
export interface SyaratNarasi { minNamaSama: number; minTema: number; klaster: boolean }
export interface HasilNarasi { narasi: boolean; namaSama: number; tema: { kata: string; n: number } | null; klaster: boolean; alasan: string }

/** FUNGSI MURNI: nilai narasi satu token terhadap token pembanding (SUDAH disaring ke jendela waktu sebelum call). */
export function nilaiNarasi(target: { ca: string; simbol: string; nama: string }, pembanding: TokenPembanding[], adaKlaster: boolean, s: SyaratNarasi): HasilNarasi {
  const sim = normNama(target.simbol), nm = normNama(target.nama);
  const lain = pembanding.filter((p) => p.ca !== target.ca);
  const sama = new Set(lain.filter((p) => (sim && normNama(p.simbol) === sim) || (nm && normNama(p.nama) === nm)).map((p) => p.ca));
  let tema: { kata: string; n: number } | null = null;
  const kataLain = lain.map((p) => ({ ca: p.ca, w: kataNama(`${p.simbol} ${p.nama}`) }));
  for (const k of kataNama(`${target.simbol} ${target.nama}`)) {
    const n = new Set(kataLain.filter((p) => p.w.includes(k)).map((p) => p.ca)).size;
    if (!tema || n > tema.n) tema = { kata: k, n };
  }
  const e = sama.size >= s.minNamaSama, b = !!tema && tema.n >= s.minTema, a = s.klaster && adaKlaster;
  const alasan = [e ? `nama sama ${sama.size}` : "", b ? `tema "${tema!.kata}" ${tema!.n}` : "", a ? "klaster katalis" : ""].filter(Boolean).join(", ");
  return { narasi: e || b || a, namaSama: sama.size, tema, klaster: a, alasan };
}

/** Muat pembanding dari DB (awsnum lain, radar katalis_token, alert beli KOL Solana) dalam [pada − jamJendela, pada). */
export function cekNarasiAws(p: PesanAws & { ca: string }, pada: number, s: SyaratNarasi & { jamJendela: number }): HasilNarasi {
  const db = getDb();
  const dari = pada - s.jamJendela * 3_600_000;
  const pemb: TokenPembanding[] = [];
  for (const r of db.prepare("SELECT teks FROM dm_pantau WHERE pada >= ? AND pada < ? AND dari LIKE 'awsnum%' AND teks LIKE '🎯%'").all(dari, pada) as Array<{ teks: string }>) {
    const q = bacaPesanAws(r.teks);
    if (q?.ca) pemb.push({ ca: q.ca, simbol: q.simbol, nama: q.nama });
  }
  for (const r of db.prepare("SELECT ca, simbol FROM katalis_token WHERE pertama_terlihat >= ? AND pertama_terlihat < ?").all(dari, pada) as Array<{ ca: string; simbol: string | null }>)
    pemb.push({ ca: r.ca, simbol: r.simbol ?? "", nama: "" });
  for (const r of db.prepare("SELECT ca, symbol, nama FROM kol_alert WHERE pada >= ? AND pada < ? AND arah = 'beli' AND chain = 'solana' AND ca IS NOT NULL").all(dari, pada) as Array<{ ca: string; symbol: string | null; nama: string | null }>)
    pemb.push({ ca: r.ca, simbol: r.symbol ?? "", nama: r.nama ?? "" });
  const sim = normNama(p.simbol);
  const adaKlaster = !!sim && !!db.prepare("SELECT 1 FROM katalis_klaster WHERE terdeteksi_pada >= ? AND terdeteksi_pada <= ? AND lower(kunci) = ? LIMIT 1")
    .get(pada - 24 * 3_600_000, pada, `sym:${sim}`);
  return nilaiNarasi({ ca: p.ca, simbol: p.simbol, nama: p.nama }, pemb, adaKlaster, s);
}
