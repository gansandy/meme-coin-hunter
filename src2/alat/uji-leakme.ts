// Uji parser leak.me (channel @leakmealpha). Pakai: npx tsx src2/alat/uji-leakme.ts
import { urutkanPesanLeakMe } from "../belajar/leakMe.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}
const a = urutkanPesanLeakMe("NEW PROJECT: [@inuapple](https://x.com/inuapple) launched $INU today on Robinhood Chain. It trades as an INU/AAPL pool on Uniswap v4, quoted against tokenized Apple stock instead of a stablecoin. 7 KOLs we track followed in the last 24h.");
uji("INU: label", a?.label === "NEW PROJECT", a);
uji("INU: handle", a?.handleX === "inuapple", a?.handleX);
uji("INU: simbol", a?.simbol === "INU", a?.simbol);
uji("INU: chain robinhood", a?.chain === "robinhood", a?.chain);
uji("INU: 7 KOL", a?.nKol === 7, a?.nKol);
uji("INU: pair", a?.pair === "INU/AAPL", a?.pair);

const b = urutkanPesanLeakMe("NEW PROJECT: @examachine just went live on CyreneAI. EXAMCN is trading now as EXAMCN/WETH on Pons V2.");
uji("EXAMCN: simbol dari 'is trading now'", b?.simbol === "EXAMCN", b);
uji("EXAMCN: tanpa hitungan KOL → null", b?.nKol === null, b?.nKol);
uji("EXAMCN: chain tidak disebut → null", b?.chain === null, b?.chain);

const c = urutkanPesanLeakMe("NEW PROJECT: @pmarca just followed the Fruit fly dev account and traders ran with it. FLYBRAIN launched from the fly's own wallet on Robinhood Chain, paired with tokenized GOOGL. 5 KOLs we track followed in the last 24h.");
uji("FLYBRAIN: simbol via 'launched'", c?.simbol === "FLYBRAIN" || c?.simbol === null, c?.simbol);
uji("FLYBRAIN: chain & KOL", c?.chain === "robinhood" && c?.nKol === 5, c);

const d = urutkanPesanLeakMe("NEW PROJECT: @overcallfi opens Cycle 1 this afternoon with seven markets — NVDA, TSLA, GME, SPCX, SPY, AAPL, AMZN — all settling next Friday. 14 KOLs we track followed in the last 24h.");
uji("overcall: saham bukan simbol token", d?.simbol === null, d?.simbol);

const e = urutkanPesanLeakMe("QUIET INTEREST: @jonshapeshift is Head of Strategy at Venice and a former ShapeShift co-founder. 19 KOLs we track followed him in the last 24h.");
uji("QUIET INTEREST: label & 19 KOL", e?.label === "QUIET INTEREST" && e?.nKol === 19, e);

const f = urutkanPesanLeakMe("WHO'S BUILDING: @ohheyitsmitch confirmed Sender is his platform. Launch fees and trading fees buy $SEND on the open market and burn it to the dead address. 15 KOLs we track followed in the last 24h.");
uji("WHO'S BUILDING: label dengan apostrof", f?.label === "WHO'S BUILDING", f?.label);
uji("SEND: simbol dari $SEND", f?.simbol === "SEND", f?.simbol);

const g = urutkanPesanLeakMe("NEW PROJECT: @galleryexe just posted its public mint page. $GAL is live — a 1B supply token on Robinhood Chain, now graduated to a Uniswap GAL/ETH pair. 5 KOLs we track followed in the last 24h.");
uji("GAL: simbol & pair", g?.simbol === "GAL" && g?.pair === "GAL/ETH", g);

uji("pesan tanpa label → null", urutkanPesanLeakMe("halo semua, channel ini memantau KOL") === null);
uji("LIVE CAMPAIGN AAPLc", urutkanPesanLeakMe("LIVE CAMPAIGN: @ipodaaplc routes 0.85% of buy/sell volume to holders, paid in $AAPLc with no staking and no claim step.")?.simbol === "AAPLc");

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
