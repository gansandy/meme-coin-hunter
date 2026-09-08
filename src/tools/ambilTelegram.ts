import fs from "node:fs";
import path from "node:path";

// Mengambil arsip channel Telegram PUBLIK lewat pratinjau web (t.me/s/<nama>).
// Tidak perlu login, tidak menyentuh akun pribadi siapa pun — halaman ini memang
// disajikan Telegram untuk umum. Dipanggil: npx tsx src/tools/ambilTelegram.ts gegemage

const channel = process.argv[2] ?? "gegemage";
const maksHalaman = Number(process.argv[3] ?? 60);

interface Pesan {
  id: number;
  tanggal: string | null;
  teks: string;
  tautan: string[];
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
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function uraikan(html: string): Pesan[] {
  const out: Pesan[] = [];
  // Tiap pesan dibungkus <div class="tgme_widget_message ..." data-post="ch/123">
  const blok = html.split(/<div class="tgme_widget_message[ "]/).slice(1);
  for (const b of blok) {
    const idM = b.match(/data-post="[^/]+\/(\d+)"/);
    if (!idM) continue;
    const teksM = b.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const tglM = b.match(/datetime="([^"]+)"/);
    const teks = teksM ? bersih(teksM[1]!) : "";
    const tautan = [...b.matchAll(/href="(https?:\/\/[^"]+)"/g)]
      .map((m) => m[1]!)
      .filter((u) => !u.includes("t.me/") && !u.includes("telegram.org"));
    if (!teks && tautan.length === 0) continue;
    out.push({ id: Number(idM[1]), tanggal: tglM?.[1] ?? null, teks, tautan: [...new Set(tautan)] });
  }
  return out;
}

const semua = new Map<number, Pesan>();
// Lanjutkan arsip yang sudah ada supaya tidak mengunduh ulang dari awal
const fileLama = path.join(process.cwd(), "data", `telegram-${channel}.json`);
if (fs.existsSync(fileLama)) {
  for (const p of JSON.parse(fs.readFileSync(fileLama, "utf8")) as Pesan[]) semua.set(p.id, p);
  console.error(`Melanjutkan arsip lama: ${semua.size} pesan sudah ada.`);
}
let before: number | null = semua.size > 0 ? Math.min(...semua.keys()) : null;

for (let i = 0; i < maksHalaman; i++) {
  const url = `https://t.me/s/${channel}` + (before ? `?before=${before}` : "");
  const res = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
  });
  if (!res.ok) {
    console.error(`Halaman ${i + 1}: HTTP ${res.status} — berhenti.`);
    break;
  }
  const html = await res.text();
  const pesan = uraikan(html);
  if (pesan.length === 0) {
    console.error(`Halaman ${i + 1}: kosong — arsip habis.`);
    break;
  }
  let baru = 0;
  for (const p of pesan) if (!semua.has(p.id)) { semua.set(p.id, p); baru++; }
  const idTerkecil = Math.min(...pesan.map((p) => p.id));
  console.error(`Halaman ${i + 1}: ${pesan.length} pesan (${baru} baru), id terkecil ${idTerkecil}, total ${semua.size}`);
  if (baru === 0) break;
  before = idTerkecil;
  await new Promise((r) => setTimeout(r, 700)); // sopan ke server Telegram
}

const urut = [...semua.values()].sort((a, b) => a.id - b.id);
const dir = path.join(process.cwd(), "data");
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `telegram-${channel}.json`);
fs.writeFileSync(file, JSON.stringify(urut, null, 1));
console.error(`\nTersimpan ${urut.length} pesan ke ${file}`);
if (urut.length > 0) {
  console.error(`Rentang: ${urut[0]!.tanggal?.slice(0, 10)} → ${urut[urut.length - 1]!.tanggal?.slice(0, 10)}`);
}
