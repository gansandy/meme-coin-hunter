import { getConfig } from "../config.js";
import { getText } from "../util/http.js";
import { kvGet, kvSet } from "../db/database.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";
import { catatCallSmartMoney } from "./callSmartMoney.js";

// ============================================================================
// PEMANTAU CHANNEL TELEGRAM PUBLIK — tanpa login.
//
// Telegram menyajikan pratinjau channel publik di https://t.me/s/<nama>. Tiap
// beberapa menit halaman itu diambil, pesan yang lebih baru dari yang terakhir
// dilihat dipindai, dan CA di dalamnya dicatat sebagai call smart money (dengan
// nama caller bila terbaca). Untuk grup/channel privat: undang @cuanlpbot dan
// ketik /izinkan (grup), atau jadikan admin (channel).
// ============================================================================

interface PesanChannel {
  id: number;
  teks: string;
}

function bersih(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function uraikan(html: string): PesanChannel[] {
  const out: PesanChannel[] = [];
  for (const b of html.split(/<div class="tgme_widget_message[ "]/).slice(1)) {
    const idM = b.match(/data-post="[^/]+\/(\d+)"/);
    if (!idM) continue;
    const teksM = b.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    out.push({ id: Number(idM[1]), teks: teksM ? bersih(teksM[1]!) : "" });
  }
  return out;
}

const CA_EVM = /0x[a-fA-F0-9]{40}/g;
const CA_SOL = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;

export async function pantauChannelTick(): Promise<void> {
  const daftar = getConfig().telegram.channelPublik.map((c) => c.replace(/^@/, "").trim()).filter(Boolean);
  for (const nama of daftar) {
    try {
      const html = await getText(`https://t.me/s/${nama}`, { cacheTtlMs: 0, timeoutMs: 15_000, retries: 1 });
      const pesan = uraikan(html);
      if (pesan.length === 0) continue;
      const maks = Math.max(...pesan.map((p) => p.id));
      const kunci = `tgch_last_${nama}`;
      const terakhir = kvGet(kunci);
      if (terakhir === null) {
        // Pertama kali: catat posisi saja, jangan banjiri dengan riwayat lama
        kvSet(kunci, String(maks));
        logger.info(`Pantau channel @${nama}: mulai dari pesan #${maks}`);
        continue;
      }
      const batas = Number(terakhir);
      const baru = pesan.filter((p) => p.id > batas).sort((a, b) => a.id - b.id);
      for (const p of baru) {
        const calon = [...(p.teks.match(CA_EVM) ?? []), ...(p.teks.match(CA_SOL) ?? []).filter((x) => !x.startsWith("0x"))];
        if (calon.length === 0) continue;
        const hasil = await catatCallSmartMoney(calon, p.teks);
        for (const h of hasil) {
          notify(`⚡ Channel @${nama}: $${h.symbol ?? "?"} (${h.chain}) dicatat sebagai call smart money${h.oleh ? ` oleh ${h.oleh}` : ""} — masuk antrean penilaian penuh.`);
        }
      }
      kvSet(kunci, String(maks));
    } catch (err) {
      logger.warn({ err: String(err), channel: nama }, "pantau channel gagal");
    }
  }
}
