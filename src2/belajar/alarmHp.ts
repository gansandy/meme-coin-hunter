// 📳 ALARM HP (12 Okt 2026, boss: "aku butuh apps untuk penerima signal … top trader, conviction, confluence … di hp getar dan keluar
// suara keras"). Kartu awal 🏆 Top Tier, 🎯 Conviction dan 🤝 Konfluensi Top Trader juga dikirim ke aplikasi ntfy (gratis, Android/iOS)
// dengan prioritas 5 (urgent: getar panjang + bunyi, muncul di atas layar). Boss berlangganan topik rahasia `alarmHp.topik` di aplikasi.
// Hanya notifikasi; gagal kirim tidak memengaruhi kartu Telegram.
import { getConfig } from "../config.js";
import { jenisDari, tanpaHtml } from "./kartuLog.js";
import { logger } from "../util/logger.js";

const JUDUL: Record<string, string> = { top_tier: "TOP TRADER", conviction: "CONVICTION", konfluensi_top: "KONFLUENSI TOP" };

/** FUNGSI MURNI: kartu → isi ntfy, atau null bila jenis kartu tidak dialarmkan. */
export function susunAlarm(topik: string, pesan: string, jenisAlarm: string[]): { title: string; message: string; click?: string } | null {
  const baris = tanpaHtml(pesan).split("\n").map((s) => s.trim()).filter(Boolean);
  const judul = baris[0] ?? "";
  const jenis = jenisDari(topik, judul);
  if (!jenisAlarm.includes(jenis)) return null;
  const click = pesan.match(/https:\/\/gmgn\.ai\/[^\s"'<>]+/)?.[0] ?? pesan.match(/https:\/\/[^\s"'<>]+/)?.[0];
  return { title: `${JUDUL[jenis] ?? jenis} · ${judul}`.slice(0, 200), message: baris.slice(1, 9).join("\n").slice(0, 1500) || judul, ...(click ? { click } : {}) };
}

export function kirimAlarmHp(topik: string, pesan: string): void {
  const c = getConfig().alarmHp;
  if (!c.aktif || !c.topik) return;
  const isi = susunAlarm(topik, pesan, c.jenis);
  if (!isi) return;
  void fetch(c.server, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ topic: c.topik, priority: c.prioritas, tags: ["rotating_light"], ...isi,
      // 12 Okt 2026 (boss: "ada link buka ca nya ke apps gmgnnya langsung"): tautan gmgn.ai dibuka aplikasi GMGN bila terpasang
      ...(isi.click ? { actions: [{ action: "view", label: "Buka di GMGN", url: isi.click, clear: true }] } : {}) }),
  }).then((r) => { if (!r.ok) logger.warn(`alarm HP: ntfy ${r.status}`); }).catch((err) => logger.warn({ err: String(err) }, "alarm HP gagal"));
}
