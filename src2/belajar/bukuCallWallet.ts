// BUKU CALL: WALLET & LABEL TOKEN (23 Sep 2026, perintah pemilik sesudah rangkuman Space Ponyin + temuan pemilik).
// MODE HANYA DATA — semua di sini MEREKAM, tidak membuka posisi. Tabel: migrasi 113.
//
//  A. Label token (sekali per CA, dekat call pertama):
//     - jenis NEW PAIR (umur < bukuCall.wallet.newPairJam) vs LANJUTAN
//     - global fee SOL per MC $10k (Ponyin: rendah = holder/volume buatan; BUKAN detektor rug). GMGN total_fee = satuan
//       NATIVE; market cap tidak dikirim token info → harga × circulating_supply; umur = creation_timestamp.
//     - KHUSUS new pair, cek holder (pemilik): dana dari Coinbase (KYC ketat → lebih aman), saldo native seragam
//       (satu orang), funder sama (bundle), supply per wallet ≤ 2 %.
//  B. Wallet "jual ke pengikut": beli 10..1 mnt SEBELUM call lalu jual 0..30 mnt SESUDAH. Berulang di ≥ 2–3 call
//     caller yang sama = wallet samping/tim caller (papanSamping).
//  C. Super Smart Wallet (nama dari pemilik): beli 15..2 mnt sebelum awal pump pada call yang tembus ≥ 2×; wallet yang
//     muncul di ≥ 2 runner berbeda dinilai ROI REALISASI (GMGN wallet stats), bukan win rate (Ponyin: win rate bisa
//     sengaja dirusak).
// Sumber: GMGN token_top_traders / token_holders (waktu pegang, realized_profit, native_transfer.name, native_balance,
// amount_percentage) dan token info (total_fee, open_timestamp, market_cap). Panggilan dibatasi per tick.
import { getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { fetchTokenInfo, fetchTopHoldersMentah, fetchTopTradersMentah, fetchWalletStats } from "../collectors/gmgnOpen.js";
import { logger } from "../util/logger.js";

const tunggu = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const DESIMAL_NATIVE: Record<string, number> = { solana: 9 };
const saldoNative = (chain: string, v: unknown): number | null => { const n = num(v); return n === null ? null : n / 10 ** (DESIMAL_NATIVE[chain] ?? 18); };
const RE_COINBASE = /coinbase/i;
const RE_CEX = /binance|okx|bybit|mexc|kucoin|gate|bitget|kraken|htx|huobi|crypto\.com|bitfinex|bitstamp|upbit|bithumb|backpack|robinhood|coinbase/i;

// ============================================================================
// Fungsi murni (diuji di uji-buku-call-wallet.ts)
// ============================================================================
export interface HolderMentah { address?: unknown; addr_type?: unknown; exchange?: unknown; amount_percentage?: unknown; native_balance?: unknown; native_transfer?: unknown }
export interface NilaiHolder {
  holderDicek: number; nCoinbase: number; nCexLain: number; nFunderSamaMaks: number; nSaldoSeragamMaks: number;
  maksSupplyPct: number | null; nLebih2pct: number; label: "bersih" | "curiga" | null; alasan: string[];
}

/** Cek holder NEW PAIR. Pool/kurva (addr_type ≠ 0 atau exchange terisi) dibuang. amount_percentage GMGN = pecahan (0,01 = 1 %). */
export function nilaiHolderNewPair(
  holders: HolderMentah[], chain: string,
  opt: { maksSupplyPct: number; minSaldoSeragam: number; minFunderSama: number },
): NilaiHolder {
  const w = holders.filter((h) => (num(h.addr_type) ?? 0) === 0 && !String(h.exchange ?? "").trim() && h.address);
  let nCoinbase = 0, nCexLain = 0, nLebih = 0, maks: number | null = null;
  const funder = new Map<string, number>(), saldo: number[] = [];
  for (const h of w) {
    const nt = (h.native_transfer ?? null) as { name?: unknown; from_address?: unknown } | null;
    const nama = String(nt?.name ?? "");
    if (RE_COINBASE.test(nama)) nCoinbase++;
    else if (RE_CEX.test(nama)) nCexLain++;
    else { const f = String(nt?.from_address ?? ""); if (f) funder.set(f, (funder.get(f) ?? 0) + 1); }
    const pct = (num(h.amount_percentage) ?? 0) * 100;
    if (maks === null || pct > maks) maks = pct;
    if (pct > opt.maksSupplyPct) nLebih++;
    const s = saldoNative(chain, h.native_balance);
    if (s !== null && s > 0.001) saldo.push(s);
  }
  // Saldo "identik": kelompok terbesar yang selisih relatifnya ≤ 0,5 % dari anggota pertama kelompok (urut naik).
  saldo.sort((a, b) => a - b);
  let nSeragam = saldo.length ? 1 : 0;
  for (let i = 0; i < saldo.length; i++) {
    let j = i; while (j + 1 < saldo.length && (saldo[j + 1]! - saldo[i]!) / saldo[i]! <= 0.005) j++;
    nSeragam = Math.max(nSeragam, j - i + 1);
  }
  const nFunderSamaMaks = Math.max(0, ...funder.values());
  const alasan: string[] = [];
  if (nLebih > 0) alasan.push(`${nLebih} wallet > ${opt.maksSupplyPct}% supply (maks ${maks?.toFixed(1)}%)`);
  if (nSeragam >= opt.minSaldoSeragam) alasan.push(`${nSeragam} holder saldo identik`);
  if (nFunderSamaMaks >= opt.minFunderSama) alasan.push(`${nFunderSamaMaks} holder didanai alamat yang sama`);
  return {
    holderDicek: w.length, nCoinbase, nCexLain, nFunderSamaMaks, nSaldoSeragamMaks: nSeragam, maksSupplyPct: maks, nLebih2pct: nLebih,
    label: w.length === 0 ? null : alasan.length ? "curiga" : "bersih", alasan,
  };
}

export interface TraderMentah {
  address?: unknown; start_holding_at?: unknown; end_holding_at?: unknown; last_active_timestamp?: unknown;
  history_bought_cost?: unknown; history_sold_income?: unknown; realized_profit?: unknown; buy_tx_count_cur?: unknown;
  sell_tx_count_cur?: unknown; amount_cur?: unknown; balance?: unknown; native_balance?: unknown; native_transfer?: unknown; addr_type?: unknown; exchange?: unknown;
}
export interface WalletTemuan {
  wallet: string; mulaiPegang: number | null; selesaiPegang: number | null; aktifTerakhir: number | null;
  beliUsd: number | null; jualUsd: number | null; profitRealisasiUsd: number | null; roiRealisasi: number | null;
  pegangMenit: number | null; masihPegang: number; nBeli: number | null; nJual: number | null;
  funderNama: string | null; funderAlamat: string | null; saldoNative: number | null;
}
const detikKeMs = (v: unknown): number | null => { const n = num(v); return n && n > 0 ? n * 1000 : null; };

export function keTemuan(t: TraderMentah, chain: string, nowMs: number): WalletTemuan {
  const mulai = detikKeMs(t.start_holding_at), selesai = detikKeMs(t.end_holding_at);
  const beli = num(t.history_bought_cost), profit = num(t.realized_profit);
  const bal = num(t.amount_cur) ?? num(t.balance) ?? 0;
  const nt = (t.native_transfer ?? null) as { name?: unknown; from_address?: unknown } | null;
  return {
    wallet: String(t.address), mulaiPegang: mulai, selesaiPegang: selesai, aktifTerakhir: detikKeMs(t.last_active_timestamp),
    beliUsd: beli, jualUsd: num(t.history_sold_income), profitRealisasiUsd: profit,
    roiRealisasi: beli && beli > 0 && profit !== null ? profit / beli : null,
    pegangMenit: mulai ? ((selesai ?? nowMs) - mulai) / 60_000 : null, masihPegang: bal > 0 ? 1 : 0,
    nBeli: num(t.buy_tx_count_cur), nJual: num(t.sell_tx_count_cur),
    funderNama: nt?.name ? String(nt.name) : null, funderAlamat: nt?.from_address ? String(nt.from_address) : null,
    saldoNative: saldoNative(chain, t.native_balance),
  };
}
const walletBiasa = (t: TraderMentah) => (num(t.addr_type) ?? 0) === 0 && !String(t.exchange ?? "").trim() && !!t.address;

/** B. Beli di [call − a, call − b] mnt DAN jual di [call, call + j] mnt (keluar penuh, atau aktif terakhir dengan ≥1 jual). */
export function cariPraCall(traders: TraderMentah[], chain: string, callMs: number, opt: { praCallMenit: [number, number]; jualSesudahMenit: number }, nowMs: number): WalletTemuan[] {
  const [a, b] = opt.praCallMenit, M = 60_000;
  return traders.filter(walletBiasa).map((t) => keTemuan(t, chain, nowMs)).filter((w) => {
    if (w.mulaiPegang === null || w.mulaiPegang < callMs - a * M || w.mulaiPegang > callMs - b * M) return false;
    const jual = w.selesaiPegang ?? ((w.nJual ?? 0) > 0 ? w.aktifTerakhir : null);
    return jual !== null && jual >= callMs && jual <= callMs + opt.jualSesudahMenit * M;
  });
}

/** C. Beli di [pump − a, pump − b] mnt (tanpa syarat jual — dinilai dari ROI realisasi & lama pegang). */
export function cariPraPump(traders: TraderMentah[], chain: string, pumpMs: number, opt: { praPumpMenit: [number, number] }, nowMs: number): WalletTemuan[] {
  const [a, b] = opt.praPumpMenit, M = 60_000;
  return traders.filter(walletBiasa).map((t) => keTemuan(t, chain, nowMs))
    .filter((w) => w.mulaiPegang !== null && w.mulaiPegang >= pumpMs - a * M && w.mulaiPegang <= pumpMs - b * M);
}

// ============================================================================
// Job buku-call-wallet (tiap 5 mnt)
// ============================================================================
interface Anggaran { sisa: number }
async function panggil<T>(ang: Anggaran, fn: () => Promise<T>): Promise<T | null> {
  if (ang.sisa <= 0) return null;
  ang.sisa--;
  try { return await fn(); } catch (err) { logger.warn({ err: String(err) }, "buku-call-wallet: panggilan GMGN gagal"); return null; } finally { await tunggu(getConfig().bukuCall.jedaGmgnMs); }
}

// Kandidat pra-pump (bagian C bukuCallWalletTick). Diekspor untuk uji EXPLAIN/kesetaraan (src2/alat/uji-lag-event-loop.ts).
// MIN(bc.pada) di daftar SELECT → SQLite mengambil kolom lain dari baris call PALING AWAL per CA.
// CROSS JOIN memaksa hasil (±1k baris) jadi loop luar; dulu SQLite memindai buku_call (180k) + subquery per baris = 98 dtk
// event loop berhenti (24 Sep 04:34). Sekarang ±70 ms.
// 4 Okt 2026 (lag event loop, server): NOT EXISTS berkorelasi menelusuri SEMUA baris buku_call ber-CA sama (CA populer
// degentape = ribuan baris) untuk tiap ±4,4 rb baris pump → 2,5–6,9 dtk tiap 5 mnt. Himpunan (chain, ca) yang sudah
// dicek pra_pump (±1,8 rb) kini dimaterialisasi SEKALI lalu dicocokkan lewat indeks otomatis — hasil sama, 2,8 dtk → 35 ms.
export const SQL_CALL_PRA_PUMP =
  `WITH sudah AS MATERIALIZED (SELECT DISTINCT b2.chain, b2.ca FROM buku_call_wallet_cek c JOIN buku_call b2 ON b2.id = c.call_id WHERE c.peran = 'pra_pump')
     SELECT bc.id, bc.caller, bc.chain, bc.ca, h.ts_mulai_pump pump, MIN(bc.pada) p0 FROM buku_call_hasil h CROSS JOIN buku_call bc ON bc.id = h.call_id
     WHERE h.ts_mulai_pump IS NOT NULL AND bc.chain IS NOT NULL AND h.ts_mulai_pump <= ?
       AND NOT EXISTS (SELECT 1 FROM sudah s WHERE s.chain = bc.chain AND s.ca = bc.ca)
     GROUP BY bc.chain, bc.ca ORDER BY pump DESC LIMIT 30`;

export async function bukuCallWalletTick(nowMs = Date.now()): Promise<{ token: number; praCall: number; praPump: number; ssw: number; panggilan: number }> {
  const cfgB = getConfig().bukuCall, cfg = cfgB.wallet;
  const out = { token: 0, praCall: 0, praPump: 0, ssw: 0, panggilan: 0 };
  if (!cfgB.aktif || !cfg.aktif) return out;
  const db = getDb();
  const ang: Anggaran = { sisa: cfg.maksPanggilanPerTick };
  const cacheTrader = new Map<string, TraderMentah[]>();
  const traderUntuk = async (chain: string, ca: string): Promise<TraderMentah[] | null> => {
    const k = `${chain}|${ca}`;
    if (cacheTrader.has(k)) return cacheTrader.get(k)!;
    const r = await panggil(ang, () => fetchTopTradersMentah(chain as Chain, ca, 100));
    if (r === null) return null;
    cacheTrader.set(k, r as TraderMentah[]);
    return r as TraderMentah[];
  };

  // ---- A. label token: CA baru dari CALL (bukan tape wallet degentape), call pertama ≤ 2 j lalu, belum dicek ----
  const tokenBaru = db.prepare(
    `SELECT bc.chain, bc.ca, MIN(bc.pada) p FROM buku_call bc
     WHERE bc.chain IS NOT NULL AND bc.pada >= ? AND bc.jenis_caller IN ('manusia','kol_teks')
       AND NOT EXISTS (SELECT 1 FROM buku_call_token t WHERE t.chain = bc.chain AND t.ca = bc.ca)
     GROUP BY bc.chain, bc.ca ORDER BY p DESC LIMIT 20`,
  ).all(nowMs - 2 * 3_600_000) as Array<{ chain: string; ca: string; p: number }>;
  const simpanToken = db.prepare(
    `INSERT OR REPLACE INTO buku_call_token (chain, ca, call_pertama_pada, dicek_pada, umur_menit_saat_call, jenis, mcap_usd, total_fee_native,
       fee_sol_per_10k, label_fee, holder_dicek, n_coinbase, n_cex_lain, n_funder_sama_maks, n_saldo_seragam_maks, maks_supply_pct, n_lebih_2pct,
       label_holder, alasan_holder)
     VALUES (@chain, @ca, @p, @now, @umur, @jenis, @mcap, @fee, @rasio, @labelFee, @hd, @cb, @cex, @fs, @ss, @maks, @lebih, @lh, @alasan)`,
  );
  const batasSisaToken = cfg.maksPanggilanPerTick - cfg.maksTokenPerTick * 2; // tiap token ≤ 2 panggilan (info + holder)
  for (const t of tokenBaru) {
    if (ang.sisa <= Math.max(0, batasSisaToken)) break;
    const info = await panggil(ang, () => fetchTokenInfo(t.chain as Chain, t.ca, 0));
    const raw = (info?.raw ?? {}) as Record<string, unknown>;
    const lahirS = num(raw.creation_timestamp) || num((raw.pool as Record<string, unknown> | undefined)?.creation_timestamp) || num(raw.open_timestamp);
    const umur = lahirS ? (t.p - lahirS * 1000) / 60_000 : null;
    const jenis = umur === null ? null : umur < cfg.newPairJam * 60 ? "new_pair" : "lanjutan";
    const mcap = info?.mcap ?? (info?.price && num(raw.circulating_supply) ? info.price * num(raw.circulating_supply)! : null);
    const feeNative = num(raw.total_fee);
    const rasio = t.chain === "solana" && feeNative !== null && mcap ? feeNative / (mcap / 10_000) : null;
    let nh: NilaiHolder | null = null;
    if (jenis === "new_pair") {
      const h = await panggil(ang, () => fetchTopHoldersMentah(t.chain as Chain, t.ca, 50));
      if (h) nh = nilaiHolderNewPair(h as HolderMentah[], t.chain, cfg);
    }
    simpanToken.run({
      chain: t.chain, ca: t.ca, p: t.p, now: nowMs, umur, jenis, mcap, fee: feeNative, rasio,
      labelFee: rasio === null ? null : rasio >= cfg.feeSolPer10kSehat ? "sehat" : "rendah",
      hd: nh?.holderDicek ?? null, cb: nh?.nCoinbase ?? null, cex: nh?.nCexLain ?? null, fs: nh?.nFunderSamaMaks ?? null,
      ss: nh?.nSaldoSeragamMaks ?? null, maks: nh?.maksSupplyPct ?? null, lebih: nh?.nLebih2pct ?? null, lh: nh?.label ?? null,
      alasan: nh ? nh.alasan.join("; ") || null : null,
    });
    out.token++;
  }

  const simpanWallet = db.prepare(
    `INSERT OR IGNORE INTO buku_call_wallet (call_id, caller, chain, ca, wallet, peran, mulai_pegang, selesai_pegang, aktif_terakhir, beli_usd,
       jual_usd, profit_realisasi_usd, roi_realisasi, pegang_menit, masih_pegang, n_beli, n_jual, funder_nama, funder_alamat, saldo_native, dicatat_pada)
     VALUES (@call_id, @caller, @chain, @ca, @wallet, @peran, @mulaiPegang, @selesaiPegang, @aktifTerakhir, @beliUsd, @jualUsd,
       @profitRealisasiUsd, @roiRealisasi, @pegangMenit, @masihPegang, @nBeli, @nJual, @funderNama, @funderAlamat, @saldoNative, @now)`,
  );
  const tandai = db.prepare(`INSERT OR REPLACE INTO buku_call_wallet_cek (call_id, peran, dicek_pada, n_trader, n_cocok) VALUES (?, ?, ?, ?, ?)`);

  // ---- B. pra-call: call manusia pertama di chat, umur 45 mnt..48 j (sesudah jendela jual 30 mnt selesai) ----
  const callPra = db.prepare(
    `SELECT bc.id, bc.caller, bc.chain, bc.ca, bc.pada FROM buku_call bc
     WHERE bc.pertama_di_chat = 1 AND bc.jenis_caller IN ('manusia','kol_teks') AND bc.chain IS NOT NULL AND bc.pada BETWEEN ? AND ?
       AND NOT EXISTS (SELECT 1 FROM buku_call_wallet_cek c WHERE c.call_id = bc.id AND c.peran = 'pra_call')
     ORDER BY bc.pada DESC LIMIT 30`,
  ).all(nowMs - 48 * 3_600_000, nowMs - (cfg.jualSesudahMenit + 15) * 60_000) as Array<{ id: number; caller: string; chain: string; ca: string; pada: number }>;
  for (const c of callPra) {
    const tr = await traderUntuk(c.chain, c.ca);
    if (tr === null) break;
    const temu = cariPraCall(tr, c.chain, c.pada, cfg, nowMs);
    db.transaction(() => {
      for (const w of temu) simpanWallet.run({ ...w, call_id: c.id, caller: c.caller, chain: c.chain, ca: c.ca, peran: "pra_call", now: nowMs });
      tandai.run(c.id, "pra_call", nowMs, tr.length, temu.length);
    })();
    out.praCall += temu.length;
  }

  // ---- C. pra-pump: call yang sudah punya ts_mulai_pump (sentuh 2×), sekali per CA (call paling awal) ----
  const callPump = db.prepare(SQL_CALL_PRA_PUMP).all(nowMs - 30 * 60_000) as Array<{ id: number; caller: string; chain: string; ca: string; pump: number }>;
  for (const c of callPump) {
    const tr = await traderUntuk(c.chain, c.ca);
    if (tr === null) break;
    const temu = cariPraPump(tr, c.chain, c.pump, cfg, nowMs);
    db.transaction(() => {
      for (const w of temu) simpanWallet.run({ ...w, call_id: c.id, caller: c.caller, chain: c.chain, ca: c.ca, peran: "pra_pump", now: nowMs });
      tandai.run(c.id, "pra_pump", nowMs, tr.length, temu.length);
    })();
    out.praPump += temu.length;
  }

  // ---- C2. statistik wallet kandidat SSW (≥ sswMinRunner runner berbeda), segarkan tiap 7 hari ----
  const kandSsw = db.prepare(
    `SELECT w.chain, w.wallet, COUNT(DISTINCT w.ca) n FROM buku_call_wallet w
     LEFT JOIN buku_call_ssw s ON s.chain = w.chain AND s.wallet = w.wallet
     WHERE w.peran = 'pra_pump' AND (s.wallet IS NULL OR s.dicek_pada < ?)
     GROUP BY w.chain, w.wallet HAVING n >= ? ORDER BY n DESC LIMIT 10`,
  ).all(nowMs - 7 * 86_400_000, cfg.sswMinRunner) as Array<{ chain: string; wallet: string; n: number }>;
  const simpanSsw = db.prepare(
    `INSERT OR REPLACE INTO buku_call_ssw (chain, wallet, dicek_pada, n_runner, winrate_pct, pnl_30h_usd, realisasi_usd, modal_usd,
       rasio_realisasi, pegang_rata_detik, tx_per_hari, saldo_native) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  for (const k of kandSsw) {
    if (ang.sisa <= 0) break;
    const st = await panggil(ang, () => fetchWalletStats(k.chain as Chain, k.wallet));
    const saldo = st ? saldoNative(k.chain, (st.raw as Record<string, unknown>).native_balance ?? (st.raw as Record<string, unknown>).balance) : null;
    simpanSsw.run(k.chain, k.wallet, nowMs, k.n, st?.winratePct ?? null, st?.pnl30dUsd ?? null, st?.realizedProfitUsd ?? null,
      st?.boughtCostUsd ?? null, st?.realizedPnlRatio ?? null, st?.avgHoldDetik ?? null, st?.txPerHari ?? null, saldo);
    out.ssw++;
  }
  out.panggilan = cfg.maksPanggilanPerTick - ang.sisa;
  if (out.token + out.praCall + out.praPump + out.ssw > 0) logger.info(out, "buku-call-wallet");
  return out;
}

// ============================================================================
// Laporan (Telegram)
// ============================================================================
const pct = (x: number | null | undefined, d = 0) => (x === null || x === undefined ? "?" : `${(x * 100).toFixed(d)}%`);

/** B. Wallet samping per caller: wallet pra-call yang berulang di ≥ minCall call BERBEDA dari caller yang sama. */
export function laporanSamping(sejakHari = 30, minCall = 2): string {
  const db = getDb();
  const rows = db.prepare(
    `SELECT caller, wallet, chain, COUNT(DISTINCT ca) n, SUM(COALESCE(profit_realisasi_usd,0)) profit
     FROM buku_call_wallet WHERE peran = 'pra_call' AND dicatat_pada >= ? GROUP BY caller, wallet HAVING n >= ? ORDER BY n DESC, profit DESC LIMIT 25`,
  ).all(Date.now() - sejakHari * 86_400_000, minCall) as Array<{ caller: string; wallet: string; chain: string; n: number; profit: number }>;
  const cek = db.prepare(`SELECT COUNT(*) n, SUM(n_cocok > 0) ada FROM buku_call_wallet_cek WHERE peran = 'pra_call' AND dicek_pada >= ?`).get(Date.now() - sejakHari * 86_400_000) as { n: number; ada: number | null };
  const kepala = `Wallet samping caller (${sejakHari} hari): beli 1–10 mnt sebelum call, jual ≤30 mnt sesudah, berulang ≥${minCall} call caller yang sama.\n` +
    `Call dicek ${cek.n}, yang punya ≥1 wallet pola ini ${cek.ada ?? 0}.`;
  if (!rows.length) return `${kepala}\nBelum ada wallet yang berulang.`;
  return [kepala, ...rows.map((r) => `• ${r.caller} ← ${r.wallet} [${r.chain}] ${r.n} call, profit realisasi $${r.profit.toFixed(0)}`)].join("\n");
}

/** C. Super Smart Wallet: wallet pra-pump di ≥ minRunner runner, urut jumlah runner lalu ROI realisasi per token. */
export function laporanSsw(minRunner = 2): string {
  const db = getDb();
  const rows = db.prepare(
    `SELECT w.chain, w.wallet, COUNT(DISTINCT w.ca) n, AVG(w.roi_realisasi) roi, AVG(w.pegang_menit) pegang, SUM(w.masih_pegang) hold,
            GROUP_CONCAT(DISTINCT w.caller) callers, s.winrate_pct wr, s.realisasi_usd real, s.rasio_realisasi rr, s.saldo_native saldo,
            (SELECT COUNT(*) FROM buku_call_wallet x WHERE x.wallet = w.wallet AND x.peran = 'pra_call') samping
     FROM buku_call_wallet w LEFT JOIN buku_call_ssw s ON s.chain = w.chain AND s.wallet = w.wallet
     WHERE w.peran = 'pra_pump' GROUP BY w.chain, w.wallet HAVING n >= ? ORDER BY n DESC, roi DESC LIMIT 25`,
  ).all(minRunner) as Array<{ chain: string; wallet: string; n: number; roi: number | null; pegang: number | null; hold: number; callers: string; wr: number | null; real: number | null; rr: number | null; saldo: number | null; samping: number }>;
  const total = db.prepare(`SELECT COUNT(*) n FROM buku_call_wallet_cek WHERE peran = 'pra_pump'`).get() as { n: number };
  const kepala = `Super Smart Wallet: beli 2–15 mnt sebelum pump di ≥${minRunner} runner (≥2×). Runner dicek: ${total.n}.\n` +
    `ROI = profit realisasi ÷ modal per token (rata-rata); 30h = GMGN 30 hari. ⚠ = juga muncul sebagai wallet pra-call (kemungkinan wallet samping).`;
  if (!rows.length) return `${kepala}\nBelum ada wallet di ≥${minRunner} runner.`;
  return [kepala, ...rows.map((r) =>
    `• ${r.wallet} [${r.chain}] ${r.n} runner, ROI ${pct(r.roi)}, pegang ${r.pegang?.toFixed(0) ?? "?"} mnt, masih pegang ${r.hold}` +
    ` · 30h: WR ${r.wr?.toFixed(0) ?? "?"}%, realisasi $${r.real?.toFixed(0) ?? "?"}, saldo ${r.saldo?.toFixed(1) ?? "?"}${r.samping ? " ⚠" : ""} · caller: ${r.callers}`)].join("\n");
}

/** Hasil call per jam WIB & hari (pengikut, 24 j) + ringkasan 5/15 mnt + label token (new pair / fee / holder). */
export function laporanJamDanLabel(sejakHari = 14, chain?: string): string {
  const db = getDb();
  const now = Date.now();
  const rows = db.prepare(
    `SELECT bc.pada, bc.chain, h.kelipatan_pengikut_24j k, h.puncak_24j p, h.puncak_5m p5, h.puncak_15m p15, t.jenis, t.label_fee, t.label_holder, t.n_coinbase
     FROM buku_call bc JOIN buku_call_hasil h ON h.call_id = bc.id LEFT JOIN buku_call_token t ON t.chain = bc.chain AND t.ca = bc.ca
     WHERE bc.pertama_di_chat = 1 AND bc.pada BETWEEN ? AND ? ${chain ? "AND bc.chain = ?" : ""}`,
  ).all(...[now - sejakHari * 86_400_000, now - 24 * 3_600_000, ...(chain ? [chain] : [])]) as Array<{ pada: number; chain: string; k: number | null; p: number | null; p5: number | null; p15: number | null; jenis: string | null; label_fee: string | null; label_holder: string | null; n_coinbase: number | null }>;
  if (!rows.length) return "Belum ada call berumur ≥ 24 jam yang dinilai.";
  const med = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
  const ringkas = (arr: typeof rows) => {
    const k = arr.map((r) => r.k).filter((x): x is number => x !== null), p = arr.map((r) => r.p).filter((x): x is number => x !== null);
    return `n=${arr.length} median pengikut ${med(k)?.toFixed(2) ?? "?"}x, ≥2x ${p.length ? ((p.filter((x) => x >= 2).length / p.length) * 100).toFixed(0) : "?"}%`;
  };
  const baris: string[] = [`Hasil call per waktu (${sejakHari} hari${chain ? `, ${chain}` : ""}, call pertama di chat, umur ≥ 24 j):`];
  const blokJam = [[0, 3], [3, 6], [6, 9], [9, 12], [12, 15], [15, 18], [18, 21], [21, 24]];
  const jamWib = (ms: number) => new Date(ms + 7 * 3_600_000).getUTCHours();
  for (const [a, b] of blokJam) { const arr = rows.filter((r) => { const j = jamWib(r.pada); return j >= a! && j < b!; }); if (arr.length) baris.push(`  ${String(a).padStart(2, "0")}–${String(b).padStart(2, "0")} WIB: ${ringkas(arr)}`); }
  const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  const hariWib = (ms: number) => new Date(ms + 7 * 3_600_000).getUTCDay();
  baris.push("Per hari:");
  for (let d = 0; d < 7; d++) { const arr = rows.filter((r) => hariWib(r.pada) === d); if (arr.length) baris.push(`  ${HARI[d]}: ${ringkas(arr)}`); }
  const p5 = rows.map((r) => r.p5).filter((x): x is number => x !== null), p15 = rows.map((r) => r.p15).filter((x): x is number => x !== null);
  baris.push(`5/15 mnt: median puncak 5 mnt ${med(p5)?.toFixed(2) ?? "?"}x (n=${p5.length}), 15 mnt ${med(p15)?.toFixed(2) ?? "?"}x (n=${p15.length})`);
  baris.push("Per label token:");
  const grup: Array<[string, (r: (typeof rows)[number]) => boolean]> = [
    ["new pair", (r) => r.jenis === "new_pair"], ["lanjutan", (r) => r.jenis === "lanjutan"],
    ["new pair · holder bersih", (r) => r.jenis === "new_pair" && r.label_holder === "bersih"],
    ["new pair · holder curiga", (r) => r.jenis === "new_pair" && r.label_holder === "curiga"],
    ["new pair · ada dana Coinbase", (r) => r.jenis === "new_pair" && (r.n_coinbase ?? 0) > 0],
    ["fee ≥0,8 SOL/$10k MC", (r) => r.label_fee === "sehat"], ["fee rendah", (r) => r.label_fee === "rendah"],
  ];
  for (const [nama, f] of grup) { const arr = rows.filter(f); if (arr.length) baris.push(`  ${nama}: ${ringkas(arr)}`); }
  return baris.join("\n");
}
