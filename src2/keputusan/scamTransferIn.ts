// SCAM TRANSFER-IN (aturan user 10 Sep 2026 malam): "jika sebagian besar holder adalah tx in dan para fomo KOL tidak
// beli hanya dikirim (transfer in) maka dipastikan itu token scam". Operator menyebar token ke wallet KOL/smart money
// supaya token tampak "dipegang orang besar" — padahal tidak ada yang membeli. Dua syarat harus terpenuhi bersamaan:
//   1. ≥ pctMin % top trader GMGN "didebu" (punya token, buy_tx_count = 0 → dikirimi, bukan beli), minimal minTotal trader;
//   2. ada ≥1 KOL/smart money di daftar dan SEMUANYA didebu (tidak satu pun yang membeli).
// Murni (tanpa DB) supaya bisa dipakai gerbang distribusi, hard filter runner, Cek CA, saringan F4, dan diuji.

export interface TraderTxIn {
  address: string;
  didebu: boolean;
  buyTx: number | null;
  tags: string[];
  /** true bila wallet ini KOL/fomo terverifikasi dari sumber lain (fomo_wallet, handle copyfomo) */
  kol?: boolean;
  handle?: string | null;
}

export interface RingkasTxIn {
  total: number;
  nDidebu: number;
  pctDidebu: number;
  nKol: number;
  nKolDidebu: number;
  nKolBeli: number;
  /** nama/alamat KOL yang hanya dikirimi (maks 5) */
  kolDidebu: string[];
}

export const TAG_KOL = /kol|renowned|smart_degen|smart_money|smartmoney|top_followed|influencer|bluechip_owner/i;
export const BATAS_SCAM_TX_IN = { minTotal: 5, pctMin: 50 };

export function ringkasTransferIn(traders: TraderTxIn[]): RingkasTxIn {
  const total = traders.length;
  let nDidebu = 0, nKol = 0, nKolDidebu = 0, nKolBeli = 0;
  const kolDidebu: string[] = [];
  for (const t of traders) {
    if (t.didebu) nDidebu++;
    const kol = t.kol === true || t.tags.some((x) => TAG_KOL.test(x));
    if (!kol) continue;
    nKol++;
    if (t.didebu || !((t.buyTx ?? 0) > 0)) { nKolDidebu++; if (kolDidebu.length < 5) kolDidebu.push(t.handle ? `@${t.handle}` : t.address.slice(0, 8)); }
    else nKolBeli++;
  }
  return { total, nDidebu, pctDidebu: total ? Math.round((100 * nDidebu) / total) : 0, nKol, nKolDidebu, nKolBeli, kolDidebu };
}

/** Alasan tolak bila terpenuhi, null bila tidak/tidak cukup data. */
export function alasanScamTransferIn(r: RingkasTxIn | null | undefined, batas = BATAS_SCAM_TX_IN): string | null {
  if (!r || r.total < batas.minTotal) return null;
  if (r.pctDidebu < batas.pctMin) return null;
  if (r.nKol < 1 || r.nKolBeli > 0) return null;
  return `SCAM transfer-in: ${r.pctDidebu}% top holder dapat token lewat kiriman (tidak membeli), ${r.nKolDidebu} KOL/smart money hanya dikirimi (${r.kolDidebu.join(", ") || "-"}), tidak ada KOL yang membeli`;
}

/** Baca ringkasan yang disimpan fakta.ts ke tokens.gmgn_json (traderTotal/traderDidebuCount/traderKol*). */
export function ringkasDariGmgnJson(g: Record<string, unknown> | null | undefined): RingkasTxIn | null {
  if (!g) return null;
  const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const total = n(g.traderTotal), nDidebu = n(g.traderDidebuCount), nKol = n(g.traderKolCount);
  if (total === null || nDidebu === null || nKol === null) return null;
  const nKolDidebu = n(g.traderKolDidebuCount) ?? 0, nKolBeli = n(g.traderKolBeliCount) ?? Math.max(0, nKol - nKolDidebu);
  const kolDidebu = Array.isArray(g.traderKolDidebuWallets) ? (g.traderKolDidebuWallets as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 5) : [];
  return { total, nDidebu, pctDidebu: total ? Math.round((100 * nDidebu) / total) : 0, nKol, nKolDidebu, nKolBeli, kolDidebu };
}

/** Alasan scam langsung dari string tokens.gmgn_json (dipakai saringan F4 di alertFomo tanpa fakta penuh). */
export function alasanScamDariGmgnJsonStr(s: string | null | undefined): string | null {
  if (!s) return null;
  try { return alasanScamTransferIn(ringkasDariGmgnJson(JSON.parse(s) as Record<string, unknown>)); } catch { return null; }
}
