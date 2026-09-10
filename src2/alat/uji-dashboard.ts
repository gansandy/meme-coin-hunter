// Uji server dashboard v2 TANPA menjalankan bot: start modul dashboard saja di port acak
// (127.0.0.1), panggil semua endpoint GET, cetak status & bentuk jawabannya, lalu keluar.
// Aman dijalankan di laptop terhadap DB kosong/baru (data/hunter.db dibuat & dimigrasi bila belum ada)
// maupun di server terhadap DB produksi (hanya membaca; tidak ada job yang dinyalakan).
//   npx tsx src2/alat/uji-dashboard.ts                 → uji semua endpoint lalu keluar
//   npx tsx src2/alat/uji-dashboard.ts --tahan [--port 8790] → biarkan server hidup untuk dilihat di browser (Ctrl+C untuk berhenti)
// Dibuat 10 Sep 2026 saat membersihkan dashboard dari warisan v1 & Dewan AI.
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { initPortfolio } from "../dagang/portofolio.js";
import { startDashboard } from "../dashboard/server.js";

const cfg = loadConfig();
if (cfg.dashboard.kataSandi) {
  // Basic auth aktif di config lokal — kirim header agar uji tetap jalan
  console.log("dashboard.kataSandi terpasang — memakai login dari config");
}
getDb();
initPortfolio();

const ENDPOINT = [
  "ringkasan", "kesehatan", "keputusan?limit=5", "keputusan?limit=5&lajur=EARLY", "keputusan/token/1",
  "proposals", "posisi", "varian", "live", "wallet", "mikro?jam=6", "mikro/1", "sinyal/papan?hari=1", "sinyal/terbaru",
  "kol?limit=5", "kol/beli?limit=5", "agen", "config",
];

(async () => {
  const iPort = process.argv.indexOf("--port");
  const port = iPort > 0 ? Number(process.argv[iPort + 1]) : 20_000 + Math.floor(Math.random() * 10_000);
  process.env.HUNTER_MODE = "BAYANGAN";
  await startDashboard(port);
  if (process.argv.includes("--tahan")) {
    console.log(`Dashboard uji hidup di http://127.0.0.1:${port} — tanpa job apa pun. Ctrl+C untuk berhenti.`);
    return; // proses tetap hidup karena server Fastify mendengarkan
  }
  const auth = cfg.dashboard.kataSandi ? { authorization: "Basic " + Buffer.from(`${cfg.dashboard.pengguna ?? ""}:${cfg.dashboard.kataSandi}`).toString("base64") } : {};
  let gagal = 0;
  const bentuk = (v: unknown): string => {
    if (Array.isArray(v)) return `array[${v.length}]` + (v.length ? " " + bentuk(v[0]) : "");
    if (v && typeof v === "object") return "{" + Object.keys(v as object).slice(0, 8).join(",") + (Object.keys(v as object).length > 8 ? ",…" : "") + "}";
    return typeof v;
  };
  const halaman = await fetch(`http://127.0.0.1:${port}/`, { headers: auth });
  const html = await halaman.text();
  console.log(`GET /  → ${halaman.status} ${html.length} byte${/id="hal-agen"/.test(html) ? " (tab agen ada)" : " (TAB AGEN HILANG)"}`);
  // Warisan yang harus hilang: tab banding v1 & gerbang dewanAi di peta nama gerbang (teks penjelas "config.dewanAi" boleh)
  if (halaman.status !== 200 || /Bayangan vs Lama|hal-banding|dewanAi: "Dewan AI"|muatBanding/.test(html)) { gagal++; console.log("  HALAMAN masih memuat warisan (banding/dewanAi)"); }
  for (const e of ENDPOINT) {
    const t0 = Date.now();
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/v2/${e}`, { headers: auth });
      const teks = await r.text();
      let j: unknown = teks;
      try { j = JSON.parse(teks); } catch { /* bukan JSON */ }
      const ok = r.status === 200;
      if (!ok) gagal++;
      console.log(`${ok ? "OK " : "GAGAL"} /api/v2/${e} → ${r.status} ${Date.now() - t0} ms ${bentuk(j)}${ok ? "" : " " + teks.slice(0, 200)}`);
      if (e === "config") {
        const c = j as Record<string, Record<string, unknown>>;
        const bocor = [["dewanAi", "nvidiaApiKey"], ["telegram", "botToken"], ["gmgnTrade", "apiKey"], ["sumberData", "gmgnApiKey"]]
          .filter(([b, k]) => c[b!] && c[b!]![k!] && c[b!]![k!] !== "(disembunyikan)");
        if (bocor.length) { gagal++; console.log("  RAHASIA BOCOR:", bocor.map((x) => x.join(".")).join(", ")); }
        else console.log("  rahasia disembunyikan; fomoWallet.rpc =", String(c.fomoWallet?.rpc));
      }
    } catch (err) {
      gagal++;
      console.log(`GAGAL /api/v2/${e} → ${String(err)}`);
    }
  }
  // Endpoint warisan harus sudah tidak ada
  const lama = await fetch(`http://127.0.0.1:${port}/api/v2/banding?jam=6`, { headers: auth });
  console.log(`${lama.status === 404 ? "OK " : "GAGAL"} /api/v2/banding (warisan v1) → ${lama.status} (harus 404)`);
  if (lama.status !== 404) gagal++;
  console.log(gagal ? `SELESAI: ${gagal} gagal` : "SELESAI: semua endpoint OK");
  process.exit(gagal ? 1 : 0);
})().catch((err) => { console.error("GAGAL start dashboard:", String(err)); process.exit(1); });
