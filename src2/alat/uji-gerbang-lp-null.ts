// UJI GERBANG KEAMANAN — status LP tidak terbaca (3 Okt 2026, temuan peninjau): sesudah gmgnOpen.petakanSecurity memetakan
// lock_percent & burn_ratio kosong menjadi lpLockedOrBurned = null ("tidak diketahui", bukan "0 % terkunci"), gerbang wajib-LP tidak
// boleh meloloskan token non-launchpad TANPA tanda. Fungsi murni, tanpa jaringan/DB.   npx tsx src2/alat/uji-gerbang-lp-null.ts
import { gerbangKeamanan } from "../keputusan/gerbang/keamanan.js";
import { petakanSecurity } from "../collectors/gmgnOpen.js";
import type { TokenFakta } from "../fakta/fakta.js";
import type { Konteks } from "../keputusan/konteks.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };

const CA = "0x1111111111111111111111111111111111111111";
const fakta = (sec: ReturnType<typeof petakanSecurity>, source = "dexscreener"): TokenFakta =>
  ({ keamanan: sec, gmgnJson: {}, gmgn: null, asalKeamanan: { sumber: "gmgn:openapi", pada: 0 }, token: { chain: "bsc", address: CA, source } }) as unknown as TokenFakta;
const k = { cfg: { risiko: { tolakHoneypot: true, maxPajakBeliJualPct: 10, tolakMintable: true, wajibLpTerkunciAtauBurn: true } }, sc: { wajibAuditLolos: false } } as unknown as Konteks;

const tanpaLp = petakanSecurity("bsc", CA, { is_honeypot: 0, buy_tax: 0, sell_tax: 0 });
uji("prasyarat: GMGN tanpa lock_percent & burn_ratio → lpLockedOrBurned null (bukan false)", tanpaLp.lpLockedOrBurned === null && tanpaLp.lpLockedPct === null, tanpaLp);
const h = gerbangKeamanan(fakta(tanpaLp), k);
uji("non-launchpad, LP tak terbaca, wajib LP → TIDAK ditolak, tetapi bendera DATA_KEAMANAN_TERBATAS + 'status LP (tidak terbaca)'",
  h.hasil !== "TOLAK" && h.bendera.includes("DATA_KEAMANAN_TERBATAS") && h.faktaHilang.some((x) => /status LP \(tidak terbaca\)/.test(x)), h);
const terbuka = gerbangKeamanan(fakta(petakanSecurity("bsc", CA, { is_honeypot: 0, buy_tax: 0, sell_tax: 0, lock_percent: 0, burn_ratio: 0 })), k);
uji("LP terbukti 0 % (data lengkap) non-launchpad → tetap DITOLAK LP_TIDAK_TERKUNCI", terbuka.hasil === "TOLAK" && terbuka.bendera.includes("LP_TIDAK_TERKUNCI"), terbuka);
const lp = gerbangKeamanan(fakta(tanpaLp, "gmgn:pons_v2"), k);
uji("token launchpad dengan LP tak terbaca → tanpa catatan 'status LP (tidak terbaca)' (LP dikelola protokol)", !lp.faktaHilang.some((x) => /status LP \(tidak terbaca\)/.test(x)), lp);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
