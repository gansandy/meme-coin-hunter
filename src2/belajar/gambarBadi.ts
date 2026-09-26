// BACA GAMBAR MEMEBADI (27 Sep 2026, boss: "lho harus bisa baca gambar coi.. repot kalo ga bisa"). Badidoyo: "Khusus call dari
// ca grade A, nanti tetep sy kasih gambar sebelum aped" — level entri sering HANYA ada di gambar (garis/label kuning).
// Alur: sesi pengguna mengunduh foto Badidoyo (unduhFotoBadi) → bacaGambarBadi:
//   (1) label kuning sumbu kanan dicari dari PIKSEL (belajar/labelKuning.ts, deterministik);
//   (2) tiap potongan label dibaca model vision NVIDIA NIM gratis (llama-3.2-11b-vision) → angka "15K" (bukan angka → dibuang);
//   (3) deskripsi singkat (jenis gambar + nama token) — INFORMASI saja, tidak dipakai untuk level (uji 27 Sep: 11B salah jenis
//       pada kartu PnL dan menyebut label merah sebagai kuning bila ditanya seluruh chart).
// Hasil → badi_pesan.teks_gambar ("[gambar] area entri 15k" — dibaca uraiLevelBadi seperti teks biasa) + gambar_json.
import fs from "node:fs";
import path from "node:path";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";
import { bacaAngkaSkala } from "./kolCall.js";
import { potongLabelKuning, potongZonaDanSumbu, skalaSumbu } from "./labelKuning.js";

const NIM_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const MODEL_VISI = "meta/llama-3.2-11b-vision-instruct";

async function tanyaVisi(gambar: Buffer, mime: string, prompt: string, maxTokens = 60): Promise<string | null> {
  const key = getConfig().dewanAi.nvidiaApiKey;
  if (!key) return null;
  try {
    const res = await fetch(NIM_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ model: MODEL_VISI, max_tokens: maxTokens, temperature: 0,
        messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${mime};base64,${gambar.toString("base64")}` } }] }] }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) { logger.warn(`gambarBadi: NIM HTTP ${res.status}`); return null; }
    const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return j.choices?.[0]?.message?.content?.trim() ?? null;
  } catch (err) { logger.warn({ err: String(err).slice(0, 120) }, "gambarBadi: NIM gagal"); return null; }
}

/** FUNGSI MURNI: teks bacaan label ("15K", "$1.2M", "300.5K") → MC; bukan angka ber-skala → null. */
export function angkaLabel(teks: string | null): number | null {
  const m = (teks ?? "").replace(/,/g, ".").match(/(\d+(?:\.\d+)?)\s*([KMB])\b/i);
  if (!m) return null;
  const v = bacaAngkaSkala(m[1]!, m[2]!);
  return v !== null && v > 0 ? v : null;
}

/** FUNGSI MURNI: level-level label kuning → teks yang dibaca uraiLevelBadi ("area entri 15k" / "area entri 280k-300k"). */
export function teksLevelGambar(level: number[]): string | null {
  if (!level.length) return null;
  const k = (v: number) => (v >= 1e6 ? `${+(v / 1e6).toFixed(3)}m` : `${+(v / 1e3).toFixed(2)}k`);
  const lo = Math.min(...level), hi = Math.max(...level);
  return lo === hi ? `[gambar] area entri ${k(lo)}` : `[gambar] area entri ${k(lo)}-${k(hi)}`;
}

export interface BacaanGambar { level: number[]; labelMentah: string[]; zona: { bawah: number; atas: number } | null; deskripsi: string | null; teks: string | null }

export async function bacaGambarBadi(berkas: string): Promise<BacaanGambar> {
  const label = await potongLabelKuning(berkas).catch(() => []);
  const labelMentah: string[] = [], level: number[] = [];
  for (const l of label) {
    const t = await tanyaVisi(l.png, "image/png", "Read the text in this image exactly. Reply with the text only.", 20);
    labelMentah.push(t ?? "");
    const v = angkaLabel(t);
    if (v !== null) level.push(v);
  }
  // KOTAK ZONA (27 Sep): tepi kotak olive → harga lewat label skala sumbu (≥ 3 label terbaca & konsisten linear), selain itu tidak ada zona
  let zona: { bawah: number; atas: number } | null = null;
  const zs = await potongZonaDanSumbu(berkas).catch(() => ({ zona: [], label: [] }));
  if (zs.zona.length && zs.label.length >= 3) {
    const titik: Array<{ y: number; v: number }> = [];
    for (const l of zs.label) { const v = angkaLabel(await tanyaVisi(l.png, "image/png", "Read the text in this image exactly. Reply with the text only.", 20)); if (v !== null) titik.push({ y: l.yTengah, v }); }
    const sk = skalaSumbu(titik);
    if (sk) { const z = zs.zona[0]!; const hi = sk.a + sk.b * z.yAtas, lo = sk.a + sk.b * z.yBawah; if (lo > 0 && hi > lo) zona = { bawah: Math.round(lo), atas: Math.round(hi) }; }
  }
  const deskripsi = await tanyaVisi(fs.readFileSync(berkas), "image/jpeg", "What kind of image is this (price chart, PnL card, table, text screenshot, or other)? Name the token if written. One short sentence.", 60);
  const teks = zona ? teksLevelGambar([zona.bawah, zona.atas]) : teksLevelGambar(level); // zona (area entri) diutamakan
  return { level, labelMentah, zona, deskripsi, teks };
}

/** Simpan hasil bacaan ke baris badi_pesan (chat_id + msg_id). */
export function simpanBacaanGambar(chatId: string, msgId: number, berkas: string, b: BacaanGambar): void {
  getDb().prepare("UPDATE badi_pesan SET teks_gambar = ?, gambar_json = ?, gambar_berkas = ? WHERE chat_id = ? AND msg_id = ?")
    .run(b.teks, JSON.stringify({ level: b.level, label: b.labelMentah, zona: b.zona, deskripsi: b.deskripsi }), berkas, chatId, msgId);
}

/** Ukuran foto Telegram: terbesar dengan sisi ≤ maksSisi (sama dengan backfill-badi-media; thumb harus STRING tipe untuk GramJS). */
export function pilihUkuranFoto<T extends { className?: string; w?: number; h?: number; type?: string }>(sizes: T[], maksSisi = 1280): T | null {
  const nyata = sizes.filter((x) => x.className === "PhotoSize" || x.className === "PhotoSizeProgressive");
  if (!nyata.length) return null;
  const urut = [...nyata].sort((a, b) => Math.max(a.w ?? 0, a.h ?? 0) - Math.max(b.w ?? 0, b.h ?? 0));
  const muatUk = urut.filter((x) => Math.max(x.w ?? 0, x.h ?? 0) <= maksSisi);
  return muatUk.length ? muatUk[muatUk.length - 1]! : urut[0]!;
}

/** Nama folder per topik (sama dengan backfill-badi-media). */
export const slugKanal = (kanal: string | null): string => (kanal ?? "lain").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "lain";
export const berkasGambar = (kanal: string | null, msgId: number): string => path.join("data", "badi-media", slugKanal(kanal), `${msgId}.jpg`);
