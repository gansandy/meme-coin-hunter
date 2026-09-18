// Uji SCHEDULER (18 Sep 2026): npx tsx src2/alat/uji-scheduler.ts
// TANPA jaringan, TANPA DB (statistik dibaca dari memori scheduler, flush kv tidak pernah sempat menyala),
// TANPA Telegram. Semua batas waktu diperkecil ke ratusan milidetik supaya uji selesai dalam beberapa detik.
//
// Kenapa uji ini ada — BUG PRODUKSI 18 Sep (laporan deploy siang): job `rh-swap` (interval 2 dtk) BEKU. Tick
// terakhir 09:55:47 UTC berdurasi 45.452 ms berakhir TimeoutError, lalu NOL tick selama > 9 menit, padahal RPC
// Robinhood sehat (60–75 ms). Penyebabnya ada DI SCHEDULER, bukan di kolektor:
//   • `job.running` hanya dilepas di `.finally()` promise tick → satu tick yang tidak pernah settle mengunci
//     jobnya SELAMANYA (kejadian sama di `arc-swap` 17 Sep);
//   • semua timer (termasuk `AbortSignal.timeout(15_000)` milik kolektor) ikut mati saat event loop 1 core
//     tersandera analitik panjang ("Penilaian #1 … 494 dtk", "Terdeteksi jeda 134 dtk").
//
// Yang dibuktikan di sini, semuanya pada tingkah laku yang bisa diamati dari luar:
//   1. tick yang menggantung DILEPAS oleh watchdog dan tick berikutnya benar-benar jalan;
//   2. sinyal abort diteruskan ke fn tick (kolektor bisa membatalkan fetch-nya sendiri);
//   3. statistik per job tercatat: hang, gagal beruntun, p50/p95 durasi, umur tick terakhir;
//   4. lag event loop terukur — blok sinkron panjang muncul sebagai sampel lag, bukan hilang diam-diam;
//   5. job ANALITIK BERAT berjalan satu per satu, dan job real-time tidak ikut antre di belakangnya.
import {
  registerJob, startScheduler, stopScheduler, ringkasJob, statLoop, teksJobs,
  resetSchedulerUntukUji, detakSekaliUntukUji,
} from "../scheduler.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`); if (!ok) gagal++; };
const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const stat = (nama: string) => ringkasJob().find((x) => x.nama === nama)!;

async function uji1_watchdogMelepasTickMenggantung(): Promise<void> {
  console.log("\n== 1. tick menggantung dilepas watchdog, tick berikutnya jalan, abort diteruskan ==");
  resetSchedulerUntukUji();
  let mulai = 0;
  let diAbort = 0;
  const sinyalTerlihat: boolean[] = [];
  registerJob("gantung", () => 10, async (signal) => {
    mulai++;
    sinyalTerlihat.push(signal instanceof AbortSignal);
    // Tick yang HANYA selesai kalau di-abort — tiruan persis `fetch` yang menggantung tanpa timeout efektif.
    await new Promise<void>((res) => {
      if (signal.aborted) { diAbort++; res(); return; }
      signal.addEventListener("abort", () => { diAbort++; res(); }, { once: true });
    });
  }, { runImmediately: true, batasMs: 250 });

  detakSekaliUntukUji();
  await tidur(60);
  harap(mulai === 1, "tick pertama dimulai");
  harap(stat("gantung").jalan, "job ditandai SEDANG JALAN selama tick hidup");
  detakSekaliUntukUji();
  harap(mulai === 1, "selama tick pertama hidup, tick kedua TIDAK dimulai (mutex masih bekerja)");

  await tidur(300);                                  // lewati batas 250 ms
  harap(stat("gantung").hang === 1, "watchdog menandai tick sebagai hang", JSON.stringify(stat("gantung")));
  harap(!stat("gantung").jalan, "penjaga overlap DILEPAS meski tick lama belum selesai (bug utama 18 Sep)");
  harap(diAbort === 1, "sinyal abort diteruskan ke fn tick", `diAbort=${diAbort}`);
  harap(sinyalTerlihat.every(Boolean), "fn tick menerima AbortSignal sebagai argumen pertama");

  detakSekaliUntukUji();
  await tidur(60);
  harap(mulai === 2, "tick BERIKUTNYA berjalan sesudah watchdog melepas — job tidak beku lagi", `mulai=${mulai}`);
  await tidur(300);
  harap(stat("gantung").hang === 2, "hang kedua ikut tercatat");
  resetSchedulerUntukUji();
}

async function uji2_statistikTercatat(): Promise<void> {
  console.log("\n== 2. statistik per job: durasi p50/p95, gagal beruntun, umur tick ==");
  resetSchedulerUntukUji();
  registerJob("cepat", () => 10, async () => { await tidur(30); }, { runImmediately: true, batasMs: 5_000 });
  registerJob("meledak", () => 10, async () => { throw new Error("sengaja gagal"); }, { runImmediately: true, batasMs: 5_000 });
  for (let i = 0; i < 4; i++) { detakSekaliUntukUji(); await tidur(60); }

  const c = stat("cepat");
  harap(c.totalTick >= 3, `job sehat tercatat ${c.totalTick} tick`);
  harap(c.p50 >= 20 && c.p50 < 5_000, `durasi p50 masuk akal (${c.p50} ms)`);
  harap(c.p95 >= c.p50, `p95 (${c.p95} ms) ≥ p50 (${c.p50} ms)`);
  harap(c.hang === 0 && c.gagal === 0, "job sehat: tanpa hang, tanpa gagal");
  harap(c.umurDetik >= 0, "umur tick terakhir terisi");

  const m = stat("meledak");
  harap(m.gagal >= 3 && m.gagalBeruntun >= 3, `job gagal beruntun tercatat (gagal ${m.gagal}, beruntun ${m.gagalBeruntun})`);
  harap((m.pesanGagal ?? "").includes("sengaja gagal"), "pesan gagal terakhir disimpan", String(m.pesanGagal));
  harap(/meledak/.test(teksJobs()) && /gagal×/.test(teksJobs()), "/jobs menampilkan job bermasalah");
  resetSchedulerUntukUji();
}

async function uji3_lagEventLoop(): Promise<void> {
  console.log("\n== 3. lag event loop terukur ==");
  resetSchedulerUntukUji();
  registerJob("diam", () => 3_600_000, async () => {}, { batasMs: 5_000 });   // supaya /jobs punya isi
  startScheduler();                       // menyalakan pengukur lag (interval 1 dtk)
  await tidur(1_100);                     // satu sampel bersih dulu
  const sebelum = statLoop();
  // Blok SINKRON 2,5 dtk — tiruan kueri SQLite berat / loop panjang yang menyandera 1 core. setInterval Node
  // TIDAK menumpuk panggilan yang terlewat: ia menyala sekali, telat sebesar (blok − sisa periode berjalan),
  // jadi lag yang terukur ada di rentang [blok − 1 dtk, blok] — karena itu ambang uji 1,2 dtk.
  const sampai = Date.now() + 2_500;
  while (Date.now() < sampai) { /* sengaja memblokir event loop */ }
  await tidur(1_300);
  const sesudah = statLoop();
  stopScheduler();
  harap(sesudah.sampel > sebelum.sampel, "pengukur lag mengumpulkan sampel tiap detik");
  harap(sesudah.maks >= 1_200, `blok sinkron 2,5 dtk terlihat sebagai lag (maks ${sesudah.maks} ms)`);
  harap(sesudah.diAtasAmbang >= 1, `sampel di atas ambang 250 ms tercatat (${sesudah.diAtasAmbang})`);
  harap(/lag event loop/.test(teksJobs()), "/jobs melaporkan lag event loop");
  resetSchedulerUntukUji();
}

async function uji4_jobBeratTidakMenyanderaRealtime(): Promise<void> {
  console.log("\n== 4. analitik berat berjalan satu per satu; job real-time tidak antre ==");
  resetSchedulerUntukUji();
  let beratBersamaan = 0, beratMaksBersamaan = 0, tickRealtime = 0;
  const berat = async (): Promise<void> => {
    beratBersamaan++;
    beratMaksBersamaan = Math.max(beratMaksBersamaan, beratBersamaan);
    await tidur(120);
    beratBersamaan--;
  };
  registerJob("analitik-a", () => 10, berat, { runImmediately: true, berat: true, batasMs: 5_000 });
  registerJob("analitik-b", () => 10, berat, { runImmediately: true, berat: true, batasMs: 5_000 });
  registerJob("analitik-c", () => 10, berat, { runImmediately: true, berat: true, batasMs: 5_000 });
  registerJob("kolektor", () => 10, async () => { tickRealtime++; }, { runImmediately: true, batasMs: 5_000 });

  for (let i = 0; i < 12; i++) { detakSekaliUntukUji(); await tidur(40); }
  harap(beratMaksBersamaan === 1, `maksimal satu analitik berat jalan bersamaan (terukur ${beratMaksBersamaan})`);
  harap(tickRealtime >= 10, `kolektor real-time tetap berdetak tiap putaran (${tickRealtime} tick), tidak menunggu analitik`);
  await tidur(200);
  const a = stat("analitik-a"), b = stat("analitik-b"), c = stat("analitik-c");
  // Giliran diberikan ke yang paling lama menunggu relatif terhadap intervalnya — bukan urutan pendaftaran,
  // yang dulu membuat job berat pertama selalu merebut mutex dan sisanya kelaparan.
  harap(a.totalTick >= 1 && b.totalTick >= 1 && c.totalTick >= 1,
    "SEMUA job berat kebagian giliran (tidak ada yang kelaparan)", `a=${a.totalTick} b=${b.totalTick} c=${c.totalTick}`);
  resetSchedulerUntukUji();
}

async function main(): Promise<void> {
  await uji1_watchdogMelepasTickMenggantung();
  await uji2_statistikTercatat();
  await uji3_lagEventLoop();
  await uji4_jobBeratTidakMenyanderaRealtime();
  console.log(gagal === 0 ? "\n✅ semua uji scheduler lulus" : `\n❌ ${gagal} uji GAGAL`);
  process.exit(gagal === 0 ? 0 : 1);
}
void main();
