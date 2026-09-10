// Uji murni aturan SCAM TRANSFER-IN (user 10 Sep 2026): npx tsx src2/alat/uji-scam-transfer-in.ts
import { alasanScamDariGmgnJsonStr, alasanScamTransferIn, ringkasDariGmgnJson, ringkasTransferIn, type TraderTxIn } from "../keputusan/scamTransferIn.js";

let lulus = 0, gagal = 0;
const cek = (nama: string, ok: boolean, info = "") => { if (ok) { lulus++; console.log("  ✓", nama); } else { gagal++; console.log("  ✗", nama, info); } };
const t = (i: number, didebu: boolean, tags: string[] = [], kol?: boolean, handle?: string): TraderTxIn => ({ address: `0x${String(i).padStart(40, "0")}`, didebu, buyTx: didebu ? 0 : 3, tags, kol, handle: handle ?? null });

// 1) skenario user: 8 dari 10 holder dikirimi, 2 KOL (tag GMGN + fomo) hanya dikirimi → scam
{
  const r = ringkasTransferIn([t(1, true, ["kol"]), t(2, true, [], true, "frankdegods"), ...Array.from({ length: 6 }, (_, i) => t(10 + i, true)), t(20, false), t(21, false)]);
  cek("(1) ringkas: 80% didebu, 2 KOL, 2 KOL didebu, 0 KOL beli", r.pctDidebu === 80 && r.nKol === 2 && r.nKolDidebu === 2 && r.nKolBeli === 0, JSON.stringify(r));
  const a = alasanScamTransferIn(r);
  cek("(1) → SCAM (alasan menyebut @frankdegods)", !!a && a.includes("@frankdegods"), String(a));
}
// 2) mayoritas didebu tapi satu KOL benar-benar membeli → bukan "pasti scam" (tetap penalti lama HOLDER_DIDEBU_BANYAK)
{
  const r = ringkasTransferIn([t(1, true, ["kol"]), t(2, false, ["smart_degen"]), ...Array.from({ length: 6 }, (_, i) => t(10 + i, true)), t(20, false), t(21, false)]);
  cek("(2) KOL beli 1 → tidak scam", alasanScamTransferIn(r) === null, JSON.stringify(r));
}
// 3) didebu 40% (< 50) dengan KOL didebu → tidak scam
{
  const r = ringkasTransferIn([t(1, true, ["kol"]), ...Array.from({ length: 3 }, (_, i) => t(10 + i, true)), ...Array.from({ length: 6 }, (_, i) => t(20 + i, false))]);
  cek("(3) didebu 40% → tidak scam", r.pctDidebu === 40 && alasanScamTransferIn(r) === null, JSON.stringify(r));
}
// 4) tanpa KOL sama sekali → tidak "pasti" (data kurang untuk syarat 2)
{
  const r = ringkasTransferIn(Array.from({ length: 8 }, (_, i) => t(i, true)));
  cek("(4) 100% didebu tanpa KOL → tidak scam (syarat 2 tak terpenuhi)", alasanScamTransferIn(r) === null);
}
// 5) < 5 trader → tidak cukup data
{
  const r = ringkasTransferIn([t(1, true, ["kol"]), t(2, true), t(3, true)]);
  cek("(5) 3 trader → null", alasanScamTransferIn(r) === null);
}
// 6) pembacaan dari gmgn_json (fakta.ts) & string
{
  const g = { traderTotal: 20, traderDidebuCount: 14, traderKolCount: 3, traderKolDidebuCount: 3, traderKolBeliCount: 0, traderKolDidebuWallets: ["@a", "0x1234"] };
  const r = ringkasDariGmgnJson(g);
  cek("(6) gmgn_json → ringkas 70%, scam", !!r && r.pctDidebu === 70 && !!alasanScamTransferIn(r), JSON.stringify(r));
  cek("(6) gmgn_json tanpa traderKolCount (data lama) → null", ringkasDariGmgnJson({ traderTotal: 20, traderDidebuCount: 14 }) === null);
  cek("(6) string gmgn_json → alasan", !!alasanScamDariGmgnJsonStr(JSON.stringify(g)) && alasanScamDariGmgnJsonStr("bukan json") === null && alasanScamDariGmgnJsonStr(null) === null);
  const g2 = { ...g, traderKolBeliCount: 1, traderKolDidebuCount: 2 };
  cek("(6) gmgn_json KOL beli 1 → tidak scam", alasanScamTransferIn(ringkasDariGmgnJson(g2)) === null);
}
console.log(`${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
