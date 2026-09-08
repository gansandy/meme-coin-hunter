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
