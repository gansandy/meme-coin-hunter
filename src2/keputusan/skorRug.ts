// SKOR RISIKO RUG 0–100 (Profit v1 A4, PM 15 Sep 2026). MURNI — tanpa DB/jaringan, dipakai gerbang live v2, job skor-rug, /rug, uji.
// Bobot dari kalibrasi 9.856 token (tokens.security_json + gmgn_json, 15 Sep 2026; "rug 24 jam" = status RUGGED, likuiditas < 20 %
// puncak, atau harga < 15 % puncak dalam 24 jam; dasar 36 %, Solana 22 %, Robinhood 50 %). Rug tertinggi per ciri: top-10 ≥ 50 % → 83 %,
// bundler ≥ 60 % → 78 % (40–60 → 54 %), likuiditas < 5 % mcap → 64 %, sniper 30–60 → 62 % (10–30 → 51 %), dev pembuat ≥ 20 token → 53 %,
// likuiditas < $5k → 51 %, rugRatio GMGN ≥ 0,5 → 47 %. Vektor rug keras (honeypot, pajak besar, mint/freeze authority Solana aktif,
// scam transfer-in) jarang di data tapi dijaga penuh. Label mencampur rug dan pump-dump → dikalibrasi ulang dari tabel skor_rug.
import type { SecurityReport } from "../collectors/types.js";

export interface MasukanSkorRug {
  chain: string;
  security: Partial<SecurityReport> | null;
  gmgn: Record<string, unknown> | null;
  liquidityUsd: number | null;
  mcapUsd: number | null;
  vol24hUsd: number | null;
  /** alasan scam transfer-in (alasanScamDariGmgnJsonStr) atau null */
  scam: string | null;
  /** data segar GMGN /v1/token/info saat beli live (rasio 0–1), mengalahkan gmgn_json yang bisa basi */
  segar?: { top10Pct?: number | null; bundleRatio?: number | null; devHoldRatio?: number | null; liquidity?: number | null; mcap?: number | null } | null;
}

export interface HasilSkorRug {
  skor: number;
  komponen: Array<{ ciri: string; poin: number }>;
  /** true bila ada vektor rug keras (honeypot / mint atau freeze aktif / pajak ≥ 10 % / scam transfer-in) */
  keras: boolean;
  ringkas: string;
}

const angka = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
/** rasio 0–1 atau persen 0–100 → persen */
const persen = (v: number | null): number | null => (v === null ? null : v <= 1 ? v * 100 : v);

export function hitungSkorRug(x: MasukanSkorRug): HasilSkorRug {
  const komponen: Array<{ ciri: string; poin: number }> = [];
  let keras = false;
  const tambah = (ciri: string, poin: number, kerasKah = false) => { komponen.push({ ciri, poin }); if (kerasKah) keras = true; };
  const s = x.security ?? {};
  const g = x.gmgn ?? {};

  // --- vektor keras
  if (s.isHoneypot === true) tambah("honeypot", 100, true);
  const pajak = Math.max(s.buyTaxPct ?? 0, s.sellTaxPct ?? 0);
  if (pajak >= 10) tambah(`pajak ${pajak}%`, 45, true);
  else if (pajak > 2) tambah(`pajak ${pajak}%`, 10);
  if (x.chain === "solana") {
    if (s.mintAuthority === true || angka(g.renouncedMint) === 0 && s.mintAuthority !== false) tambah("mint authority Solana aktif", 70, true);
    if (s.freezeAuthority === true || angka(g.renouncedFreeze) === 0 && s.freezeAuthority !== false) tambah("freeze authority Solana aktif", 50, true);
  } else if (s.isMintable === true) {
    tambah("kontrak bisa mint", 15);
  }
  if (x.scam) tambah("scam transfer-in", 50, true);

  // --- distribusi pemegang
  const top10 = persen(angka(x.segar?.top10Pct)) ?? angka(s.top10HolderPct) ?? persen(angka(g.top10HolderRate));
  if (top10 !== null) { if (top10 >= 50) tambah(`top-10 ${top10.toFixed(0)}%`, 35); else if (top10 >= 35) tambah(`top-10 ${top10.toFixed(0)}%`, 8); }
  const bundler = persen(angka(x.segar?.bundleRatio)) ?? persen(angka(g.bundlerRate));
  if (bundler !== null) { if (bundler >= 60) tambah(`bundler ${bundler.toFixed(0)}%`, 30); else if (bundler >= 40) tambah(`bundler ${bundler.toFixed(0)}%`, 15); }
  const sniper = angka(g.sniperCount);
  if (sniper !== null) { if (sniper >= 30) tambah(`sniper ${sniper}`, 12); else if (sniper >= 10) tambah(`sniper ${sniper}`, 6); }
  const dev = persen(angka(x.segar?.devHoldRatio)) ?? persen(angka(g.devTeamHoldRate)) ?? angka(s.creatorPct);
  if (dev !== null && dev >= 20) tambah(`dev pegang ${dev.toFixed(0)}%`, 8);
  const devBuat = angka(g.devTokenCreatedCount);
  if (devBuat !== null) { if (devBuat >= 20) tambah(`dev sudah membuat ${devBuat} token`, 12); else if (devBuat >= 5) tambah(`dev sudah membuat ${devBuat} token`, 5); }
  const rugRatio = angka(g.rugRatio);
  if (rugRatio !== null && rugRatio >= 0.5) tambah(`rugRatio GMGN ${rugRatio.toFixed(2)}`, 10);

  // --- kolam likuiditas
  const liqMentah = angka(x.segar?.liquidity) ?? x.liquidityUsd;
  // Arc: pool bonding curve launchpad dilaporkan likuiditas 0/kosong → tidak diketahui, bukan tanda rug (tanpa penalti likuiditas)
  const liq = x.chain === "arc" && !((liqMentah ?? 0) > 0) ? null : liqMentah;
  const mcap = angka(x.segar?.mcap) ?? x.mcapUsd;
  if (liq !== null) { if (liq < 5_000) tambah(`likuiditas $${Math.round(liq)}`, 15); }
  if (liq !== null && mcap !== null && mcap > 0) { const r = (liq / mcap) * 100; if (r < 5) tambah(`likuiditas ${r.toFixed(1)}% mcap`, 20); }
  if (liq !== null && liq > 0 && x.vol24hUsd !== null && x.vol24hUsd / liq >= 40) tambah(`turnover ${(x.vol24hUsd / liq).toFixed(0)}× likuiditas`, 15);

  const skor = Math.min(100, Math.round(komponen.reduce((a, k) => a + k.poin, 0)));
  const ringkas = komponen.length ? komponen.sort((a, b) => b.poin - a.poin).map((k) => `${k.ciri} +${k.poin}`).join(", ") : "tidak ada tanda bahaya";
  return { skor, komponen, keras, ringkas };
}
