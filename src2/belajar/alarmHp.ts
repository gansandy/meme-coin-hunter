// 📳 ALARM HP (12 Okt 2026, boss: "aku butuh apps untuk penerima signal … top trader, conviction, confluence … di hp getar dan keluar
// suara keras"). Kartu awal 🏆 Top Tier, 🎯 Conviction dan 🤝 Konfluensi Top Trader juga dikirim ke aplikasi ntfy (gratis, Android/iOS)
// dengan prioritas 5 (urgent: getar panjang + bunyi, muncul di atas layar). Boss berlangganan topik rahasia `alarmHp.topik` di aplikasi.
// Hanya notifikasi; gagal kirim tidak memengaruhi kartu Telegram.
import { getConfig } from "../config.js";
import { jenisDari, tanpaHtml } from "./kartuLog.js";
import { logger } from "../util/logger.js";
import { REF_GMGN, slugGmgn } from "../util/gmgnTautan.js";

const JUDUL: Record<string, string> = { top_tier: "TOP TRADER", conviction: "CONVICTION", konfluensi_top: "KONFLUENSI TOP" };

/** FUNGSI MURNI: kartu → isi ntfy, atau null bila jenis kartu tidak dialarmkan. */
export function susunAlarm(topik: string, pesan: string, jenisAlarm: string[]): { title: string; message: string; click?: string } | null {
  const baris = tanpaHtml(pesan).split("\n").map((s) => s.trim()).filter(Boolean);
  const judul = baris[0] ?? "";
  const jenis = jenisDari(topik, judul);
  if (!jenisAlarm.includes(jenis)) return null;
  // 12 Okt 2026 (boss: "Link gmgn mana?"): tautan token GMGN DISUSUN dari CA + chain kartu (dulu bisa tertangkap openapi.gmgn.ai)
  const teksPolos = tanpaHtml(pesan);
  const ca = teksPolos.match(/\b0x[0-9a-fA-F]{40}\b/)?.[0] ?? [...teksPolos.matchAll(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g)].map((m) => m[0]).pop();
  const chain = judul.toLowerCase().match(/\b(solana|robinhood|bsc|base|ethereum|eth)\b/)?.[1] ?? (ca?.startsWith("0x") ? "robinhood" : "solana");
  const click = pesan.match(/https:\/\/gmgn\.ai\/[a-z]+\/token\/[^\s"'<>]+/)?.[0] ?? (ca ? `https://gmgn.ai/${slugGmgn(chain)}/token/${REF_GMGN}_${ca}` : undefined);
  return { title: `${JUDUL[jenis] ?? jenis} · ${judul}`.slice(0, 200), message: baris.slice(1, 9).join("\n").slice(0, 1500) || judul, ...(click ? { click } : {}) };
}

export function kirimAlarmHp(topik: string, pesan: string): void {
  const c = getConfig().alarmHp;
  if (!c.aktif || !c.topik) return;
  if (pesan.includes("HONEYPOT?")) return; // 12 Okt 2026: token honeypot on-chain tidak membunyikan alarm
  const isi = susunAlarm(topik, pesan, c.jenis);
  if (!isi) return;
  void fetch(c.server, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ topic: c.topik, priority: c.prioritas, tags: ["rotating_light"], ...isi,
      // 12 Okt 2026 (boss: "ada link buka ca nya ke apps gmgnnya langsung"): tautan gmgn.ai dibuka aplikasi GMGN bila terpasang
      ...(isi.click ? { actions: [{ action: "view", label: "Buka di GMGN", url: isi.click, clear: true }] } : {}) }),
  }).then((r) => { if (!r.ok) logger.warn(`alarm HP: ntfy ${r.status}`); }).catch((err) => logger.warn({ err: String(err) }, "alarm HP gagal"));
}
