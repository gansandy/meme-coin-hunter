// CLI ARUS DOMPET (25 Sep 2026) — lihat src2/belajar/arusDompet.ts. Pantauan saja, tidak mengubah exit/eksekusi.
//   LOG_LEVEL=error node_modules/.bin/tsx src2/alat/arus.ts pantau <ca> [chain=solana] [--paksa]
//       → SATU panggilan top holder GMGN (dilewati bila snapshot terakhir < 40 dtk, kecuali --paksa), simpan snapshot,
//         beda terhadap snapshot terakhir, nilai state; cetak kejadian + state + teks kartu (TIDAK dikirim ke Telegram).
//   LOG_LEVEL=error node_modules/.bin/tsx src2/alat/arus.ts riwayat <ca> [chain=solana] [n=30]
//       → riwayat state & kejadian dari DB (tanpa jaringan).
import { fetchTopHoldersMentah } from "../collectors/gmgnOpen.js";
import { isHostBanned } from "../util/http.js";
import { prosesSnapshot, riwayatArus, daftarPosisiTerbuka, normAlamat, pasarDariSnapshot, tingkatPantau, susunKartuArus, JADWAL_ARUS, _tsSnapshotTerakhir } from "../belajar/arusDompet.js";
import { getDb } from "../db/database.js";
import type { Chain } from "../collectors/types.js";

const argumen = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const paksa = process.argv.includes("--paksa");
const [perintah, ca, chainArg, nArg] = argumen;
const chain = (chainArg ?? "solana") as Chain;
const jam = (ms: number) => new Date(ms).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });

async function main(): Promise<void> {
  if (perintah === "pantau" && ca) {
    const now = Date.now();
    const c = normAlamat(chain, ca);
    const pos = daftarPosisiTerbuka(now).find((p) => p.chain === chain && p.ca === c);
    const sumber = pos?.sumber ?? ["manual"];
    const tk = tingkatPantau(pasarDariSnapshot(getDb(), chain, c, now).tingkat);
    const terakhir = _tsSnapshotTerakhir(getDb(), chain, c, now + 1);
    if (!paksa && terakhir !== null && now - terakhir < JADWAL_ARUS.intervalMs.PANAS) {
      console.log(`snapshot terakhir ${Math.round((now - terakhir) / 1000)} dtk lalu (< ${JADWAL_ARUS.intervalMs.PANAS / 1000} dtk) — tidak memanggil GMGN; pakai 'riwayat' atau --paksa.`);
      console.log(JSON.stringify(riwayatArus(ca, chain, 3), null, 1));
      return;
    }
    if (isHostBanned("openapi.gmgn.ai")) { console.log("GMGN sedang di-ban (rate limit) — coba lagi nanti."); return; }
    const mentah = await fetchTopHoldersMentah(chain, c, JADWAL_ARUS.batasHolder, 0);
    if (!mentah.length) { console.log("top holder GMGN kosong (kunci/401/token tak dikenal)."); return; }
    const r = prosesSnapshot({ chain, ca: c, sumber }, mentah, now, tk.tingkat);
    console.log(`${jam(now)} · ${chain} ${c} · posisi: ${sumber.join(", ")} · tingkat ${tk.tingkat} (${tk.alasan})`);
    console.log(`snapshot: ${mentah.length} holder · pembanding: ${terakhir === null ? "tidak ada (snapshot pertama)" : jam(terakhir)}`);
    console.log(`state: ${r.state}${r.stateLama ? ` (sebelumnya ${r.stateLama})` : ""} — ${r.nilai.alasan.join(" | ")}`);
    console.log(`kejadian baru (${r.kejadianBaru.length}):`);
    for (const k of r.kejadianBaru.sort((a, b) => Math.abs(b.usd ?? 0) - Math.abs(a.usd ?? 0))) {
      console.log(`  ${k.jenis.padEnd(7)} ${k.kelas.join("/").padEnd(16)} ${k.wallet} ${k.pctTas === null ? "" : k.pctTas.toFixed(0) + "% tas "}$${Math.round(k.usd ?? 0)}${k.batasBawah ? " (batas bawah)" : ""}`);
    }
    console.log("ringkas:", JSON.stringify(r.nilai.ringkas));
    console.log("\n--- teks kartu (tidak dikirim) ---\n" + (r.kartu ?? susunKartuArus({ sym: c.slice(0, 6), chain, ca: c, stateLama: r.stateLama, nilai: r.nilai, kejadian: r.kejadianBaru, tingkat: tk.tingkat, sumber })));
  } else if (perintah === "riwayat" && ca) {
    const r = riwayatArus(ca, chain, Number(nArg ?? 30));
    for (const s of r.state) console.log(`${jam(Number(s.ts))} ${String(s.state).padEnd(10)} ${String(s.tingkat ?? "-").padEnd(6)} ${s.alasan ?? ""}`);
    console.log(`\nkejadian (${r.kejadian.length}):`);
    for (const k of r.kejadian) console.log(`${jam(Number(k.ts))} ${String(k.jenis).padEnd(7)} ${String(k.kelas).padEnd(16)} ${k.wallet} ${k.pct_tas === null ? "" : Number(k.pct_tas).toFixed(0) + "% "}$${Math.round(Number(k.usd ?? 0))}`);
  } else {
    console.log("pakai: arus.ts pantau <ca> [chain] [--paksa] | arus.ts riwayat <ca> [chain] [n]");
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
