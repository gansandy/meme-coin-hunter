// NAPAS EVENT LOOP (4 Okt 2026). Server produksi = 1 core dan better-sqlite3 SINKRON: satu loop/kueri panjang menghentikan
// SELURUH bot (timer scheduler, AbortSignal kolektor, kirim kartu Telegram). Log "Lag event loop 42–53 dtk" sesudah restart
// dan 10–26 dtk tiap 5 mnt berasal dari pekerjaan seperti itu (pemimpin: 846 rb baris dt_tape + observasi; rapor KOL: 14 hari
// buku_call). Pekerjaan berat dipecah: panggil `await napas()` di sela potongan — ia hanya menyerahkan giliran (setImmediate)
// bila sudah memegang core lebih dari `batasMs`, jadi biayanya nyaris nol di loop pendek.

/** Buat penyerah giliran: `await napas()` menyerahkan event loop bila sudah sibuk ≥ batasMs sejak penyerahan terakhir. */
export function buatNapas(batasMs = 40): () => Promise<void> {
  let sejak = Date.now();
  return async () => {
    if (Date.now() - sejak < batasMs) return;
    await new Promise<void>((r) => setImmediate(r));
    sejak = Date.now();
  };
}
