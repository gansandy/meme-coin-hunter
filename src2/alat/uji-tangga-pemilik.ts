// Uji tangga pilihan pemilik (belajar/tanggaPemilik.ts): npx tsx src2/alat/uji-tangga-pemilik.ts
import Database from "better-sqlite3";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { getConfig } from "../config.js";
import { onNotify } from "../events.js";
import { buatTanggaPemilik, chainDariCa } from "../belajar/tanggaPemilik.js";
import type { Candle } from "../collectors/types.js";

let gagal = 0;
const cek = (n: string, ok: boolean, info?: unknown) => { if (!ok) gagal++; console.log(`${ok ? "✓" : "✗"} ${n}${ok ? "" : ` — ${JSON.stringify(info)}`}`); };
const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);
const notif: string[] = [];
onNotify((p) => { notif.push(p); });

cek("chain dari CA: Solana", chainDariCa("So11111111111111111111111111111111111111112") === "solana");
cek("chain dari CA: 0x → robinhood, pilihan bsc", chainDariCa("0x" + "a".repeat(40)) === "robinhood" && chainDariCa("0x" + "a".repeat(40), "bsc") === "bsc");
cek("bukan alamat", chainDariCa("halo") === null);

// Lilin tiruan: range 1,0–1,5 berulang (support ±1,0 kuat), harga kini 1,3, MC 1,3M (supply 1M). resolusi dari config (1h bawaan).
const res = getConfig().tanggaLive.resolusiSr === "4h" ? 4 : 1;
const t0 = 1_800_000_000_000;
const lilin: Candle[] = [];
for (let i = 0; i < 60; i++) {
  const fase = i % 6; // 0..5: turun ke 1,0 lalu naik ke 1,5
  const o = [1.4, 1.2, 1.05, 1.1, 1.3, 1.45][fase]!, c = [1.2, 1.05, 1.1, 1.3, 1.45, 1.4][fase]!;
  lilin.push({ ts: Math.floor((t0 + i * res * 3_600_000) / 1000), open: o, close: c, high: Math.max(o, c) + 0.03, low: Math.min(o, c) - 0.03, volume: 1000 } as Candle);
}
const now = t0 + 61 * res * 3_600_000;
const deps: Record<string, unknown> = { lilinSr: async () => lilin, lilin4h: async () => lilin, hargaMc: async () => ({ harga: 1.3, mc: 1_300_000 }) };
const ca = "So11111111111111111111111111111111111111112";
getConfig().tanggaLive.chains = ["solana", "robinhood"];
const h1 = await buatTanggaPemilik({ ca, catatan: "uji", nowMs: now }, deps as never, "TOK");
cek("tangga pemilik dibuat dari zona support", h1.ok && (h1.levelMc?.length ?? 0) >= 1 && (h1.levelMc?.[0] ?? 0) < 1_300_000, h1);
const baris = d.prepare("SELECT sumber, chain, ca, simbol FROM tangga_kol").all() as Array<{ sumber: string; chain: string; ca: string; simbol: string }>;
cek("baris tangga_kol sumber pemilik, simbol tersimpan", baris.length === 1 && baris[0]!.sumber === "pemilik" && baris[0]!.chain === "solana" && baris[0]!.simbol === "TOK", baris);
cek("kartu RENCANA terkirim (support & resistance dalam MC)", notif.some((p) => /RENCANA UJI/.test(p) && /Beli di SUPPORT/.test(p) && /Jual di RESISTANCE/.test(p) && /TOK/.test(p)), notif);
const h2 = await buatTanggaPemilik({ ca, catatan: "uji", nowMs: now }, deps as never, "TOK");
cek("token yang sama tidak dibuat dua kali", !h2.ok && /masih aktif/.test(h2.pesan), h2);
const h3 = await buatTanggaPemilik({ ca: "0x" + "b".repeat(40), chainPilihan: "bsc", catatan: "uji", nowMs: now }, deps as never, "X");
cek("chain di luar tanggaLive.chains ditolak", !h3.ok && /tanggaLive.chains/.test(h3.pesan), h3);
const h4 = await buatTanggaPemilik({ ca: "0x" + "c".repeat(40), catatan: "uji", nowMs: now }, { ...deps, lilinSr: async () => [], lilin4h: async () => [] } as never, "Y");
cek("tanpa lilin → tidak ada tangga, alasan jujur", !h4.ok && /tidak ada tangga/.test(h4.pesan), h4);

if (gagal) { console.log(`\n${gagal} GAGAL`); process.exit(1); }
console.log("\nsemua lulus");
process.exit(0);
