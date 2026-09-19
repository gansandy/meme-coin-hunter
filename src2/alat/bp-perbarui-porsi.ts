// ============================================================================
// BP PERBARUI PORSI (BP-2, 19 Sep 2026) — memasang porsi TP RENCANA MEREKA pada rencana yang MASIH ANTRE.
//   npx tsx src2/alat/bp-perbarui-porsi.ts --id=<id> --porsi=30,30,25 --runner-be-setelah=2 [--kering]
//   npx tsx src2/alat/bp-perbarui-porsi.ts --daftar          (lihat baris ANTRE + porsinya sekarang)
//
// Perintah pemilik "ikuti cara bot dia": TRADING PLAN bot MEMEBADI menulis TP1 jual 30 % · TP2 jual 30 % · TP3 jual 25 % ·
// runner 15 % "trail SL ke breakeven after TP2". Rencana yang diantre SEBELUM BP-2 masih memakai porsi bawaan
// (75 % dibagi rata, moonbag 25 %). Mesin TIDAK mengubah baris lama secara otomatis — alat ini satu-satunya jalur,
// dijalankan koordinator di server. Porsi = persen kuantitas AWAL (30+30+25 = 85 %, sisa 15 % runner).
// HANYA baris ANTRE: MENGISI/TERISI/BATAL ditolak (posisi terbuka tidak pernah disentuh). Level TP & SL tidak diubah.
// Alat ini tidak menyalakan live dan tidak mengirim order.
// ============================================================================
import { getDb } from "../db/database.js";
import { perbaruiPorsiAntre, porsiDariRencana, type TpBaris } from "../belajar/mesinBp.js";

const arg = (n: string): string | null => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3) ?? null;
const kering = process.argv.includes("--kering");

function main(): number {
  if (process.argv.includes("--daftar")) {
    const baris = getDb().prepare("SELECT id, ticker, varian, zona_bawah, zona_atas, sl_level, tp_json, versi_aturan FROM badi_plan WHERE status = 'ANTRE' ORDER BY id").all() as
      Array<{ id: number; ticker: string | null; varian: string; zona_bawah: number; zona_atas: number; sl_level: number | null; tp_json: string; versi_aturan: string }>;
    if (baris.length === 0) console.log("tidak ada rencana ANTRE");
    for (const b of baris) {
      const tp = JSON.parse(b.tp_json) as TpBaris[];
      console.log(`#${b.id} $${b.ticker ?? "?"} ${b.varian} ${b.versi_aturan} · zona ${b.zona_bawah}–${b.zona_atas} · SL ${b.sl_level ?? "-"} · ${porsiDariRencana(tp) ? "porsi RENCANA" : "porsi BAWAAN"}: ${tp.map((t, i) => `TP${i + 1} ${t.level} dari-sisa ${(t.porsiJual * 100).toFixed(1)} %`).join(" · ") || "tanpa TP"}`);
    }
    return 0;
  }
  const id = Number(arg("id"));
  const porsi = (arg("porsi") ?? "").split(",").map((x) => Number(x.trim())).filter((x) => Number.isFinite(x));
  const beTeks = arg("runner-be-setelah");
  const be = beTeks === null ? null : Number(beTeks);
  if (!Number.isInteger(id) || id <= 0 || porsi.length === 0) {
    console.log("pakai: --id=<id> --porsi=30,30,25 [--runner-be-setelah=2] [--kering]   |   --daftar");
    return 2;
  }
  const h = perbaruiPorsiAntre(id, porsi, be, kering);
  console.log(`${h.ok ? "OK   " : "TOLAK"} ${h.pesan}`);
  return h.ok ? 0 : 1;
}

process.exit(main());
