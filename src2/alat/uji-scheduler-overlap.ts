// UJI OVERLAP SCHEDULER (PM-01b, 19 Sep 2026): npx tsx src2/alat/uji-scheduler-overlap.ts
//
// LATAR. Watchdog scheduler (src2/scheduler.ts ±205-237) pada timeout mengirim `abort()` lalu `lepas()` →
// `running = false`, sehingga tick BARU boleh mulai sementara promise tick LAMA masih hidup di latar (JS
// tidak bisa membunuh promise). Job "posisi" (src2/dagang/posisi.ts, monitorTick) sudah dilepas watchdog
// 3× di produksi — risikonya: tick lama yang akhirnya lanjut jalan menulis DB untuk posisi yang SUDAH
// diselesaikan tick baru (jual ganda / hasil usang menimpa keadaan baru). Belum terbukti terjadi; uji ini
// membuktikan penjaga yang ditambahkan (19 Sep 2026) benar-benar menutup celahnya:
//
//   1. monitorTick() sekarang punya flag re-entrancy modul (persis pola `pantauCepatJalan` yang sudah ada) —
//      dibuktikan di sini lewat MIRROR pola yang sama didaftarkan ke scheduler ASLI dan didorong lewat
//      watchdog ASLI (batasMs kecil), supaya sinar buktinya persis skenario produksi: tick lama menggantung,
//      watchdog melepas `running`, tick baru langsung dicoba scheduler — dan flag modul yang menolaknya,
//      BUKAN mutex `job.running` scheduler (yang oleh desain watchdog memang sudah dilepas).
//   2. finishPosition() ASLI (src2/dagang/posisi.ts) sekarang menolak menyelesaikan posisi yang statusnya
//      sudah bukan OPEN — dipanggil DUA KALI berturutan (mensimulasikan dua jalur bersamaan: tick lama yang
//      terlambat + tick baru, ATAU job "posisi" vs "pantau-cepat" yang sama-sama memanggil processPosition
//      untuk id yang sama) pada posisi sintetis nyata di data/hunter.db — dibuktikan: hanya SATU notifikasi
//      keluar dan closed_at tidak berubah pada panggilan kedua (efek ganda — progresi modal, notifikasi
//      dobel — dicegah).
//
// TANPA jaringan (semua batas watchdog kecil, tidak ada fetch), TANPA Telegram nyata (notify() tanpa
// handler = no-op; di sini didaftarkan penghitung lokal), baris DB sintetis bertanda UJISOV dihapus di akhir.
import {
  registerJob, resetSchedulerUntukUji, detakSekaliUntukUji, ringkasJob,
} from "../scheduler.js";
import { getDb } from "../db/database.js";
import { insertPosition, getPosition } from "../db/repos.js";
import { finishPosition } from "../dagang/posisi.js";
import { onNotify, onNotifySinyal } from "../events.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`); if (!ok) gagal++; };
const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const stat = (nama: string) => ringkasJob().find((x) => x.nama === nama)!;

// ---------------------------------------------------------------------------
// 1. Mirror pola guard monitorTick(): flag modul + try/finally, didorong lewat watchdog ASLI.
// ---------------------------------------------------------------------------
async function uji1_flagModulMenolakTickKeduaSaatTickLamaMasihHidup(): Promise<void> {
  console.log("\n== 1. tick 'posisi' dilepas watchdog tapi tick lama masih hidup — flag modul (pola monitorTick) menolak tick baru ==");
  resetSchedulerUntukUji();

  let mulaiInti = 0;      // berapa kali BADAN kerja (monitorTickInti tiruan) benar-benar jalan
  let dicobaTapiDitolak = 0;
  let jalan = false;      // == monitorTickJalan di posisi.ts
  let lepasTickLama: (() => void) | null = null;

  // Persis struktur yang ditambahkan ke monitorTick(): flag ditolak lebih dulu SEBELUM menyentuh apa pun,
  // baru badan kerja jalan, baru flag dilepas di finally — walau watchdog sudah melepas job.running scheduler.
  const tickTiruan = async (signal: AbortSignal): Promise<void> => {
    void signal; // diterima persis seperti monitorTick(signal?) — tidak dipakai di tick pertama yang sengaja menggantung
    if (jalan) { dicobaTapiDitolak++; return; }
    jalan = true;
    mulaiInti++;
    try {
      // tick PERTAMA sengaja tidak pernah selesai sendiri — persis fetch yang menggantung tanpa efek dari abort
      // (kolektor lama yang belum meneruskan signal) — supaya kita bisa membuktikan flag modul, BUKAN
      // `job.running` scheduler, yang menahan tick kedua.
      await new Promise<void>((res) => { lepasTickLama = res; });
    } finally {
      jalan = false;
    }
  };
  registerJob("posisi-tiruan", () => 10, tickTiruan, { runImmediately: true, batasMs: 150 });

  detakSekaliUntukUji();
  await tidur(30);
  harap(mulaiInti === 1, "tick pertama mulai, badan kerja jalan");
  harap(jalan, "flag modul menyala selama tick pertama hidup");

  // Watchdog scheduler melepas `running` setelah 150 ms meski tick pertama BELUM selesai (persis kasus posisi 18-19 Sep).
  await tidur(200);
  harap(stat("posisi-tiruan").hang === 1, "watchdog menandai hang & melepas job.running", JSON.stringify(stat("posisi-tiruan")));
  harap(jalan, "TAPI flag modul (pola monitorTick) MASIH menyala — tick lama benar-benar masih hidup di latar");

  // scheduler sekarang bebas mencoba tick baru (job.running sudah dilepas watchdog) — inilah momen overlap.
  detakSekaliUntukUji();
  await tidur(30);
  harap(mulaiInti === 1, "tick BARU yang dicoba scheduler TIDAK menjalankan badan kerja kedua (flag modul menolak)", `mulaiInti=${mulaiInti}`);
  harap(dicobaTapiDitolak >= 1, "penolakan tick kedua tercatat (setara log 'tick sebelumnya masih berjalan')", `ditolak=${dicobaTapiDitolak}`);

  // tick lama akhirnya "selesai" (mis. fetch yang menggantung akhirnya resolve) → flag lepas, giliran berikutnya normal lagi.
  lepasTickLama!();
  await tidur(30);
  harap(!jalan, "flag modul lepas setelah tick lama akhirnya settle");
  detakSekaliUntukUji();
  await tidur(30);
  harap(mulaiInti === 2, "tick BERIKUTNYA (bukan overlap) berjalan normal setelah flag lepas", `mulaiInti=${mulaiInti}`);

  resetSchedulerUntukUji();
}

// ---------------------------------------------------------------------------
// 2. finishPosition() ASLI — dua jalur "bersamaan" tidak boleh menutup posisi & memicu efek dua kali.
// ---------------------------------------------------------------------------
async function uji2_finishPositionAsliIdempotenSaatDipanggilDuaKali(): Promise<void> {
  console.log("\n== 2. finishPosition() asli (posisi.ts): tick usang yang menyusul TIDAK menimpa/menggandakan efek ==");
  const db = getDb();
  db.prepare("DELETE FROM tokens WHERE symbol = 'UJISOV'").run();
  const now = Date.now();
  const tok = db.prepare(
    `INSERT INTO tokens (chain, address, pair_address, symbol, name, first_seen_at, last_updated_at, pair_created_at, price_usd, mcap_usd, liquidity_usd, vol24h_usd, vol1h_usd, buys1h, sells1h, holder_count, source, status)
     VALUES ('robinhood', '0x00000000000000000000000000000000uj1sov1', '0x00000000000000000000000000000000uj1pair', 'UJISOV', 'Uji Scheduler Overlap', ?, ?, ?, 1.0, 200000, 50000, 100000, 20000, 50, 30, 300, 'uji', 'WATCH')`,
  ).run(now, now, now - 3600_000);
  const tokenId = Number(tok.lastInsertRowid);
  const pos = insertPosition({ tokenId, proposalId: null, capitalUsd: 10, slPct: 50, tpJson: null, trailingPct: null, progressionStep: 0 });
  db.prepare("UPDATE positions SET avg_entry_price = 1.0, tokens_qty = 10, invested_usd = 10, sl_price = 0.5 WHERE id = ?").run(pos.id);

  let notifikasi = 0;
  onNotify(() => { notifikasi++; });
  onNotifySinyal(() => { notifikasi++; });

  // JALUR 1: tick "posisi" (atau tick usang yang baru menyusul setelah watchdog) menutup posisi lebih dulu.
  finishPosition(pos.id, "CLOSED", "Stop-loss (jalur pertama)");
  const setelahPertama = getPosition(pos.id)!;
  harap(setelahPertama.status === "CLOSED", "panggilan pertama menutup posisi (status CLOSED)");
  harap(setelahPertama.close_reason === "Stop-loss (jalur pertama)", "alasan tutup tersimpan", String(setelahPertama.close_reason));
  harap(notifikasi === 1, "satu notifikasi terkirim untuk penutupan pertama", `notifikasi=${notifikasi}`);
  const closedAtPertama = setelahPertama.closed_at;

  await tidur(5); // pastikan Date.now() akan BEDA bila closePosition tertulis ulang

  // JALUR 2: tick lain (job "pantau-cepat", ATAU tick "posisi" usang yang baru sempat lanjut setelah abort)
  // memproses posisi YANG SAMA dan sampai pada kesimpulan yang sama (SL tersentuh) — TANPA penjaga ini,
  // ini akan menulis ulang closed_at, mengirim notifikasi kedua, dan (bila progresiModal aktif) menggandakan
  // langkah progresi modal dari PnL yang sama persis.
  finishPosition(pos.id, "CLOSED", "Stop-loss (jalur kedua, usang)");
  const setelahKedua = getPosition(pos.id)!;
  harap(setelahKedua.close_reason === "Stop-loss (jalur pertama)", "alasan TIDAK ditimpa oleh jalur kedua (usang)", String(setelahKedua.close_reason));
  harap(setelahKedua.closed_at === closedAtPertama, "closed_at TIDAK ditulis ulang oleh jalur kedua", `${setelahKedua.closed_at} vs ${closedAtPertama}`);
  harap(notifikasi === 1, "TIDAK ADA notifikasi kedua — efek ganda dicegah", `notifikasi=${notifikasi}`);

  // bersihkan baris sintetis
  db.prepare("DELETE FROM positions WHERE id = ?").run(pos.id);
  db.prepare("DELETE FROM tokens WHERE id = ?").run(tokenId);
}

async function main(): Promise<void> {
  await uji1_flagModulMenolakTickKeduaSaatTickLamaMasihHidup();
  await uji2_finishPositionAsliIdempotenSaatDipanggilDuaKali();
  console.log(gagal === 0 ? "\n✅ semua uji overlap scheduler lulus" : `\n❌ ${gagal} uji GAGAL`);
  process.exit(gagal === 0 ? 0 : 1);
}
void main();
