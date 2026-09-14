// Uji MURNI skor rug (Profit v1 A4). npx tsx src2/alat/uji-skor-rug.ts
import { hitungSkorRug, type MasukanSkorRug } from "../keputusan/skorRug.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }
const dasar = (ubah: Partial<MasukanSkorRug> = {}): MasukanSkorRug => ({
  chain: "solana",
  security: { isHoneypot: false, buyTaxPct: 0, sellTaxPct: 0, mintAuthority: false, freezeAuthority: false, top10HolderPct: 17 },
  gmgn: { top10HolderRate: 0.17, bundlerRate: 0.05, sniperCount: 5, devTeamHoldRate: 0.01, devTokenCreatedCount: 1, rugRatio: 0.02, renouncedMint: 1, renouncedFreeze: 1 },
  liquidityUsd: 30_000, mcapUsd: 200_000, vol24hUsd: 100_000, scam: null, ...ubah,
});

let h = hitungSkorRug(dasar());
harap(h.skor <= 25 && !h.keras, `token sehat ≤ 25 (skor ${h.skor}: ${h.ringkas})`);
h = hitungSkorRug(dasar({ security: { mintAuthority: true, freezeAuthority: false } }));
harap(h.skor >= 70 && h.keras, `mint authority Solana aktif ≥ 70 & keras (skor ${h.skor})`);
h = hitungSkorRug(dasar({ security: { isHoneypot: true } }));
harap(h.skor === 100 && h.keras, `honeypot = 100 (skor ${h.skor})`);
h = hitungSkorRug(dasar({ gmgn: { top10HolderRate: 0.55, bundlerRate: 0.65, renouncedMint: 1, renouncedFreeze: 1 }, security: { top10HolderPct: 55 } }));
harap(h.skor >= 60 && h.skor > 55, `top-10 55 % + bundler 65 % ≥ 60 → ditolak gerbang 55 (skor ${h.skor})`);
h = hitungSkorRug(dasar({ chain: "robinhood", security: { isMintable: true }, gmgn: {} }));
harap(h.skor === 15, `EVM bisa mint saja = 15 (skor ${h.skor})`);
h = hitungSkorRug(dasar({ liquidityUsd: 4_000, mcapUsd: 200_000 }));
harap(h.skor >= 35 && h.skor <= 45, `likuiditas $4k & 2 % mcap = 35 (skor ${h.skor})`);
h = hitungSkorRug(dasar({ gmgn: { top10HolderRate: 0.6, renouncedMint: 1, renouncedFreeze: 1 }, security: {}, segar: { top10Pct: 0.2 } }));
harap(!h.komponen.some((k) => k.ciri.startsWith("top-10")), `data segar top-10 20 % mengalahkan gmgn_json basi 60 % (${h.ringkas})`);
h = hitungSkorRug(dasar({ gmgn: { renouncedMint: 0, renouncedFreeze: 1 }, security: {} }));
harap(h.keras && h.skor >= 70, `GMGN renouncedMint 0 tanpa data security → mint aktif (skor ${h.skor})`);
h = hitungSkorRug(dasar({ gmgn: { renouncedMint: 0 }, security: { mintAuthority: false, freezeAuthority: false } }));
harap(!h.keras, "security mintAuthority false mengalahkan renouncedMint 0");
h = hitungSkorRug(dasar({ scam: "SCAM transfer-in: …" }));
harap(h.keras && h.skor >= 50, `scam transfer-in ≥ 50 & keras (skor ${h.skor})`);
h = hitungSkorRug(dasar({ security: { sellTaxPct: 12 } }));
harap(h.keras && h.skor >= 45, `pajak jual 12 % ≥ 45 & keras (skor ${h.skor})`);

console.log(gagal === 0 ? "\nSEMUA UJI LOLOS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
