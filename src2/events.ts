// Emitter sederhana agar engine bisa mengirim notifikasi tanpa import silang ke Telegram.
// 3 Okt 2026: kartu topik (notifyPipa) & kartu penerima sinyal (notifySinyal) dicatat ke tabel kartu_log (belajar/kartuLog.ts) di titik
// kirim ini — SESUDAH diserahkan ke handler, dalam try/catch: perilaku kirim tidak berubah dan gagal tulis log tidak menggagalkan kirim.
import { catatKartu, type MetaKartu } from "./belajar/kartuLog.js";
import { kirimAlarmHp } from "./belajar/alarmHp.js";

function catatAman(topik: string, pesan: string, meta?: MetaKartu): void {
  if (meta?.tanpaLog) return; // bagian lanjutan kartu yang dipecah: satu kartu = satu baris log
  try { catatKartu(topik, pesan, meta ?? {}); } catch { /* log kartu tidak boleh menggagalkan kirim */ }
}
// `opsi.penting` (25 Sep 2026, pemilik: "yang ga perlu dibuang saja di chat itu"): chat utama dalam mode RINGKAS hanya menerima
// pesan penting — uang nyata (beli/jual/gagal/saldo/jeda live) & laporan profit. Modul uang memakai notifyPenting.
type Handler = (pesan: string, opsi?: { penting?: boolean }) => void | Promise<void>;

const handlers: Handler[] = [];

export function onNotify(fn: Handler): void {
  handlers.push(fn);
}

export function notify(pesan: string): void {
  for (const fn of handlers) {
    Promise.resolve(fn(pesan)).catch(() => {});
  }
}

/** Pesan PENTING (uang nyata, laporan profit) — tetap masuk chat utama saat mode ringkas. */
export function notifyPenting(pesan: string): void {
  for (const fn of handlers) {
    Promise.resolve(fn(pesan, { penting: true })).catch(() => {});
  }
}

// JALUR SINYAL TERPISAH (user 4 Sep 2026 23:40: "kirim sinyal W dan F ke telegramku satunya,
// aku ambil manual dulu"): kartu sinyal varian terpilih (telegram.varianSinyal) dikirim ke chat kedua
// (telegram.chatIdSinyal) agar tidak tenggelam di antara notifikasi bot.
const handlersSinyal: Handler[] = [];

export function onNotifySinyal(fn: Handler): void {
  handlersSinyal.push(fn);
}

export function notifySinyal(pesan: string, meta?: MetaKartu): void {
  for (const fn of handlersSinyal) {
    Promise.resolve(fn(pesan)).catch(() => {});
  }
  catatAman("sinyal", pesan, meta);
}

// JALUR GRUP ARC (user 16 Sep 2026: "semua signal dan info ARC ke grup ARC"): semua pesan chain arc.
// Bila grup belum dipasang (telegram.chatIdArc = 0) pengirim jatuh ke chat utama, jadi tidak ada pesan hilang.
const handlersArc: Handler[] = [];

export function onNotifyArc(fn: Handler): void {
  handlersArc.push(fn);
}

export function notifyArc(pesan: string): void {
  if (handlersArc.length === 0) { notify(pesan); return; }
  for (const fn of handlersArc) {
    Promise.resolve(fn(pesan)).catch(() => {});
  }
}

/** Pesan tentang satu token: chain arc → grup ARC, chain lain → chat utama. */
export function notifyChain(chain: string | null | undefined, pesan: string): void {
  if (chain === "arc") notifyArc(pesan);
  else notify(pesan);
}

// JALUR GRUP PIPA ber-topik (19 Sep 2026): kartu pipa dikirim ke topik (message_thread_id) grup pipa. Bila bot Telegram
// belum memasang handler ATAU topik belum dipasang, pesan jatuh ke chat utama dengan awalan nama topik — tidak ada
// pesan hilang. `topik` sengaja string supaya events.ts tidak mengimpor modul pipa.
type HandlerPipa = (topik: string, pesan: string) => void | Promise<void>;
const handlersPipa: HandlerPipa[] = [];

export function onNotifyPipa(fn: HandlerPipa): void {
  handlersPipa.push(fn);
}

/** `meta` (3 Okt 2026, opsional) = keterangan kartu untuk kartu_log (jenis/aksi/CA/…); tanpa meta diturunkan dari topik + teks. */
export function notifyPipa(topik: string, pesan: string, meta?: MetaKartu): void {
  if (handlersPipa.length === 0) notify(`[PIPA ${topik}]\n${pesan}`);
  else for (const fn of handlersPipa) {
    Promise.resolve(fn(topik, pesan)).catch(() => {});
  }
  catatAman(topik, pesan, meta);
  if (!meta?.tanpaLog) try { kirimAlarmHp(topik, pesan); } catch { /* alarm HP tidak boleh menggagalkan kirim */ }
}
