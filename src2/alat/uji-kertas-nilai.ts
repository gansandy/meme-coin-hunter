// UJI UJI-KERTAS: PENILAIAN & FALLBACK HARGA (25 Sep 2026, perbaikan direktur 25 Sep 01:28 WIB) — SQLite
// in-memory + migrasi. Tiga baris diperbaiki, tiga bagian uji:
//   A. catatCaUji/ujiKertasIsiHargaMenunggu: fallback harga token_snapshots saat GMGN gagal, status
//      "menunggu_harga" dicoba ulang, batas 30 mnt → "unknown", SELALU dijangkarkan ke waktu kartu (tanpa
//      look-ahead/lookback yang menguntungkan walau dicoba ulang lama sesudahnya).
//   C. ujiKertasNilaiTick: puncak_x/hasil_x/harga_terakhir terisi dari token_snapshots (Solana & Robinhood,
//      grup biasa & grup tangga M3) TANPA panggilan jaringan sama sekali saat snapshot tersedia (GMGN hanya
//      cadangan) — dibuktikan dengan globalThis.fetch yang MELEMPAR bila dipanggil.
//   D. Kecepatan: batch beberapa baris bersumber snapshot selesai jauh di bawah 800 ms/baris (jeda lama lama).
//   E. TANPA SARINGAN (25 Sep 2026, pemilik: "filter kita tidak usah dipakai di call awsnum, tidak berguna"):
//      grup dengan tanpaSaringan=true hanya memanggil GMGN token/info (harga & MC), TIDAK security/top traders/
//      top holders — lolos_filter dicatat NULL. Grup lain (tanpaSaringan null/absen) tetap 4 panggilan seperti semula.
//   npx tsx src2/alat/uji-kertas-nilai.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { getConfig } from "../config.js";
import {
  cariHargaSnapshotUji, catatCaUji, hitungRekening, ujiKertasIsiHargaMenunggu, ujiKertasNilaiTick,
} from "../belajar/ujiKertas.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const dekat = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;
const M = 60_000;
const T0 = 1_790_000_000_000;

// Jaringan DILARANG kecuali test yang eksplisit mengizinkannya — GMGN OpenAPI TIDAK boleh dipanggil saat
// token_snapshots sudah mencukupi (baris C: "sumber utama"). apiGet/apiPost sendiri juga sudah pulang duluan
// tanpa gmgnApiKey (default kosong di uji ini), tapi pagar fetch ini membuktikan langsung tidak ada percobaan.
let nFetch = 0;
const fetchAsli = globalThis.fetch;
const fetchDilarang = (async (masukan: unknown) => { nFetch++; throw new Error(`UJI: jaringan DILARANG (${String(masukan).slice(0, 80)})`); }) as typeof fetch;
globalThis.fetch = fetchDilarang;

const db = new Database(":memory:");
jalankanMigrasiKe(db);
_pakaiDbUntukUji(db);
getConfig().ujiKertas.aktif = true;

let nextTokId = 1;
const tok = (chain: string, addr: string): number => {
  const id = nextTokId++;
  db.prepare("INSERT INTO tokens (id, chain, address, first_seen_at, last_updated_at) VALUES (?, ?, ?, ?, ?)").run(id, chain, addr, T0, T0);
  return id;
};
const snap = (tokenId: number, ts: number, price: number) => db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (?, ?, ?)").run(tokenId, ts, price);

console.log("== baris A: cariHargaSnapshotUji — fungsi murni DB, tanpa jaringan ==");
{
  const idA = tok("solana", "CA_A1");
  snap(idA, T0 - 3 * M, 1.23);          // 3 mnt SEBELUM target → dalam jendela 10 mnt
  const r1 = cariHargaSnapshotUji("solana" as never, "CA_A1", T0);
  uji("snapshot 3 mnt sebelum target → dipakai (arah sebelum)", r1?.arah === "sebelum" && dekat(r1.harga, 1.23), r1);

  const idA2 = tok("solana", "CA_A2");
  snap(idA2, T0 + 4 * M, 4.56);         // hanya ada snapshot SESUDAH target, dalam jendela 5 mnt
  const r2 = cariHargaSnapshotUji("solana" as never, "CA_A2", T0);
  uji("tak ada snapshot sebelum → snapshot pertama sesudah (≤5 mnt) dipakai", r2?.arah === "sesudah" && dekat(r2.harga, 4.56), r2);

  const idA3 = tok("solana", "CA_A3");
  snap(idA3, T0 - 12 * M, 9.99);        // 12 mnt sebelum → DI LUAR jendela 10 mnt
  const r3 = cariHargaSnapshotUji("solana" as never, "CA_A3", T0);
  uji("snapshot di luar jendela (12 mnt sebelum, tak ada sesudah) → null", r3 === null, r3);

  const r4 = cariHargaSnapshotUji("solana" as never, "CA_TAK_ADA_TOKEN", T0);
  uji("token tak pernah tercatat sama sekali → null (bukan lempar)", r4 === null);

  const idA5 = tok("solana", "CA_A5");
  snap(idA5, T0 - 10 * M, 7.0);         // TEPAT 10 mnt sebelum → batas inklusif
  const r5 = cariHargaSnapshotUji("solana" as never, "CA_A5", T0);
  uji("tepat 10 mnt sebelum target → batas inklusif, dipakai", r5?.arah === "sebelum" && dekat(r5.harga, 7.0), r5);
}

console.log("== hitungRekening: baris menunggu_harga TIDAK memakan kas/slot (fungsi murni) ==");
{
  const rows = [
    { status: "menunggu_harga", hasil_x: null, chain: "solana" as const },
    { status: "aktif", hasil_x: null, chain: "solana" as const },
  ];
  const rek = hitungRekening(rows, { modalAwalUsd: 50, maksSlot: 5, batasRugiUsd: 25 }, 5, (x) => x);
  uji("menunggu_harga masuk hitungan 'unknown' (bukan aktif, tidak memotong kas)", rek.unknown === 1 && rek.aktif === 1 && dekat(rek.kas, 45), rek);
}

console.log("== baris A end-to-end: catatCaUji fallback snapshot + ujiKertasIsiHargaMenunggu ==");
{
  getConfig().ujiKertas.grup = [
    { nama: "t_plain", aktif: true, chat: "internal:t_plain", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 14, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null },
  ] as never;
  const g = getConfig().ujiKertas.grup[0]!;

  // fallback "sebelum": harga GMGN kosong (tanpa apiKey → info null), tapi ada snapshot 2 mnt sebelum kartu.
  const T1 = T0 + 1000 * M;
  const idF1 = tok("solana", "CA_FALLBACK_SEBELUM");
  snap(idF1, T1 - 2 * M, 2.5);
  const baru1 = await catatCaUji(g, "CA_FALLBACK_SEBELUM", "solana" as never, "x", T1, T1);
  const rowF1 = db.prepare("SELECT status, harga_masuk, alasan_status FROM uji_kertas WHERE ca = ?").get("CA_FALLBACK_SEBELUM") as Record<string, unknown>;
  uji("GMGN kosong tapi ada snapshot dekat → dicatat langsung 'aktif' (bukan unknown)", baru1 && rowF1.status === "aktif" && dekat(rowF1.harga_masuk as number, 2.5), rowF1);
  uji("alasan_status menandai sumber = harga_snapshot", rowF1.alasan_status === "harga_snapshot", rowF1);

  // tanpa snapshot sama sekali dekat kartu → "menunggu_harga" (BUKAN unknown langsung)
  const T2 = T0 + 2000 * M;
  await catatCaUji(g, "CA_MENUNGGU", "solana" as never, "x", T2, T2);
  const rowM0 = db.prepare("SELECT status, harga_masuk FROM uji_kertas WHERE ca = ?").get("CA_MENUNGGU") as Record<string, unknown>;
  uji("tanpa GMGN & tanpa snapshot → 'menunggu_harga', harga_masuk NULL (bukan unknown permanen)", rowM0.status === "menunggu_harga" && rowM0.harga_masuk === null, rowM0);

  // retry SEBELUM 30 mnt, masih tanpa snapshot dekat kartu → tetap menunggu_harga
  ujiKertasIsiHargaMenunggu(T2 + 10 * M);
  const rowM1 = db.prepare("SELECT status FROM uji_kertas WHERE ca = ?").get("CA_MENUNGGU") as Record<string, unknown>;
  uji("dicoba ulang 10 mnt kemudian, masih tak ada snapshot → tetap menunggu_harga", rowM1.status === "menunggu_harga", rowM1);

  // snapshot BARU DATANG belakangan: satu dekat waktu kartu (dipakai), satu "sekarang" jauh dari kartu (harus DIABAIKAN, anti look-ahead)
  const idM = tok("solana", "CA_MENUNGGU");
  snap(idM, T2 - 3 * M, 3.3);           // dekat waktu kartu → HARUS ini yang dipakai
  snap(idM, T2 + 25 * M, 999);          // "harga sekarang" jauh dari kartu (>5 mnt sesudah) → HARUS diabaikan
  ujiKertasIsiHargaMenunggu(T2 + 26 * M);
  const rowM2 = db.prepare("SELECT status, harga_masuk, alasan_status FROM uji_kertas WHERE ca = ?").get("CA_MENUNGGU") as Record<string, unknown>;
  uji("retry mengisi dari snapshot DI WAKTU KARTU (3.3), BUKAN snapshot 'sekarang' (999) — tanpa look-ahead",
    rowM2.status === "aktif" && dekat(rowM2.harga_masuk as number, 3.3), rowM2);
  uji("alasan_status = harga_snapshot pada pengisian ulang", rowM2.alasan_status === "harga_snapshot", rowM2);

  // tanpa snapshot SAMA SEKALI, retry lewat 30 mnt sejak kartu → "unknown" (sama seperti perilaku lama)
  const T3 = T0 + 3000 * M;
  await catatCaUji(g, "CA_TAK_PERNAH", "solana" as never, "x", T3, T3);
  ujiKertasIsiHargaMenunggu(T3 + 31 * M);
  const rowU = db.prepare("SELECT status, alasan_status FROM uji_kertas WHERE ca = ?").get("CA_TAK_PERNAH") as Record<string, unknown>;
  uji("lewat 30 mnt tanpa harga sama sekali → 'unknown', alasan tetap 'harga GMGN tidak tersedia' (dipakai skrip perbaiki-uji-unknown)",
    rowU.status === "unknown" && rowU.alasan_status === "harga GMGN tidak tersedia", rowU);

  // bersihkan baris hidup dari bagian ini (CA_FALLBACK_SEBELUM/CA_MENUNGGU jadi 'aktif') supaya TIDAK ikut
  // terambil oleh ujiKertasNilaiTick di bagian C/D di bawah (isolasi antar-bagian uji).
  db.prepare("UPDATE uji_kertas SET selesai = 1 WHERE selesai = 0").run();
}

console.log("== baris C: ujiKertasNilaiTick — puncak_x/hasil_x/harga_terakhir dari token_snapshots (Solana & Robinhood), TANPA jaringan ==");
{
  getConfig().ujiKertas.grup = [
    { nama: "t_plain2", aktif: true, chat: "x", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 14, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null },
    { nama: "t_tangga", aktif: true, chat: "x", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 14, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null,
      tangga: { tahap: [{ x: 3, porsi: 0.5 }, { x: 10, porsi: 0.5 }], trailingPctSesudahTerakhir: 50, horizonHari: 21 } },
  ] as never;

  const T4 = T0 + 4000 * M;
  // dinilai_sampai TETAP NULL di sini (posisi "baru dicatat, belum pernah dinilai") — mengisi = pada seperti
  // catatCaUji sungguhan akan membuatnya menabrak gerbang "≥15 mnt sejak evaluasi terakhir" (dari = pada = dekat
  // nowMs uji), bukan bug baru: pola yang sama seperti baris nyata di produksi (INSERT-time dinilai_sampai).
  const buatBaris = (grup: string, chain: string, ca: string, pada: number) =>
    db.prepare(`INSERT INTO uji_kertas (grup, chain, ca, pengirim, pada, harga_masuk, tp_modal_x, moonbag_x, status)
      VALUES (?, ?, ?, 'x', ?, 1, 2, 14, 'aktif')`).run(grup, chain, ca, pada);

  // grup biasa (jalankanExit/nilaiHasil), Solana: puncak 1.5x → TP 2.2x → moonbag 16x → tutup 12x
  const idS = tok("solana", "CA_C_SOLANA");
  buatBaris("t_plain2", "solana", "CA_C_SOLANA", T4);
  for (const [dt, p] of [[1, 1.5], [2, 2.2], [3, 16], [4, 12]] as const) snap(idS, T4 + dt * M, p);

  // grup biasa, Robinhood: sama persis (memastikan bukan bug khusus satu chain)
  const idR = tok("robinhood", "CA_C_ROBINHOOD");
  buatBaris("t_plain2", "robinhood", "CA_C_ROBINHOOD", T4);
  for (const [dt, p] of [[1, 1.5], [2, 2.2], [3, 16], [4, 12]] as const) snap(idR, T4 + dt * M, p);

  // grup tangga (M3): 3,5x (jual 1/3→di sini 1/2 tahap 1) lalu 10,5x (tahap 2) → porsi habis, grossX = 0,5*3 + 0,5*10 = 6,5
  const idT = tok("solana", "CA_C_TANGGA");
  buatBaris("t_tangga", "solana", "CA_C_TANGGA", T4);
  for (const [dt, p] of [[1, 3.5], [2, 10.5]] as const) snap(idT, T4 + dt * M, p);

  const nFetchSebelum = nFetch;
  const mulai = Date.now();
  const n = await ujiKertasNilaiTick(T4 + 5 * M);
  const elapsedMs = Date.now() - mulai;
  uji("3 baris (Solana biasa, Robinhood biasa, tangga) dinilai dalam satu tick", n === 3, n);
  uji("TIDAK ADA panggilan jaringan BARU sama sekali (snapshot mencukupi semua baris)", nFetch === nFetchSebelum, { sebelum: nFetchSebelum, sesudah: nFetch });

  interface BarisNilai { puncak_x: number; hasil_x: number; harga_terakhir: number; kena_tp_modal: number; kena_moonbag: number }
  const rS = db.prepare("SELECT puncak_x, hasil_x, harga_terakhir, kena_tp_modal, kena_moonbag FROM uji_kertas WHERE ca = 'CA_C_SOLANA'").get() as BarisNilai;
  uji("Solana: puncak_x = 16 (bukan NULL)", dekat(rS.puncak_x, 16), rS);
  uji("Solana: hasil_x = 0,5×2 + 0,5×14 = 8 (TP & moonbag kena)", rS.kena_tp_modal === 1 && rS.kena_moonbag === 1 && dekat(rS.hasil_x, 8), rS);
  uji("Solana: harga_terakhir = 12 (close terakhir, bukan NULL)", dekat(rS.harga_terakhir, 12), rS);

  const rR = db.prepare("SELECT puncak_x, hasil_x, harga_terakhir FROM uji_kertas WHERE ca = 'CA_C_ROBINHOOD'").get() as BarisNilai;
  uji("Robinhood: puncak_x/hasil_x/harga_terakhir terisi sama seperti Solana (bukan khusus satu chain)",
    dekat(rR.puncak_x, 16) && dekat(rR.hasil_x, 8) && dekat(rR.harga_terakhir, 12), rR);

  const rT = db.prepare("SELECT puncak_x, hasil_x, harga_terakhir, tangga_json FROM uji_kertas WHERE ca = 'CA_C_TANGGA'").get() as Record<string, unknown>;
  const tj = JSON.parse(String(rT.tangga_json)) as { tahapIdx: number; porsiTerjual: number };
  uji("tangga: puncak_x = 10,5", dekat(rT.puncak_x as number, 10.5), rT);
  uji("tangga: kedua tahap terjual (porsiTerjual = 1)", tj.tahapIdx === 2 && dekat(tj.porsiTerjual, 1), tj);
  uji("tangga: hasil_x = 0,5×3 + 0,5×10 = 6,5", dekat(rT.hasil_x as number, 6.5), rT);

  db.prepare("UPDATE uji_kertas SET selesai = 1 WHERE selesai = 0").run(); // isolasi dari bagian D di bawah
}

console.log("== baris D: kecepatan — batch snapshot selesai jauh di bawah 800 ms/baris (bekas jeda lama lama) ==");
{
  // 5 baris tambahan, semua bersumber snapshot (tanpa jaringan) — jeda lama (800 ms flat) akan memakan
  // >= 4000 ms untuk 5 baris; jeda baru (setImmediate untuk baris snapshot) harus jauh di bawah itu.
  // dinilai_sampai dibiarkan NULL (baris "baru", sama seperti bagian C di atas — lihat komentar buatBaris).
  const T5 = T0 + 5000 * M;
  for (let i = 0; i < 5; i++) {
    const ca = `CA_D_${i}`;
    const id = tok("solana", ca);
    db.prepare(`INSERT INTO uji_kertas (grup, chain, ca, pengirim, pada, harga_masuk, tp_modal_x, moonbag_x, status)
      VALUES ('t_plain2', 'solana', ?, 'x', ?, 1, 2, 14, 'aktif')`).run(ca, T5);
    snap(id, T5 + 1 * M, 1.2);
  }
  const mulai = Date.now();
  const n = await ujiKertasNilaiTick(T5 + 2 * M);
  const elapsedMs = Date.now() - mulai;
  uji("5 baris snapshot dinilai", n === 5, n);
  uji(`selesai jauh di bawah bekas 800 ms/baris flat (${elapsedMs} ms untuk 5 baris)`, elapsedMs < 2000, elapsedMs);
}

console.log("== baris E: TANPA SARINGAN — grup tanpaSaringan hanya fetchTokenInfo, grup lain tetap 4 panggilan GMGN ==");
{
  // Aktifkan cabang GMGN sungguhan sebentar (apiGet pulang null tanpa kunci) supaya panggilan bisa dihitung;
  // dikembalikan ke null di akhir blok supaya bagian lain file ini tidak terpengaruh.
  getConfig().sumberData.gmgnApiKey = "uji-fake-key";
  const panggilanJalur: Record<string, number> = {};
  globalThis.fetch = (async (masukan: unknown) => {
    const url = String(masukan);
    const jalur = new URL(url).pathname;
    panggilanJalur[jalur] = (panggilanJalur[jalur] ?? 0) + 1;
    const data = jalur === "/v1/token/info" ? { price: 1.5, market_cap: 100_000 } : jalur === "/v1/token/security" ? {} : { list: [] };
    return { ok: true, status: 200, json: async () => ({ code: 0, data }) } as unknown as Response;
  }) as typeof fetch;

  getConfig().ujiKertas.grup = [
    { nama: "t_tanpa", aktif: true, chat: "x", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 14, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: true },
  ] as never;
  const gTanpa = getConfig().ujiKertas.grup[0]!;
  const T6 = T0 + 6000 * M;
  await catatCaUji(gTanpa, "CA_TANPA_SARINGAN", "solana" as never, "x", T6, T6);
  const rowTanpa = db.prepare("SELECT lolos_filter, alasan_filter, harga_masuk FROM uji_kertas WHERE ca = ?").get("CA_TANPA_SARINGAN") as Record<string, unknown>;
  uji("tanpaSaringan=true: hanya /v1/token/info dipanggil (1×), tanpa security/traders/holders",
    panggilanJalur["/v1/token/info"] === 1 && !panggilanJalur["/v1/token/security"] && !panggilanJalur["/v1/market/token_top_traders"] && !panggilanJalur["/v1/market/token_top_holders"],
    panggilanJalur);
  uji("tanpaSaringan=true: lolos_filter NULL, alasan_filter 'tanpa saringan'", rowTanpa.lolos_filter === null && rowTanpa.alasan_filter === "tanpa saringan", rowTanpa);
  uji("tanpaSaringan=true: harga tetap terisi dari GMGN (bukan NULL)", dekat(rowTanpa.harga_masuk as number, 1.5), rowTanpa);

  for (const k of Object.keys(panggilanJalur)) delete panggilanJalur[k];
  getConfig().ujiKertas.grup = [
    { nama: "t_normal", aktif: true, chat: "x", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 14, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null },
  ] as never;
  const gNormal = getConfig().ujiKertas.grup[0]!;
  await catatCaUji(gNormal, "CA_NORMAL_SARINGAN", "solana" as never, "x", T6, T6);
  const rowNormal = db.prepare("SELECT lolos_filter FROM uji_kertas WHERE ca = ?").get("CA_NORMAL_SARINGAN") as Record<string, unknown>;
  const totalPanggilan = Object.values(panggilanJalur).reduce((a, b) => a + b, 0);
  uji("tanpaSaringan null (grup lama): tetap 4 panggilan GMGN (info+security+traders+holders)",
    totalPanggilan === 4 && panggilanJalur["/v1/token/info"] === 1 && panggilanJalur["/v1/token/security"] === 1
      && panggilanJalur["/v1/market/token_top_traders"] === 1 && panggilanJalur["/v1/market/token_top_holders"] === 1,
    panggilanJalur);
  uji("tanpaSaringan null (grup lama): lolos_filter tetap 0/1 (bukan NULL, perilaku tidak berubah)",
    rowNormal.lolos_filter === 0 || rowNormal.lolos_filter === 1, rowNormal);

  getConfig().sumberData.gmgnApiKey = null;
  globalThis.fetch = fetchDilarang;
}

globalThis.fetch = fetchAsli;
_pakaiDbUntukUji(null);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal > 0) process.exit(1);
