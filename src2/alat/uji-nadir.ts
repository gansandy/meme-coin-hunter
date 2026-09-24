// UJI NADIR (25 Sep 2026, revisi setia-backtest): langkahNadir/grupNadirAktif murni + nadirTick end-to-end
// (SQLite in-memory + migrasi). Lihat docs/riset/skrip/nadir-bt/PRAREG-NADIR.md untuk aturan yang dikunci &
// docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs untuk backtest yang harus ditiru persis oleh uji maju.
//
// PERUBAHAN SEMANTIK vs uji lama (sengaja, lihat src2/belajar/nadir.ts untuk alasan lengkap):
// - langkahNadir sekarang menyisir SETIAP snapshot baru berurutan (bukan cuma "harga terakhir H" terpisah) —
//   parameter `hargaTerakhir` dibuang, diganti pemeriksaan per-snapshot di dalam `snapshotBaru` itu sendiri.
// - Hasil sentuhan zona pertama sekarang punya 3 jenis (picu/historis/terlewat), BUKAN boolean terpicu/tidak.
//   Sentuhan SEBELUM nadir_mulai (mulaiMs) = "historis" TANPA posisi; sesudah mulai & segar = "picu" (posisi
//   nyata); sesudah mulai tapi basi saat diproses = "terlewat" TANPA posisi. KETIGANYA membekukan baris (beda
//   dari uji lama: sentuhan basi dulu TIDAK membekukan baris, sekarang membekukan — supaya penyebut jujur &
//   baris tidak dipindai berulang-ulang tanpa akhir untuk token yang sudah lewat momennya).
// - `dipicuPada` kini = ts snapshot sentuhan itu SENDIRI (data time), bukan `nowMs` saat tick memprosesnya.
//   npx tsx src2/alat/uji-nadir.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji, kvGet } from "../db/database.js";
import { getConfig } from "../config.js";
import { langkahNadir, grupNadirAktif, nadirTick, ringkasNadir, type StateNadir } from "../belajar/nadir.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const M = 60_000;
const KOSONG: StateNadir = { hargaA: null, puncak: null, puncakPada: null, dipicuPada: null };

console.log("== langkahNadir: fungsi murni ==");
{
  uji("A belum ada data (entryRow null) → tidak melangkah, state apa adanya",
    langkahNadir(KOSONG, { entryRow: null, snapshotBaru: [], mulaiMs: 0, backlog: false, nowMs: 1000 }).state.hargaA === null);

  // sentuhan zona = SNAPSHOT NYATA (puncak diperbarui dgn snapshot itu dulu, baru dicek zona thd harga snapshot itu) —
  // beda dari uji lama yg memakai "hargaTerakhir" terpisah; di sini puncak(5) & sentuhan(1=20%) adalah DUA baris nyata.
  const r1 = langkahNadir(KOSONG, {
    entryRow: { ts: 0, price: 1 },
    snapshotBaru: [{ ts: 10 * M, price: 5 }, { ts: 20 * M, price: 1 }],
    mulaiMs: 0, backlog: false, nowMs: 20 * M,
  });
  uji("P=5 (>=3A) lalu snapshot H=1=20% dari P → dalam zona 10-30%, segar → jenis 'picu'", r1.jenis === "picu" && r1.hargaMasuk === 1, r1);
  uji("picu → dipicuPada = ts snapshot sentuhan (bukan nowMs)", r1.state.dipicuPada === 20 * M);

  const r2 = langkahNadir(KOSONG, {
    entryRow: { ts: 0, price: 1 },
    snapshotBaru: [{ ts: 10 * M, price: 2 }, { ts: 20 * M, price: 0.5 }],
    mulaiMs: 0, backlog: false, nowMs: 20 * M,
  });
  uji("P=2 < 3A → TIDAK pernah tersentuh walau harga/P dalam zona value-wise", r2.jenis === null, r2);
  uji("state tetap melangkah (puncak=2) walau tidak tersentuh", r2.state.puncak === 2);

  const zonaLuarAtas = langkahNadir(KOSONG, {
    entryRow: { ts: 0, price: 1 },
    snapshotBaru: [{ ts: 10 * M, price: 5 }, { ts: 20 * M, price: 2.5 }], // 2,5 = 50% dari P
    mulaiMs: 0, backlog: false, nowMs: 20 * M,
  });
  uji("P=5>=3A tapi snapshot=50% dari P (>30%) → TIDAK tersentuh (luar zona atas)", zonaLuarAtas.jenis === null);

  const zonaLuarBawah = langkahNadir(KOSONG, {
    entryRow: { ts: 0, price: 1 },
    snapshotBaru: [{ ts: 10 * M, price: 5 }, { ts: 20 * M, price: 0.2 }], // 0,2 = 4% dari P
    mulaiMs: 0, backlog: false, nowMs: 20 * M,
  });
  uji("P=5>=3A tapi snapshot=4% dari P (<10%) → TIDAK tersentuh (luar zona bawah)", zonaLuarBawah.jenis === null);

  const batasBawah = langkahNadir(KOSONG, {
    entryRow: { ts: 0, price: 1 },
    snapshotBaru: [{ ts: 10 * M, price: 5 }, { ts: 20 * M, price: 0.5 }], // 0,5 = 10% tepat
    mulaiMs: 0, backlog: false, nowMs: 20 * M,
  });
  uji("snapshot tepat 10% dari P → tersentuh (batas inklusif)", batasBawah.jenis === "picu");

  const batasAtas = langkahNadir(KOSONG, {
    entryRow: { ts: 0, price: 1 },
    snapshotBaru: [{ ts: 10 * M, price: 5 }, { ts: 20 * M, price: 1.5 }], // 1,5 = 30% tepat
    mulaiMs: 0, backlog: false, nowMs: 20 * M,
  });
  uji("snapshot tepat 30% dari P → tersentuh (batas inklusif)", batasAtas.jenis === "picu");

  // basi SAAT DIPROSES (>BASI_MS sejak ts sentuhan) → jenis 'terlewat', TANPA posisi, TAPI baris tetap beku
  // (beda dari uji lama: dulu basi = tidak beku, dibiarkan mencoba lagi terus).
  const basi = langkahNadir(KOSONG, {
    entryRow: { ts: 0, price: 1 },
    snapshotBaru: [{ ts: 10 * M, price: 5 }, { ts: 11 * M, price: 1 }],
    mulaiMs: 0, backlog: false, nowMs: 11 * M + 15 * M, // diproses 15 mnt sesudah sentuhan (>BASI_MS 10 mnt)
  });
  uji("sentuhan basi saat diproses → jenis 'terlewat', TANPA posisi (hargaMasuk null)", basi.jenis === "terlewat" && basi.hargaMasuk === null, basi);
  uji("terlewat tetap MEMBEKUKAN baris (dipicuPada terisi = ts sentuhan)", basi.state.dipicuPada === 11 * M);

  // sentuhan SEBELUM mulaiMs (nadir_mulai) → 'historis', TANPA posisi, walau segar saat diproses
  const historis = langkahNadir(KOSONG, {
    entryRow: { ts: 0, price: 1 },
    snapshotBaru: [{ ts: 10 * M, price: 5 }, { ts: 11 * M, price: 1 }],
    mulaiMs: 100 * M, backlog: false, nowMs: 11 * M, // segar (now=ts sentuhan), TAPI ts(11M) < mulaiMs(100M)
  });
  uji("sentuhan sebelum nadir_mulai → jenis 'historis' walau segar, TANPA posisi", historis.jenis === "historis" && historis.hargaMasuk === null, historis);

  // backlog: batch snapshotBaru masih terpotong LIMIT → picu DITUNDA (kursor TIDAK maju melewati sentuhan itu)
  const backlogPicu = langkahNadir(KOSONG, {
    entryRow: { ts: 0, price: 1 },
    snapshotBaru: [{ ts: 5 * M, price: 5 }, { ts: 6 * M, price: 1 }],
    mulaiMs: 0, backlog: true, nowMs: 6 * M, // akan jadi 'picu' bila backlog=false, tapi backlog=true → tunda
  });
  uji("backlog=true & sentuhan akan jadi picu → DITUNDA (jenis null, TIDAK beku)", backlogPicu.jenis === null && backlogPicu.state.dipicuPada === null, backlogPicu);
  uji("backlog+tunda: kursor TIDAK maju melewati snapshot sentuhan (puncakPada tetap di snapshot SEBELUMNYA)", backlogPicu.state.puncakPada === 5 * M, backlogPicu);

  // backlog TIDAK menunda 'historis' (sudah final begitu ts-nya diketahui, tidak tergantung kelengkapan data)
  const backlogHistoris = langkahNadir(KOSONG, {
    entryRow: { ts: 0, price: 1 },
    snapshotBaru: [{ ts: 5 * M, price: 5 }, { ts: 6 * M, price: 1 }],
    mulaiMs: 100 * M, backlog: true, nowMs: 6 * M,
  });
  uji("backlog=true tapi sentuhan historis (sebelum mulaiMs) → TETAP diputuskan (tidak ditunda)", backlogHistoris.jenis === "historis", backlogHistoris);

  // puncak inkremental lintas dua panggilan (dua tick): batch kedua berisi harga lebih rendah dulu (tidak
  // menyentuh zona), lalu tepat di batas atas 30% pada baris berikutnya di batch yang SAMA → picu.
  const langkah1 = langkahNadir(KOSONG, { entryRow: { ts: 0, price: 1 }, snapshotBaru: [{ ts: 5 * M, price: 4 }], mulaiMs: 0, backlog: false, nowMs: 5 * M });
  uji("langkah 1: puncak=4, puncakPada=5M (kursor maju walau blm tersentuh)", langkah1.state.puncak === 4 && langkah1.state.puncakPada === 5 * M);
  const langkah2 = langkahNadir(langkah1.state, {
    entryRow: null,
    snapshotBaru: [{ ts: 7 * M, price: 2 }, { ts: 8 * M, price: 1.2 }], // 2 di luar zona (>1,2 batas atas), 1,2=30% tepat
    mulaiMs: 0, backlog: false, nowMs: 8 * M,
  });
  uji("langkah 2: baris pertama batch (2, luar zona) TIDAK memicu, puncak TETAP 4 (tidak turun)", langkah2.state.puncak === 4, langkah2);
  uji("langkah 2: baris kedua batch (1,2=30% tepat) → jenis 'picu', dipicuPada=8M", langkah2.jenis === "picu" && langkah2.state.dipicuPada === 8 * M, langkah2);

  // pemicu hanya sekali: state sudah dipicuPada terisi → beku, diproses lagi = REFERENSI SAMA, jenis null
  const beku = langkahNadir(langkah2.state, { entryRow: null, snapshotBaru: [{ ts: 20 * M, price: 99 }], mulaiMs: 0, backlog: false, nowMs: 20 * M });
  uji("state sudah beku → TIDAK diproses lagi (snapshot baru diabaikan, referensi state sama)", beku.jenis === null && beku.state === langkah2.state);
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
    // tick pertama (kol_alert kosong): hanya menginisialisasi kursor (MIN(id)-1 di jangkauan 14 hari = 0 krn
    // kol_alert kosong) + kv "nadir_mulai" = now, TIDAK memproses apa pun.
    const r0 = await nadirTick(T0 - 1000);
    uji("tick pertama (kursor belum ada): tidak ada yang baru/tersentuh", r0.baru === 0 && r0.picu === 0 && r0.historis === 0 && r0.terlewat === 0, r0);
    uji("tick pertama: kv nadir_kursor_alert diinisialisasi ke 0 (kol_alert kosong)", kvGet("nadir_kursor_alert") === "0");
    uji("tick pertama: kv nadir_mulai = now (T0-1000)", kvGet("nadir_mulai") === String(T0 - 1000));
    const MULAI = T0 - 1000;

    // ---- kasus HISTORIS: pump+sentuhan zona SEBELUM nadir_mulai (MULAI) → dicatat sbg penyebut, TANPA posisi ----
    const idH = tok("solana", "CA_HISTORIS");
    snap(idH, T0 - 100 * M, 1.0);  // A = 1.0, jauh sebelum MULAI
    snap(idH, T0 - 90 * M, 5.0);   // P = 5.0 (>=3x), masih sebelum MULAI
    snap(idH, T0 - 80 * M, 1.0);   // sentuhan 20% dari P, TS < MULAI → historis
    alert("solana", "CA_HISTORIS", T0 - 100 * M);
    const rH = await nadirTick(T0); // diproses lama sesudahnya — historis tidak tergantung kesegaran
    uji("kasus historis: 1 token baru terdaftar, 1 historis (bukan picu)", rH.baru === 1 && rH.historis === 1 && rH.picu === 0, rH);
    const baH = db.prepare("SELECT * FROM nadir_status WHERE ca = 'CA_HISTORIS'").get() as Record<string, unknown>;
    uji("kasus historis: jenis='historis', dipicu_pada=ts sentuhan, harga_masuk NULL (tanpa posisi)",
      baH.jenis === "historis" && baH.dipicu_pada === T0 - 80 * M && baH.harga_masuk === null, baH);

    // ---- kasus PICU: pump+sentuhan SESUDAH MULAI, diproses SEGAR (<=BASI_MS) → posisi paper nyata ----
    const idP = tok("solana", "CA_PICU");
    snap(idP, T0 + 10 * M, 1.0);
    snap(idP, T0 + 20 * M, 5.0);   // P=5 (5x)
    snap(idP, T0 + 30 * M, 1.0);   // sentuhan 20% dari P, TS > MULAI
    alert("solana", "CA_PICU", T0 + 10 * M);
    const rP = await nadirTick(T0 + 31 * M); // 1 mnt sesudah sentuhan → segar
    uji("kasus picu: 1 token baru terdaftar, 1 picu", rP.baru === 1 && rP.picu === 1, rP);
    const baP = db.prepare("SELECT * FROM nadir_status WHERE ca = 'CA_PICU'").get() as Record<string, unknown>;
    uji("kasus picu: jenis='picu', harga_a=1, puncak=5, harga_masuk=1", baP.jenis === "picu" && baP.harga_a === 1 && baP.puncak === 5 && baP.harga_masuk === 1, baP);

    // beku sekali: tick lagi dengan snapshot baru EKSTREM → baris tidak berubah, tidak dihitung lagi
    snap(idP, T0 + 40 * M, 999);
    const rPlagi = await nadirTick(T0 + 41 * M);
    uji("kasus picu ulang: tidak dihitung lagi (sudah beku)", rPlagi.picu === 0 && rPlagi.historis === 0 && rPlagi.terlewat === 0);
    const baP2 = db.prepare("SELECT puncak, harga_masuk FROM nadir_status WHERE ca = 'CA_PICU'").get() as Record<string, unknown>;
    uji("kasus picu ulang: puncak/harga_masuk TIDAK berubah (baris beku)", baP2.puncak === 5 && baP2.harga_masuk === 1, baP2);

    // ---- kasus TERLEWAT: pump+sentuhan SESUDAH MULAI, tapi diproses SESUDAH basi (>BASI_MS) → tanpa posisi ----
    const idT = tok("solana", "CA_TERLEWAT");
    snap(idT, T0 + 50 * M, 1.0);
    snap(idT, T0 + 60 * M, 5.0);
    snap(idT, T0 + 70 * M, 1.0);   // sentuhan
    alert("solana", "CA_TERLEWAT", T0 + 50 * M);
    const rT = await nadirTick(T0 + 70 * M + 15 * M); // diproses 15 mnt sesudah sentuhan → basi
    uji("kasus terlewat: 1 terlewat, bukan picu", rT.terlewat === 1 && rT.picu === 0, rT);
    const baT = db.prepare("SELECT jenis, dipicu_pada, harga_masuk FROM nadir_status WHERE ca = 'CA_TERLEWAT'").get() as Record<string, unknown>;
    uji("kasus terlewat: jenis='terlewat', beku, harga_masuk NULL", baT.jenis === "terlewat" && baT.dipicu_pada !== null && baT.harga_masuk === null, baT);

    // ---- kasus B: puncak hanya 2x A (< 3x) → TIDAK pernah tersentuh ----
    const idB = tok("solana", "CA_B");
    snap(idB, T0 + 80 * M, 1.0);
    snap(idB, T0 + 90 * M, 2.0);   // P=2 < 3A
    alert("solana", "CA_B", T0 + 80 * M);
    const rB = await nadirTick(T0 + 91 * M);
    uji("kasus B: P<3A → tidak tersentuh", rB.picu === 0 && rB.historis === 0 && rB.terlewat === 0);
    const baB = db.prepare("SELECT dipicu_pada, puncak FROM nadir_status WHERE ca = 'CA_B'").get() as Record<string, unknown>;
    uji("kasus B: dipicu_pada null, puncak tetap tercatat = 2", baB.dipicu_pada === null && baB.puncak === 2, baB);

    // ---- kasus C: pump cukup tapi harga di luar zona (masih tinggi, 60% dari puncak) → TIDAK tersentuh ----
    const idC = tok("robinhood", "CA_C");
    snap(idC, T0 + 100 * M, 1.0);
    snap(idC, T0 + 110 * M, 4.0);  // P=4 >=3A
    snap(idC, T0 + 120 * M, 2.4);  // 60% dari P → luar zona (>30%)
    alert("robinhood", "CA_C", T0 + 100 * M);
    const rC = await nadirTick(T0 + 121 * M);
    uji("kasus C: harga luar zona (60%) → tidak tersentuh", rC.picu === 0 && rC.historis === 0 && rC.terlewat === 0);

    // ---- kasus E: tanpa look-ahead — snapshot MASA DEPAN (ts > nowMs) tidak dipakai sampai nowMs melewatinya ----
    const TE = T0 + 130 * M;
    const idE = tok("solana", "CA_E");
    snap(idE, TE, 1.0);             // A=1
    snap(idE, TE + 5 * M, 2.0);     // masih < 3A
    snap(idE, TE + 50 * M, 999);    // "masa depan" relatif thd tick pertama di bawah — TIDAK BOLEH terlihat
    alert("solana", "CA_E", TE);
    const rE1 = await nadirTick(TE + 6 * M); // nowMs SEBELUM snapshot 999 (TE+50M)
    uji("kasus E tick1: snapshot masa depan (999) belum boleh terlihat → puncak masih 2, tidak tersentuh", rE1.picu === 0 && rE1.historis === 0 && rE1.terlewat === 0);
    const baE1 = db.prepare("SELECT puncak FROM nadir_status WHERE ca = 'CA_E'").get() as Record<string, unknown>;
    uji("kasus E tick1: puncak = 2 (BUKAN 999 — tanpa look-ahead)", baE1.puncak === 2, baE1);
    const rE2 = await nadirTick(TE + 51 * M); // sekarang sudah lewat TE+50M → snapshot 999 baru boleh terlihat
    const baE2 = db.prepare("SELECT puncak, dipicu_pada FROM nadir_status WHERE ca = 'CA_E'").get() as Record<string, unknown>;
    // puncak baru (999) ITU SENDIRI adalah snapshot puncak (ratio=1) → bukan sentuhan zona, TIDAK tersentuh
    uji("kasus E tick2: sesudah waktunya lewat, puncak naik ke 999, TETAP tidak tersentuh (999 adalah puncak itu sendiri)", baE2.puncak === 999 && baE2.dipicu_pada === null, { rE2, baE2 });

    // ---- kasus F: token dengan alert BUKAN 'beli' (jual) → tidak didaftarkan sama sekali ----
    db.prepare("INSERT INTO kol_alert (id, pada, handle, arah, chain, ca) VALUES (?, ?, 'h1', 'jual', 'solana', 'CA_JUAL_SAJA')").run(nextAlertId++, TE);
    const sebelumJual = db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE ca = 'CA_JUAL_SAJA'").get() as { n: number };
    await nadirTick(TE + 52 * M);
    const sesudahJual = db.prepare("SELECT COUNT(*) n FROM nadir_status WHERE ca = 'CA_JUAL_SAJA'").get() as { n: number };
    uji("alert arah 'jual' (bukan beli) → TIDAK didaftarkan ke nadir_status", sebelumJual.n === 0 && sesudahJual.n === 0);

    // ---- ringkasNadir: rangkuman tidak melempar & memuat angka yang masuk akal (dipantau/backlog/picu/historis/terlewat) ----
    const teks = ringkasNadir(TE + 60 * M);
    uji("ringkasNadir menyebut 'NADIR', 'backlog', & memuat setidaknya 1 picu total",
      teks.includes("NADIR") && teks.includes("backlog") && /picu \d+\/24j \(\d+ total\)/.test(teks) && /historis \d+\/24j \(\d+ total\)/.test(teks) && /terlewat \d+\/24j \(\d+ total\)/.test(teks),
      teks);

    _pakaiDbUntukUji(null);
  }
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
