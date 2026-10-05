// UJI 🖼 LOGO TOKEN (5 Okt 2026) — npx tsx src2/alat/uji-logo-token.ts
// Dijaga: calon dari kartu/alert/thesis/performa (EVM huruf kecil), satu permintaan per ≤ 30 CA per chain, gambar dari pair MANA PUN, tanpa
// gambar = url NULL dan tidak dicari lagi sebelum 6 jam, DexScreener gagal ≠ tanpa gambar (tidak dicatat), pencariLogo & field logo di API.
import Database from "better-sqlite3";
import { getConfig, loadConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { catatKartu, _resetKartuLogUntukUji } from "../belajar/kartuLog.js";
import { calonLogo, logoTokenTick, pencariLogo, type AmbilDs } from "../belajar/logoToken.js";
import { buatKunciApi, _resetApiLuarUntukUji } from "../dashboard/apiLuar.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci).slice(0, 400) : "")); } };
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); _resetKartuLogUntukUji();
const T = Date.now(), JAM = 3_600_000;
const SOL = "So1aNaLogoA111111111111111111111111111pump", SOL2 = "So1aNaLogoB111111111111111111111111111pump", BSC = "0xAbCd000000000000000000000000000000001234";
catatKartu("early", `⚡ <b>EARLY · $LOGO</b> · SOLANA\n<code>${SOL}</code>`, {}, d, T - 60_000);
d.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd, teks) VALUES (?, 'orion', 'beli', 'TANPA', 'solana', ?, 500, 50000, '')").run(T - 30_000, SOL2);
d.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd, teks) VALUES (?, 'orion', 'beli', 'BB', 'bsc', ?, 500, 50000, '')").run(T - 20_000, BSC);
d.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd, teks) VALUES (?, 'x', 'beli', 'ETH', NULL, '0x1111111111111111111111111111111111111111', 500, 50000, '')").run(T - 10_000);
const c = calonLogo(d, T, 100);
ok("calon: 3 token (SOL, SOL2, BSC huruf kecil); chain null tidak ikut", c.length === 3 && c.some((x) => x.chain === "bsc" && x.ca === BSC.toLowerCase()) && !c.some((x) => !x.chain), c);
const diminta: string[] = [];
const ambil: AmbilDs = async (chain, cas) => {
  diminta.push(chain + ":" + cas.length);
  if (chain === "solana") return [{ baseToken: { address: SOL } }, { baseToken: { address: SOL }, info: { imageUrl: "https://cdn.dexscreener.com/cms/images/abc?width=800" } }, { baseToken: { address: SOL2 } }];
  return [{ baseToken: { address: BSC }, info: { imageUrl: "https://cdn.dexscreener.com/cms/images/bsc1" } }];
};
const n = await logoTokenTick(T, ambil, 3, d);
const baris = d.prepare("SELECT chain, ca, url FROM token_logo ORDER BY chain, ca").all() as Array<{ chain: string; ca: string; url: string | null }>;
ok("tick: 2 logo (SOL dari pair kedua, BSC dari alamat checksum); SOL2 tanpa gambar = NULL; satu permintaan per chain", !!(n === 2 && baris.length === 3
  && baris.find((b) => b.ca === SOL)?.url?.includes("/abc") && baris.find((b) => b.ca === SOL2)?.url === null && baris.find((b) => b.ca === BSC.toLowerCase())?.url?.endsWith("bsc1")
  && diminta.sort().join(",") === "bsc:1,solana:2"), { n, baris, diminta });
ok("tanpa gambar tidak dicari lagi sebelum 6 jam; sesudah 6 jam dicari ulang", calonLogo(d, T + JAM, 100).length === 0 && calonLogo(d, T + 7 * JAM, 100).some((x) => x.ca === SOL2));
const gagalAmbil: AmbilDs = async () => { throw new Error("429"); };
catatKartu("early", `⚡ <b>EARLY · $BARU</b> · SOLANA\n<code>So1aNaLogoC111111111111111111111111111pump</code>`, {}, d, T + 60_000);
await logoTokenTick(T + 2 * 60_000, gagalAmbil, 3, d);
ok("DexScreener gagal → tidak dicatat (dicoba lagi tick berikut)", calonLogo(d, T + 3 * 60_000, 100).some((x) => x.ca.startsWith("So1aNaLogoC")));
const cari = pencariLogo(d);
ok("pencariLogo: EVM tanpa beda huruf, kosong = null", cari("bsc", BSC)?.endsWith("bsc1") === true && cari("solana", SOL2) === null && cari(null, SOL) === null);

// API luar: field logo
const cfg = getConfig();
(cfg.dashboard as { kataSandi?: string | null }).kataSandi = null;
const { kunci, baris: bk } = buatKunciApi("ujiLogo"); cfg.apiLuar.kunci = [bk]; _resetApiLuarUntukUji();
const { buatApp } = await import("../dashboard/server.js");
const app = await buatApp();
const sin = JSON.parse((await app.inject({ method: "GET", url: "/api/luar/v1/sinyal", headers: { "x-api-key": kunci } })).body);
const al = JSON.parse((await app.inject({ method: "GET", url: "/api/luar/v1/alert-kol", headers: { "x-api-key": kunci } })).body);
ok("/sinyal: item $LOGO membawa logo, item tanpa logo = null", !!sin.data.find((x: { ca: string }) => x.ca === SOL)?.logo?.includes("/abc") && sin.data.every((x: { logo: unknown }) => "logo" in x), sin.data.map((x: { ca: string; logo: unknown }) => [x.ca, x.logo]));
ok("/alert-kol: BSC (checksum) membawa logo, SOL2 null", !!al.data.find((x: { chain: string }) => x.chain === "bsc")?.logo?.endsWith("bsc1") && al.data.find((x: { ca: string }) => x.ca === SOL2)?.logo === null, al.data.map((x: { ca: string; logo: unknown }) => [x.ca, x.logo]));
await app.close();
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
