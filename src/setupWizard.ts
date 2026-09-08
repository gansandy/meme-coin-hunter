import readline from "node:readline/promises";
import { loadConfig, saveConfig } from "./config.js";

// Wizard setup interaktif (bahasa Indonesia) — dijalankan lewat scripts\setup.bat

async function main(): Promise<void> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log("");
  console.log("=== Setup Meme Coin Hunter ===");
  console.log("");
  console.log("Langkah 1: Buat bot Telegram (sekali saja)");
  console.log("  1. Buka Telegram, cari @BotFather");
  console.log("  2. Kirim: /newbot → ikuti petunjuk (kasih nama bebas)");
  console.log("  3. BotFather kasih TOKEN, contoh: 123456789:AAHxxx...");
  console.log("");

  const cfg = loadConfig();
  const existing = cfg.telegram.botToken ? ` (sudah ada, Enter untuk pakai yang lama)` : "";
  const tokenInput = (await rl.question(`Tempel TOKEN bot di sini${existing}: `)).trim();
  const token = tokenInput || cfg.telegram.botToken;
  if (!token) {
    console.log("Token kosong — setup dibatalkan.");
    rl.close();
    return;
  }

  // Validasi token
  const me = await fetch(`https://api.telegram.org/bot${token}/getMe`).then((r) => r.json() as Promise<{ ok: boolean; result?: { username?: string } }>);
  if (!me.ok) {
    console.log("❌ Token tidak valid. Cek lagi dari BotFather lalu ulangi setup.");
    rl.close();
    return;
  }
  console.log(`✅ Bot ditemukan: @${me.result?.username}`);
  console.log("");
  console.log(`Langkah 2: Buka Telegram, cari @${me.result?.username}, tekan START atau kirim pesan apa saja.`);
  console.log("Saya tunggu pesan Anda (maks 2 menit)...");

  const chatId = await waitForChatId(token, 120_000);
  if (chatId === null) {
    console.log("❌ Tidak ada pesan masuk. Jalankan setup lagi dan kirim pesan ke bot.");
    rl.close();
    return;
  }
  console.log(`✅ Chat terdeteksi (ID ${chatId}). Bot hanya akan melayani chat ini.`);

  cfg.telegram.botToken = token;
  cfg.telegram.chatId = chatId;
  saveConfig(cfg);

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: "🐾 Setup Meme Coin Hunter berhasil! Jalankan scripts\\start.bat untuk memulai bot.",
    }),
  });

  console.log("");
  console.log("Setup selesai ✅  Config tersimpan di config\\config.json");
  console.log("Jalankan bot dengan: scripts\\start.bat");
  rl.close();
}

async function waitForChatId(token: string, timeoutMs: number): Promise<number | null> {
  const deadline = Date.now() + timeoutMs;
  let offset = 0;
  // buang update lama dulu
  try {
    const old = await fetch(`https://api.telegram.org/bot${token}/getUpdates?offset=-1`).then(
      (r) => r.json() as Promise<{ result?: Array<{ update_id: number }> }>,
    );
    const last = old.result?.[old.result.length - 1];
    if (last) offset = last.update_id + 1;
  } catch {}

  while (Date.now() < deadline) {
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${token}/getUpdates?timeout=20&offset=${offset}`,
      ).then((r) => r.json() as Promise<{ result?: Array<{ update_id: number; message?: { chat?: { id?: number; type?: string } } }> }>);
      for (const u of res.result ?? []) {
        offset = u.update_id + 1;
        const chat = u.message?.chat;
        if (chat?.id && chat.type === "private") return chat.id;
      }
    } catch {
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  return null;
}

main().catch((err) => {
  console.error("Setup gagal:", err);
  process.exit(1);
});
