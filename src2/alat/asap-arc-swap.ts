// Uji asap kolektor arc-swap terhadap rantai NYATA: SATU tick, varian AS DIMATIKAN (tanpa kartu, tanpa posisi).
//   npx tsx src2/alat/asap-arc-swap.ts
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { arcSwapTick } from "../belajar/arcSwap.js";

async function main(): Promise<void> {
  const c = getConfig();
  // JANGAN membuka posisi paper atau mengirim kartu dari laptop. Dengan --as seluruh jalur kandidat AS tetap
  // dijalankan (faktaPool → pemicuAs → tulis arc_as_kandidat → pantauAs), tetapi ambang USDC dibuat mustahil
  // sehingga tidak ada satu pun posisi atau kartu yang lahir.
  // --as        : ambang USDC dibuat mustahil (jalur kandidat diuji, tidak ada pool yang lolos)
  // --asAmbang  : ambang SUNGGUHAN dipakai, tetapi daftar modal dikosongkan → tidak ada posisi & tidak ada kartu
  c.as.aktif = process.argv.includes("--as") || process.argv.includes("--asAmbang");
  if (process.argv.includes("--asAmbang")) c.as.modalUsd = [];
  else if (c.as.aktif) { c.as.usdcMinUsd = 1e12; c.as.usdcMaksUsd = 2e12; }
  c.arcSwap.aktif = true;
  const db = getDb();
  const t0 = Date.now();
  await arcSwapTick();
  const n = db.prepare("SELECT (SELECT COUNT(*) FROM arc_swap) s, (SELECT COUNT(*) FROM arc_pool_liq) l, (SELECT COUNT(*) FROM arc_pool WHERE sqrt0 IS NOT NULL) p").get();
  console.log("hasil:", JSON.stringify(n), `dalam ${((Date.now() - t0) / 1000).toFixed(1)} dtk`);
  console.log("beban:", db.prepare("SELECT value FROM kv WHERE key = 'arc_swap_beban'").get());
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
