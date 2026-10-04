import { logger } from "./util/logger.js";

// ============================================================================
// SCHEDULER — setInterval + mutex per job + deteksi "bangun dari sleep"
//   + WATCHDOG wall-clock per tick (18 Sep 2026)
//   + pengukur LAG EVENT LOOP
//   + serialisasi job ANALITIK BERAT supaya kolektor real-time tidak kelaparan.
//
// KENAPA (bug produksi 18 Sep 2026, laporan deploy siang). Job `rh-swap` (interval 2 dtk) BEKU: tick terakhir
// 09:55:47 UTC berdurasi 45.452 ms berakhir TimeoutError, lalu NOL tick > 9 menit padahal RPC Robinhood sehat
// (60–75 ms). Dua sebab yang saling menguatkan, keduanya STRUKTURAL di berkas ini:
//
//   (1) PENJAGA OVERLAP TANPA BATAS WAKTU. `job.running` hanya dilepas di `.finally()` promise tick. Kalau satu
//       tick tidak pernah settle (fetch menggantung, await yang tak pernah selesai), job itu MATI SELAMANYA —
//       tidak ada apa pun di sini yang bisa menyadarkannya. Kejadian yang sama menimpa `arc-swap` 17 Sep (ca471a5).
//   (2) KELAPARAN EVENT LOOP. Timer 5 dtk ini, `AbortSignal.timeout(15_000)` di kolektor, dan semua `setTimeout`
//       lain hanya berjalan kalau event loop sempat bernapas. Di server 1 core, satu siklus analitik panjang
//       (log produksi: "Penilaian #1 … 494 dtk", "Terdeteksi jeda 134 dtk (sleep?)") membuat timer 15 dtk baru
//       menyala pada detik ke-45 — persis angka 45.452 ms di tick terakhir rh-swap. Jadi "timeout telat" bukan
//       masalah jaringan, melainkan masalah penjadwalan.
//
// Yang berubah:
//   • setiap tick dibungkus `Promise.race([fn(signal), batas])`. Lewat batas → log warn, tandai `hang`, LEPAS
//     `running` (tick berikutnya boleh jalan), dan `abort()` ke tick lama. Kolektor yang meneruskan signal ke
//     `fetch` akan benar-benar berhenti; yang belum mendukung minimal tidak lagi mengunci jobnya selamanya.
//   • detak scheduler 5 dtk → 1 dtk. Job berinterval 2 dtk (rh-swap) sebelumnya secara fisik TIDAK PERNAH bisa
//     berjalan tiap 2 dtk — paling cepat 5 dtk, dan tiap tick yang meleset menambah ketertinggalan blok.
//   • statistik per job di kv `job_stat_<nama>` + `/jobs` di Telegram, supaya job beku terlihat tanpa SSH.
//   • lag event loop diukur tiap 1 dtk ke kv `job_stat_loop` — bukti langsung siapa yang memblokir 1 core.
//   • job ANALITIK BERAT berjalan satu per satu (mutex bersama) dan start-nya digeser; kolektor real-time
//     tidak pernah antre di belakangnya.
// ============================================================================

/** Tick job. `signal` di-abort saat watchdog memutuskan tick ini menggantung. */
export type FnTick = (signal: AbortSignal) => Promise<void>;

export interface OpsiJob {
  /** Jalankan segera pada detak pertama (jangan tunggu satu interval). */
  runImmediately?: boolean;
  /** Batas keras wall-clock satu tick. Baku: lihat batasBaku(). */
  batasMs?: number;
  /**
   * Job ANALITIK BERAT (penilaian, laporan harian, roster, ledger, label-*): CPU/SQLite lama, tidak real-time.
   * Hanya satu job berat boleh berjalan pada satu waktu, dan start-nya digeser dari kolektor.
   */
  berat?: boolean;
}

interface StatJob {
  tickTerakhir: number;
  mulaiTerakhir: number;
  durasi: number[];      // ring 100 tick terakhir (ms)
  hang: number;
  gagal: number;
  gagalBeruntun: number;
  pesanGagal: string | null;
  totalTick: number;
}

interface Job {
  name: string;
  intervalMs: () => number;
  fn: FnTick;
  running: boolean;
  lastRun: number;
  batasMs?: number;
  berat: boolean;
  stat: StatJob;
}

const jobs: Job[] = [];
let timer: NodeJS.Timeout | null = null;
let timerLag: NodeJS.Timeout | null = null;
let timerFlush: NodeJS.Timeout | null = null;
let lastTick = Date.now();
/** Mutex job berat: hanya satu analitik berat boleh memegang 1 core pada satu waktu. */
let beratJalan: string | null = null;

const DETAK_MS = 1_000;
const BATAS_BAKU_CEPAT_MS = 120_000;   // plafon job real-time (interval ≤ 60 dtk)
const BATAS_BAKU_BERAT_MS = 900_000;   // job analitik boleh lama — watchdog hanya jaring pengaman
const LAG_AMBANG_MS = 250;             // di atas ini dicatat sebagai sampel lag
const LAG_WARN_MS = 2_000;             // di atas ini ditulis ke log (jangan berisik)

/**
 * Batas baku: job cepat (interval ≤ 60 dtk) adalah kolektor real-time — ia tidak pernah punya alasan memakan
 * 10× intervalnya, jadi batasnya ketat. Job jarang dianggap analitik: batas longgar, watchdog hanya mencegah
 * kunci abadi. rh-swap (2 dtk) otomatis mendapat 20 dtk dari rumus ini; arc-swap diberi 75 dtk eksplisit.
 */
function batasBaku(j: Job): number {
  if (j.batasMs) return j.batasMs;
  const iv = amanInterval(j);
  if (iv > 60_000 || j.berat) return BATAS_BAKU_BERAT_MS;
  return Math.min(BATAS_BAKU_CEPAT_MS, Math.max(20_000, iv * 10));
}

function amanInterval(j: Job): number {
  try {
    const v = j.intervalMs();
    return Number.isFinite(v) && v > 0 ? v : 60_000;
  } catch {
    return 60_000;
  }
}

// MODE HANYA DATA (23 Sep 2026): daftar job yang boleh jalan; null = semua. Diisi index.ts dari config `hanyaData` SEBELUM
// pendaftaran job. Job di luar daftar tidak didaftarkan sama sekali (tidak pernah jalan, tidak memakan CPU).
let izinJob: Set<string> | null = null;
const jobDitolak: string[] = [];
export function setIzinJob(daftar: string[] | null): void { izinJob = daftar ? new Set(daftar) : null; }
export function daftarJobDitolak(): string[] { return [...jobDitolak]; }

export function registerJob(
  name: string,
  intervalMs: () => number,
  fn: FnTick,
  opts: OpsiJob = {},
): void {
  if (izinJob && !izinJob.has(name)) { jobDitolak.push(name); return; }
  // 18 Sep 2026: dulu fungsi ini hanya push(). Dua agen yang bekerja paralel masing-masing mendaftarkan
  // "observasi-ledger" di index.ts, jadi tick yang sama berjalan DUA KALI tiap interval — beban ganda di
  // server 1 core, dan dua penulis bersamaan ke tabel yang sama. Nama job sekarang unik: pendaftaran kedua
  // DIABAIKAN (bukan melempar — bot harus tetap start) dan dicatat sebagai warn supaya ketahuan di log.
  if (jobs.some((j) => j.name === name)) {
    logger.warn(`Job "${name}" sudah terdaftar — pendaftaran duplikat diabaikan.`);
    return;
  }
  // Default: tunggu satu interval dulu (startup di index.ts sudah menjalankan pass pertama)
  jobs.push({
    name, intervalMs, fn,
    running: false,
    lastRun: opts.runImmediately ? 0 : Date.now(),
    batasMs: opts.batasMs,
    berat: opts.berat ?? false,
    stat: { tickTerakhir: 0, mulaiTerakhir: 0, durasi: [], hang: 0, gagal: 0, gagalBeruntun: 0, pesanGagal: null, totalTick: 0 },
  });
}

// ---- statistik ----------------------------------------------------------------------------------------------

function persentil(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor((p / 100) * s.length)))]!;
}

export interface RingkasJob {
  nama: string;
  intervalDetik: number;
  berat: boolean;
  jalan: boolean;
  /** Umur tick terakhir (dtk). -1 = belum pernah. */
  umurDetik: number;
  p50: number;
  p95: number;
  hang: number;
  gagal: number;
  gagalBeruntun: number;
  pesanGagal: string | null;
  totalTick: number;
}

export function ringkasJob(): RingkasJob[] {
  const now = Date.now();
  return jobs.map((j) => ({
    nama: j.name,
    intervalDetik: Math.round(amanInterval(j) / 1000),
    berat: j.berat,
    jalan: j.running,
    umurDetik: j.stat.tickTerakhir ? Math.round((now - j.stat.tickTerakhir) / 1000) : -1,
    p50: persentil(j.stat.durasi, 50),
    p95: persentil(j.stat.durasi, 95),
    hang: j.stat.hang,
    gagal: j.stat.gagal,
    gagalBeruntun: j.stat.gagalBeruntun,
    pesanGagal: j.stat.pesanGagal,
    totalTick: j.stat.totalTick,
  }));
}

export interface StatLoop { pada: number; sampel: number; p50: number; p95: number; maks: number; diAtasAmbang: number }
let lagSampel: number[] = [];
let lagDiAtasAmbang = 0;
let lagMaks = 0;
let lagPatokan = Date.now();

export function statLoop(): StatLoop {
  return {
    pada: Date.now(), sampel: lagSampel.length,
    p50: persentil(lagSampel, 50), p95: persentil(lagSampel, 95),
    maks: lagMaks, diAtasAmbang: lagDiAtasAmbang,
  };
}

/** Tulis statistik ke kv. Dipisah supaya uji bisa memanggilnya tanpa DB (import dinamis, gagal = diam). */
async function flushStat(): Promise<void> {
  try {
    const { kvSetJson } = await import("./db/database.js");
    kvSetJson("job_stat_loop", statLoop());
    for (const r of ringkasJob()) {
      if (r.totalTick === 0 && !r.jalan) continue;   // job yang belum pernah jalan: jangan penuhi kv
      kvSetJson(`job_stat_${r.nama}`, r);
    }
  } catch (err) {
    logger.debug({ err: String(err) }, "flushStat gagal");
  }
}

// ---- watchdog -----------------------------------------------------------------------------------------------

/**
 * Jalankan satu tick dengan batas keras wall-clock.
 * Penting: `running` dilepas oleh SIAPA PUN yang menang balapan. Kalau watchdog yang menang, tick lama tetap
 * hidup di latar (kita tidak bisa membunuh promise di JS) tetapi tidak lagi menyandera jobnya — dan ia menerima
 * sinyal abort, sehingga kolektor yang meneruskan signal ke `fetch` akan gugur dengan sendirinya.
 */
function jalankanTick(j: Job): void {
  const batas = batasBaku(j);
  const ac = new AbortController();
  const t0 = Date.now();
  j.running = true;
  j.stat.mulaiTerakhir = t0;
  if (j.berat) beratJalan = j.name;

  let selesai = false;
  let tw: NodeJS.Timeout | null = null;

  const lepas = (): void => {
    if (selesai) return;
    selesai = true;
    if (tw) clearTimeout(tw);
    j.running = false;
    if (j.berat && beratJalan === j.name) beratJalan = null;
  };

  tw = setTimeout(() => {
    if (selesai) return;
    j.stat.hang++;
    logger.warn(
      { job: j.name, batasMs: batas, hang: j.stat.hang },
      `Watchdog: tick "${j.name}" melewati ${batas >= 1000 ? `${Math.round(batas / 1000)} dtk` : `${batas} ms`} — dilepas & di-abort (tick berikutnya boleh jalan)`,
    );
    try { ac.abort(new Error(`watchdog ${j.name}: tick > ${batas} ms`)); } catch { /* abort tidak boleh menjatuhkan scheduler */ }
    lepas();
  }, batas);
  if (typeof tw.unref === "function") tw.unref();

  let p: Promise<void>;
  try {
    p = Promise.resolve(j.fn(ac.signal));
  } catch (err) {
    // fn yang melempar SINKRON sebelum promise pertama (mis. getConfig() gagal)
    p = Promise.reject(err instanceof Error ? err : new Error(String(err)));
  }

  p.then(
    () => {
      const ms = Date.now() - t0;
      j.stat.gagalBeruntun = 0;
      catatDurasi(j, ms, selesai);
      lepas();
    },
    (err: unknown) => {
      const ms = Date.now() - t0;
      j.stat.gagal++;
      j.stat.gagalBeruntun++;
      j.stat.pesanGagal = String(err).slice(0, 200);
      catatDurasi(j, ms, selesai);
      logger.warn({ err: j.stat.pesanGagal, ms }, `Job ${j.name} error`);
      lepas();
    },
  );
}

function catatDurasi(j: Job, ms: number, terlambat: boolean): void {
  j.stat.tickTerakhir = Date.now();
  j.stat.totalTick++;
  j.stat.durasi.push(ms);
  if (j.stat.durasi.length > 100) j.stat.durasi.shift();
  if (terlambat) {
    logger.warn({ job: j.name, ms }, `Tick "${j.name}" yang sudah ditandai hang akhirnya selesai setelah ${ms} ms`);
  }
}

// ---- fase awal (sebar jadwal) ---------------------------------------------------------------------------------

// FASE JADWAL (4 Okt 2026, lag event loop). Dulu SEMUA job berinterval sama menyala pada detik yang sama: job tanpa
// runImmediately mencatat lastRun = waktu pendaftaran (beberapa ms berselang), jadi ±9 job 5-menit (buku-call-hasil,
// kawanan-dompet-nilai, uji-kertas-nilai, riset-np, tangga-kol, buku-call-wallet, pembaca-alpha, usepaid, …) dan ±15 job
// 1-menit berebut 1 core bersamaan → log "Lag event loop 10–26 dtk" tiap 5 mnt. Job runImmediately berinterval panjang
// (kol-fomo-leaderboard, pemimpin, kol-rapor, label-sinyal, papan-rotasi, …) semuanya menyala di detak PERTAMA → lonjakan
// 42–53 dtk ±1 mnt sesudah tiap restart. Sekarang, saat scheduler mulai (dan saat resync sesudah jeda panjang):
//   • runImmediately berinterval > 60 dtk: mulai bergiliran, ke-k pada now + k × 15 dtk (bukan semuanya di detak pertama);
//   • job lain berinterval ≥ 60 dtk dikelompokkan per interval; anggota ke-k digeser k × min(interval/n, 30 dtk), jadi
//     kelompok 5-menit tersebar di ±4 mnt dan kelompok 1-menit di ±1 mnt. Fase bertahan karena lastRun = saat menyala.
// Kolektor real-time (interval < 60 dtk) dan job `berat` (sudah diserialkan mutex) tidak diubah. Interval tidak berubah.
const FASE_INTERVAL_MIN_MS = 60_000;
const FASE_JEDA_MULAI_MS = 15_000;
const FASE_LANGKAH_MAKS_MS = 30_000;

function sebarFase(now: number, awal: boolean): void {
  const digeser = new Set<Job>();
  if (awal) {
    let k = 0;
    for (const j of jobs) {
      if (j.berat || j.lastRun !== 0) continue;
      const iv = amanInterval(j);
      if (iv <= FASE_INTERVAL_MIN_MS) continue;
      k++;
      j.lastRun = now - iv + k * FASE_JEDA_MULAI_MS;   // menyala pertama kali pada now + k × 15 dtk
      digeser.add(j);
    }
  }
  const grup = new Map<number, Job[]>();
  for (const j of jobs) {
    if (j.berat || digeser.has(j) || j.lastRun === 0) continue;
    const iv = amanInterval(j);
    if (iv < FASE_INTERVAL_MIN_MS) continue;
    (grup.get(iv) ?? grup.set(iv, []).get(iv)!).push(j);
  }
  for (const [iv, arr] of grup) {
    const langkah = Math.min(Math.floor(iv / arr.length), FASE_LANGKAH_MAKS_MS);
    arr.forEach((j, k) => { j.lastRun = now - k * langkah; });
  }
}

/** Hanya untuk uji: terapkan fase awal seperti startScheduler() lalu kembalikan waktu menyala pertama per job. */
export function sebarFaseUntukUji(now: number): Map<string, number> {
  sebarFase(now, true);
  return new Map(jobs.map((j) => [j.name, j.lastRun === 0 ? now : j.lastRun + amanInterval(j)]));
}

// ---- detak --------------------------------------------------------------------------------------------------

export function startScheduler(): void {
  if (timer) return;
  lagPatokan = Date.now();
  sebarFase(Date.now(), true);
  // PENGUKUR LAG EVENT LOOP. Timer 1 dtk yang tugasnya hanya mencatat SEBERAPA TELAT ia dipanggil. Selisih besar
  // = ada yang memegang 1 core secara sinkron (kueri SQLite tanpa indeks, loop panjang). Ini satu-satunya cara
  // membuktikan "timeout 15 dtk menyala di detik 45" adalah masalah penjadwalan, bukan jaringan.
  timerLag = setInterval(() => {
    const now = Date.now();
    const lag = now - lagPatokan - 1_000;
    lagPatokan = now;
    if (lag > LAG_AMBANG_MS) {
      lagSampel.push(lag);
      lagDiAtasAmbang++;
      if (lag > lagMaks) lagMaks = lag;
      if (lag > LAG_WARN_MS) {
        const sibuk = jobs.filter((x) => x.running).map((x) => x.name);
        logger.warn({ lagMs: lag, sibuk }, `Lag event loop ${(lag / 1000).toFixed(1)} dtk — job yang sedang jalan: ${sibuk.join(", ") || "(tidak ada)"}`);
      }
    } else {
      lagSampel.push(Math.max(0, lag));
    }
    if (lagSampel.length > 900) lagSampel = lagSampel.slice(-900);   // jendela ±15 menit
  }, 1_000);
  if (typeof timerLag.unref === "function") timerLag.unref();

  timerFlush = setInterval(() => { void flushStat(); }, 30_000);
  if (typeof timerFlush.unref === "function") timerFlush.unref();

  timer = setInterval(() => {
    const now = Date.now();
    // Deteksi gap panjang (sleep/hibernate ATAU event loop tersandera): reset jadwal, jangan kejar ketinggalan.
    if (now - lastTick > 120_000) {
      logger.warn(`Terdeteksi jeda ${Math.round((now - lastTick) / 1000)} dtk (sleep / event loop tersandera) — jadwal di-resync.`);
      for (const j of jobs) j.lastRun = now;
      sebarFase(now, false);   // jangan biarkan resync menyatukan lagi semua job berinterval sama di detik yang sama
    }
    lastTick = now;

    // Kolektor real-time DULU, analitik berat belakangan: kalau satu detak hanya sempat memulai sebagian job,
    // yang tersisa harus job yang boleh telat.
    for (const j of jobs) {
      if (j.berat) continue;
      coba(j, now);
    }
    // Satu analitik berat pada satu waktu. Yang dipilih adalah yang PALING LAMA menunggu relatif terhadap
    // intervalnya — kalau urutannya tetap seperti urutan pendaftaran, job berat berinterval pendek di awal
    // array akan selalu merebut mutex dan job berat di belakangnya tidak pernah kebagian.
    if (beratJalan === null) {
      const antre = jobs
        .filter((j) => j.berat && !j.running && now - j.lastRun >= amanInterval(j))
        .sort((a, b) => (now - b.lastRun) / amanInterval(b) - (now - a.lastRun) / amanInterval(a));
      if (antre[0]) coba(antre[0], now);
    }
  }, DETAK_MS);
}

function coba(j: Job, now: number): void {
  if (j.running) return;
  if (now - j.lastRun < amanInterval(j)) return;
  j.lastRun = now;
  jalankanTick(j);
}

export function stopScheduler(): void {
  if (timer) clearInterval(timer);
  if (timerLag) clearInterval(timerLag);
  if (timerFlush) clearInterval(timerFlush);
  timer = null;
  timerLag = null;
  timerFlush = null;
}

/** Hanya untuk uji: kosongkan daftar job & statistik. */
export function resetSchedulerUntukUji(): void {
  stopScheduler();
  jobs.length = 0;
  beratJalan = null;
  lagSampel = [];
  lagDiAtasAmbang = 0;
  lagMaks = 0;
  lastTick = Date.now();
}

/** Hanya untuk uji: paksa satu putaran detak tanpa menunggu timer. */
export function detakSekaliUntukUji(now = Date.now()): void {
  for (const j of jobs) if (!j.berat) coba(j, now);
  if (beratJalan === null) {
    const antre = jobs
      .filter((j) => j.berat && !j.running && now - j.lastRun >= amanInterval(j))
      .sort((a, b) => (now - b.lastRun) / amanInterval(b) - (now - a.lastRun) / amanInterval(a));
    if (antre[0]) coba(antre[0], now);
  }
}

/** Teks `/jobs` Telegram: job beku, lambat, atau gagal beruntun DULU. */
export function teksJobs(maks = 25): string {
  const r = ringkasJob();
  if (r.length === 0) return "Belum ada job terdaftar.";
  const l = statLoop();
  const skor = (x: RingkasJob): number => {
    const telat = x.umurDetik < 0 ? 0 : x.umurDetik / Math.max(x.intervalDetik, 1);
    return x.hang * 1000 + x.gagalBeruntun * 100 + telat;
  };
  const urut = [...r].sort((a, b) => skor(b) - skor(a));
  const baris = urut.slice(0, maks).map((x) => {
    const tanda = x.hang > 0 ? "🔴" : x.gagalBeruntun >= 3 ? "🟠" : x.umurDetik >= 0 && x.umurDetik > x.intervalDetik * 5 ? "🟡" : "🟢";
    const umur = x.umurDetik < 0 ? "belum pernah" : `${x.umurDetik}s lalu`;
    return `${tanda} ${x.nama} (${x.intervalDetik}s${x.berat ? ", berat" : ""}) — ${umur}, p50 ${x.p50}ms p95 ${x.p95}ms` +
      (x.hang ? `, hang ${x.hang}` : "") + (x.gagalBeruntun ? `, gagal×${x.gagalBeruntun}` : "") +
      (x.jalan ? ", SEDANG JALAN" : "");
  });
  return [
    `⚙️ ${r.length} job — lag event loop p50 ${l.p50}ms / p95 ${l.p95}ms / maks ${l.maks}ms (${l.diAtasAmbang} sampel > ${LAG_AMBANG_MS}ms)`,
    ...baris,
    r.length > maks ? `… ${r.length - maks} job lain` : "",
  ].filter(Boolean).join("\n");
}
