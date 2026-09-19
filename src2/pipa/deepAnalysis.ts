// PIPA — DEEP ANALYSIS (PIPA-DEEP-1, 19 Sep 2026): forensik dalam yang DIHITUNG SENDIRI, meniru cek bot grup MEMEBADI
// (deep_ca.py + fee-wash gate + skill wallet-forensics; kutipan: docs/riset/memebadi-cara-kerja.md, pesan bot 341 PVP,
// 575 wallet-forensics, 1341, 1618 PAD, 3248 Moth/LCAT). Hanya untuk token SOLANA yang sudah lolos gerbang cepat T1.
//
// KEPUTUSAN PEMILIK 19 Sep: "samakan untuk under 500k" — ambang MEMEBADI dipakai PERSIS hanya bila MC ≤ $500k (semesta
// kalibrasi mereka $40k–$500k). MC > $500k atau MC tak terukur → komponen melaporkan NILAI MENTAH dengan vonis UNKNOWN
// (❔), bukan lolos/tolak. Tidak ada skala karangan.
//
// ATURAN DATA: UNKNOWN ≠ LOLOS; data hilang = null, tidak pernah 0. Modul ini TIDAK membuka posisi dan tidak menyentuh
// jalur live. Bagian (a) MURNI (tanpa jaringan/DB), (b) pengumpul berbatas anggaran, (c) cache + kuota (tabel pipa_deep).
//
// SUMBER DATA (hemat: 2 panggilan GMGN + 1 RPC, cadangan umur wallet ≤ 6 RPC):
//   GMGN /v1/market/token_top_holders (mentah): native_balance, native_transfer{from_address,timestamp} = pendana &
//     kelahiran wallet, buy/sell_tx_count_cur, sell_amount_percentage, sell_amount_cur, transfer_in,
//     token_transfer_in{address,timestamp}, addr_type/exchange (pool).
//   GMGN /v1/token/info (raw): total_fee (SOL — sama dengan "Total Fee (dev)" laporan mereka), dev.creator_address,
//     dev.fund_from(_ts), stat.creator_created_count, open/creation_timestamp, pool.pool_address.
//   RPC Solana getMultipleAccounts: program pemilik akun top holder (escrow/vesting dikenal).
//   RPC getSignaturesForAddress: CADANGAN umur wallet bila GMGN tak memberi native_transfer.
import type Database from "better-sqlite3";
import { kunciCa } from "./identitas.js";
import { getConfig } from "../config.js";

// PIPA-DEEP-2 (19 Sep 2026 malam; kritik PM Astra "perbandingan-badi" butir 4 & 5):
//   • top10Lahir memakai BATAS BAWAH/ATAS: GAGAL bila fresh TERBUKTI ≥ 6; LOLOS hanya bila fresh terbukti + wallet TAK TERUKUR < 6;
//     selain itu UNKNOWN. (DEEP-1: 1 dari 10 terukur & tidak fresh → LOLOS padahal 9 sisanya bisa memuat ≥ 6 fresh.)
//   • bundlerDana: funder HILANG ≠ funder BERBEDA. LOLOS hanya bila mustahil ada 2 wallet fresh satu funder pada data yang terbaca
//     (fresh ber-funder + wallet tak pasti < 2, atau semua funder terbaca & berbeda); selain itu UNKNOWN. WARN tetap bila TERBUKTI ≥ 2.
//   • BUY_NOW (enum internal TETAP) = penilaian RISIKO, bukan sinyal entry: teks kartu "RISIKO RENDAH — bukan sinyal entry", dan hanya
//     keluar bila SEMUA cek pendukung klaim hidden-supply terukur PENUH (`PENDUKUNG_HIDDEN_SUPPLY`). Kurang satu → MONITOR dengan
//     kalimat "tidak terdeteksi pada data tersedia" (≠ "tidak ada").
//   • pembilang/penyebut DIMINTA vs TERUKUR tampil di bukti komponen. Ambang angka MEMEBADI tidak berubah.
export const VERSI_DEEP = "PIPA-DEEP-2";
/** Komponen yang HARUS terukur penuh sebelum kalimat "tanpa hidden supply terdeteksi" / BUY_NOW boleh keluar. */
export const PENDUKUNG_HIDDEN_SUPPLY = ["fresh48", "top10Lahir", "bundlerDana", "transferIn", "escrow"] as const;
/** Teks kartu untuk enum rekomendasi. BUY_NOW TIDAK PERNAH dicetak mentah: ia penilaian risiko, bukan perintah beli. */
export const LABEL_REKOMENDASI: Record<Rekomendasi, string> = {
  BUY_NOW: "RISIKO RENDAH — bukan sinyal entry", WAIT_UNLOCK: "WAIT_UNLOCK", WAIT_BUNDLE_REDUCE: "WAIT_BUNDLE_REDUCE", WAIT_LIQUIDITY: "WAIT_LIQUIDITY", MONITOR: "MONITOR", AVOID: "AVOID",
};
export const labelRekomendasi = (r: string | null | undefined): string | null => (r == null ? null : (LABEL_REKOMENDASI as Record<string, string>)[r] ?? r);

// ═══════════════════════════ (a) PENILAI MURNI ═══════════════════════════

export type VonisDeep = "LOLOS" | "WARN" | "GAGAL" | "UNKNOWN";
export type Rekomendasi = "BUY_NOW" | "WAIT_UNLOCK" | "WAIT_BUNDLE_REDUCE" | "WAIT_LIQUIDITY" | "MONITOR" | "AVOID";

/** Ambang MEMEBADI apa adanya (tetap 2–18 Sep). `exitLolosMaks` & `devWarnMin` BUKAN ambang mereka — hanya penanda WARN. */
export const AMBANG_DEEP = {
  mcMaksUsd: 500_000,
  freshJam: 48, freshSampel: 20, freshMinTerukur: 10, freshGagalPct: 50,        // GAGAL bila > 50 %
  top10LahirJam: 6, top10LahirGagal: 6,                                        // GAGAL bila ≥ 6
  saldoSolMin: 2,                                                              // WARN saja
  exitJualPct: 50, exitLolosMaks: 1,                                           // mereka hanya pernah menulis PASS (0/10, 1/10); > 1 = WARN (ambang gagal tak diketahui)
  feePembagiMc: 10_000, feeLolosPct: 70, feeWarnPct: 40,                       // ≥ 70 % PASS · 40–70 % WARN · < 40 % FAIL
  transferInSampel: 15, transferInBendera: 10, sumberBerulangPctSupply: 15,
  devPabrik: 100, devWarnMin: 20,
  likuiditasSoftUsd: 20_000,                                                   // BUKAN $2M mereka (diabaikan mereka sendiri 17 Sep)
} as const;

export interface HolderDeep {
  alamat: string;
  pctSupply: number | null;         // 0–100
  pool: boolean;
  saldoSol: number | null;
  lahirDetik: number | null;        // transaksi/pendanaan pertama wallet (epoch detik)
  /** true = `lahirDetik` hanya BATAS ATAS (wallet ≥ 1000 signature); sah untuk "bukan fresh", tidak untuk "fresh". */
  lahirBatasAtas?: boolean;
  funder: string | null;
  buyTx: number | null;
  sellTx: number | null;
  jualPctPosisi: number | null;     // 0–100, porsi posisi yang sudah dijual
  terjualPctSupply: number | null;  // 0–100
  transferIn: boolean | null;       // dapat token lewat TRANSFER (bukan swap DEX)
  sumberTransfer: string | null;
  transferInDetik: number | null;
  /** program pemilik akun (RPC); undefined = tidak diperiksa, null = akun tak ada di chain */
  programPemilik?: string | null;
}

export interface DevDeep { alamat: string | null; lahirDetik: number | null; funder: string | null; nPenerimaFunder: number | null; nTokenDibuat: number | null }

export interface MasukanDeep {
  mcUsd: number | null;
  liqUsd: number | null;
  nowDetik: number;
  tokenLahirDetik: number | null;
  poolBukaDetik: number | null;
  holders: HolderDeep[] | null;     // urut porsi menurun; null = tidak terukur
  feeDevSol: number | null;
  dev: DevDeep | null;
  escrowTerukur: boolean;           // true = programPemilik top holder berhasil dibaca
}

export interface KomponenDeep { kunci: string; nama: string; nilai: number | null; ambang: string; vonis: VonisDeep; bukti: string; mentah: Record<string, unknown> }
export interface HasilDeep {
  versi: string; komponen: KomponenDeep[]; risikoInsider: number; rincianSkor: string[]; rekomendasi: Rekomendasi; alasanRekomendasi: string;
  cakupanPct: number; dalamSemesta: boolean; label: string; mcUsd: number | null; nGagal: number; nWarn: number;
}

/** Program lock/vesting yang dikenal (deteksi KASAR: pemilik akun = program ini). */
export const PROGRAM_ESCROW: Record<string, string> = {
  strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m: "Streamflow",
  LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn: "Jupiter Lock",
};
const PROGRAM_TOKEN = new Set(["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"]);

const f1 = (v: number): string => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
const hari = (detik: number): string => (detik < 172_800 ? `${f1(detik / 3600)} j` : `${f1(detik / 86_400)} hr`);
const terbanyak = (arr: string[]): { kunci: string; n: number } | null => {
  const m = new Map<string, number>(); let top: { kunci: string; n: number } | null = null;
  for (const x of arr) { const n = (m.get(x) ?? 0) + 1; m.set(x, n); if (!top || n > top.n) top = { kunci: x, n }; }
  return top;
};

/**
 * MURNI. Sembilan komponen → skor insider 0–100 + rekomendasi.
 *
 * NAMA & ARAH: `risikoInsider` 0–100, TINGGI = BURUK. Sengaja BUKAN "skor insider": sumber (msg 575) memakai skor dengan
 * arah sebaliknya (≥ 50 = BUY_NOW) sekaligus label "INSIDER 65/100" (tinggi = insider) — dua skor berlawanan arah di
 * bawah nama mirip. Angka kita TIDAK BOLEH dibandingkan dengan ambang "≥ 50" milik sumber (manifestAmbang.ts).
 * Kolom DB `pipa_deep.skor_insider` tetap (nama lama) dan berisi nilai `risikoInsider` ini.
 * RUMUS RISIKO INSIDER (tinggi = buruk; semangat MEMEBADI: transfer-in & hidden supply bobot terbesar; komponen null = 0 poin,
 * tetapi cakupan dilaporkan terpisah):
 *   transfer-in top-15: ≥ 10 → +30 · 7–9 → +15
 *   satu sumber transfer berulang (≥ 2 holder): ≥ 15 % supply → +20 · 5–15 % → +10
 *   escrow/vesting terdeteksi → +15, diisi SEBELUM pool dibuka → +10 lagi
 *   pendanaan bundler (wallet fresh top-10 satu funder): +5 per wallet, maks +15
 *   top-10 lahir setelah token: +2 per wallet, maks +10 (GAGAL ≥ 6 sudah menolak sendiri)
 *   fresh 48 j > 50 % → +5 · dev ≥ 100 token → +5 · dev wallet < 48 j saat token lahir → +5
 *   dipotong ke 0–100.
 * REKOMENDASI (urutan prioritas): AVOID (dev ≥ 100 / ada komponen GAGAL / skor ≥ 70) → WAIT_UNLOCK (escrow) →
 *   WAIT_BUNDLE_REDUCE (sumber berulang ≥ 15 % supply) → WAIT_LIQUIDITY (likuiditas < $20k soft) → MONITOR (skor ≥ 30,
 *   bendera transfer-in, atau cakupan < 50 %) → BUY_NOW. Di luar semesta (MC > $500k / tak terukur) selalu MONITOR.
 */
export function nilaiDeep(m: MasukanDeep): HasilDeep {
  const A = AMBANG_DEEP;
  const dalam = m.mcUsd !== null && Number.isFinite(m.mcUsd) && m.mcUsd <= A.mcMaksUsd;
  const komponen: KomponenDeep[] = [];
  const tambah = (kunci: string, nama: string, nilai: number | null, ambang: string, vonis: VonisDeep, bukti: string, mentah: Record<string, unknown> = {}): void => {
    // di luar semesta kalibrasi: nilai mentah tetap, vonis ❔ — TIDAK PERNAH lolos/tolak
    komponen.push({ kunci, nama, nilai, ambang, vonis: nilai === null ? "UNKNOWN" : dalam ? vonis : "UNKNOWN", bukti: nilai === null ? `tidak terukur — ${bukti}` : bukti, mentah });
  };
  /** Cakupan PARSIAL: nilai (batas bawah terbukti) DISIMPAN, vonis dipaksa UNKNOWN, bukti menyebut pembilang/penyebut. */
  const tambahParsial = (kunci: string, nama: string, nilai: number, ambang: string, bukti: string, mentah: Record<string, unknown>): void => {
    komponen.push({ kunci, nama, nilai, ambang, vonis: "UNKNOWN", bukti: `cakupan parsial — ${bukti}`, mentah: { ...mentah, parsial: true } });
  };
  const non = m.holders ? m.holders.filter((h) => !h.pool) : null;
  const top10 = non ? non.slice(0, 10) : null;

  // 1. fresh wallet 48 j
  {
    const sampel = (non ?? []).slice(0, A.freshSampel);
    const batas = m.nowDetik - A.freshJam * 3600;
    const terukur = sampel.filter((h) => h.lahirDetik !== null && !(h.lahirBatasAtas && h.lahirDetik > batas));
    if (!non || terukur.length < A.freshMinTerukur) tambah("fresh48", "fresh wallet 48 j", null, `GAGAL > ${A.freshGagalPct} %`, "UNKNOWN", `umur wallet terukur hanya ${terukur.length} dari ${sampel.length} sampel (min ${A.freshMinTerukur})`);
    else {
      const n = terukur.filter((h) => (h.lahirDetik as number) > batas).length; const p = (100 * n) / terukur.length;
      tambah("fresh48", "fresh wallet 48 j", p, `GAGAL > ${A.freshGagalPct} %`, p > A.freshGagalPct ? "GAGAL" : "LOLOS", `${f1(p)} % — ${n} dari ${terukur.length} sampel holder teratas non-pool (SAMPEL ${A.freshSampel}, bukan semua holder; gagal > ${A.freshGagalPct} %)`, { n, sampel: terukur.length, sampelDiminta: sampel.length });
    }
  }
  // 2 & 3. top-10 lahir setelah token + pendanaan bundler — BATAS BAWAH/ATAS (PIPA-DEEP-2)
  let nFunderSama = 0; let nFreshTerbukti: number | null = null;
  {
    const amb2 = `GAGAL ≥ ${A.top10LahirGagal} · LOLOS hanya bila terbukti + tak terukur < ${A.top10LahirGagal}`;
    const amb3 = "WARN bila TERBUKTI ≥ 2 wallet fresh satu funder · funder hilang ≠ funder berbeda";
    if (!top10 || top10.length === 0 || m.tokenLahirDetik === null) {
      tambah("top10Lahir", "top-10 lahir setelah token", null, amb2, "UNKNOWN", m.tokenLahirDetik === null ? "waktu lahir token tidak diketahui" : "daftar top-10 holder tidak tersedia", { diminta: top10?.length ?? 0, terukur: 0 });
      tambah("bundlerDana", "pendanaan bundler", null, amb3, "UNKNOWN", "bergantung pada komponen top-10 lahir", { diminta: top10?.length ?? 0, terukur: 0 });
    } else {
      const batas = m.tokenLahirDetik - A.top10LahirJam * 3600;
      const diminta = top10.length;
      // PASTI: lahir terbaca & bukan batas-atas → fresh / bukan fresh; batas-atas ≤ batas → PASTI bukan fresh. Batas-atas > batas = TAK PASTI.
      const fresh = top10.filter((h) => h.lahirDetik !== null && !h.lahirBatasAtas && h.lahirDetik > batas);
      const bukanFresh = top10.filter((h) => h.lahirDetik !== null && h.lahirDetik <= batas);
      const takPasti = diminta - fresh.length - bukanFresh.length;
      const terukur = diminta - takPasti;
      nFreshTerbukti = fresh.length;
      const pecahan = `fresh terbukti ${fresh.length} · bukan fresh ${bukanFresh.length} · tak terukur ${takPasti} — terukur ${terukur}/${diminta} diminta (lahir < umur token + ${A.top10LahirJam} j)`;
      const mentah2 = { diminta, terukur, takTerukur: takPasti, freshTerbukti: fresh.length, batasAtasFresh: fresh.length + takPasti, wallet: fresh.map((h) => h.alamat) };
      if (fresh.length >= A.top10LahirGagal) tambah("top10Lahir", "top-10 lahir setelah token", fresh.length, amb2, "GAGAL", pecahan, mentah2);
      else if (fresh.length + takPasti < A.top10LahirGagal) tambah("top10Lahir", "top-10 lahir setelah token", fresh.length, amb2, "LOLOS", pecahan, mentah2);
      else if (terukur === 0) tambah("top10Lahir", "top-10 lahir setelah token", null, amb2, "UNKNOWN", `umur wallet top-10 tidak terukur (0/${diminta})`, mentah2);
      else tambahParsial("top10Lahir", "top-10 lahir setelah token", fresh.length, amb2, `${pecahan}; batas atas ${fresh.length + takPasti} ≥ ${A.top10LahirGagal} → tidak bisa dinyatakan LOLOS`, mentah2);

      const berFunder = fresh.filter((h) => !!h.funder); const funderHilang = fresh.length - berFunder.length;
      const fd = terbanyak(berFunder.map((h) => h.funder as string));
      nFunderSama = fd && fd.n >= 2 ? fd.n : 0;
      const calon = berFunder.length + funderHilang + takPasti;      // wallet yang BISA ikut membentuk pasangan fresh-satu-funder
      const mentah3 = { funder: nFunderSama >= 2 ? fd!.kunci : null, nFresh: fresh.length, funderTerbaca: berFunder.length, funderHilang, umurTakTerukur: takPasti, diminta, terukur };
      const rinci = `fresh ${fresh.length} (funder terbaca ${berFunder.length}, hilang ${funderHilang}) · umur tak terukur ${takPasti}/${diminta}`;
      if (nFunderSama >= 2) tambah("bundlerDana", "pendanaan bundler", nFunderSama, amb3, "WARN", `${nFunderSama} wallet fresh didanai satu sumber ${fd!.kunci.slice(0, 8)}… · ${rinci}`, mentah3);
      else if (funderHilang + takPasti === 0) tambah("bundlerDana", "pendanaan bundler", 0, amb3, "LOLOS", fresh.length === 0 ? `bersih: tidak ada wallet fresh di top-10 (terukur ${terukur}/${diminta})` : `${fresh.length} wallet fresh, funder TERBACA semua & berbeda-beda`, mentah3);
      else if (calon < 2) tambah("bundlerDana", "pendanaan bundler", 0, amb3, "LOLOS", `hanya ${calon} wallet yang mungkin fresh — pasangan satu funder mustahil · ${rinci}`, mentah3);
      else if (terukur === 0) tambah("bundlerDana", "pendanaan bundler", null, amb3, "UNKNOWN", `umur wallet top-10 tidak terukur (0/${diminta})`, mentah3);
      else tambahParsial("bundlerDana", "pendanaan bundler", 0, amb3, `tidak TERDETEKSI pada data tersedia, bukan "tidak ada": ${rinci} — funder hilang ≠ funder berbeda`, mentah3);
    }
  }
  // 4. saldo top-10 < 2 SOL (WARN saja)
  {
    const s = (top10 ?? []).map((h) => h.saldoSol).filter((x): x is number => x !== null);
    if (!s.length) tambah("saldoSol", `saldo top-10 < ${A.saldoSolMin} SOL`, null, "WARN saja", "UNKNOWN", "saldo SOL tidak tersedia");
    else {
      const n = s.filter((x) => x < A.saldoSolMin).length; const avg = s.reduce((a, b) => a + b, 0) / s.length;
      tambah("saldoSol", `saldo top-10 < ${A.saldoSolMin} SOL`, n, "WARN saja", n > 0 ? "WARN" : "LOLOS", `${n}/${s.length} · rata-rata ${f1(avg)} SOL · maks ${f1(Math.max(...s))} SOL`, { avg, maks: Math.max(...s), terukur: s.length });
    }
  }
  // 5. top-10 exit
  {
    const t = (top10 ?? []).filter((h) => h.jualPctPosisi !== null);
    if (!t.length) tambah("exit", "top-10 exit", null, `n sudah jual ≥ ${A.exitJualPct} %`, "UNKNOWN", "riwayat jual top-10 tidak tersedia");
    else {
      const nExit = t.filter((h) => (h.jualPctPosisi as number) >= A.exitJualPct).length;
      const nNever = t.filter((h) => (h.sellTx ?? ((h.jualPctPosisi as number) > 0 ? 1 : 0)) === 0 && (h.jualPctPosisi as number) === 0).length;
      const sup = t.map((h) => h.terjualPctSupply).filter((x): x is number => x !== null);
      const total = sup.length ? sup.reduce((a, b) => a + b, 0) : null;
      tambah("exit", "top-10 exit", nExit, `n sudah jual ≥ ${A.exitJualPct} % (MEMEBADI hanya menulis PASS 0–1/10; > 1 = WARN)`, nExit > A.exitLolosMaks ? "WARN" : "LOLOS",
        `${nExit}/${t.length} exit ≥ ${A.exitJualPct} % · ${nNever}/${t.length} belum pernah jual · total terjual ${total === null ? "❔" : `${f1(total)} %`} supply`, { nNever, totalTerjualPctSupply: total, terukur: t.length });
    }
  }
  // 6. fee dev vs patokan (MC ÷ 10.000 SOL)
  {
    const patokan = m.mcUsd !== null && m.mcUsd > 0 ? m.mcUsd / A.feePembagiMc : null;
    if (m.feeDevSol === null || patokan === null) tambah("feeDev", "fee dev vs patokan", null, `≥ ${A.feeLolosPct} % LOLOS · ${A.feeWarnPct}–${A.feeLolosPct} % WARN · < ${A.feeWarnPct} % GAGAL`, "UNKNOWN", m.feeDevSol === null ? "fee tidak tersedia" : "MC tidak terukur");
    else {
      const r = (100 * m.feeDevSol) / patokan;
      tambah("feeDev", "fee dev vs patokan", r, `≥ ${A.feeLolosPct} % LOLOS · ${A.feeWarnPct}–${A.feeLolosPct} % WARN · < ${A.feeWarnPct} % GAGAL`, r >= A.feeLolosPct ? "LOLOS" : r >= A.feeWarnPct ? "WARN" : "GAGAL",
        `fee dev ${f1(m.feeDevSol)} SOL vs patokan ${f1(patokan)} SOL = ${r.toFixed(0)} %`, { feeDevSol: m.feeDevSol, patokanSol: patokan });
    }
  }
  // 7. transfer-in top-15 + sumber berulang
  let nTransferIn: number | null = null; let sumberPct: number | null = null;
  {
    const sampelTi = (non ?? []).slice(0, A.transferInSampel);
    const t = sampelTi.filter((h) => h.transferIn !== null);
    if (!non || t.length === 0) tambah("transferIn", "transfer-in top-15", null, `bendera ≥ ${A.transferInBendera}/${A.transferInSampel}`, "UNKNOWN", "cara perolehan token top holder tidak tersedia");
    else {
      const masuk = t.filter((h) => h.transferIn === true); nTransferIn = masuk.length;
      const perSumber = new Map<string, { n: number; pct: number }>();
      for (const h of masuk) { if (!h.sumberTransfer) continue; const x = perSumber.get(h.sumberTransfer) ?? { n: 0, pct: 0 }; x.n++; x.pct += h.pctSupply ?? 0; perSumber.set(h.sumberTransfer, x); }
      let top: { kunci: string; n: number; pct: number } | null = null;
      for (const [k, v] of perSumber) if (v.n >= 2 && (!top || v.pct > top.pct)) top = { kunci: k, ...v };
      sumberPct = top ? top.pct : 0;
      const bendera = nTransferIn >= A.transferInBendera; const bundel = sumberPct >= A.sumberBerulangPctSupply;
      tambah("transferIn", "transfer-in top-15", nTransferIn, `bendera ≥ ${A.transferInBendera}/${A.transferInSampel}; sumber berulang ≥ ${A.sumberBerulangPctSupply} % supply = WAIT_BUNDLE_REDUCE`, bendera || bundel ? "WARN" : "LOLOS",
        `${nTransferIn}/${t.length} dapat token lewat transfer${bendera ? " — bendera insider/hidden supply" : ""}${top ? ` · sumber berulang ${top.kunci.slice(0, 8)}… → ${top.n} holder, ${f1(top.pct)} % supply` : ""}`,
        { diminta: sampelTi.length, terukur: t.length, sumberBerulang: top });
    }
  }
  // 8. profil pembuat
  const nDev = m.dev?.nTokenDibuat ?? null;
  const umurDevSaatLahir = m.dev?.lahirDetik !== null && m.dev?.lahirDetik !== undefined && m.tokenLahirDetik !== null ? m.tokenLahirDetik - m.dev.lahirDetik : null;
  {
    const umur = m.dev?.lahirDetik !== null && m.dev?.lahirDetik !== undefined ? m.nowDetik - m.dev.lahirDetik : null;
    const rinci = `umur wallet ${umur === null ? "❔" : hari(umur)} · funder ${m.dev?.funder ? `${m.dev.funder.slice(0, 8)}…` : "❔"} → ${m.dev?.nPenerimaFunder ?? "❔"} penerima`;
    if (nDev === null) tambah("dev", "profil pembuat", null, `≥ ${A.devPabrik} token = SPAM_FACTORY/AVOID`, "UNKNOWN", `jumlah token buatan dev tidak tersedia · ${rinci}`, { dev: m.dev });
    else tambah("dev", "profil pembuat", nDev, `≥ ${A.devPabrik} token = SPAM_FACTORY/AVOID (${A.devWarnMin}–${A.devPabrik - 1} dicatat)`, nDev >= A.devPabrik ? "GAGAL" : nDev >= A.devWarnMin ? "WARN" : "LOLOS",
      `${nDev} token dibuat${nDev >= A.devPabrik ? " — SPAM_FACTORY" : ""} · ${rinci}`, { dev: m.dev, umurDevSaatTokenLahirDetik: umurDevSaatLahir });
  }
  // 9. escrow / vesting (deteksi kasar)
  let nEscrow = 0; let escrowPra = false;
  {
    const sampelEs = (non ?? []).slice(0, A.transferInSampel);
    const diperiksa = sampelEs.filter((h) => h.programPemilik !== undefined);
    if (!m.escrowTerukur || diperiksa.length === 0) tambah("escrow", "escrow/vesting", null, "bendera bila top holder = akun program lock", "UNKNOWN", "program pemilik akun top holder tidak terbaca (RPC)");
    else {
      const e = diperiksa.filter((h) => h.programPemilik && (PROGRAM_ESCROW[h.programPemilik] || PROGRAM_TOKEN.has(h.programPemilik)));
      nEscrow = e.length;
      escrowPra = e.some((h) => h.transferInDetik !== null && m.poolBukaDetik !== null && h.transferInDetik < m.poolBukaDetik);
      const pctE = e.reduce((a, h) => a + (h.pctSupply ?? 0), 0);
      tambah("escrow", "escrow/vesting", nEscrow, "bendera bila top holder = akun program lock", nEscrow > 0 ? "WARN" : "LOLOS",
        nEscrow === 0 ? `0/${diperiksa.length} top holder berupa akun escrow` : `${nEscrow} akun escrow (${e.map((h) => PROGRAM_ESCROW[h.programPemilik as string] ?? "akun token mandiri").join(", ")}) · ${f1(pctE)} % supply${escrowPra ? " · DIISI SEBELUM pool dibuka" : ""}`,
        { diminta: sampelEs.length, terukur: diperiksa.length, pctSupply: pctE, praOpen: escrowPra, akun: e.map((h) => h.alamat) });
    }
  }

  // ── skor insider (nilai mentah; tidak bergantung semesta) ──
  const rincian: string[] = []; let skor = 0;
  const poin = (n: number, sebab: string): void => { if (n > 0) { skor += n; rincian.push(`+${n} ${sebab}`); } };
  if (nTransferIn !== null) poin(nTransferIn >= A.transferInBendera ? 30 : nTransferIn >= 7 ? 15 : 0, `transfer-in ${nTransferIn}/15`);
  if (sumberPct !== null) poin(sumberPct >= A.sumberBerulangPctSupply ? 20 : sumberPct >= 5 ? 10 : 0, `sumber berulang ${f1(sumberPct)} % supply`);
  poin(nEscrow > 0 ? 15 : 0, "escrow"); poin(escrowPra ? 10 : 0, "escrow pra-open");
  poin(Math.min(15, nFunderSama * 5), `${nFunderSama} wallet fresh satu funder`);
  const k2 = nFreshTerbukti; if (k2 !== null) poin(Math.min(10, k2 * 2), `${k2} top-10 lahir setelah token (terbukti)`);
  const k1 = komponen.find((k) => k.kunci === "fresh48")?.nilai ?? null; if (k1 !== null) poin(k1 > A.freshGagalPct ? 5 : 0, "fresh 48 j > 50 %");
  poin(nDev !== null && nDev >= A.devPabrik ? 5 : 0, "dev pabrik token");
  poin(umurDevSaatLahir !== null && umurDevSaatLahir < 48 * 3600 ? 5 : 0, "dev wallet < 48 j saat token lahir");
  skor = Math.max(0, Math.min(100, Math.round(skor)));

  // cakupan: komponen PARSIAL (nilai batas-bawah ada, vonis UNKNOWN) TIDAK dihitung terukur
  const terukur = komponen.filter((k) => k.nilai !== null && k.mentah["parsial"] !== true).length;
  const pendukungKurang = PENDUKUNG_HIDDEN_SUPPLY.map((kc) => komponen.find((k) => k.kunci === kc)!).filter((k) => {
    if (k.nilai === null || k.mentah["parsial"] === true) return true;
    const d = k.mentah["diminta"]; const t = k.mentah["terukur"];
    return (k.kunci === "transferIn" || k.kunci === "escrow") && typeof d === "number" && typeof t === "number" && t < d;
  });
  const cakupanPct = Math.round((1000 * terukur) / komponen.length) / 10;
  const gagal = komponen.filter((k) => k.vonis === "GAGAL"); const warn = komponen.filter((k) => k.vonis === "WARN");

  let rekomendasi: Rekomendasi; let alasan: string;
  if (!dalam) { rekomendasi = "MONITOR"; alasan = m.mcUsd === null ? "MC tidak terukur — nilai mentah saja" : "MC > $500k: di luar semesta kalibrasi MEMEBADI — nilai mentah saja"; }
  else if (nDev !== null && nDev >= A.devPabrik) { rekomendasi = "AVOID"; alasan = `dev pabrik token (${nDev} token)`; }
  else if (gagal.length) { rekomendasi = "AVOID"; alasan = `komponen GAGAL: ${gagal.map((k) => k.nama).join(", ")}`; }
  else if (skor >= 70) { rekomendasi = "AVOID"; alasan = `risiko insider ${skor}/100 (tinggi = buruk)`; }
  else if (nEscrow > 0) { rekomendasi = "WAIT_UNLOCK"; alasan = `escrow/vesting di top holder${escrowPra ? " (diisi sebelum pool dibuka)" : ""} — jadwal unlock tidak terukur`; }
  else if (sumberPct !== null && sumberPct >= A.sumberBerulangPctSupply) { rekomendasi = "WAIT_BUNDLE_REDUCE"; alasan = `transfer-in ${f1(sumberPct)} % supply dari satu sumber berulang`; }
  else if (m.liqUsd !== null && m.liqUsd < A.likuiditasSoftUsd) { rekomendasi = "WAIT_LIQUIDITY"; alasan = `likuiditas $${Math.round(m.liqUsd).toLocaleString("en-US")} < soft $20k`; }
  else if (cakupanPct < 50) { rekomendasi = "MONITOR"; alasan = `cakupan ${cakupanPct} % — terlalu banyak komponen tak terukur`; }
  else if (skor >= 30 || (nTransferIn !== null && nTransferIn >= A.transferInBendera)) { rekomendasi = "MONITOR"; alasan = `potensi klaster insider (risiko ${skor}/100) — BENDERA, bukan otomatis AVOID (msg 575: insider vs structured winner)`; }
  else if (pendukungKurang.length) { rekomendasi = "MONITOR"; alasan = `hidden supply TIDAK TERDETEKSI pada data tersedia — BUKAN "tidak ada": cek pendukung belum terukur penuh (${pendukungKurang.map((k) => k.nama).join(", ")}); risiko insider ${skor}/100 hanya batas bawah`; }
  else { rekomendasi = "BUY_NOW"; alasan = `RISIKO RENDAH — bukan sinyal entry: hidden supply tidak terdeteksi dan SEMUA cek pendukung terukur penuh (risiko insider ${skor}/100, tinggi = buruk). Entry tetap lewat Runner Detection + plan.`; }

  return {
    versi: VERSI_DEEP, komponen, risikoInsider: skor, rincianSkor: rincian, rekomendasi, alasanRekomendasi: alasan, cakupanPct, dalamSemesta: dalam,
    label: dalam ? "ambang MEMEBADI (≤ $500k)" : "nilai mentah (> $500k)", mcUsd: m.mcUsd, nGagal: gagal.length, nWarn: warn.length,
  };
}

/** MURNI. Terjemahan hasil deep ke keputusan T1: GAGAL/AVOID = tolak; cakupan < 50 % = tanda ❔ (T1 tetap maju); null = tidak dijalankan. */
export function putusanDeepT1(h: HasilDeep | null, sebabKosong = "tidak dijalankan"): { tolak: string | null; tanda: string } {
  if (!h) return { tolak: null, tanda: `deep: ❔ ${sebabKosong}` };
  const gagal = h.komponen.filter((k) => k.vonis === "GAGAL");
  if (gagal.length) return { tolak: `deep GAGAL — ${gagal.map((k) => `${k.nama}: ${k.bukti}`).join("; ")}`, tanda: `deep: ❌ ${gagal.length} komponen GAGAL` };
  if (h.rekomendasi === "AVOID") return { tolak: `deep AVOID — ${h.alasanRekomendasi}`, tanda: "deep: ❌ AVOID" };
  if (h.cakupanPct < 50) return { tolak: null, tanda: `deep: ❔ cakupan ${h.cakupanPct} %` };
  if (!h.dalamSemesta) return { tolak: null, tanda: `deep: ❔ ${h.label}` };
  return { tolak: null, tanda: `deep: ${h.nWarn ? "⚠️" : "✅"} ${labelRekomendasi(h.rekomendasi)} · risiko insider ${h.risikoInsider}/100 (tinggi = buruk) · cakupan ${h.cakupanPct} %` };
}

const IKON_DEEP: Record<VonisDeep, string> = { LOLOS: "✅", WARN: "⚠️", GAGAL: "❌", UNKNOWN: "❔" };

/** MURNI. Baris kartu 🔬 DEEP ANALYSIS (disisipkan ke kartu topik forensik). */
export function barisKartuDeep(h: HasilDeep): string[] {
  return [
    `🔬 DEEP ANALYSIS — ${h.label} · cakupan ${h.cakupanPct} %`,
    ...h.komponen.map((k) => `${IKON_DEEP[k.vonis]} ${k.nama}: ${k.bukti}`),
    `Risiko insider ${h.risikoInsider}/100 — TINGGI = BURUK (arah terbalik dari skor sumber msg 575)${h.rincianSkor.length ? ` (${h.rincianSkor.join(", ")})` : ""}`,
    `📋 ${labelRekomendasi(h.rekomendasi)}${h.rekomendasi === "BUY_NOW" ? "" : ` — ${h.alasanRekomendasi}`}`,
    ...(h.rekomendasi === "BUY_NOW" ? [`   ${h.alasanRekomendasi}`] : []),
  ];
}

// ═══════════════════════════ (b) PENGUMPUL BERBATAS ANGGARAN ═══════════════════════════

/** Klien jaringan (disuntik supaya bisa diuji dengan tiruan yang menghitung panggilan). Tiap metode = 1 panggilan jaringan. */
export interface KlienDeep {
  tokenInfoMentah(ca: string): Promise<Record<string, unknown> | null>;
  holdersMentah(ca: string): Promise<Array<Record<string, unknown>> | null>;
  /** program pemilik tiap alamat (null = akun tidak ada). */
  programPemilik(alamat: string[]): Promise<Array<string | null>>;
  /** kelahiran wallet dari signature tertua yang terjangkau. */
  lahirWallet(alamat: string): Promise<{ lahirDetik: number | null; batasAtas: boolean }>;
}

export interface OpsiKumpul { maksPanggilan: number; batasMs: number; jedaGmgnMs: number; maksCadanganUmur: number; signal?: AbortSignal; tidur?: (ms: number) => Promise<void>; jam?: () => number }
export interface HasilKumpul { masukan: MasukanDeep; nPanggilan: number; durasiMs: number; catatan: string[]; dibatalkan: boolean }

const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const teks = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const detikPositif = (v: unknown): number | null => { const n = num(v); return n !== null && n > 0 ? n : null; };

/** MURNI. Satu baris holder mentah GMGN → HolderDeep. */
export function holderDariGmgn(h: Record<string, unknown>, pasokan: number | null, poolAlamat: Set<string>): HolderDeep {
  const alamat = teks(h.address) ?? teks(h.account_address) ?? "";
  const nt = obj(h.native_transfer); const tti = obj(h.token_transfer_in);
  const tags = [...(Array.isArray(h.tags) ? h.tags : []), ...(Array.isArray(h.maker_token_tags) ? h.maker_token_tags : [])].filter((x): x is string => typeof x === "string");
  const buyTx = num(h.buy_tx_count_cur); const pctRaw = num(h.amount_percentage); const saldo = num(h.native_balance);
  const tin = typeof h.transfer_in === "boolean" ? h.transfer_in : tags.includes("transfer_in") ? true : null;
  const jual = num(h.sell_amount_percentage); const jualJml = num(h.sell_amount_cur);
  return {
    alamat, pctSupply: pctRaw === null ? null : pctRaw * 100,
    pool: (num(h.addr_type) ?? 0) !== 0 || !!teks(h.exchange) || poolAlamat.has(alamat),
    saldoSol: saldo === null ? null : saldo / 1e9,
    lahirDetik: detikPositif(nt.timestamp), funder: teks(nt.from_address),
    buyTx, sellTx: num(h.sell_tx_count_cur),
    jualPctPosisi: jual === null ? null : jual * 100,
    terjualPctSupply: jualJml !== null && pasokan !== null && pasokan > 0 ? (100 * jualJml) / pasokan : null,
    // transfer-in = GMGN menandainya ATAU punya token tanpa satu pun beli DEX
    transferIn: tin === true ? true : buyTx === null ? tin : buyTx === 0 && (num(h.history_transfer_in_amount) ?? 0) > 0 ? true : false,
    sumberTransfer: teks(tti.address), transferInDetik: detikPositif(tti.timestamp),
  };
}

/**
 * Kumpulkan masukan deep untuk satu token Solana. ANGGARAN KERAS: ≤ maksPanggilan panggilan jaringan, ≤ batasMs wall-clock,
 * AbortSignal dihormati. Panggilan gagal/429/timeout → komponen itu null + dicatat; TIDAK ADA pengulangan.
 */
export async function kumpulkanDeep(ca: string, klien: KlienDeep, o: OpsiKumpul): Promise<HasilKumpul> {
  const jam = o.jam ?? Date.now; const tidur = o.tidur ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const mulai = jam(); const catatan: string[] = []; let n = 0; let dibatalkan = false;
  const boleh = (nama: string): boolean => {
    if (o.signal?.aborted) { dibatalkan = true; catatan.push(`${nama}: dibatalkan (AbortSignal)`); return false; }
    if (n >= o.maksPanggilan) { catatan.push(`${nama}: anggaran panggilan habis (${o.maksPanggilan})`); return false; }
    if (jam() - mulai >= o.batasMs) { catatan.push(`${nama}: anggaran waktu habis (${o.batasMs} ms)`); return false; }
    return true;
  };
  const panggil = async <T>(nama: string, fn: () => Promise<T>): Promise<T | null> => {
    if (!boleh(nama)) return null;
    n++;
    try { return await fn(); } catch (err) { catatan.push(`${nama}: ${String(err).slice(0, 120)}`); return null; }
  };

  const info = await panggil("gmgn token info", () => klien.tokenInfoMentah(ca));
  if (info === null && !catatan.some((c) => c.startsWith("gmgn token info"))) catatan.push("gmgn token info: kosong");
  const dev = obj(info?.dev); const stat = obj(info?.stat); const pool = obj(info?.pool); const price = obj(info?.price);
  const pasokan = num(info?.circulating_supply) ?? num(info?.total_supply);
  const harga = num(price.price) ?? num(info?.price);
  const mcUsd = num(info?.market_cap) ?? num(info?.mcap) ?? (harga !== null && pasokan !== null ? harga * pasokan : null);
  const tokenLahir = detikPositif(info?.creation_timestamp) ?? detikPositif(info?.open_timestamp);
  const poolBuka = detikPositif(info?.open_timestamp) ?? detikPositif(pool.creation_timestamp);
  const poolAlamat = new Set([teks(pool.pool_address), teks(pool.base_vault_address), teks(pool.quote_vault_address), teks(info?.biggest_pool_address)].filter((x): x is string => !!x));
  const nDevRaw = num(stat.creator_created_count) ?? num(dev.creator_open_count);
  const devAlamat = teks(dev.creator_address);

  if (info !== null && boleh("jeda gmgn")) await tidur(o.jedaGmgnMs);
  const mentah = await panggil("gmgn top holders", () => klien.holdersMentah(ca));
  const holders: HolderDeep[] | null = mentah && mentah.length ? mentah.map((h) => holderDariGmgn(h, pasokan, poolAlamat)).filter((h) => h.alamat) : null;
  if (mentah !== null && !holders) catatan.push("gmgn top holders: kosong");

  let escrowTerukur = false;
  if (holders) {
    const non = holders.filter((h) => !h.pool);
    const cek = non.slice(0, AMBANG_DEEP.transferInSampel);
    if (cek.length) {
      const pr = await panggil("rpc getMultipleAccounts", () => klien.programPemilik(cek.map((h) => h.alamat)));
      if (pr && pr.length === cek.length) { escrowTerukur = true; cek.forEach((h, i) => { h.programPemilik = pr[i] ?? null; }); }
    }
    // cadangan umur wallet: top-10 dulu, lalu sampel 20 — dibatasi maksCadanganUmur & anggaran
    let cad = 0;
    for (const h of non.slice(0, AMBANG_DEEP.freshSampel)) {
      if (h.lahirDetik !== null) continue;
      if (cad >= o.maksCadanganUmur) { catatan.push("cadangan umur wallet: batas tercapai"); break; }
      if (!boleh("rpc umur wallet")) break;
      cad++;
      const r = await panggil("rpc umur wallet", () => klien.lahirWallet(h.alamat));
      if (r && r.lahirDetik !== null) { h.lahirDetik = r.lahirDetik; h.lahirBatasAtas = r.batasAtas; }
    }
  }

  return {
    nPanggilan: n, durasiMs: jam() - mulai, catatan, dibatalkan,
    masukan: {
      mcUsd, liqUsd: num(info?.liquidity) ?? num(pool.liquidity), nowDetik: Math.floor(jam() / 1000), tokenLahirDetik: tokenLahir, poolBukaDetik: poolBuka, holders,
      feeDevSol: info ? num(info.total_fee) : null,
      dev: info ? { alamat: devAlamat, lahirDetik: detikPositif(dev.fund_from_ts), funder: teks(dev.fund_from), nPenerimaFunder: null, nTokenDibuat: devAlamat || (nDevRaw ?? 0) > 0 ? nDevRaw : null } : null,
      escrowTerukur,
    },
  };
}

/** Klien produksi: GMGN OpenAPI (kunci sumberData.gmgnApiKey) + RPC Solana terkonfigurasi (Helius → publik). Dimuat malas. */
export async function klienBaku(): Promise<KlienDeep> {
  const g = await import("../collectors/gmgnOpen.js"); const s = await import("../dagang/solanaRpc.js");
  return {
    tokenInfoMentah: async (ca) => (await g.fetchTokenInfo("solana", ca, 60_000))?.raw ?? null,
    holdersMentah: async (ca) => { const l = await g.fetchTopHoldersMentah("solana", ca, 50); return l.length ? l : null; },
    programPemilik: async (alamat) => {
      const r = await s.rpcSolana<{ value?: Array<{ owner?: string } | null> }>("getMultipleAccounts", [alamat, { encoding: "base64", commitment: "confirmed", dataSlice: { offset: 0, length: 0 } }], 10_000);
      if (!Array.isArray(r?.value)) throw new Error("getMultipleAccounts: jawaban kosong");
      return r.value.map((a) => (a && typeof a.owner === "string" ? a.owner : null));
    },
    lahirWallet: async (alamat) => {
      const sig = await s.signaturWallet(alamat, 1000);
      const t = sig.map((x) => x.blockTime).filter((x): x is number => typeof x === "number");
      return { lahirDetik: t.length ? Math.min(...t) : null, batasAtas: sig.length >= 1000 };
    },
  };
}

// ═══════════════════════════ (c) CACHE + KUOTA ═══════════════════════════

export interface DeepTercatat { hasil: HasilDeep | null; dariCache: boolean; sebabKosong: string | null; nPanggilan: number; durasiMs: number; catatan: string[] }

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };

/**
 * Pintu tunggal untuk corong T1: cache `cacheMenit` (tabel pipa_deep) → kuota `maksTokenPerJam` → kumpulkan → nilai → simpan.
 * Mengembalikan hasil null + sebab bila nonaktif / bukan Solana / kuota habis / dibatalkan.
 */
/** Kuota TERPISAH per asal (19 Sep, banding MEMEBADI): baris `pipa_deep.asal` = asal ini dihitung terhadap `maksPerJam` miliknya;
 *  tanpa argumen = corong (asal NULL) terhadap `pipa.deep.maksTokenPerJam`. Cache dipakai bersama lintas asal. */
export interface KuotaDeep { asal: string; maksPerJam: number }
export async function deepUntukToken(db: Database.Database, chain: string, ca: string, now: number, signal?: AbortSignal, klien?: KlienDeep, opsi: Partial<OpsiKumpul> = {}, kuota?: KuotaDeep): Promise<DeepTercatat> {
  const c = getConfig().pipa.deep;
  const kosong = (sebab: string): DeepTercatat => ({ hasil: null, dariCache: false, sebabKosong: sebab, nPanggilan: 0, durasiMs: 0, catatan: [] });
  if (!c.aktif) return kosong("nonaktif (pipa.deep.aktif)");
  if (chain !== "solana") return kosong("hanya Solana");
  const kunci = kunciCa(chain, ca);   // Solana: ejaan asli (peka huruf)
  const lama = aman(() => db.prepare("SELECT hasil_json, masukan_json, n_panggilan, durasi_ms FROM pipa_deep WHERE chain = ? AND ca_kunci = ? AND pada >= ? ORDER BY pada DESC LIMIT 1").get(chain, kunci, now - c.cacheMenit * 60_000) as
    { hasil_json: string; masukan_json: string | null; n_panggilan: number; durasi_ms: number } | undefined, undefined);
  if (lama) {
    const h = aman(() => JSON.parse(lama.hasil_json) as HasilDeep & { skorInsiderLama?: number }, null);
    if (h && h.risikoInsider === undefined) h.risikoInsider = Number((h as unknown as Record<string, unknown>)["skor" + "Insider"] ?? 0);   // cache tulisan versi lama
    if (h && h.versi === VERSI_DEEP) return { hasil: h, dariCache: true, sebabKosong: null, nPanggilan: 0, durasiMs: 0, catatan: ["dari cache"] };
    // cache tulisan versi aturan LAMA: data mentahnya masih segar → dinilai ULANG dengan aturan kini (tanpa jaringan); tidak pernah memakai vonis lama
    const mLama = aman(() => JSON.parse(lama.masukan_json ?? "null") as MasukanDeep | null, null);
    if (mLama && typeof mLama === "object" && "nowDetik" in mLama) return { hasil: nilaiDeep(mLama), dariCache: true, sebabKosong: null, nPanggilan: 0, durasiMs: 0, catatan: [`dari cache data (dinilai ulang ${VERSI_DEEP})`] };
  }
  const asal = kuota?.asal ?? null; const maksJam = kuota ? kuota.maksPerJam : c.maksTokenPerJam;
  // DB tanpa kolom `asal` (migrasi 106 belum jalan) → hitungan lama (semua baris), supaya kuota tidak pernah lepas.
  const sejam = aman(() => (db.prepare("SELECT COUNT(*) n FROM pipa_deep WHERE pada >= ? AND COALESCE(asal, '') = ?").get(now - 3600e3, asal ?? "") as { n: number }).n, null)
    ?? aman(() => (db.prepare("SELECT COUNT(*) n FROM pipa_deep WHERE pada >= ?").get(now - 3600e3) as { n: number }).n, 0);
  if (sejam >= maksJam) return kosong(`kuota ${maksJam} token/jam habis${asal ? ` (${asal})` : ""}`);
  if (signal?.aborted) return kosong("dibatalkan");

  const k = await kumpulkanDeep(ca, klien ?? await klienBaku(), { maksPanggilan: c.maksPanggilanPerToken, batasMs: c.batasDetik * 1000, jedaGmgnMs: c.jedaGmgnMs, maksCadanganUmur: c.maksCadanganUmur, signal, ...opsi });
  if (k.dibatalkan && k.masukan.holders === null) return { ...kosong("dibatalkan"), nPanggilan: k.nPanggilan, durasiMs: k.durasiMs, catatan: k.catatan };
  const hasil = nilaiDeep(k.masukan);
  const ringkas = { ...k.masukan, holders: k.masukan.holders?.filter((h) => !h.pool).slice(0, AMBANG_DEEP.freshSampel) ?? null };
  const idBaru = aman(() => db.prepare(
    "INSERT INTO pipa_deep (chain, ca, ca_kunci, pada, mc_usd, skor_insider, rekomendasi, cakupan_pct, n_gagal, n_panggilan, durasi_ms, hasil_json, masukan_json, catatan_json, versi_aturan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(chain, ca, kunci, now, hasil.mcUsd, hasil.risikoInsider, hasil.rekomendasi, hasil.cakupanPct, hasil.nGagal, k.nPanggilan, k.durasiMs, JSON.stringify(hasil), JSON.stringify(ringkas), JSON.stringify(k.catatan), VERSI_DEEP).lastInsertRowid, null);
  if (asal && idBaru !== null) aman(() => db.prepare("UPDATE pipa_deep SET asal = ? WHERE id = ?").run(asal, idBaru), null);
  return { hasil, dariCache: false, sebabKosong: null, nPanggilan: k.nPanggilan, durasiMs: k.durasiMs, catatan: k.catatan };
}
