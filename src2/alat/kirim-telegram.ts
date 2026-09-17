// Kirim satu pesan Telegram lewat kredensial bot yang sudah ada — TANPA menyentuh proses bot.
//
// Dipakai saat pemilik minta jawaban manual (mis. kartu "🔎 CEK CA") sementara bot produksi tetap jalan:
// skrip ini hanya memanggil HTTP API Telegram, tidak membuka DB, tidak memuat mesin, tidak me-restart apa pun.
// Token & chat id DIBACA dari config/config.json tempat skrip dijalankan (di server) dan TIDAK PERNAH dicetak.
//
// Pemakaian (di server, dari root repo):
//   node_modules/.bin/tsx src2/alat/kirim-telegram.ts --chat=sinyal --file=/tmp/kartu.txt
//   node_modules/.bin/tsx src2/alat/kirim-telegram.ts --chat=arc --teks="halo"
// --chat: "sinyal" (telegram.chatIdSinyal) · "arc" (telegram.chatIdArc) · "utama" (telegram.chatId) · angka id langsung.
// Beberapa tujuan sekaligus dipisah koma: --chat=sinyal,arc
// parse_mode HTML (CA dibungkus <code> agar bisa disalin sekali ketuk). Keluaran: satu baris status per tujuan.
import fs from "node:fs";
import path from "node:path";

const arg = (nama: string): string | null => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${nama}=`));
  return p ? p.slice(nama.length + 3) : null;
};

async function main(): Promise<void> {
  const akar = arg("config") ?? path.resolve(process.cwd(), "config", "config.json");
  const cfg = JSON.parse(fs.readFileSync(akar, "utf8")) as {
    telegram: { botToken: string; chatId: number; chatIdSinyal?: number; chatIdArc?: number };
  };
  const t = cfg.telegram;
  const berkas = arg("file");
  const teks = berkas ? fs.readFileSync(berkas, "utf8") : (arg("teks") ?? "");
  if (!teks.trim()) { console.error("kosong: beri --file=<path> atau --teks=<isi>"); process.exitCode = 1; return; }

  const tujuanArg = (arg("chat") ?? "utama").split(",").map((x) => x.trim()).filter(Boolean);
  const petaTujuan = (nama: string): number | null => {
    if (/^-?\d+$/.test(nama)) return Number(nama);
    if (nama === "sinyal") return t.chatIdSinyal ?? 0;
    if (nama === "arc") return t.chatIdArc ?? 0;
    if (nama === "utama") return t.chatId ?? 0;
    return null;
  };

  for (const nama of tujuanArg) {
    const id = petaTujuan(nama);
    if (!id) { console.log(`${nama}: DILEWATI (chat id belum terpasang)`); continue; }
    try {
      const r = await fetch(`https://api.telegram.org/bot${t.botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: id, text: teks, parse_mode: "HTML", disable_web_page_preview: true }),
        signal: AbortSignal.timeout(20_000),
      });
      const j = (await r.json()) as { ok: boolean; result?: { message_id: number }; description?: string };
      // id chat dicetak (bukan rahasia bagi pemilik), token tidak pernah.
      console.log(j.ok ? `${nama} (${id}): TERKIRIM msg ${j.result?.message_id}` : `${nama} (${id}): GAGAL ${j.description ?? r.status}`);
    } catch (err) {
      console.log(`${nama} (${id}): GAGAL ${String(err)}`);
    }
  }
}

void main();
