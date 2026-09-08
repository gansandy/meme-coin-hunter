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
