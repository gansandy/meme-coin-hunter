// UJI OVERLAP SCHEDULER (PM-01b/PM-02, 19 Sep 2026): npx tsx src2/alat/uji-scheduler-overlap.ts
//
// LATAR. Watchdog scheduler (src2/scheduler.ts ±205-237) pada timeout mengirim `abort()` lalu `lepas()` →
// `running = false`, sehingga tick BARU boleh mulai sementara promise tick LAMA masih hidup di latar (JS
// tidak bisa membunuh promise). Job "posisi" (src2/dagang/posisi.ts, monitorTick) sudah dilepas watchdog
// 3× di produksi — risikonya: tick lama yang akhirnya lanjut jalan menulis DB untuk posisi yang SUDAH
// diselesaikan tick baru (jual ganda / hasil usang menimpa keadaan baru).
//
// TINJAUAN Fable (astra/jawaban/20260919-0345-pm01b-pm02b.md): uji SEBELUMNYA di berkas ini memakai flag
// MIRROR (pola yang sama disalin, bukan monitorTick() ASLI) dan getDb() PRODUKSI (data/hunter.db). Berkas
// ini ditulis ULANG untuk membuktikan tiga hal lewat FUNGSI ASLI, DB TERISOLASI (SQLite in-memory, TIDAK
// PERNAH menyentuh data/hunter.db lewat `_pakaiDbUntukUji`), TANPA jaringan:
//
//   1. monitorTick() ASLI (src2/dagang/posisi.ts), didaftarkan ke scheduler ASLI dan didorong lewat watchdog
//      ASLI (batasMs kecil): tick lama menggantung > batas watchdog, watchdog melepas `running` & menandai
//      hang, scheduler mencoba tick baru — flag MODUL monitorTick (`monitorTickJalan`), BUKAN `job.running`
//      scheduler (yang oleh desain watchdog memang sudah dilepas), yang menolaknya. "Menggantung" di sini
//      dikontrol PENUH oleh uji lewat `pakaiTundaMonitorTickUntukUji` (gerbang di awal `monitorTickInti`,
//      sebelum DB/jaringan disentuh) — bukan network sungguhan yang tidak bisa diatur waktunya oleh uji.
//   2. finishPosition() ASLI: dipanggil DUA KALI berturutan (tick usang yang terlambat + tick baru) pada
//      posisi sintetis di DB terisolasi — dibuktikan: hanya SATU notifikasi keluar dan closed_at tidak
//      berubah pada panggilan kedua (efek ganda dicegah).
//   3. TABRAKAN monitorTick vs job "pantau-cepat" pada POSISI YANG SAMA (kritik 0345: dua flag re-entrancy,
//      `monitorTickJalan` dan `pantauCepatJalan` di posisi.ts, SALING LEPAS — scheduler tidak mencegah
//      keduanya memproses posisi yang sama pada saat yang sama). Keamanannya bukan di lapisan flag,
//      melainkan di efek: executeSell() ASLI dipanggil DUA KALI berturutan (mensimulasikan monitorTick &
//      pantau-cepat yang sama-sama sampai pada keputusan SL untuk posisi yang sama sebelum salah satu
//      sempat finishPosition) — dibuktikan qty tidak terjual dua kali (panggilan kedua qty=0 → no-op).
import Database from "better-sqlite3";
import {
  registerJob, resetSchedulerUntukUji, detakSekaliUntukUji, ringkasJob,
} from "../scheduler.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { insertPosition, getPosition } from "../db/repos.js";
import { executeSell } from "../dagang/eksekutor.js";
import { finishPosition, monitorTick, pakaiTundaMonitorTickUntukUji } from "../dagang/posisi.js";
import { onNotify, onNotifySinyal } from "../events.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`); if (!ok) gagal++; };
const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const stat = (nama: string) => ringkasJob().find((x) => x.nama === nama)!;

function dbMemori(): Database.Database {
  const d = new Database(":memory:");
  jalankanMigrasiKe(d);
  return d;
}

function buatTokenPosisi(d: Database.Database, symbol: string): { tokenId: number; posId: number } {
  const now = Date.now();
  const tok = d.prepare(
    `INSERT INTO tokens (chain, address, pair_address, symbol, name, first_seen_at, last_updated_at, pair_created_at, price_usd, mcap_usd, liquidity_usd, vol24h_usd, vol1h_usd, buys1h, sells1h, holder_count, source, status)
     VALUES ('robinhood', ?, ?, ?, ?, ?, ?, ?, 1.0, 200000, 50000, 100000, 20000, 50, 30, 300, 'uji', 'WATCH')`,
  ).run(`0x${symbol.toLowerCase()}`, `0x${symbol.toLowerCase()}-pair`, symbol, symbol, now, now, now - 3600_000);
  const tokenId = Number(tok.lastInsertRowid);
  const pos = insertPosition({ tokenId, proposalId: null, capitalUsd: 10, slPct: 50, tpJson: null, trailingPct: null, progressionStep: 0 });
  d.prepare("UPDATE positions SET avg_entry_price = 1.0, tokens_qty = 10, invested_usd = 10, sl_price = 0.5 WHERE id = ?").run(pos.id);
  return { tokenId, posId: pos.id };
}

// ---------------------------------------------------------------------------
// 1. monitorTick() ASLI: flag modul menolak tick kedua saat tick lama masih "hidup" (dikontrol penuh oleh uji,
//    tanpa jaringan), didorong lewat scheduler + watchdog ASLI — bukan mirror/tiruan pola.
// ---------------------------------------------------------------------------
async function uji1_monitorTickAsliFlagMenolakTickKeduaSaatTickLamaMasihHidup(): Promise<void> {
  console.log("\n== 1. monitorTick() ASLI di scheduler ASLI: tick dilepas watchdog tapi tick lama masih hidup — flag modul menolak tick baru ==");
  resetSchedulerUntukUji();
  const dbUji = dbMemori();
  _pakaiDbUntukUji(dbUji); // isolasi total — TIDAK PERNAH menyentuh data/hunter.db (DB kosong: monitorTickInti
  // kembali secepatnya sesudah gerbang uji tanpa open/pending positions, jadi TIDAK ADA panggilan jaringan)

  let mulaiInti = 0;           // berapa kali monitorTickInti BENAR-BENAR mulai (lewat gerbang uji)
  let dicobaTapiDitolak = 0;   // berapa kali scheduler mencoba monitorTick tapi flag modul menolaknya
  let lepasTickLama: (() => void) | null = null;
  let tahanBerikutnya = true;  // hanya tick PERTAMA yang sengaja digantung; sesudahnya berjalan normal

  pakaiTundaMonitorTickUntukUji(async () => {
    mulaiInti++;
    if (tahanBerikutnya) {
      tahanBerikutnya = false;
      await new Promise<void>((res) => { lepasTickLama = res; }); // menggantung sampai uji melepaskannya
    }
  });

  registerJob("posisi", () => 10, async (signal) => {
    const sebelum = mulaiInti;
    await monitorTick(signal); // FUNGSI ASLI — bukan mirror
    if (mulaiInti === sebelum) dicobaTapiDitolak++; // scheduler mencoba tapi monitorTickJalan menolak
  }, { runImmediately: true, batasMs: 150 });

  detakSekaliUntukUji();
  await tidur(30);
  harap(mulaiInti === 1, "tick pertama mulai, monitorTickInti ASLI benar-benar berjalan (lewat gerbang uji)");

  // Watchdog scheduler ASLI melepas `running` setelah 150 ms meski tick pertama BELUM selesai (persis kasus posisi 18-19 Sep).
  await tidur(200);
  harap(stat("posisi").hang === 1, "watchdog ASLI menandai hang & melepas job.running", JSON.stringify(stat("posisi")));
  harap(mulaiInti === 1, "TAPI flag modul (monitorTickJalan) MASIH menyala — tick lama benar-benar masih hidup di latar");

  // scheduler sekarang bebas mencoba tick baru (job.running sudah dilepas watchdog) — inilah momen overlap.
  detakSekaliUntukUji();
  await tidur(30);
  harap(mulaiInti === 1, "tick BARU yang dicoba scheduler TIDAK menjalankan monitorTickInti kedua (flag modul menolak)", `mulaiInti=${mulaiInti}`);
  harap(dicobaTapiDitolak >= 1, "penolakan tick kedua tercatat (setara log 'tick sebelumnya masih berjalan')", `ditolak=${dicobaTapiDitolak}`);

  // tick lama akhirnya "selesai" → flag lepas, giliran berikutnya normal lagi (dan kali ini TIDAK digantung).
  lepasTickLama!();
  await tidur(30);
  detakSekaliUntukUji();
  await tidur(30);
  harap(mulaiInti === 2, "tick BERIKUTNYA (bukan overlap) berjalan normal setelah flag lepas", `mulaiInti=${mulaiInti}`);

  pakaiTundaMonitorTickUntukUji(null);
  _pakaiDbUntukUji(null);
  resetSchedulerUntukUji();
}

// ---------------------------------------------------------------------------
// 2. finishPosition() ASLI — dua jalur "bersamaan" tidak boleh menutup posisi & memicu efek dua kali.
// ---------------------------------------------------------------------------
async function uji2_finishPositionAsliIdempotenSaatDipanggilDuaKali(): Promise<void> {
  console.log("\n== 2. finishPosition() asli (posisi.ts), DB terisolasi: tick usang yang menyusul TIDAK menimpa/menggandakan efek ==");
  const dbUji = dbMemori();
  _pakaiDbUntukUji(dbUji);
  const { posId } = buatTokenPosisi(dbUji, "UJISOV");

  let notifikasi = 0;
  onNotify(() => { notifikasi++; });
  onNotifySinyal(() => { notifikasi++; });

  // JALUR 1: tick "posisi" (atau tick usang yang baru menyusul setelah watchdog) menutup posisi lebih dulu.
  finishPosition(posId, "CLOSED", "Stop-loss (jalur pertama)");
  const setelahPertama = getPosition(posId)!;
  harap(setelahPertama.status === "CLOSED", "panggilan pertama menutup posisi (status CLOSED)");
  harap(setelahPertama.close_reason === "Stop-loss (jalur pertama)", "alasan tutup tersimpan", String(setelahPertama.close_reason));
  harap(notifikasi === 1, "satu notifikasi terkirim untuk penutupan pertama", `notifikasi=${notifikasi}`);
  const closedAtPertama = setelahPertama.closed_at;

  await tidur(5); // pastikan Date.now() akan BEDA bila closePosition tertulis ulang

  // JALUR 2: tick lain (job "pantau-cepat", ATAU tick "posisi" usang yang baru sempat lanjut setelah abort)
  // memproses posisi YANG SAMA dan sampai pada kesimpulan yang sama (SL tersentuh).
  finishPosition(posId, "CLOSED", "Stop-loss (jalur kedua, usang)");
  const setelahKedua = getPosition(posId)!;
  harap(setelahKedua.close_reason === "Stop-loss (jalur pertama)", "alasan TIDAK ditimpa oleh jalur kedua (usang)", String(setelahKedua.close_reason));
  harap(setelahKedua.closed_at === closedAtPertama, "closed_at TIDAK ditulis ulang oleh jalur kedua", `${setelahKedua.closed_at} vs ${closedAtPertama}`);
  harap(notifikasi === 1, "TIDAK ADA notifikasi kedua — efek ganda dicegah", `notifikasi=${notifikasi}`);

  _pakaiDbUntukUji(null);
}

// ---------------------------------------------------------------------------
// 3. TABRAKAN monitorTick vs pantau-cepat pada POSISI YANG SAMA: `monitorTickJalan` dan `pantauCepatJalan`
//    adalah flag MODUL TERPISAH (lihat posisi.ts) — scheduler TIDAK mencegah keduanya memproses posisi yang
//    sama pada saat yang sama. Keamanannya bertumpu pada efek: executeSell() ASLI harus aman dipanggil dua
//    kali berturutan untuk posisi yang sama SEBELUM salah satu jalur sempat finishPosition.
// ---------------------------------------------------------------------------
async function uji3_executeSellAsliTidakMenjualDuaKaliSaatDuaJalurTabrakan(): Promise<void> {
  console.log("\n== 3. executeSell() asli, DB terisolasi: monitorTick & pantau-cepat 'tabrakan' pada posisi yang sama TIDAK jual dua kali ==");
  const dbUji = dbMemori();
  _pakaiDbUntukUji(dbUji);
  const { posId } = buatTokenPosisi(dbUji, "UJITAB");
  const sebelum = getPosition(posId)!;
  harap(sebelum.tokens_qty === 10, "posisi sintetis mulai dengan qty 10", String(sebelum.tokens_qty));

  // JALUR A (mis. monitorTick, SL tersentuh) menjual SELURUH posisi lebih dulu, SEBELUM sempat finishPosition.
  const fillA = executeSell(sebelum, null, 0.5, 1, "SL");
  harap(!!fillA && fillA.qty > 0, "jalur A (executeSell pertama) benar-benar menjual", JSON.stringify(fillA));
  const setelahA = getPosition(posId)!;
  harap(Math.abs(setelahA.tokens_qty) < 1e-6, "qty menjadi 0 sesudah jalur A", String(setelahA.tokens_qty));
  const pnlSetelahA = setelahA.realized_pnl_usd;

  // JALUR B (pantau-cepat, sampai pada kesimpulan SL yang SAMA untuk posisi yang sama, tabrakan dengan A
  // sebelum salah satu sempat finishPosition) mencoba menjual lagi — HARUS no-op (qty re-read dari DB = 0).
  const fillB = executeSell(setelahA, null, 0.48, 1, "SL");
  harap(fillB === null, "jalur B (executeSell kedua, tabrakan) TIDAK menjual lagi — no-op (qty sudah 0)", JSON.stringify(fillB));
  const setelahB = getPosition(posId)!;
  harap(Math.abs(setelahB.tokens_qty) < 1e-6, "qty TETAP 0 (tidak jadi negatif)", String(setelahB.tokens_qty));
  harap(setelahB.realized_pnl_usd === pnlSetelahA, "PnL TIDAK berubah lagi dari jalur B (tidak ada efek ganda)", `${setelahB.realized_pnl_usd} vs ${pnlSetelahA}`);

  _pakaiDbUntukUji(null);
}

async function main(): Promise<void> {
  await uji1_monitorTickAsliFlagMenolakTickKeduaSaatTickLamaMasihHidup();
  await uji2_finishPositionAsliIdempotenSaatDipanggilDuaKali();
  await uji3_executeSellAsliTidakMenjualDuaKaliSaatDuaJalurTabrakan();
  console.log(gagal === 0 ? "\n✅ semua uji overlap scheduler lulus" : `\n❌ ${gagal} uji GAGAL`);
  process.exit(gagal === 0 ? 0 : 1);
}
void main();
