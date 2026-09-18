import { logger } from "./util/logger.js";

// Scheduler sederhana: setInterval + mutex per job + deteksi "bangun dari sleep".
// Kalau laptop sleep lama, kita resync (skip trigger numpuk) alih-alih menembak beruntun.

interface Job {
  name: string;
  intervalMs: () => number;
  fn: () => Promise<void>;
  running: boolean;
  lastRun: number;
}

const jobs: Job[] = [];
let timer: NodeJS.Timeout | null = null;
let lastTick = Date.now();

export function registerJob(
  name: string,
  intervalMs: () => number,
  fn: () => Promise<void>,
  opts: { runImmediately?: boolean } = {},
): void {
  // 18 Sep 2026: dulu fungsi ini hanya push(). Dua agen yang bekerja paralel masing-masing mendaftarkan
  // "observasi-ledger" di index.ts, jadi tick yang sama berjalan DUA KALI tiap interval — beban ganda di
  // server 1 core, dan dua penulis bersamaan ke tabel yang sama. Nama job sekarang unik: pendaftaran kedua
  // DIABAIKAN (bukan melempar — bot harus tetap start) dan dicatat sebagai warn supaya ketahuan di log.
  if (jobs.some((j) => j.name === name)) {
    logger.warn(`Job "${name}" sudah terdaftar — pendaftaran duplikat diabaikan.`);
    return;
  }
  // Default: tunggu satu interval dulu (startup di index.ts sudah menjalankan pass pertama)
  jobs.push({ name, intervalMs, fn, running: false, lastRun: opts.runImmediately ? 0 : Date.now() });
}

export function startScheduler(): void {
  if (timer) return;
  timer = setInterval(async () => {
    const now = Date.now();
    // Deteksi gap panjang (sleep/hibernate): reset jadwal, jangan kejar ketinggalan.
    if (now - lastTick > 120_000) {
      logger.warn(`Terdeteksi jeda ${Math.round((now - lastTick) / 1000)} dtk (sleep?) — jadwal di-resync.`);
      for (const j of jobs) j.lastRun = now;
    }
    lastTick = now;

    for (const j of jobs) {
      if (j.running) continue;
      if (now - j.lastRun < j.intervalMs()) continue;
      j.running = true;
      j.lastRun = now;
      j.fn()
        .catch((err) => logger.warn({ err: String(err) }, `Job ${j.name} error`))
        .finally(() => {
          j.running = false;
        });
    }
  }, 5000);
}

export function stopScheduler(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
