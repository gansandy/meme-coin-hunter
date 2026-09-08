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
