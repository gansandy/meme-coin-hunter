// UJI KARTU ⛓ CHAIN LAIN (5 Okt 2026) — npx tsx src2/alat/uji-chain-lain.ts
// Kasus nyata $CLAUS (Ethereum): alert copyfomo frankdegods & rodotfun → chain null di bot. Dijaga: nama chain dari teks alert,
// syarat (≥ 2 KOL / trader inti), teks kartu (GMGN eth referral + DexScreener, peringatan tanpa saringan, bukan saran beli),
// kirim sekali lalu ulang hanya bila KOL bertambah, kartuLog jenis chain_lain.
import Database from "better-sqlite3";
import { loadConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSetJson } from "../db/database.js";
import { onNotifyPipa } from "../events.js";
import { chainDariTeksAlert, kartuChainLain, layakKartuChainLain, susunKartuChainLain } from "../belajar/chainLain.js";
import { parseAlertCopyfomo } from "../belajar/alertFomo.js";
import { jenisDari } from "../belajar/kartuLog.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci) : "")); } };
const CA = "0x1b54e762aa34cf6e28e9c082f2848e28e45da6b8";
const alert = (h: string, usd: string, mc: string) => `🟢 ${h} bought CLAUS\n💵  size  $${usd}\n🏷  price  $0.00128\n📊  mcap  $${mc}\n🐣  age  45m\n🔁  pair  CLAUS/ETH\n⛓  chain  ethereum\n\n${CA}`;

ok("teks alert: chain 'ethereum' terbaca; parser bot memberi chain null (belum didukung)", chainDariTeksAlert(alert("frankdegods", "5.0k", "1.28m")) === "ethereum" && parseAlertCopyfomo(alert("frankdegods", "5.0k", "1.28m"))?.chain === null);
ok("syarat: 1 KOL biasa tidak; 2 KOL atau 1 trader inti ya", !layakKartuChainLain([{ handle: "a", usd: 1, mc: 1, pertama: 1, inti: false }])
  && layakKartuChainLain([{ handle: "a", usd: 1, mc: 1, pertama: 1, inti: true }]) && layakKartuChainLain([{ handle: "a", usd: 1, mc: 1, pertama: 1, inti: false }, { handle: "b", usd: 1, mc: 1, pertama: 2, inti: false }]));
const kartu = susunKartuChainLain({ ca: CA, chain: "ethereum", symAlert: "CLAUS", now: Date.now(),
  pembeli: [{ handle: "frankdegods", usd: 5000, mc: 1_280_000, pertama: 1, inti: true }, { handle: "rodotfun", usd: 6400, mc: 1_750_000, pertama: 2, inti: false }],
  pasar: { sym: "CLAUS", mc: 2_470_000, likuiditas: 244_000, vol1j: 682_000, vol24: 1_975_000, lahir: Date.now() - 2.2 * 3_600_000 } });
ok("kartu: CHAIN LAIN · $CLAUS · ETHEREUM, 2 KOL dengan ★ & MC beli, MC kini, GMGN eth referral + DexScreener, peringatan, bukan saran beli",
  kartu.startsWith("⛓ <b>CHAIN LAIN · $CLAUS</b> · ETHEREUM") && kartu.includes("frankdegods ★ $5.0K @MC $1.28M") && kartu.includes("MC kini $2.47M") && kartu.includes(`gmgn.ai/eth/token/0xalpha_${CA}`)
  && kartu.includes(`dexscreener.com/ethereum/${CA}`) && kartu.includes("tanpa saringan") && kartu.includes("bukan saran beli"), kartu);
ok("kartuLog: judul ⛓ CHAIN LAIN · → jenis chain_lain", jenisDari("conviction", "⛓ CHAIN LAIN · $CLAUS · ETHEREUM — chain belum didukung penuh bot") === "chain_lain");

// alur DB: kirim saat KOL ke-2 masuk; tidak dobel; kirim ulang bila KOL ke-3
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d);
kvSetJson("trader_inti", []);
const terkirim: string[] = [];
onNotifyPipa((topik, teks) => { terkirim.push(topik + "|" + teks); });
const ins = d.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd, teks) VALUES (?, ?, 'beli', 'CLAUS', NULL, ?, ?, ?, '')");
const T = Date.now();
ins.run(T - 4 * 60_000, "frankdegods", CA, 5000, 1_280_000);
const k1 = await kartuChainLain({ ca: CA, symbol: "CLAUS", handle: "frankdegods" }, alert("frankdegods", "5.0k", "1.28m"), T);
ins.run(T, "rodotfun", CA, 6400, 1_750_000);
const k2 = await kartuChainLain({ ca: CA, symbol: "CLAUS", handle: "rodotfun" }, alert("rodotfun", "6.4k", "1.75m"), T);
const k3 = await kartuChainLain({ ca: CA, symbol: "CLAUS", handle: "rodotfun" }, alert("rodotfun", "6.4k", "1.75m"), T + 60_000);
ins.run(T + 120_000, "cryptojuggler3", CA, 5000, 2_000_000);
const k4 = await kartuChainLain({ ca: CA, symbol: "CLAUS", handle: "cryptojuggler3" }, alert("cryptojuggler3", "5.0k", "2.00m"), T + 120_000);
ok("alur: 1 KOL → tidak; KOL ke-2 → kartu (topik conviction); ulang → tidak; KOL ke-3 → kartu lagi", !k1 && k2 && !k3 && k4 && terkirim.length === 2 && terkirim.every((x) => x.startsWith("conviction|")), { k1, k2, k3, k4, n: terkirim.length });

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
