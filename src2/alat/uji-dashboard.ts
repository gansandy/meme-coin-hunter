// Uji server dashboard v2 TANPA menjalankan bot: bangun aplikasi Fastify (buatApp, tanpa listen), panggil semua
// endpoint lewat app.inject(), cetak status & bentuk jawabannya, lalu keluar.
// Aman dijalankan di laptop terhadap DB kosong/baru (data/hunter.db dibuat & dimigrasi bila belum ada)
// maupun di server terhadap DB produksi (hanya membaca; tidak ada job yang dinyalakan — kecuali baris uji
// yang dibuat & dihapus sendiri: token 0xcek…, kol_alert, mikro_watch, kv cek_/runner_).
//   npx tsx src2/alat/uji-dashboard.ts                 → uji semua endpoint + kesetaraan teks /cek lalu keluar
//   npx tsx src2/alat/uji-dashboard.ts --tanpa-jaringan → lewati endpoint yang memanggil DexScreener (/cek CA fiktif)
//   npx tsx src2/alat/uji-dashboard.ts --tahan [--port 8790] → server hidup untuk dilihat di browser (Ctrl+C untuk berhenti)
// Dibuat 10 Sep 2026 saat membersihkan dashboard dari warisan v1 & Dewan AI; diperluas 10 Sep 2026 untuk
// rute Cek CA / Watchlist Runner / Wallet Memory (rencana cari-runner §8) — memakai fastify.inject, bukan port.
import { getConfig, loadConfig } from "../config.js";
import { getDb, kvDel, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { walletFomoTerpercaya } from "../db/fomoWallet.js";
import { upsertToken } from "../db/repos.js";
import { ringkasWallet, simpanKontrak, type TokenHoldings } from "../belajar/nilaiDompetChain.js";
import { initPortfolio } from "../dagang/portofolio.js";
import { buatApp, startDashboard } from "../dashboard/server.js";
import { formatTeksCek, formatTeksCekLama, formatTeksCekV2, sumberDbCek, susunObjekCek, _pasangPengambilCekUntukUji, _resetCacheCekUntukUji, type DsPair, type SumberCek } from "../belajar/cekToken.js";
import type { GmgnTokenInfo } from "../collectors/gmgnOpen.js";
import type { SecurityReport } from "../collectors/types.js";

const cfg = loadConfig();
if (cfg.dashboard.kataSandi) console.log("dashboard.kataSandi terpasang — memakai login dari config");
getDb();
initPortfolio();

const ENDPOINT = [
  "ringkasan", "kesehatan", "keputusan?limit=5", "keputusan?limit=5&lajur=EARLY", "keputusan/token/1",
  "proposals", "posisi", "varian", "live", "wallet", "mikro?jam=6", "mikro/1", "sinyal/papan?hari=1", "sinyal/terbaru",
  "kol?limit=5", "kol/beli?limit=5", "agen", "config",
  // rencana §8 (10 Sep 2026)
  "runner/kandidat", "wallet/profil?limit=5", "wallet/profil?chain=bsc&tier=A", "wallet/profil/bsc/0x0000000000000000000000000000000000000001",
  "thesis/0x0000000000000000000000000000000000000001", "trader/validasi",
  "utama", // halaman utama (10 Sep 2026 malam)
  "alpha?jam=24", // tab Alpha (10 Sep 2026 malam)
  "saran",
  // wallet gabungan (3 Okt 2026)
  "wallet/gabung", "wallet/gabung?filter=kol&chain=solana",
  // log kartu Telegram (3 Okt 2026, migrasi 167)
  "kartu", "kartu?jenis=conviction&jam=6&limit=5",
  // grafik & pantauan (4 Okt 2026; token tak ada di DB → tanpa permintaan Gecko)
  "grafik?chain=bsc&ca=0x0000000000000000000000000000000000000001&rentang=6h", "pantauan",
];
// Kunci wajib di objek pembungkus tiap rute baru (bentuk untuk index.html)
const BENTUK_WAJIB: Record<string, string[]> = {
  "runner/kandidat": ["pada", "ringkas", "token", "kandidatTerbaru"],
  "wallet/profil?limit=5": ["pada", "ringkas", "wallet"],
  "wallet/profil/bsc/0x0000000000000000000000000000000000000001": ["pada", "profil", "token"],
  "thesis/0x0000000000000000000000000000000000000001": ["pada", "thesis"],
  "trader/validasi": ["pada", "traderInti", "ringkas", "validasi"],
  "wallet/gabung": ["pada", "ringkas", "wallet", "beli24j"],
  "wallet/gabung?filter=kol&chain=solana": ["pada", "ringkas", "wallet", "beli24j"],
  ringkasan: ["detak", "hanyaData", "jobTerdaftar"], // 3 Okt 2026: lampu header membaca detak job; lencana "Hanya data"; job terdaftar untuk teks kosong
  config: ["hanyaData", "chainAktif", "gmgnTrade", "laporan"],
  kartu: ["pada", "kartu", "perJenis", "perAksi"],
  "kartu?jenis=conviction&jam=6&limit=5": ["pada", "kartu", "perJenis"],
  "grafik?chain=bsc&ca=0x0000000000000000000000000000000000000001&rentang=6h": ["pada", "chain", "ca", "rentang", "titik", "aksi", "cakupan"],
  pantauan: ["pada", "ok", "batas", "n", "item", "kartuTerekamSejak"],
};

// ---------------------------------------------------------------------------------------------
// REFERENSI TEKS LAMA /cek — salinan VERBATIM badan laporanCekToken sebelum refactor 10 Sep 2026 (7–8 Sep 2026),
// hanya pengambilan data luar diganti dengan isi SumberCek. Dipakai untuk membuktikan formatTeksCekLama(susunObjekCek(s))
// menghasilkan teks yang sama persis.
// ---------------------------------------------------------------------------------------------
function laporanLamaReferensi(s: SumberCek): string {
  const usd = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "?" : n >= 1000 ? `$${Math.round(n).toLocaleString("en")}` : `$${n.toFixed(2)}`);
  const pct = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? "?" : `${(x * 100).toFixed(0)}%`);
  const num = (v: unknown): number | null => { const n = Number(v); return Number.isFinite(n) ? n : null; };
  const ca = s.ca;
  const { chain, pair } = s;
  const db = getDb();
  const t = getConfig().gmgnTrade;
  const u = getConfig().uji;
  const [info, sec, top] = [s.info, s.sec, s.top];
  const simbol = pair?.baseToken?.symbol ?? "?";
  const harga = num(pair?.priceUsd) ?? (info?.price ?? null);
  const liq = pair?.liquidity?.usd ?? info?.liquidity ?? null;
  const mc = pair?.marketCap ?? pair?.fdv ?? info?.mcap ?? null;
  const umurMenit = pair?.pairCreatedAt ? Math.round((Date.now() - pair.pairCreatedAt) / 60000) : null;
  const vol24 = pair?.volume?.h24 ?? null, vol1 = pair?.volume?.h1 ?? null;
  const turnover = liq && vol24 ? vol24 / liq : null;
  const beli1 = pair?.txns?.h1?.buys ?? null, jual1 = pair?.txns?.h1?.sells ?? null;

  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
  const handleFomo = new Set((db.prepare("SELECT DISTINCT lower(handle) AS h FROM kol_alert").all() as Array<{ h: string }>).map((x) => x.h));
  const walletKe = new Map<string, string>();
  for (const w of walletFomoTerpercaya(chain, getConfig().fomoWallet.minHits)) walletKe.set(w.wallet.toLowerCase(), w.handle);
  const walletKandidat = new Map<string, string>();
  for (const w of db.prepare("SELECT lower(wallet) AS w, handle FROM fomo_wallet WHERE chain = ?").all(chain) as Array<{ w: string; handle: string }>) if (!walletKe.has(w.w)) walletKandidat.set(w.w, w.handle);
  const orang = top.filter((tr) => Number(tr.addr_type ?? 0) !== 2 && !String(tr.exchange ?? "").trim());
  const pegang = orang.filter((tr) => (num(tr.amount_cur) ?? 0) > 0 && (num(tr.usd_value) ?? 0) > 1);
  const unrealPct = pegang.map((tr) => (num(tr.unrealized_pnl) ?? 0) * 100).sort((x, y) => x - y);
  const medianUnreal = unrealPct.length ? unrealPct[Math.floor(unrealPct.length / 2)]! : null;
  const nUntungFloating = pegang.filter((tr) => (num(tr.unrealized_profit) ?? 0) > 0).length;
  const nSiapKabur = pegang.filter((tr) => (num(tr.unrealized_pnl) ?? 0) >= 1).length;
  const nSudahJual = orang.filter((tr) => (num(tr.sell_volume_cur) ?? 0) > 0).length;
  const realisasi = orang.reduce((sum, tr) => sum + (num(tr.realized_profit) ?? 0), 0);
  const baris: string[] = [];
  let nFomo = 0, nInti = 0, nSmart = 0;
  for (const tr of orang) {
    const addr = String(tr.address ?? "").toLowerCase();
    const tw = String(tr.twitter_username ?? "").replace(/^@/, "").toLowerCase();
    const nama = String(tr.name ?? "");
    const handle = walletKe.get(addr) ?? (tw && (handleFomo.has(tw) || inti.has(tw)) ? tw : nama && (handleFomo.has(nama.toLowerCase()) || inti.has(nama.toLowerCase())) ? nama : null);
    const kandidat = handle ? null : walletKandidat.get(addr) ?? null;
    const tags = ([] as unknown[]).concat((tr.tags as unknown[]) ?? [], (tr.maker_token_tags as unknown[]) ?? [], (tr.wallet_tag_v2 as unknown[]) ?? []).map(String);
    const smart = tags.some((x) => /smart|kol|renowned|top_followed/i.test(x));
    if (handle) { nFomo++; if (inti.has(handle.toLowerCase())) nInti++; }
    if (smart) nSmart++;
    if ((handle || smart || kandidat) && baris.length < 10) {
      const avg = num(tr.avg_cost), unreal = (num(tr.unrealized_pnl) ?? 0) * 100, real = num(tr.realized_profit) ?? 0, beliUsd = num(tr.buy_volume_cur) ?? 0;
      const sisa = (num(tr.amount_cur) ?? 0) > 0 ? `pegang ${usd(num(tr.usd_value))}` : "sudah keluar";
      const label = handle ? (inti.has(handle.toLowerCase()) ? "INTI " : "fomo ") + handle : kandidat ? `kandidat ${kandidat}? (belum pasti)` : (tw ? "@" + tw : nama || "smart") + " [" + tags.filter((x) => /smart|kol|renowned/i.test(x)).slice(0, 2).join("/") + "]";
      baris.push(`• ${label}: beli ${usd(beliUsd)} avg ${avg ? avg.toPrecision(3) : "?"}${avg && harga ? ` (kini ${((harga / avg - 1) * 100).toFixed(0)}%)` : ""} | ${sisa}, floating ${unreal.toFixed(0)}% | realisasi ${usd(real)}`);
    }
  }
  const ringkasHolder = [
    `👥 Top ${orang.length} trader GMGN: ${pegang.length} masih pegang, ${nSudahJual} sudah jual (total realisasi ${usd(realisasi)})`,
    `   Yang masih pegang: ${pegang.length ? Math.round((100 * nUntungFloating) / pegang.length) : 0}% sedang untung, floating median ${medianUnreal === null ? "?" : medianUnreal.toFixed(0) + "%"}, ${nSiapKabur} wallet floating ≥ +100% (rawan ambil untung)`,
    `   Trader copyfomo di dalamnya: ${nFomo} (${nInti} trader inti F4) | bertag smart/KOL: ${nSmart}`,
  ];
  const alerts = db.prepare("SELECT pada, handle, arah, size_usd, harga FROM kol_alert WHERE lower(ca) = lower(?) ORDER BY pada DESC LIMIT 12").all(ca) as Array<{ pada: number; handle: string; arah: string; size_usd: number; harga: number | null }>;
  const beliInti = alerts.filter((a) => a.arah === "beli" && inti.has(a.handle.toLowerCase()));
  const hargaTraderPertama = [...alerts].reverse().find((a) => a.arah === "beli" && a.harga)?.harga ?? null;
  const teksAlert = alerts.length === 0 ? "tidak ada alert copyfomo" : alerts.slice(0, 6).map((a) => `${new Date(a.pada + 7 * 3600e3).toISOString().slice(5, 16)} ${a.handle}${inti.has(a.handle.toLowerCase()) ? "*" : ""} ${a.arah} ${usd(a.size_usd)}${a.harga ? ` @${a.harga}` : ""}${a.arah === "beli" && a.harga && harga ? ` → kini ${((harga / a.harga - 1) * 100).toFixed(0)}%` : ""}`).join("\n");
  const tok = db.prepare("SELECT narrative_tags, last_score, symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?)").get(chain, ca) as { narrative_tags: string | null; last_score: number | null; symbol: string | null } | undefined;
  const cek: string[] = [];
  const ok = (b: boolean | null, nama: string, nilai: string) => cek.push(`${b === null ? "▫️" : b ? "✅" : "❌"} ${nama}: ${nilai}`);
  ok(mc !== null ? mc <= u.alertFomoMcapMaksUsd : null, "MCAP ≤ $3 jt", usd(mc));
  ok(umurMenit !== null ? umurMenit <= u.alertFomoUmurMaksJam * 60 : null, "umur ≤ 48 jam", umurMenit !== null ? `${(umurMenit / 60).toFixed(1)} jam` : "?");
  ok(liq !== null ? liq >= 10_000 : null, "likuiditas ≥ $10k", usd(liq));
  ok(turnover !== null ? turnover < 40 : null, "perputaran < 40×", turnover !== null ? `${turnover.toFixed(0)}×` : "?");
  ok(sec ? !sec.isHoneypot && (sec.sellTaxPct ?? 0) <= 10 && !sec.isMintable : null, "keamanan", sec ? `honeypot(GMGN) ${sec.isHoneypot === null ? "?" : sec.isHoneypot}, pajak jual ${sec.sellTaxPct ?? "?"}%, mintable ${sec.isMintable ?? "?"}` : "tidak ada data");
  const top10: number | null = info?.top10Pct ?? (sec?.top10HolderPct !== undefined && sec?.top10HolderPct !== null ? sec.top10HolderPct / 100 : null);
  ok(top10 !== null ? top10 * 100 <= t.top10MaksPct : null, `top-10 ≤ ${t.top10MaksPct}%`, pct(top10));
  if (chain === "bsc") ok(info ? !!info.launchpad : null, "lahir dari launchpad", info?.launchpad || "bukan");
  ok(hargaTraderPertama && harga ? harga < hargaTraderPertama * t.maksKelipatanDariTrader : null, `harga < ${t.maksKelipatanDariTrader}× harga beli trader`, hargaTraderPertama && harga ? `${(harga / hargaTraderPertama).toFixed(2)}×` : "tidak ada alert");
  const gagal = cek.filter((c) => c.startsWith("❌")).length;
  return [
    `🔎 ${simbol} (${chain}) ${ca.slice(0, 8)}…`,
    `Harga ${harga ? harga.toPrecision(4) : "?"} | MC ${usd(mc)} | liq ${usd(liq)} | umur ${umurMenit !== null ? (umurMenit / 60).toFixed(1) + " jam" : "?"}`,
    `Volume 24j ${usd(vol24)} (perputaran ${turnover !== null ? turnover.toFixed(0) + "×" : "?"}, per holder ${info?.holderCount && vol24 ? usd(vol24 / info.holderCount) : "?"}) | 1 jam ${usd(vol1)} | tx 1 jam beli ${beli1 ?? "?"} / jual ${jual1 ?? "?"} | harga 1j ${pair?.priceChange?.h1 ?? "?"}% 24j ${pair?.priceChange?.h24 ?? "?"}%`,
    `Holder ${info?.holderCount ?? "?"} | top-10 ${pct(top10)} | bundle ${pct(info?.bundleRatio)} | sniper ${pct(info?.sniperRatio)} | dev ${pct(info?.devHoldRatio)} | smart money ${info?.smartMoneyCount ?? "?"} | KOL ${info?.kolCount ?? "?"}${info?.launchpad ? ` | launchpad ${info.launchpad} ${info.launchpadProgress !== null && info.launchpadProgress !== undefined ? Math.round(info.launchpadProgress * 100) + "%" : ""}` : ""}`,
    `Narasi: ${tok?.narrative_tags || "-"} | skor bot ${tok?.last_score ?? "-"}`,
    ``,
    ...ringkasHolder,
    ...(baris.length ? baris : ["• tidak ada trader copyfomo/smart di top trader"]),
    ``,
    `📨 Alert copyfomo (${beliInti.length} beli trader inti*):`,
    teksAlert,
    ``,
    `🧪 Saringan F4: ${gagal === 0 ? "LOLOS semua" : `${gagal} gagal`}`,
    ...cek,
    ``,
    `Catatan: PnL trader dari GMGN bisa menggelembung oleh kiriman token; "masih pegang" = jual < 90% dari beli. Ini alat bantu, bukan sinyal beli.`,
  ].join("\n");
}

// ---------------------------------------------------------------------------------------------
// Data uji: token fiktif BSC + 2 alert copyfomo + trader inti fiktif (dihapus lagi di akhir)
// ---------------------------------------------------------------------------------------------
const CA_UJI = "0xcec0000000000000000000000000000000000cec";
const HANDLE_INTI = "uji_inti_cek", HANDLE_FOMO = "uji_fomo_cek";
// 3 Okt 2026: wallet roster uji — 0xccc3 = baris top trader di sumberUji (alamat pendek), satu lagi alamat penuh untuk rute detail
const WALLET_DETAIL_UJI = "0xcec0000000000000000000000000000000000ee1";
let rosterLama: string | null = null;
function pasangDataUji(): { tokenId: number; intiLama: string | null } {
  const db = getDb();
  const t = upsertToken({ chain: "bsc", address: CA_UJI, symbol: "UJICEK", name: "Uji Cek", pairCreatedAt: Date.now() - 5 * 3600e3, priceUsd: 0.0021, mcapUsd: 210_000, liquidityUsd: 42_000, vol24hUsd: 300_000, vol1hUsd: 20_000, holderCount: 350, source: "uji-dashboard" });
  db.prepare("UPDATE tokens SET narrative_tags = 'uji, kucing', last_score = 61 WHERE id = ?").run(t.id);
  const intiLama = kvGet("trader_inti");
  const inti = kvGetJson<string[]>("trader_inti", []);
  kvSet("trader_inti", JSON.stringify([...new Set([...inti, HANDLE_INTI])]));
  db.prepare("DELETE FROM kol_alert WHERE lower(ca) = ?").run(CA_UJI);
  const kolom = (db.prepare("PRAGMA table_info(kol_alert)").all() as Array<{ name: string }>).map((c) => c.name);
  const ins = (pada: number, handle: string, arah: string, size: number, harga: number) => {
    const nilai: Record<string, unknown> = { pada, handle, arah, size_usd: size, harga, ca: CA_UJI, chain: "bsc", symbol: "UJICEK", mcap_usd: 150_000 };
    const pakai = Object.keys(nilai).filter((k) => kolom.includes(k));
    db.prepare(`INSERT INTO kol_alert (${pakai.join(", ")}) VALUES (${pakai.map(() => "?").join(", ")})`).run(...pakai.map((k) => nilai[k]));
  };
  ins(Date.now() - 40 * 60_000, HANDLE_INTI, "beli", 1200, 0.0011);
  ins(Date.now() - 20 * 60_000, HANDLE_FOMO, "beli", 300, 0.0016);
  rosterLama = kvGet("dompet_roster");
  const roster = kvGetJson<Array<Record<string, unknown>>>("dompet_roster", []);
  kvSet("dompet_roster", JSON.stringify([...(Array.isArray(roster) ? roster : []), { chain: "bsc", wallet: "0xccc3", nama: "uji_roster (Fomo)", kategori: "🔁" }, { chain: "bsc", wallet: WALLET_DETAIL_UJI, nama: "uji_detail (Fomo)", kategori: "🌱" }]));
  // 3 Okt 2026 (agen sambung): roster bagus = vonis UNTUNG NILAI-POSISI-1 per chain → kontrak tiruan untuk 0xccc3 di bsc (dihapus lagi di akhir)
  let n = 0;
  const tok = (): TokenHoldings => ({ history_total_buys: 1, history_bought_amount: "100", history_bought_cost: "100", history_sold_amount: "100", history_sold_income: "200", history_total_sells: 1, balance: "0", token: { token_address: `UJI${++n}`, symbol: `U${n}`, price: "1" } });
  simpanKontrak(db, ringkasWallet({ chain: "bsc", wallet: "0xccc3", fetchedAt: Date.now(), lengkapHalaman: true, token: Array.from({ length: 10 }, tok), kejadian: new Map() }));
  kvDel(`cek_sosial_bsc_${CA_UJI}`);
  return { tokenId: t.id, intiLama };
}
function bersihkanDataUji(tokenId: number, intiLama: string | null): void {
  const db = getDb();
  db.prepare("DELETE FROM kol_alert WHERE lower(ca) = ?").run(CA_UJI);
  for (const tabel of ["mikro_watch", "runner_state_token", "runner_kandidat", "mikro_token", "mikro_wallet"]) {
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(tabel)) db.prepare(`DELETE FROM ${tabel} WHERE token_id = ?`).run(tokenId);
  }
  db.prepare("DELETE FROM tokens WHERE id = ?").run(tokenId);
  for (const k of [`runner_${tokenId}`, `rw_state_${tokenId}`, `rw_riwayat_${tokenId}`, `cek_bsc_${CA_UJI}`, `cek_auto_${CA_UJI}`, `cek_base_${CA_UJI}`, `cek_sosial_bsc_${CA_UJI}`]) kvDel(k);
  if (intiLama === null) kvDel("trader_inti"); else kvSet("trader_inti", intiLama);
  if (rosterLama === null) kvDel("dompet_roster"); else kvSet("dompet_roster", rosterLama);
  db.prepare("DELETE FROM dompet_nilai_chain WHERE chain = 'bsc' AND wallet = '0xccc3'").run();
}
function sumberUji(): SumberCek {
  const pada = Date.now();
  const pair: DsPair = { chainId: "bsc", priceUsd: "0.0021", marketCap: 210_000, pairCreatedAt: pada - 5 * 3600e3, liquidity: { usd: 42_000 }, volume: { h24: 300_000, h1: 20_000 }, txns: { h1: { buys: 120, sells: 80 } }, priceChange: { h1: 12.5, h24: -8 }, baseToken: { symbol: "UJICEK", name: "Uji Cek" } };
  const info = { holderCount: 350, liquidity: 42_000, price: 0.0021, mcap: 210_000, launchpad: "four.meme", launchpadProgress: 1, top10Pct: 0.22, bundleRatio: 0.05, sniperRatio: 0.12, devHoldRatio: 0.01, smartMoneyCount: 2, kolCount: 1, freshWalletRate: 0.2, ratWalletRatio: 0.03, botDegenRate: 0.4, lockedRatio: null, raw: {} } as unknown as GmgnTokenInfo;
  const sec = { chain: "bsc", address: CA_UJI, isHoneypot: false, buyTaxPct: 0, sellTaxPct: 0, isMintable: false, isOpenSource: true, canTakeBackOwnership: false, lpLockedOrBurned: true, lpLockedPct: 100, top10HolderPct: 22, holderCount: 350, creatorPct: 1, freezeAuthority: null, mintAuthority: null, dataLengkap: true } as SecurityReport;
  const top: Array<Record<string, unknown>> = [
    { address: "0xaaa1", addr_type: 0, twitter_username: "@" + HANDLE_INTI, name: "", tags: ["kol"], amount_cur: 1000, usd_value: 2100, unrealized_pnl: 0.9, unrealized_profit: 900, realized_profit: 120, avg_cost: 0.0011, buy_volume_cur: 1200, sell_volume_cur: 100 },
    { address: "0xbbb2", addr_type: 0, twitter_username: "", name: HANDLE_FOMO, tags: [], amount_cur: 0, usd_value: 0, unrealized_pnl: 0, unrealized_profit: 0, realized_profit: -40, avg_cost: 0.0016, buy_volume_cur: 300, sell_volume_cur: 260 },
    { address: "0xccc3", addr_type: 0, twitter_username: "", name: "", wallet_tag_v2: ["smart_degen"], maker_token_tags: ["sniper"], amount_cur: 5000, usd_value: 10_500, unrealized_pnl: 2.1, unrealized_profit: 7000, realized_profit: 0, avg_cost: 0.0007, buy_volume_cur: 3500, history_bought_cost: 3500, sell_volume_cur: 0 },
    { address: "0xddd4", addr_type: 0, twitter_username: "", name: "", tags: ["fresh_wallet"], amount_cur: 200, usd_value: 420, unrealized_pnl: -0.3, unrealized_profit: -180, realized_profit: 0, avg_cost: 0.003, buy_volume_cur: 600, sell_volume_cur: 0 },
    { address: "0xeee5", addr_type: 2, name: "Pancake pool", amount_cur: 999999, usd_value: 2e6, unrealized_pnl: 0, realized_profit: 0 },
    { address: "0xfff6", addr_type: 0, exchange: "binance", amount_cur: 100, usd_value: 210, unrealized_pnl: 0, realized_profit: 0 },
  ];
  return { ca: CA_UJI, chain: "bsc", pada, pair, info, sec, top, ...sumberDbCek("bsc", CA_UJI, pada) };
}

(async () => {
  const iPort = process.argv.indexOf("--port");
  const port = iPort > 0 ? Number(process.argv[iPort + 1]) : 20_000 + Math.floor(Math.random() * 10_000);
  process.env.HUNTER_MODE = "BAYANGAN";
  if (process.argv.includes("--tahan")) {
    await startDashboard(port);
    console.log(`Dashboard uji hidup di http://127.0.0.1:${port} — tanpa job apa pun. Ctrl+C untuk berhenti.`);
    return; // proses tetap hidup karena server Fastify mendengarkan
  }
  const tanpaJaringan = process.argv.includes("--tanpa-jaringan");
  const app = await buatApp();
  const auth: Record<string, string> = cfg.dashboard.kataSandi ? { authorization: "Basic " + Buffer.from(`${cfg.dashboard.pengguna ?? ""}:${cfg.dashboard.kataSandi}`).toString("base64") } : {};
  let gagal = 0;
  const bentuk = (v: unknown): string => {
    if (Array.isArray(v)) return `array[${v.length}]` + (v.length ? " " + bentuk(v[0]) : "");
    if (v && typeof v === "object") return "{" + Object.keys(v as object).slice(0, 8).join(",") + (Object.keys(v as object).length > 8 ? ",…" : "") + "}";
    return typeof v;
  };
  const panggil = async (metode: "GET" | "POST", jalur: string) => {
    const t0 = Date.now();
    const r = await app.inject({ method: metode, url: jalur, headers: auth });
    let j: unknown = r.body;
    try { j = JSON.parse(r.body); } catch { /* bukan JSON */ }
    return { status: r.statusCode, j, ms: Date.now() - t0, teks: r.body };
  };
  const cek = (kondisi: boolean, pesan: string) => { if (!kondisi) gagal++; console.log(`${kondisi ? "OK " : "GAGAL"} ${pesan}`); };

  const halaman = await panggil("GET", "/");
  const html = String(halaman.teks);
  cek(halaman.status === 200 && /id="hal-agen"/.test(html) && /id="hal-cek"/.test(html) && /id="hal-runner"/.test(html) && /id="kartuProfil"/.test(html), `GET / → ${halaman.status} ${html.length} byte (tab agen/cek/runner + kartu profil wallet)`);
  // 3 Okt 2026: tab Kesehatan dibuang, KOL Fomo digabung ke 👛 Wallet, Mikro tersembunyi (tetap ada, dibuka lewat #mikro)
  cek(/id="walletGabungDaftar"/.test(html) && /id="walletBeliDaftar"/.test(html) && !/data-hal="kesehatan"/.test(html) && !/data-hal="kol"/.test(html) && /data-hal="mikro"/.test(html), "tab: Wallet gabungan ada, Kesehatan & KOL Fomo dibuang, Mikro (Lainnya) tetap ada");
  cek(!/Bayangan vs Lama|hal-banding|dewanAi: "Dewan AI"|muatBanding/.test(html), "halaman tanpa warisan (banding/dewanAi)");
  cek((html.match(/innerHTML/g) ?? []).length <= 1, "render via el() — innerHTML hanya di komentar");
  for (const e of ENDPOINT) {
    try {
      const r = await panggil("GET", `/api/v2/${e}`);
      const ok = r.status === 200;
      const wajib = BENTUK_WAJIB[e];
      const kurang = wajib ? wajib.filter((k) => !(r.j && typeof r.j === "object" && k in (r.j as object))) : [];
      cek(ok && kurang.length === 0, `/api/v2/${e} → ${r.status} ${r.ms} ms ${bentuk(r.j)}${ok ? "" : " " + r.teks.slice(0, 200)}${kurang.length ? " KURANG: " + kurang.join(",") : ""}`);
      if (e === "config") {
        // 3 Okt 2026: DAFTAR IZIN — tidak boleh ada kunci bernama rahasia di mana pun, dan tidak ada blok config utuh (telegram, dashboard, …)
        const c = r.j as Record<string, unknown>;
        const kunciBocor: string[] = [];
        const jalan = (v: unknown, jalur: string): void => {
          if (!v || typeof v !== "object") return;
          for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
            const j = jalur ? jalur + "." + k : k;
            if (/key|kunci|sandi|password|token|secret|hash|rpc|wss|sesi|apiId|pengguna|wallet/i.test(k) && !/^(varianChain)$/.test(k)) kunciBocor.push(j);
            jalan(x, j);
          }
        };
        jalan(c, "");
        const teksMentah = JSON.stringify(c);
        const nilaiRahasia = [cfg.dashboard.kataSandi, cfg.telegram.botToken, cfg.gmgnTrade.apiKey, cfg.sumberData.gmgnApiKey, cfg.dewanAi.nvidiaApiKey].filter((x): x is string => typeof x === "string" && x.length >= 6);
        const nilaiBocor = nilaiRahasia.filter((x) => teksMentah.includes(x)).length;
        cek(kunciBocor.length === 0 && nilaiBocor === 0 && !("telegram" in c) && !("dashboard" in c) && !("sumberData" in c), kunciBocor.length || nilaiBocor ? "RAHASIA BOCOR: " + kunciBocor.join(", ") + (nilaiBocor ? ` · ${nilaiBocor} nilai rahasia ditemukan` : "") : `config daftar izin: ${Object.keys(c).join(", ")} (${teksMentah.length} byte, tanpa kunci/sandi/token)`);
      }
    } catch (err) { gagal++; console.log(`GAGAL /api/v2/${e} → ${String(err)}`); }
  }
  const lama = await panggil("GET", "/api/v2/banding?jam=6");
  cek(lama.status === 404, `/api/v2/banding (warisan v1) → ${lama.status} (harus 404)`);

  // ---------- rute §8 dengan data uji (DB lokal) ----------
  console.log("\n— Cek CA / pantau / runner dengan token uji —");
  const { tokenId, intiLama } = pasangDataUji();
  try {
    const salah = await panggil("GET", "/api/v2/cek/bsc/bukan-alamat");
    cek(salah.status === 400, `/api/v2/cek/bsc/bukan-alamat → ${salah.status} (harus 400)`);
    const chainSalah = await panggil("GET", `/api/v2/cek/eth/${CA_UJI}`);
    cek(chainSalah.status === 400, `/api/v2/cek/eth/… → ${chainSalah.status} (harus 400)`);
    // 3 Okt 2026: TANPA jaringan — pengambil Cek CA tiruan (DexScreener & GMGN tidak dipanggil sungguhan). tanpaJaringan tetap diterima.
    void tanpaJaringan;
    {
      const kosongGmgn = async () => ({ data: null, galat: "GMGN kode 404 (token tidak ada)" });
      _pasangPengambilCekUntukUji({ dex: async () => ({ pair: null, galat: null }), info: kosongGmgn, sec: kosongGmgn, top: kosongGmgn, holders: kosongGmgn });
      const tdk = await panggil("GET", `/api/v2/cek/auto/${CA_UJI}`);
      const jt = tdk.j as { ok?: boolean; cek?: unknown; alasan?: string };
      cek(tdk.status === 404 && jt.ok === false && jt.cek === null, `/api/v2/cek/auto/${CA_UJI.slice(0, 10)}… (tiruan: tanpa pair) → ${tdk.status} ${bentuk(tdk.j)} (${jt.alasan ?? ""})`);
      const man = await panggil("GET", `/api/v2/cek/base/${CA_UJI}?segar=1`);
      const jm = man.j as { ok?: boolean; cek?: unknown; alasan?: string };
      cek(man.status === 404 && jm.cek === null && /tidak ditemukan di chain ini \(base\)/.test(jm.alasan ?? ""), `/api/v2/cek/base/… chain manual tanpa pair → ${man.status} "${jm.alasan ?? ""}" (bukan 200 objek kosong)`);
      _pasangPengambilCekUntukUji({ dex: async () => ({ pair: null, galat: "DexScreener HTTP 503" }), info: kosongGmgn, sec: kosongGmgn, top: kosongGmgn, holders: kosongGmgn });
      const rusak = await panggil("GET", `/api/v2/cek/auto/${CA_UJI}?segar=1`);
      cek(rusak.status === 502 && /DexScreener gagal/.test((rusak.j as { alasan?: string }).alasan ?? ""), `/api/v2/cek/auto/… DexScreener gagal semua → ${rusak.status} (sumber gagal ≠ tidak ditemukan)`);
      // ditemukan (pair tiruan) tetapi GMGN top trader GAGAL → 200, sumber terlihat, dataWallet SEBAGIAN; panggilan kedua dari cache → dariCache
      _pasangPengambilCekUntukUji({
        dex: async (chain) => ({ pair: chain === "bsc" ? { chainId: "bsc", priceUsd: "0.0021", marketCap: 210_000, liquidity: { usd: 42_000 }, baseToken: { symbol: "UJICEK" } } : null, galat: null }),
        info: kosongGmgn, sec: async () => ({ data: null, galat: "HTTP 500 untuk /v1/token/security" }),
        top: async () => ({ data: null, galat: "HTTP 429 untuk /v1/market/token_top_traders" }), holders: async () => ({ data: [], galat: null }),
      });
      kvDel(`cek_auto_${CA_UJI}`);
      const ada = await panggil("GET", `/api/v2/cek/auto/${CA_UJI}`);
      const ja = ada.j as { ok?: boolean; cek?: { chain: string; deteksi?: { otomatis: boolean }; sumber?: Array<{ nama: string; ok: boolean; dariCache: boolean }>; dataWallet?: { status: string } } };
      const sumberGagal = (ja.cek?.sumber ?? []).filter((x) => !x.ok).map((x) => x.nama);
      cek(ada.status === 200 && ja.cek?.chain === "bsc" && ja.cek.deteksi?.otomatis === true && ja.cek.dataWallet?.status === "SEBAGIAN" && sumberGagal.join(",") === "GMGN token info,GMGN keamanan,GMGN top trader", `/api/v2/cek/auto/… (tiruan: pair bsc) → ${ada.status} terdeteksi ${ja.cek?.chain}, dataWallet ${ja.cek?.dataWallet?.status}, sumber gagal: ${sumberGagal.join(", ")}`);
      const ada2 = await panggil("GET", `/api/v2/cek/auto/${CA_UJI}`);
      const ja2 = ada2.j as { dariCache?: boolean; cek?: { sumber?: Array<{ dariCache: boolean }> } };
      cek(ada2.status === 200 && ja2.dariCache === true && (ja2.cek?.sumber ?? []).length > 0 && (ja2.cek?.sumber ?? []).every((x) => x.dariCache), `/api/v2/cek/auto/… ulang ≤ 60 dtk → dariCache, tiap sumber ditandai dariCache`);
      kvDel(`cek_auto_${CA_UJI}`); kvDel(`cek_base_${CA_UJI}`);
      _pasangPengambilCekUntukUji(null);
    }
    // Pantau: token sudah ada di DB → tanpa jaringan
    const p1 = await panggil("POST", `/api/v2/pantau/bsc/${CA_UJI}`);
    const jp1 = p1.j as { ok?: boolean; tokenId?: number; sudahDipantau?: boolean; baru?: boolean; sejak?: number };
    cek(p1.status === 200 && jp1.ok === true && jp1.tokenId === tokenId && jp1.sudahDipantau === false && jp1.baru === false, `POST /api/v2/pantau/bsc/… → ${p1.status} ${bentuk(p1.j)} tokenId ${jp1.tokenId} baru ${jp1.baru}`);
    const w = getDb().prepare("SELECT tier, state_pra, keluar_pada, sumber_json FROM mikro_watch WHERE token_id = ?").get(tokenId) as { tier: number; state_pra: string; keluar_pada: number | null; sumber_json: string } | undefined;
    cek(!!w && w.tier === 1 && w.state_pra === "WATCH" && w.keluar_pada === null && /"dashboard"/.test(w.sumber_json), `mikro_watch: tier ${w?.tier} state ${w?.state_pra} keluar ${w?.keluar_pada} sumber ${w?.sumber_json?.slice(0, 40)}`);
    const kvr = kvGetJson<{ skor?: number; tier?: number } | null>(`runner_${tokenId}`, null);
    cek(!!kvr && kvr.skor === 60 && kvr.tier === 1, `kv runner_${tokenId} = ${JSON.stringify(kvr)}`);
    const p2 = await panggil("POST", `/api/v2/pantau/auto/${CA_UJI}`);
    const jp2 = p2.j as { ok?: boolean; sudahDipantau?: boolean };
    cek(p2.status === 200 && jp2.ok === true && jp2.sudahDipantau === true, `POST /api/v2/pantau/auto/… ulang → ${p2.status} sudahDipantau ${jp2.sudahDipantau}`);
    const rk = await panggil("GET", "/api/v2/runner/kandidat");
    const jrk = rk.j as { ringkas: { total: number; perState: Record<string, number> }; token: Array<{ tokenId: number; sumber: string[]; lintasan: unknown[]; menitData: number }> };
    const barisUji = jrk.token.find((x) => x.tokenId === tokenId);
    cek(rk.status === 200 && !!barisUji && barisUji.sumber.includes("dashboard") && Array.isArray(barisUji.lintasan), `/api/v2/runner/kandidat memuat token uji: total ${jrk.ringkas.total}, perState ${JSON.stringify(jrk.ringkas.perState)}, sumber ${barisUji?.sumber.join(",")}`);
    const rd = await panggil("GET", `/api/v2/runner/kandidat/${tokenId}`);
    const jrd = rd.j as { ok: boolean; runner: { ada: boolean; menitData: number; komponen?: unknown[] }; wallet: unknown; thesis: unknown; deret: unknown[]; mikro: unknown[]; watch: { tier: number } | null };
    cek(rd.status === 200 && jrd.ok && jrd.runner.ada === false && jrd.runner.menitData === 0 && Array.isArray(jrd.runner.komponen) && jrd.wallet !== undefined && jrd.thesis !== undefined && Array.isArray(jrd.deret) && jrd.watch?.tier === 1, `/api/v2/runner/kandidat/${tokenId} → ${rd.status} ${rd.ms} ms runner.ada ${jrd.runner.ada} (menitData ${jrd.runner.menitData}) watch.tier ${jrd.watch?.tier}`);
    const rd404 = await panggil("GET", "/api/v2/runner/kandidat/999999999");
    cek(rd404.status === 404, `/api/v2/runner/kandidat/999999999 → ${rd404.status} (harus 404)`);
    const th = await panggil("GET", `/api/v2/thesis/${CA_UJI}?chain=bsc`);
    const jth = th.j as { thesis: { jumlahCaller: number; conviction: unknown[] } };
    cek(th.status === 200 && jth.thesis.jumlahCaller === 2, `/api/v2/thesis/… → ${th.status} jumlahCaller ${jth.thesis.jumlahCaller} (harus 2 dari kol_alert uji)`);

    // ---------- kesetaraan teks /cek: lama (referensi verbatim) vs formatTeksCekLama(susunObjekCek) ----------
    console.log("\n— Kesetaraan teks /cek —");
    _resetCacheCekUntukUji(); // handle copyfomo uji baru disisipkan — cache 10 mnt jangan menyembunyikannya
    const s = sumberUji();
    const o = susunObjekCek(s);
    const teksLama = formatTeksCekLama(o);
    const teksRef = laporanLamaReferensi(s);
    if (teksLama !== teksRef) {
      const a = teksLama.split("\n"), b = teksRef.split("\n");
      for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) { console.log(`  beda baris ${i + 1}:\n    baru: ${a[i]}\n    ref : ${b[i]}`); }
    }
    // baris "holder beli sungguhan (bukan transfer-in)" ditambahkan 10 Sep 2026 malam (aturan scam transfer-in user) — dikecualikan dari pembanding verbatim
    const teksLamaTanpaTxIn = teksLama.split("\n").filter((l) => !l.includes("holder beli sungguhan")).join("\n");
    cek(teksLamaTanpaTxIn === teksRef, `teks lama identik dengan referensi verbatim (${teksRef.split("\n").length} baris, ${teksRef.length} karakter)`);
    const teksBaru = formatTeksCek(o);
    const ekor = teksBaru.slice(teksLama.length).split("\n");
    // Sejak VOLUME-1 (76fcfa0) baris "Volume: …" (label kualitas, bukan gerbang) ikut ditambahkan sebelum 👛/💭/🏃.
    cek(teksBaru.startsWith(teksLama + "\n\nVolume: ") && ekor.length === 7 && ekor[2]!.startsWith("Volume: ") && ekor[3]!.startsWith("👛 Wallet: ") && ekor[4]!.startsWith("💭 Thesis: ") && ekor[5]!.startsWith("🏃 Runner: ") && ekor[6] === `http://162.243.55.229:8787/#cek=bsc:${CA_UJI}`, `teks baru = lama + 4 baris (Volume/👛/💭/🏃) + tautan #cek — ekor: ${ekor.slice(2).map((x) => x.slice(0, 60)).join(" | ")}`);
    // isi objek: bagian yang dipakai index.html
    cek(o.trader.nOrang === 4 && o.trader.nPegang === 3 && o.trader.nInti === 1 && o.trader.nFomo === 2 && o.trader.nSmart === 2 && o.trader.daftar.length === 3, `objek trader: ${o.trader.nOrang} orang, ${o.trader.nPegang} pegang, inti ${o.trader.nInti}, fomo ${o.trader.nFomo}, smart ${o.trader.nSmart}, daftar ${o.trader.daftar.length}`);
    cek(o.distribusi.holdersTop.length === 3 && o.distribusi.holdersTop[0]!.buruk.includes("sniper") && o.distribusi.holdersTop.some((h) => h.buruk.includes("fresh_wallet")), `holdersTop ${o.distribusi.holdersTop.length} baris, tag buruk: ${o.distribusi.holdersTop.map((h) => h.buruk.join("/") || "-").join(", ")}`);
    cek(o.saringanF4.cek.length === 9 && o.saringanF4.cek.every((c) => ["LOLOS", "TOLAK", "TIDAK_TAHU"].includes(c.hasil)), `saringan F4: ${o.saringanF4.cek.length} cek, verdict ${o.verdict.f4}`);
    cek(o.alert.n === 2 && o.alert.nBeliInti === 1 && o.alert.daftar[0]!.kiniPct !== null, `alert: ${o.alert.n} (${o.alert.nBeliInti} inti), kini ${o.alert.daftar[0]!.kiniPct?.toFixed(0)}%`);
    cek(o.wallet !== null && "skor" in o.wallet && o.thesis.jumlahCaller === 2 && o.runner.ada === false && o.pantau.dipantau === true && o.tokenId === tokenId, `wallet ${o.wallet ? "ada (skor " + o.wallet.skor + ")" : "null"}, thesis ${o.thesis.jumlahCaller} caller, runner.ada ${o.runner.ada} (${o.runner.ada ? "" : o.runner.alasan}), pantau ${o.pantau.dipantau}`);
    cek(o.tautan.dashboard === `http://162.243.55.229:8787/#cek=bsc:${CA_UJI}` && /gmgn\.ai\/bsc\/token\//.test(o.tautan.gmgn), `tautan: ${o.tautan.dashboard}`);
    // token yang tidak ada di DB → wallet null, runner "pantau 15 menit"
    const s2: SumberCek = { ...s, ca: "0xcec0000000000000000000000000000000000ce2", ...sumberDbCek("bsc", "0xcec0000000000000000000000000000000000ce2", s.pada) };
    const o2 = susunObjekCek(s2);
    cek(o2.wallet === null && o2.runner.ada === false && /pantau 15 menit/.test(o2.runner.alasan) && o2.pantau.dipantau === false && o2.tokenId === null, `token tidak di DB: wallet null, runner "${o2.runner.ada ? "" : o2.runner.alasan}"`);
    console.log("\nContoh teks /cek (token uji):\n" + teksBaru.split("\n").map((l) => "  " + l).join("\n"));

    // ---------- 3 Okt 2026: Cek CA V2 (filter, wallet bagus, sosial) & wallet gabungan ----------
    console.log("\n— Cek CA V2 & wallet gabungan —");
    cek(o.filter.item.length > 0 && o.filter.item.every((i) => ["LOLOS", "GAGAL", "PERINGATAN", "SEBAGIAN", "TIDAK_TAHU", "TIDAK_BERLAKU"].includes(i.hasil)), `filter: ${o.filter.item.length} item, lolos ${o.filter.lolos}, ${o.filter.item.map((i) => `${i.kunci}=${i.hasil}`).join(" ")}`);
    const wr = o.walletBagus.daftar.find((x) => x.wallet === "0xccc3");
    cek(!!wr && wr.mcMasuk === 70_000 && wr.untungPct !== null && Math.abs(wr.untungPct - 200) < 1e-9 && wr.status === "pegang" && wr.sumber.includes("roster"), `walletBagus: roster uji 0xccc3 di dalam — MC masuk ${wr?.mcMasuk}, untung ${wr?.untungPct?.toFixed(0)} %, status ${wr?.status} (nRoster ${o.walletBagus.nRoster})`);
    cek(wr?.penilaian?.vonis === "UNTUNG" && wr.penilaian.dicekPada !== null && wr.floatingPct !== null && o.walletBagus.ringkas.nMemegang === 1 && typeof o.walletBagus.ringkas.nPerluPembaruan === "number" && /kualitas bsc: ✅ untung di bsc — nilai posisi/.test(formatTeksCekV2(o)),
      `walletBagus: penilaian ${wr?.penilaian?.vonis} (dicek ${wr?.penilaian?.dicekPada}), floating ${wr?.floatingPct?.toFixed(0)} %, ${o.walletBagus.ringkas.nMemegang} masih memegang · ${o.walletBagus.ringkas.nPerluPembaruan} perlu pembaruan, teks /cek memuat 'kualitas bsc: ✅'`);
    const gb = await panggil("GET", "/api/v2/wallet/gabung?filter=semua&chain=bsc");
    const jgb = gb.j as { ringkas?: { perVonis?: Record<string, number>; punyaVonis?: number }; wallet?: Array<{ wallet: string; penilaian?: { vonis?: string; label?: string; dicekPada?: number | null; metode?: string; angka?: unknown } }> };
    const wgb = jgb.wallet?.find((x) => x.wallet === "0xccc3");
    cek(gb.status === 200 && wgb?.penilaian?.vonis === "UNTUNG" && wgb.penilaian.metode === "NILAI-POSISI-1" && typeof wgb.penilaian.label === "string" && wgb.penilaian.angka !== null && (jgb.ringkas?.perVonis?.UNTUNG ?? 0) >= 1
      && (jgb.wallet ?? []).every((x) => x.penilaian && typeof x.penilaian.vonis === "string"),
      `/api/v2/wallet/gabung?filter=semua&chain=bsc: tiap wallet membawa penilaian; 0xccc3 ${wgb?.penilaian?.vonis} "${wgb?.penilaian?.label?.slice(0, 60)}", perVonis ${JSON.stringify(jgb.ringkas?.perVonis)}`);
    cek(o.sosialTautan !== undefined && o.sosialTautan.x === null, `sosialTautan: x ${o.sosialTautan?.x}, sumber ${o.sosialTautan?.sumber.join(",")}`);
    kvSet(`cek_bsc_${CA_UJI}`, JSON.stringify({ pada: Date.now(), cek: o }));
    const so = await panggil("GET", `/api/v2/cek/bsc/${CA_UJI}/sosial`);
    const jso = so.j as { ok?: boolean; dariCache?: boolean; sosial?: { vonis?: string; teks?: string } };
    cek(so.status === 200 && jso.ok === true && jso.sosial?.vonis === "TIDAK_ADA_X", `/api/v2/cek/bsc/…/sosial → ${so.status} ${so.ms} ms vonis ${jso.sosial?.vonis} (${jso.sosial?.teks?.split("\n")[0] ?? ""})`);
    const so400 = await panggil("GET", "/api/v2/cek/bsc/bukan-alamat/sosial");
    cek(so400.status === 400, `/api/v2/cek/bsc/bukan-alamat/sosial → ${so400.status} (harus 400)`);
    const g400 = await panggil("GET", "/api/v2/wallet/gabung?filter=xyz");
    cek(g400.status === 400 && (g400.j as { ok?: boolean }).ok === false, `/api/v2/wallet/gabung?filter=xyz → ${g400.status} (harus 400)`);
    const gc400 = await panggil("GET", "/api/v2/wallet/gabung?chain=eth");
    cek(gc400.status === 400, `/api/v2/wallet/gabung?chain=eth → ${gc400.status} (harus 400)`);
    const det = await panggil("GET", `/api/v2/wallet/gabung/bsc/${WALLET_DETAIL_UJI}`);
    const jdet = det.j as { ok?: boolean; wallet?: { nama?: string; tingkat?: string; beliTerakhir?: unknown[] }; beli?: unknown[]; bukti?: unknown[] };
    cek(det.status === 200 && jdet.ok === true && jdet.wallet?.nama === "uji_detail" && jdet.wallet.tingkat === "roster" && Array.isArray(jdet.beli) && Array.isArray(jdet.bukti), `/api/v2/wallet/gabung/bsc/<roster uji> → ${det.status} ${bentuk(det.j)} nama ${jdet.wallet?.nama}`);
    const det404 = await panggil("GET", "/api/v2/wallet/gabung/bsc/0xcec0000000000000000000000000000000000ee2");
    cek(det404.status === 404, `/api/v2/wallet/gabung/bsc/<bukan roster> → ${det404.status} (harus 404)`);
    const rk2 = await panggil("GET", "/api/v2/ringkasan");
    const detak = (rk2.j as { detak?: { terakhirPada: number | null; nJob: number; nGagalBeruntun: number } }).detak;
    cek(!!detak && typeof detak.nJob === "number" && typeof detak.nGagalBeruntun === "number" && (detak.terakhirPada === null || typeof detak.terakhirPada === "number"), `ringkasan.detak = ${JSON.stringify(detak)}`);
    const hd = (rk2.j as { hanyaData?: { aktif: boolean; nJobIzin: number }; jobTerdaftar?: unknown }).hanyaData;
    cek(!!hd && typeof hd.aktif === "boolean" && typeof hd.nJobIzin === "number" && Array.isArray((rk2.j as { jobTerdaftar?: unknown }).jobTerdaftar), `ringkasan.hanyaData = ${JSON.stringify(hd)} (lencana kepala "Hanya data")`);
    const k400 = await panggil("GET", "/api/v2/kartu?chain=eth");
    const ka400 = await panggil("GET", "/api/v2/kartu?aksi=terbang");
    cek(k400.status === 400 && ka400.status === 400, `/api/v2/kartu?chain=eth → ${k400.status}, ?aksi=terbang → ${ka400.status} (harus 400)`);
    cek(/id="modeBadge"/.test(html) && /if \(r\.hanyaData && r\.hanyaData\.aktif\) \{ b\.textContent = "Hanya data"/.test(html), "index.html: lencana kepala membaca hanyaData dari server (bukan 'AKTIF' polos)");
    cek(/blokSumberCek/.test(html) && /terdeteksi: /.test(html) && /SEBAGIAN: "SEBAGIAN"/.test(html) && /mint authority tidak berlaku \(EVM\)/.test(html) && !/tidak dicek \(EVM\)/.test(html), "index.html: status sumber, 'terdeteksi: <chain>', filter SEBAGIAN, mint authority EVM 'tidak berlaku' (Astra 0240), bukan 'tidak dicek'");
    // 3 Okt 2026: TAMPILAN NEON tahap 1 — 4 halaman + navigasi bawah HP, tema & aksesibilitas, arti data (Astra 0240/0725)
    cek(["ringkasan", "cek", "wallet", "pantauan"].every((h) => (html.match(new RegExp(`data-hal="${h}"`, "g")) ?? []).length >= 2) && /class="nav-bawah"/.test(html) && /data-hal="pengaturan"/.test(html) && /id="hal-pantauan"/.test(html) && /id="hal-pengaturan"/.test(html),
      "index.html: 4 halaman (sidebar + navigasi bawah HP), Pengaturan & Pantauan ada");
    const css = ((html.match(/<style>([\s\S]*?)<\/style>/) ?? [])[1] ?? "").replace(/\/\*[\s\S]*?\*\//g, ""); // komentar CSS boleh menyebut "tanpa text-shadow"
    cek(!/text-shadow/.test(css) && !/backdrop-filter/.test(css) && /prefers-reduced-motion: reduce/.test(css) && /:focus-visible/.test(css) && /--latar: #040817/.test(css) && /--panel: #0a1430/.test(css),
      "index.html: tema neon palet Meme Trading (latar #040817, panel #0a1430), tanpa text-shadow/backdrop-filter, reduced-motion & fokus terlihat");
    cek(/if \(!document\.hidden( && !muatBerjalan)?\) muat\(\)/.test(html) && /localStorage\.setItem\("halTerakhir"/.test(html) && /try \{ localStorage\.setItem\("halTerakhir", n\); \} catch/.test(html), "index.html: polling berhenti saat tab tersembunyi; halaman terakhir diingat (localStorage dalam try/catch)");
    cek(/if \(nomor !== nomorCek\) return/.test(html) && /abortCek\.abort\(\)/.test(html) && /muatSosialCek\(o, chainMinta, nomor/.test(html), "index.html: respons Cek CA/sosial/kartu lama tidak menimpa token baru (nomor permintaan + AbortController)");
    cek(/terekamSejak/.test(html) && /kartu\?ca=" \+ encodeURIComponent\(o\.ca\) \+ "&chain="/.test(html) && /Call TP — porsi tidak disebut/.test(html) && /Jual sebagian/.test(html) && /Keluar penuh/.test(html), "index.html: informasi keluar per CA+chain (call TP ≠ jual sebagian ≠ keluar penuh) + 'terekam sejak'");
    cek(/tidak ada kandidat yang memenuhi kriteria penilaian saat ini/i.test(html) && !/tidak ada yang untung beli sendiri/.test(html) && !/PnL 30h = perkiraan GMGN wallet_stats/.test(html) && !/terealisasi 30 hari/.test(html) && /"token aktif " \+ jendelaHariWg\(a\) \+ " hari, histori penuh"/.test(html) && /token yang aktif 40 hari terakhir/.test(html) && /jendelaHari != null \? a\.jendelaHari : 30/.test(html),
      "index.html: teks Astra 0725 diperbaiki (kandidat, sumber PnL per angka, periode terealisasi = jendela 40 hari; kontrak dua daftar lama 30 hari)");
    cek(/BELUM DINILAI/.test(html) && /KEDALUWARSA/.test(html) && /"UNTUNG 1 TOKEN"/.test(html) && /"BELUM JUAL"/.test(html) && !/Grafik belum tersedia/.test(html) && !/Pantau belum tersedia/.test(html), "index.html: lencana dua dimensi (ekonomi + bukti); grafik & Pantau tidak lagi 'belum tersedia'");
    // 4 Okt 2026: grafik & pantauan memakai backend nyata; jawaban lama tidak menimpa; konfirmasi hanya dari jawaban server
    cek(/"\/api\/v2\/grafik\?chain=" \+ encodeURIComponent\(o\.chain\)/.test(html) && /if \(n !== nomorGrafik \|\| nomor !== nomorCek\) return/.test(html) && /kosongkanGrafik\("memuat"\)/.test(html) && /function svgGrafik\(/.test(html) && /class: "penanda "/.test(html),
      "index.html: grafik Cek CA dari /api/v2/grafik (SVG, penanda aksi), respons token/rentang lama diabaikan");
    cek(/fetch\("\/api\/v2\/pantauan", \{ method: "POST"/.test(html) && /method: "DELETE"/.test(html) && /r\.status === 201 \|\| r\.status === 200\) && j\.ok/.test(html) && /Token BELUM dipantau/.test(html) && /else if \(h === "pantauan"\) await muatPantauan\(\)/.test(html) && /if \(n !== nomorPantauan\) return/.test(html),
      "index.html: Pantau (Cek CA & halaman Pantauan) memakai /api/v2/pantauan, berhasil/gagal dari jawaban server");
    // 3 Okt 2026: wallet bahaya / rugger (kv dompet_bahaya) — lencana merah ⛔ di Cek CA & daftar terpisah di tab Wallet; respons gabungan membawa `bahaya`
    cek(/function blokBahayaCek\(o\)/.test(html) && /blokBahayaCek\(o\); if \(bh\) hasil\.append\(bh\)/.test(html) && /class: "lencana bahaya" \}, "⛔ WALLET RUGGER"/.test(html), "index.html: Cek CA lencana merah ⛔ WALLET RUGGER tepat sesudah judul");
    cek(/id="walletBahayaDaftar"/.test(html) && /r\.bahaya \?\? \[\]/.test(html), "index.html: tab Wallet daftar wallet bahaya terpisah berlabel ⛔");
    const wgB = await panggil("GET", "/api/v2/wallet/gabung?filter=semua&chain=semua");
    cek(wgB.status === 200 && Array.isArray((wgB.j as { bahaya?: unknown }).bahaya), `/api/v2/wallet/gabung membawa bahaya[] (${JSON.stringify((wgB.j as { bahaya?: unknown }).bahaya)?.slice(0, 120)})`);
  } finally {
    bersihkanDataUji(tokenId, intiLama);
    await app.close();
  }

// SINTAKS SKRIP HALAMAN (12 Sep 2026: "const dl" ganda membuat seluruh UI kosong 1,5 jam tanpa pesan) — skrip inline index.html
// harus bisa di-parse; new vm.Script hanya mem-parse, tidak menjalankan.
{
  const { readFileSync } = await import("node:fs");
  const vm = await import("node:vm");
  const html = readFileSync(new URL("../dashboard/public/index.html", import.meta.url), "utf8");
  const skrip = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? "");
  if (skrip.length === 0) { gagal++; console.log("  ✗ index.html: tidak ada <script> inline"); }
  for (const [i, body] of skrip.entries()) { try { new vm.Script(body, { filename: `index.html#script${i}` }); } catch (err) { gagal++; console.log(`  ✗ index.html skrip #${i} gagal parse: ${String(err).slice(0, 200)}`); } }
  console.log(`  ✓ sintaks ${skrip.length} skrip inline index.html`);
}

  console.log(gagal ? `\nSELESAI: ${gagal} gagal` : "\nSELESAI: semua uji OK");
  process.exit(gagal ? 1 : 0);
})().catch((err) => { console.error("GAGAL uji dashboard:", String(err)); process.exit(1); });
