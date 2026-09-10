// Uji /stop_gmgn tanpa Telegram (10 Sep 2026): cetak daftar stop GMGN yang tercatat bot (kv live_sl_dasar*).
//   npx tsx src2/alat/uji-stop-gmgn-daftar.ts            → hanya kv (tanpa panggilan GMGN; aman di laptop)
//   npx tsx src2/alat/uji-stop-gmgn-daftar.ts --gmgn     → + GET strategy/orders?group_tag=LimitOrder per chain live (butuh kunci; di server)
// Tidak menulis apa pun ke DB. Membatalkan order tetap lewat Telegram: /stop_gmgn batal <order_id>.
import { loadConfig } from "../config.js";
import { daftarCatatanStop, teksDaftarStopGmgn } from "../dagang/stopGmgn.js";

loadConfig();
(async () => {
  const c = daftarCatatanStop();
  console.log(`kv live_sl_dasar*: ${c.length} (order aktif ${c.filter((x) => x.orderId).length}, posisi OPEN ${c.filter((x) => x.lp?.status === "OPEN").length})`);
  console.log(await teksDaftarStopGmgn(!process.argv.includes("--gmgn")));
  process.exit(0);
})();
