// MESIN REPLAY SATU REKENING (17 Sep 2026, riset S) — menjawab kritik Astra §1: `lib-bt.ts` memberi modal yang SAMA
// secara independen ke setiap trade, jadi jumlahnya mengukur "kumpulan peluang", bukan pertumbuhan satu rekening $40.
// Modul ini menjalankan ledger ekuitas SATU SALDO dari daftar sinyal yang sudah punya waktu masuk aktual:
//
//   • saldo awal $40, cadangan gas $2 (tidak boleh dipakai beli), TANPA top-up;
//   • ukuran = `gmgnTrade.modalPctSaldo` (25 % saldo) dengan lantai `modalMinUsd` ($6) dan batas atas opsional;
//     karena biaya TETAP per tx, PnL TIDAK proporsional terhadap ukuran → tiap posisi disimulasi ULANG pada
//     ukuran yang benar-benar dialokasikan (callback `jalankan`), bukan diskalakan dari hasil $40;
//   • maksimum 1 posisi terbuka per chain (`maksPosisiChain`), sinyal yang datang saat slot penuh → `skipped_slot`;
//   • sinyal yang datang saat kas tidak cukup → `skipped_capital` (dicatat, tidak dibuang);
//   • pelepasan modal saat TP parsial: setiap penjualan (`Trade.arus`) mengkredit kas pada waktunya sendiri,
//     jadi TP1 mengembalikan separuh modal sebelum posisi tutup;
//   • drawdown dihitung dari KURVA EKUITAS menurut waktu (kas + nilai posisi terbuka pada tiap snapshot),
//     bukan dari penjumlahan net trade berurutan seperti `evaluasi().dd`;
//   • posisi `unresolved` (gap data) dilaporkan terpisah: eksposur, dan saldo akhir skenario stres (sisa −100 %).
//
// KOREKSI 17 Sep 2026 (temuan Astra §3): field `ekuitasStres` DIHAPUS. Nilainya dulu hanya pengurangan di akhir
// ketika `stres` tidak aktif — modal yang hangus tidak pernah mengecilkan posisi berikutnya, sehingga jumlah entry
// tetap sama dan angka stres terlalu optimistis. Pemakai WAJIB lewat `replayDuaCabang()` yang menjalankan DUA
// replay penuh ({pusat, stres}); tiap cabang punya saldo, MDD kurva, fee, eksposur, dan jumlah entry sendiri.
//
// Varian pembanding diagnostik: `ukuranTetap: 8` → satu posisi $8, tanpa averaging.
import type { Trade } from "./lib-bt.js";

export interface SinyalPortofolio {
  id: string;
  chain: string;
  label?: string;
  /** Waktu MASUK aktual (snapshot entry), bukan waktu sinyal mentah. */
  waktu: number;
  /** Simulasi ulang posisi ini pada ukuran `modal` (harus memakai `rekamTanda: true`). */
  jalankan: (modal: number) => Trade;
}

export interface OpsiPortofolio {
  saldoAwal?: number;          // default 40
  cadanganGas?: number;        // default 2
  pctSaldo?: number;           // default 25
  minUsd?: number;             // default 6
  maksUsd?: number | null;     // batas atas per posisi (default null)
  maksPosisiChain?: number;    // default 1
  ukuranTetap?: number | null; // varian pembanding (mis. $8); mengalahkan pctSaldo
  /** Skenario stres DIJALANKAN ULANG: sisa posisi `unresolved` dianggap −100 % (penjualan sesudah gap dibatalkan),
   *  sehingga ukuran posisi berikutnya ikut mengecil — bukan sekadar pengurangan saldo akhir di atas kertas. */
  stres?: boolean;
}

export interface BarisPortofolio {
  id: string; chain: string; label?: string; status: "masuk" | "skipped_capital" | "skipped_slot";
  modal: number; masuk: number; keluar: number | null; net: number; netStres: number; biaya: number;
  alasan: string; unresolved: boolean; eksposur: number; saldoSebelum: number;
}

export interface HasilPortofolio {
  /** Cabang mana yang dijalankan: `pusat` (unresolved dipercaya) atau `stres` (unresolved −100 %, DIJALANKAN ULANG). */
  cabang: "pusat" | "stres";
  saldoAwal: number; saldoAkhir: number; realized: number; ekuitasAkhir: number;
  feeTotal: number; maxDrawdown: number; maxDrawdownPct: number; ekuitasPuncak: number; ekuitasTerendah: number;
  nSinyal: number; nMasuk: number; nDilewatiModal: number; nDilewatiSlot: number;
  /** Nominal $ yang TIDAK jadi ditempatkan karena kas kurang (skipped_capital) — 0 di cabang pusat bila modal selalu cukup. */
  modalDilewati: number;
  nUnresolved: number; eksposurUnresolved: number;
  kurva: Array<{ ts: number; ekuitas: number }>;
  baris: BarisPortofolio[];
}

/** Dua cabang replay PENUH atas sinyal yang sama: skenario pusat dan skenario stres. */
export interface DuaCabangPortofolio { pusat: HasilPortofolio; stres: HasilPortofolio; }

/** Jalankan ledger ekuitas satu rekening atas `sinyal` (urutan waktu masuk aktual). */
export function replaySatuRekening(sinyal: SinyalPortofolio[], opsi: OpsiPortofolio = {}): HasilPortofolio {
  const saldoAwal = opsi.saldoAwal ?? 40, gas = opsi.cadanganGas ?? 2, pct = opsi.pctSaldo ?? 25;
  const minUsd = opsi.minUsd ?? 6, maksUsd = opsi.maksUsd ?? null, maksChain = opsi.maksPosisiChain ?? 1;
  const urut = [...sinyal].sort((a, b) => a.waktu - b.waktu);

  let kas = saldoAwal;
  const baris: BarisPortofolio[] = [];
  const terbuka: Array<{ chain: string; keluar: number }> = [];
  // arus kas & tanda nilai posisi untuk kurva ekuitas
  const evKas: Array<{ ts: number; delta: number }> = [];
  const evTanda: Array<{ ts: number; pos: string; nilai: number }> = [];
  // antrean kredit yang belum masuk kas (penjualan yang terjadi sesudah waktu sinyal berikutnya)
  const antre: Array<{ ts: number; kas: number }> = [];
  const cairkan = (sampai: number) => {
    for (let i = antre.length - 1; i >= 0; i--) if (antre[i]!.ts <= sampai) { kas += antre[i]!.kas; antre.splice(i, 1); }
    for (let i = terbuka.length - 1; i >= 0; i--) if (terbuka[i]!.keluar <= sampai) terbuka.splice(i, 1);
  };

  for (const s of urut) {
    cairkan(s.waktu);
    const saldoSebelum = kas;                  // kas SEBELUM posisi ini didebit (sesudah semua penjualan cair)
    const slot = terbuka.filter((t) => t.chain === s.chain).length;
    const dasar = (st: BarisPortofolio["status"], modal: number): BarisPortofolio =>
      ({ id: s.id, chain: s.chain, label: s.label, status: st, modal, masuk: s.waktu, keluar: null, net: 0, netStres: 0, biaya: 0, alasan: st, unresolved: false, eksposur: 0, saldoSebelum });
    if (slot >= maksChain) { baris.push(dasar("skipped_slot", 0)); continue; }
    let modal = opsi.ukuranTetap ?? Math.max(minUsd, (kas * pct) / 100);
    if (maksUsd !== null) modal = Math.min(modal, maksUsd);
    if (modal > kas - gas || modal < minUsd) { baris.push(dasar("skipped_capital", modal)); continue; }

    const t0 = s.jalankan(modal);
    const t: Trade = opsi.stres && t0.status === "unresolved"
      ? { ...t0, net: t0.netStres ?? t0.net, arus: (t0.arus ?? []).slice(0, -1) }   // pelepasan sesudah gap dibatalkan
      : t0;
    kas -= modal;
    evKas.push({ ts: s.waktu, delta: -modal });
    for (const a of t.arus ?? []) { antre.push({ ts: a.ts, kas: a.kas }); evKas.push({ ts: a.ts, delta: a.kas }); }
    for (const m of t.tanda ?? []) evTanda.push({ ts: m.ts, pos: s.id, nilai: m.nilai });
    evTanda.push({ ts: t.keluar, pos: s.id, nilai: 0 });
    terbuka.push({ chain: s.chain, keluar: t.keluar });
    baris.push({
      ...dasar("masuk", modal), keluar: t.keluar, net: t.net, netStres: t.netStres ?? t.net, biaya: t.biaya ?? 0,
      alasan: t.alasan, unresolved: t.status === "unresolved", eksposur: t.eksposur ?? 0,
    });
  }
  cairkan(Infinity);

  // ── kurva ekuitas menurut waktu: kas berjalan + nilai seluruh posisi terbuka ──
  const stempel = [...new Set([...evKas.map((e) => e.ts), ...evTanda.map((e) => e.ts)])].sort((a, b) => a - b);
  const kasPer = new Map<number, number>(); for (const e of evKas) kasPer.set(e.ts, (kasPer.get(e.ts) ?? 0) + e.delta);
  const tandaPer = new Map<number, Array<{ pos: string; nilai: number }>>();
  for (const e of evTanda) { const a = tandaPer.get(e.ts) ?? []; a.push({ pos: e.pos, nilai: e.nilai }); tandaPer.set(e.ts, a); }
  const mark = new Map<string, number>();
  let k = saldoAwal, puncak = saldoAwal, terendah = saldoAwal, dd = 0;
  const kurva: Array<{ ts: number; ekuitas: number }> = [];
  for (const ts of stempel) {
    k += kasPer.get(ts) ?? 0;
    for (const m of tandaPer.get(ts) ?? []) { if (m.nilai <= 0) mark.delete(m.pos); else mark.set(m.pos, m.nilai); }
    let eq = k; for (const v of mark.values()) eq += v;
    kurva.push({ ts, ekuitas: eq });
    puncak = Math.max(puncak, eq); terendah = Math.min(terendah, eq); dd = Math.min(dd, eq - puncak);
  }

  const masuk = baris.filter((b) => b.status === "masuk");
  const unres = masuk.filter((b) => b.unresolved);
  return {
    cabang: opsi.stres ? "stres" : "pusat",
    saldoAwal, saldoAkhir: kas, realized: kas - saldoAwal, ekuitasAkhir: kas,
    feeTotal: masuk.reduce((a, b) => a + b.biaya, 0),
    modalDilewati: baris.filter((b) => b.status === "skipped_capital").reduce((a, b) => a + b.modal, 0),
    maxDrawdown: dd, maxDrawdownPct: puncak > 0 ? (dd / puncak) * 100 : 0, ekuitasPuncak: puncak, ekuitasTerendah: terendah,
    nSinyal: baris.length, nMasuk: masuk.length,
    nDilewatiModal: baris.filter((b) => b.status === "skipped_capital").length,
    nDilewatiSlot: baris.filter((b) => b.status === "skipped_slot").length,
    nUnresolved: unres.length, eksposurUnresolved: unres.reduce((a, b) => a + b.eksposur, 0),
    kurva, baris,
  };
}

/** Jalankan DUA replay penuh atas sinyal yang sama. Cabang `stres` bukan pengurangan di akhir: posisi `unresolved`
 *  dianggap hilang PADA SAAT terjadi, sehingga kas — dan karena itu ukuran serta jumlah entry berikutnya — ikut mengecil. */
export function replayDuaCabang(sinyal: SinyalPortofolio[], opsi: OpsiPortofolio = {}): DuaCabangPortofolio {
  return {
    pusat: replaySatuRekening(sinyal, { ...opsi, stres: false }),
    stres: replaySatuRekening(sinyal, { ...opsi, stres: true }),
  };
}

export const ringkasPortofolio = (h: HasilPortofolio): string =>
  `[${h.cabang}] saldo $${h.saldoAwal.toFixed(2)} → $${h.saldoAkhir.toFixed(2)} (realized ${h.realized >= 0 ? "+" : ""}${h.realized.toFixed(2)}) | MDD ${h.maxDrawdown.toFixed(2)} (${h.maxDrawdownPct.toFixed(1)} %) terendah $${h.ekuitasTerendah.toFixed(2)} | fee $${h.feeTotal.toFixed(2)} | masuk ${h.nMasuk}/${h.nSinyal}, lewat modal ${h.nDilewatiModal} ($${h.modalDilewati.toFixed(2)}), lewat slot ${h.nDilewatiSlot}, unresolved ${h.nUnresolved} (eksposur $${h.eksposurUnresolved.toFixed(2)})`;

/** Dua baris: cabang pusat dan cabang stres, masing-masing hasil replay penuh. */
export const ringkasDuaCabang = (d: DuaCabangPortofolio, indent = ""): string =>
  `${indent}PUSAT: ${ringkasPortofolio(d.pusat)}\n${indent}STRES: ${ringkasPortofolio(d.stres)}`;

/** Bentuk ringkas untuk JSON — dipakai sama oleh semua skrip bt-*. */
export const jsonPortofolio = (h: HasilPortofolio): Record<string, unknown> => ({
  cabang: h.cabang, saldoAwal: h.saldoAwal, saldoAkhir: +h.saldoAkhir.toFixed(2), realized: +h.realized.toFixed(2),
  ekuitasAkhir: +h.ekuitasAkhir.toFixed(2), fee: +h.feeTotal.toFixed(2),
  mdd: +h.maxDrawdown.toFixed(2), mddPct: +h.maxDrawdownPct.toFixed(1),
  puncak: +h.ekuitasPuncak.toFixed(2), terendah: +h.ekuitasTerendah.toFixed(2),
  nSinyal: h.nSinyal, nMasuk: h.nMasuk, lewatModal: h.nDilewatiModal, modalDilewati: +h.modalDilewati.toFixed(2),
  lewatSlot: h.nDilewatiSlot, unresolved: h.nUnresolved, eksposur: +h.eksposurUnresolved.toFixed(2),
});

export const jsonDuaCabang = (d: DuaCabangPortofolio): Record<string, unknown> =>
  ({ pusat: jsonPortofolio(d.pusat), stres: jsonPortofolio(d.stres) });
