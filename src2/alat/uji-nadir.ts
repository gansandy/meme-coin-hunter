// UJI NADIR (25 Sep 2026): langkahNadir/grupNadirAktif murni + nadirTick end-to-end (SQLite in-memory + migrasi).
// Lihat docs/riset/skrip/nadir-bt/PRAREG-NADIR.md untuk aturan yang dikunci.
//   npx tsx src2/alat/uji-nadir.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { getConfig } from "../config.js";
import { langkahNadir, grupNadirAktif, nadirTick, ringkasNadir, type StateNadir } from "../belajar/nadir.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const M = 60_000;
const KOSONG: StateNadir = { hargaA: null, puncak: null, puncakPada: null, dipicuPada: null };

console.log("== langkahNadir: fungsi murni ==");
{
  uji("A belum ada data (entryRow null) → tidak melangkah, state apa adanya",
    langkahNadir(KOSONG, { entryRow: null, snapshotBaru: [], hargaTerakhir: null, nowMs: 1000 }).state.hargaA === null);

  const r1 = langkahNadir(KOSONG, { entryRow: { ts: 0, price: 1 }, snapshotBaru: [{ ts: 10 * M, price: 5 }], hargaTerakhir: { ts: 10 * M, price: 1 }, nowMs: 10 * M });
  uji("P=5 (>=3A) tapi H=1=20% dari P → dalam zona 10-30% → TERPICU", r1.terpicu && r1.hargaMasuk === 1, r1);
  uji("terpicu → dipicuPada terisi", r1.state.dipicuPada === 10 * M);

  const r2 = langkahNadir(KOSONG, { entryRow: { ts: 0, price: 1 }, snapshotBaru: [{ ts: 10 * M, price: 2 }], hargaTerakhir: { ts: 10 * M, price: 0.5 } , nowMs: 10 * M });
  uji("P=2 < 3A → TIDAK terpicu walau H/P dalam zona", !r2.terpicu, r2);
  uji("state tetap melangkah (puncak=2) walau tidak terpicu", r2.state.puncak === 2);

  const zonaLuarAtas = langkahNadir(KOSONG, { entryRow: { ts: 0, price: 1 }, snapshotBaru: [{ ts: 10 * M, price: 5 }], hargaTerakhir: { ts: 10 * M, price: 2.5 }, nowMs: 10 * M }); // H=2,5=50% dari P
  uji("P=5>=3A tapi H=50% dari P (>30%) → TIDAK terpicu (luar zona atas)", !zonaLuarAtas.terpicu);
  const zonaLuarBawah = langkahNadir(KOSONG, { entryRow: { ts: 0, price: 1 }, snapshotBaru: [{ ts: 10 * M, price: 5 }], hargaTerakhir: { ts: 10 * M, price: 0.2 }, nowMs: 10 * M }); // H=0,2=4% dari P
  uji("P=5>=3A tapi H=4% dari P (<10%) → TIDAK terpicu (luar zona bawah)", !zonaLuarBawah.terpicu);
  const batasBawah = langkahNadir(KOSONG, { entryRow: { ts: 0, price: 1 }, snapshotBaru: [{ ts: 10 * M, price: 5 }], hargaTerakhir: { ts: 10 * M, price: 0.5 }, nowMs: 10 * M }); // H=0,5=10% tepat
  uji("H tepat 10% dari P → TERPICU (batas inklusif)", batasBawah.terpicu);
  const batasAtas = langkahNadir(KOSONG, { entryRow: { ts: 0, price: 1 }, snapshotBaru: [{ ts: 10 * M, price: 5 }], hargaTerakhir: { ts: 10 * M, price: 1.5 }, nowMs: 10 * M }); // H=1,5=30% tepat
  uji("H tepat 30% dari P → TERPICU (batas inklusif)", batasAtas.terpicu);

  uji("hargaTerakhir null (basi, disaring pemanggil) → TIDAK terpicu walau P & zona memenuhi",
    !langkahNadir(KOSONG, { entryRow: { ts: 0, price: 1 }, snapshotBaru: [{ ts: 10 * M, price: 5 }], hargaTerakhir: null, nowMs: 20 * M }).terpicu);

  // puncak inkremental: dua langkah berurutan, batch kedua turun → puncak TIDAK turun, kursor tetap maju
  const langkah1 = langkahNadir(KOSONG, { entryRow: { ts: 0, price: 1 }, snapshotBaru: [{ ts: 5 * M, price: 4 }], hargaTerakhir: null, nowMs: 5 * M });
  uji("langkah 1: puncak=4, puncakPada=5M (kursor maju walau blm terpicu)", langkah1.state.puncak === 4 && langkah1.state.puncakPada === 5 * M);
  const langkah2 = langkahNadir(langkah1.state, { entryRow: null, snapshotBaru: [{ ts: 8 * M, price: 2 }], hargaTerakhir: { ts: 8 * M, price: 1.2 }, nowMs: 8 * M });
  uji("langkah 2: snapshot baru LEBIH RENDAH (2) → puncak TETAP 4 (tidak turun)", langkah2.state.puncak === 4, langkah2);
  uji("langkah 2: kursor maju ke 8M meski bukan puncak baru", langkah2.state.puncakPada === 8 * M);
  uji("langkah 2: P=4>=3A(1) & H=1,2=30% dari P → TERPICU", langkah2.terpicu);

  // pemicu hanya sekali: state sudah dipicuPada terisi → beku, diproses lagi = tidak berubah & tidak terpicu ulang
  const beku = langkahNadir(langkah2.state, { entryRow: null, snapshotBaru: [{ ts: 20 * M, price: 99 }], hargaTerakhir: { ts: 20 * M, price: 99 }, nowMs: 20 * M });
  uji("state sudah terpicu → beku, TIDAK diproses lagi (snapshot baru diabaikan)", !beku.terpicu && beku.state.puncak === langkah2.state.puncak && beku.state === langkah2.state);
}

console.log("== grupNadirAktif: hanya grup AKTIF berawalan nadir_ ==");
{
  type G = { nama: string; aktif: boolean };
  const grup: G[] = [
    { nama: "nadir_e3", aktif: true }, { nama: "nadir_e2", aktif: true },
    { nama: "nadir_mati", aktif: false }, // nadir_ tapi TIDAK aktif
    { nama: "conv_f", aktif: true }, { nama: "awsnum", aktif: true }, // bukan grup nadir_
  ];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hasil = grupNadirAktif(grup as any);
  uji("hanya nadir_e3 & nadir_e2 lolos (aktif + awalan nadir_)", hasil.length === 2 && hasil.every((g) => g.nama.startsWith("nadir_")), hasil.map((g) => g.nama));
  uji("nadir_mati (tidak aktif) TIDAK lolos", !hasil.some((g) => g.nama === "nadir_mati"));
  uji("conv_f/awsnum (bukan nadir_) TIDAK lolos", !hasil.some((g) => g.nama === "conv_f" || g.nama === "awsnum"));
}

console.log("== nadirTick: end-to-end SQLite in-memory + migrasi ==");
{
  const db = new Database(":memory:");
  jalankanMigrasiKe(db);
  _pakaiDbUntukUji(db);
  getConfig().ujiKertas.aktif = true;
  const T0 = 1_790_000_000_000;
  let nextTokId = 1, nextAlertId = 1;
  const tok = (chain: string, addr: string) => { const id = nextTokId++; db.prepare("INSERT INTO tokens (id, chain, address, first_seen_at, last_updated_at) VALUES (?, ?, ?, ?, ?)").run(id, chain, addr, T0, T0); return id; };
  const snap = (tokenId: number, ts: number, price: number) => db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (?, ?, ?)").run(tokenId, ts, price);
  const alert = (chain: string, ca: string, pada: number) => db.prepare("INSERT INTO kol_alert (id, pada, handle, arah, chain, ca) VALUES (?, ?, 'h1', 'beli', ?, ?)").run(nextAlertId++, pada, chain, ca);

  {
    // tick pertama (kol_alert kosong): hanya menginisialisasi kursor, TIDAK memproses apa pun
    const r0 = await nadirTick(T0 - 1000);
    uji("tick pertama (kursor belum ada): tidak ada yang baru/terpicu", r0.baru === 0 && r0.dipicu === 0, r0);

    // ---- kasus A: pump 5x lalu turun ke 20% dari puncak (dalam zona) → TERPICU ----
    const idA = tok("solana", "CA_A");
    snap(idA, T0, 1.0);            // A = 1.0
    snap(idA, T0 + 10 * M, 5.0);   // P = 5.0 (5x >= 3x)
    snap(idA, T0 + 20 * M, 1.0);   // H = 1.0 = 20% dari P (dalam 10-30%)
    alert("solana", "CA_A", T0);
    const rA = await nadirTick(T0 + 21 * M); // H masih segar (<=10 mnt dari snapshot terakhir)
    uji("kasus A: 1 token baru terdaftar, 1 terpicu", rA.baru === 1 && rA.dipicu === 1, rA);
    const baA = db.prepare("SELECT * FROM nadir_status WHERE ca = 'CA_A'").get() as Record<string, unknown>;
    uji("kasus A: harga_a=1, puncak=5, dipicu_pada terisi, harga_masuk=1", baA.harga_a === 1 && baA.puncak === 5 && baA.dipicu_pada !== null && baA.harga_masuk === 1, baA);

    // pemicu hanya sekali: tick lagi dengan snapshot baru EKSTREM → baris A tidak berubah, tidak dihitung terpicu lagi
    snap(idA, T0 + 30 * M, 999);
    const rAlagi = await nadirTick(T0 + 31 * M);
    uji("kasus A ulang: tidak dihitung 'baru' atau 'dipicu' lagi (sudah beku)", rAlagi.dipicu === 0);
    const baA2 = db.prepare("SELECT * FROM nadir_status WHERE ca = 'CA_A'").get() as Record<string, unknown>;
    uji("kasus A ulang: puncak/harga_masuk TIDAK berubah (baris beku)", baA2.puncak === 5 && baA2.harga_masuk === 1, baA2);

    // ---- kasus B: puncak hanya 2x A (< 3x) → TIDAK pernah terpicu ----
    const idB = tok("solana", "CA_B");
    snap(idB, T0, 1.0);
    snap(idB, T0 + 10 * M, 2.0);   // P=2 < 3A
    snap(idB, T0 + 20 * M, 0.5);   // H=25% dari P=2 (dalam zona value-wise, tapi P belum >=3A)
    alert("solana", "CA_B", T0);
    const rB = await nadirTick(T0 + 21 * M);
    uji("kasus B: P<3A → tidak terpicu", rB.dipicu === 0);
    const baB = db.prepare("SELECT dipicu_pada, puncak FROM nadir_status WHERE ca = 'CA_B'").get() as Record<string, unknown>;
    uji("kasus B: dipicu_pada null, puncak tetap tercatat = 2", baB.dipicu_pada === null && baB.puncak === 2, baB);

    // ---- kasus C: pump cukup tapi H di luar zona (masih tinggi, 60% dari puncak) → TIDAK terpicu ----
    const idC = tok("robinhood", "CA_C");
    snap(idC, T0, 1.0);
    snap(idC, T0 + 10 * M, 4.0);   // P=4 >=3A
    snap(idC, T0 + 20 * M, 2.4);   // H=60% dari P → luar zona (>30%)
    alert("robinhood", "CA_C", T0);
    const rC = await nadirTick(T0 + 21 * M);
    uji("kasus C: H luar zona (60%) → tidak terpicu", rC.dipicu === 0);

    // ---- kasus D: snapshot basi (>10 mnt dari now) → TIDAK terpicu meski zona value-wise cocok ----
    const idD = tok("solana", "CA_D");
    snap(idD, T0, 1.0);
    snap(idD, T0 + 10 * M, 5.0);   // P=5
    snap(idD, T0 + 20 * M, 1.0);   // H=20% dari P, TAPI...
    alert("solana", "CA_D", T0);
    const rD = await nadirTick(T0 + 20 * M + 15 * M); // now = 15 mnt SESUDAH snapshot terakhir → basi (>10 mnt)
    uji("kasus D: snapshot terakhir basi (15 mnt) → tidak terpicu", rD.dipicu === 0);
    const baD = db.prepare("SELECT dipicu_pada, puncak FROM nadir_status WHERE ca = 'CA_D'").get() as Record<string, unknown>;
    uji("kasus D: puncak tetap terupdate (5) walau H basi", baD.puncak === 5 && baD.dipicu_pada === null, baD);

    // ---- kasus E: tanpa look-ahead — snapshot MASA DEPAN (ts > nowMs) tidak dipakai sampai nowMs melewatinya ----
    // TE dimulai SESUDAH nowMs tertinggi yang sudah dipakai di atas (T0+35M) — nowMs job nyata (Date.now()) selalu
    // maju, jadi kandidat lama (CA_B/CA_C/CA_D, belum terpicu) yang ikut diproses ulang tiap tick harus tetap
    // konsisten "basi" (bukan mendadak segar lagi) — mundur ke belakang di sini hanya akan menguji skenario yang
    // tidak pernah terjadi pada job sungguhan.
    const TE = T0 + 40 * M;
    const idE = tok("solana", "CA_E");
    snap(idE, TE, 1.0);             // A=1
    snap(idE, TE + 5 * M, 2.0);     // masih < 3A
    snap(idE, TE + 50 * M, 999);    // "masa depan" relatif terhadap tick pertama di bawah — TIDAK BOLEH terlihat
    alert("solana", "CA_E", TE);
    const rE1 = await nadirTick(TE + 6 * M); // nowMs SEBELUM snapshot 999 (TE+50M)
    uji("kasus E tick1: snapshot masa depan (999) belum boleh terlihat → puncak masih 2, tidak terpicu", rE1.dipicu === 0);
    const baE1 = db.prepare("SELECT puncak FROM nadir_status WHERE ca = 'CA_E'").get() as Record<string, unknown>;
    uji("kasus E tick1: puncak = 2 (BUKAN 999 — tanpa look-ahead)", baE1.puncak === 2, baE1);
    const rE2 = await nadirTick(TE + 51 * M); // sekarang sudah lewat TE+50M → snapshot 999 baru boleh terlihat
    const baE2 = db.prepare("SELECT puncak FROM nadir_status WHERE ca = 'CA_E'").get() as Record<string, unknown>;
    uji("kasus E tick2: sesudah waktunya lewat, puncak baru naik ke 999", baE2.puncak === 999, { rE2, baE2 });

    // ---- kasus F: token dengan alert BUKAN 'beli' (jual) → tidak didaftarkan sama sekali ----
    db.prepare("INSERT INTO kol_alert (id, pada, handle, arah, chain, ca) VALUES (?, ?, 'h1', 'jual', 'solana', 'CA_JUAL_SAJA')").run(nextAlertId++, TE);
    const sebelumJual = db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE ca = 'CA_JUAL_SAJA'").get() as { n: number };
    await nadirTick(TE + 52 * M);
    const sesudahJual = db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE ca = 'CA_JUAL_SAJA'").get() as { n: number };
    uji("alert arah 'jual' (bukan beli) → TIDAK didaftarkan ke nadir_status", sebelumJual.n === 0 && sesudahJual.n === 0);

    // ---- ringkasNadir: rangkuman tidak melempar & memuat angka yang masuk akal ----
    const teks = ringkasNadir(TE + 60 * M);
    uji("ringkasNadir menyebut 'NADIR' & memuat setidaknya 1 dipicu total", teks.includes("NADIR") && /\d+\/\d+ dipicu total/.test(teks), teks);

    _pakaiDbUntukUji(null);
  }
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
