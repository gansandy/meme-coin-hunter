// SIARAN PERISTIWA (5 Okt 2026, boss: "tidak bisa tanpa 30 detik? jika ada yang baru ya masuk aja"): kartu Telegram yang tercatat
// (kartuLog.catatKartu) dan alert KOL baru (alertFomo) disiarkan di dalam proses; dashboard (server.ts GET /api/v2/aliran, SSE)
// meneruskannya ke halaman yang terbuka → panel dimuat SEKETIKA, polling 30 dtk tinggal cadangan. Pendengar yang melempar tidak
// boleh mengganggu pencatatan.
import { EventEmitter } from "node:events";

export type PeristiwaSiaran =
  | { jenis: "kartu"; id: number; pada: number; chain: string | null; ca: string | null; jenisKartu: string }
  | { jenis: "alert"; id: number; pada: number; chain: string | null; ca: string | null; arah: string }
  // 5 Okt 2026: 📈 tonggak performa sinyal (2×/3×/5×…, belajar/performaSinyal.ts) — id = sinyal_tonggak.id
  | { jenis: "tonggak"; id: number; pada: number; chain: string | null; ca: string | null; kelipatan: number };

const pemancar = new EventEmitter();
pemancar.setMaxListeners(50);

export function siarkan(p: PeristiwaSiaran): void {
  try { pemancar.emit("peristiwa", p); } catch { /* pendengar gagal — pencatatan tetap jalan */ }
}
export function dengarSiaran(f: (p: PeristiwaSiaran) => void): () => void {
  pemancar.on("peristiwa", f);
  return () => { pemancar.off("peristiwa", f); };
}
