// Emitter sederhana agar engine bisa mengirim notifikasi tanpa import silang ke Telegram.
type Handler = (pesan: string) => void | Promise<void>;

const handlers: Handler[] = [];

export function onNotify(fn: Handler): void {
  handlers.push(fn);
}

export function notify(pesan: string): void {
  for (const fn of handlers) {
    Promise.resolve(fn(pesan)).catch(() => {});
  }
}

// JALUR SINYAL TERPISAH (user 4 Sep 2026 23:40: "kirim sinyal W dan F ke telegramku satunya,
// aku ambil manual dulu"): kartu sinyal varian terpilih (telegram.varianSinyal) dikirim ke chat kedua
// (telegram.chatIdSinyal) agar tidak tenggelam di antara notifikasi bot.
const handlersSinyal: Handler[] = [];

export function onNotifySinyal(fn: Handler): void {
  handlersSinyal.push(fn);
}

export function notifySinyal(pesan: string): void {
  for (const fn of handlersSinyal) {
    Promise.resolve(fn(pesan)).catch(() => {});
  }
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
