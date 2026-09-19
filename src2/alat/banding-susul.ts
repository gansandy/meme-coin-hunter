// ============================================================================
// BANDING SUSUL — SATU kali, ringan: CA MEMEBADI N jam terakhir diuji di cek standar + gerbang + deep KITA (PIPA-BANDING-1).
//   MCH_RISET=1 nice -n 10 npx tsx src2/alat/banding-susul.ts --jam=48 [--maks=20] [--jeda=20] [--kering]
//
// • TANPA kartu. Baris ditandai `bukan_asof = 1` → di /banding berlabel "[bukan as-of pesan]" dan TIDAK masuk rekap
//   "siapa benar": cek kita memakai data SEKARANG, bukan data saat pesan mereka terbit (kalau dihitung = look-ahead).
// • Hormat kuota: deep memakai jatah banding (`pipa.banding.maksDeepPerJam`, terpisah dari corong) + cache 30 mnt; habis →
//   baris tetap dibandingkan dengan deep "❔ kuota". Batch kecil: satu CA per putaran, jeda `--jeda` detik (default 20),
//   `--maks` CA per jalan (default 20; ≤ 10/jam tetap berlaku lewat `pipa.banding.maksPerJam` → alat berhenti sendiri).
// • Server 1 core: jalankan dengan nice + nohup, satu proses saja (pgrep dulu). Aman diulang (UNIQUE pesan_id+ca, dedup 6 jam).
// ============================================================================
import { getDb } from "../db/database.js";
import { bandingTick, hookPesanBanding, teksBanding } from "../pipa/bandingBadi.js";

const arg = (n: string, d: number): number => { const v = process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3); const k = Number(v); return v && Number.isFinite(k) && k > 0 ? k : d; };
const kering = process.argv.includes("--kering");
const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const db = getDb(); const now = Date.now();
  const jam = arg("jam", 48), maks = arg("maks", 20), jeda = arg("jeda", 20);
  const pesan = db.prepare("SELECT id, msg_id, pada_pesan, kanal, pengirim, jenis, teks FROM badi_pesan WHERE pada_pesan >= ? ORDER BY pada_pesan, msg_id").all(now - jam * 3600e3) as
    Array<{ id: number; msg_id: number; pada_pesan: number; kanal: string | null; pengirim: string | null; jenis: string | null; teks: string }>;
  console.log(`pesan MEMEBADI ${jam} jam terakhir: ${pesan.length}${kering ? " [kering — tidak menulis]" : ""}`);
  if (kering) { console.log("Jalankan tanpa --kering untuk mengantre & memproses."); return; }
  let antre = 0;
  // urut waktu: pesan ber-CA membuat baris; vonis bot yang datang sesudahnya (dengan/ tanpa CA) ditempel ke baris itu
  for (const p of pesan) antre += hookPesanBanding({ pesanId: p.id, padaPesan: p.pada_pesan, msgId: p.msg_id, kanal: p.kanal, pengirim: p.pengirim, teks: p.teks, jenis: p.jenis }, db, now, { backfill: true });
  console.log(`baris antre baru: ${antre}`);
  let selesai = 0;
  for (let i = 0; i < maks; i++) {
    const r = await bandingTick(Date.now(), undefined, db, undefined, { tanpaKartu: true, maks: 1 });
    if (r.galat.length) console.log(`  galat: ${r.galat.join("; ")}`);
    if (r.diproses === 0 && r.ditolakKlaim === 0) { console.log("  antre habis / kuota jam ini habis — berhenti."); break; }
    selesai += r.diproses; console.log(`  [${i + 1}/${maks}] diproses ${r.diproses} · diukur ${r.diukur}`);
    await tidur(jeda * 1000);
  }
  console.log(`selesai: ${selesai} banding (label: bukan as-of pesan)\n`);
  console.log(teksBanding(db));
}
main().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
