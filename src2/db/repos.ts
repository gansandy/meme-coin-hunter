import { getDb, kvDel, kvGetJson, kvSetJson } from "./database.js";

// ---------- Tipe baris ----------
export interface TokenRow {
  id: number;
  chain: string;
  address: string;
  pair_address: string | null;
  symbol: string | null;
  name: string | null;
  first_seen_at: number;
  last_updated_at: number;
  pair_created_at: number | null;
  price_usd: number | null;
  mcap_usd: number | null;
  liquidity_usd: number | null;
  vol24h_usd: number | null;
  vol1h_usd: number | null;
  buys1h: number | null;
  sells1h: number | null;
  buys24h: number | null;
  sells24h: number | null;
  holder_count: number | null;
  source: string | null;
  status: string;
  reject_reason: string | null;
  security_json: string | null;
  holders_json: string | null;
  narrative_tags: string | null;
  last_score: number | null;
  last_scored_at: number | null;
  gmgn_json: string | null;
}

export function setTokenGmgn(id: number, gmgnJson: string): void {
  getDb().prepare("UPDATE tokens SET gmgn_json = ? WHERE id = ?").run(gmgnJson, id);
}

/** Harga (+ likuiditas/holder bila ada) dari sumber cadangan GMGN bila DexScreener tidak mengenal pair-nya. */
export function setTokenPrice(id: number, priceUsd: number, ts = Date.now(), liquidityUsd?: number | null, holderCount?: number | null): void {
  getDb().prepare("UPDATE tokens SET price_usd = ?, last_updated_at = ? WHERE id = ?").run(priceUsd, ts, id);
  if (liquidityUsd !== undefined && liquidityUsd !== null) getDb().prepare("UPDATE tokens SET liquidity_usd = ? WHERE id = ?").run(liquidityUsd, id);
  if (holderCount !== undefined && holderCount !== null) getDb().prepare("UPDATE tokens SET holder_count = ? WHERE id = ?").run(holderCount, id);
}

export interface ProposalRow {
  id: number;
  token_id: number;
  created_at: number;
  score: number;
  checklist_json: string;
  risk_flags: string | null;
  thesis: string | null;
  plan_json: string;
  status: string;
  decided_at: number | null;
  telegram_msg_id: number | null;
}

export interface PositionRow {
  id: number;
  token_id: number;
  proposal_id: number | null;
  opened_at: number;
  closed_at: number | null;
  status: string;
  capital_usd: number;
  invested_usd: number;
  tokens_qty: number;
  avg_entry_price: number | null;
  realized_pnl_usd: number;
  sl_price: number | null;
  sl_pct: number | null;
  tp_json: string | null;
  trailing_pct: number | null;
  highest_price: number | null;
  close_reason: string | null;
  progression_step: number;
}

export interface OrderRow {
  id: number;
  position_id: number;
  kind: string;
  rung_label: string | null;
  status: string;
  side: string;
  target_price: number | null;
  usd_amount: number | null;
  sell_fraction: number | null;
  created_at: number;
  expires_at: number | null;
  filled_at: number | null;
}

export interface NarrativeRow {
  id: number;
  keyword: string;
  heat: number;
  created_at: number;
  last_boost_at: number;
  expires_at: number;
  source: string | null;
  manual: number;
}

// ---------- Tokens ----------
export interface TokenUpsert {
  chain: string;
  address: string;
  pairAddress?: string | null;
  symbol?: string | null;
  name?: string | null;
  pairCreatedAt?: number | null;
  priceUsd?: number | null;
  mcapUsd?: number | null;
  liquidityUsd?: number | null;
  vol24hUsd?: number | null;
  vol1hUsd?: number | null;
  buys1h?: number | null;
  sells1h?: number | null;
  buys24h?: number | null;
  sells24h?: number | null;
  holderCount?: number | null;
  source?: string | null;
}

// Alamat EVM (bsc/base) tidak case-sensitive — normalkan ke huruf kecil agar
// token yang sama tidak tercatat dobel. Solana (base58) case-sensitive, biarkan.
export function normalizeAddress(chain: string, address: string): string {
  return chain === "solana" ? address : address.toLowerCase();
}

// Token spam menamai diri dengan ratusan ticker sekaligus (keyword stuffing) —
// potong di pintu masuk supaya tidak merusak tampilan, narasi, dan DB.
function bersihkanNama(v: string | null | undefined, maks: number): string | null {
  if (!v) return null;
  const bersih = v.replace(/[\u0000-\u001f]/g, "").trim();
  return bersih.length > maks ? bersih.slice(0, maks) + "…" : bersih;
}

// ============================================================================
// PENJAGA HARGA (user 5 Sep 2026 19:10: "umpan harga rusak tidak boleh terjadi saat live"). Kasus
// $SAYSLOP: DexScreener tiba-tiba melaporkan 5e-24 (dari 0,0018) padahal likuiditas tetap $1,7 jt →
// pemantau mengira rug −100% dan menjual dalam 44 dtk. Aturan: harga baru yang melonjak > 3× (naik
// atau turun) dari harga ≤ 10 mnt sebelumnya TIDAK langsung dipakai — ditahan sebagai "ragu"
// (kv harga_ragu_<id>) sampai (a) dikonfirmasi sumber independen (candle GMGN, oleh pemantau
// posisi), atau (b) bertahan ≥ 3 pembacaan selama ≥ 90 dtk (gerakan nyata), atau (c) ditolak GMGN →
// diabaikan selama ditolakSampai. Berlaku untuk SEMUA jalur upsert (pantau posisi, refresh panas,
// sapuan) karena diletakkan di lapisan DB.
// ============================================================================
export interface HargaRagu { harga: number; sisi: "naik" | "turun"; n: number; sejak: number; ditolakOleh?: string; ditolakSampai?: number }

function saringLonjakanHarga(t: TokenUpsert): TokenUpsert {
  if (!t.priceUsd || t.priceUsd <= 0) return t;
  // Harga Arc dari radar on-chain (sqrtPrice pool, arcRadar.ts) = sumber independen, bukan umpan DexScreener yang bisa rusak;
  // runner Arc memang bisa 5× dalam 15 menit (16 Sep 2026) — jangan ditahan sebagai "harga ragu"
  if (t.chain === "arc" && (t.source ?? "").startsWith("arc-")) return t;
  const prev = getDb().prepare("SELECT id, price_usd, liquidity_usd, last_updated_at FROM tokens WHERE chain = ? AND address = ?").get(t.chain, t.address) as
    | { id: number; price_usd: number | null; liquidity_usd: number | null; last_updated_at: number | null }
    | undefined;
  if (!prev || !prev.price_usd || prev.price_usd <= 0) return t;
  const now = Date.now();
  const kunci = `harga_ragu_${prev.id}`;
  const rasio = t.priceUsd / prev.price_usd;
  const adaPosisi = getDb().prepare("SELECT 1 FROM positions WHERE token_id = ? AND status = 'OPEN' LIMIT 1").get(prev.id) !== undefined;
  // Token TANPA posisi: hanya dijaga bila harga tersimpan masih segar (≤ 10 mnt) — token lama yang
  // dibaca lagi memang bisa jauh berbeda. Token DENGAN posisi terbuka: dijaga SELALU (restart bot
  // > 10 mnt / DexScreener bisu tidak boleh membuka celah — tinjauan silang 5 Sep 20:40).
  const segar = (prev.last_updated_at ?? 0) > now - 10 * 60_000;
  let ragu = kvGetJson<HargaRagu | null>(kunci, null);
  if ((!segar && !adaPosisi) || (rasio >= 1 / 3 && rasio <= 3)) {
    if (ragu) kvDel(kunci);
    return t;
  }
  const sisi: "naik" | "turun" = rasio > 3 ? "naik" : "turun";
  // KOROBORASI LIKUIDITAS: gerakan harga nyata di pool produk-konstan mengubah likuiditas USD searah
  // dan SEBANDING (≈ akar rasio harga: −67% harga → likuiditas ≈ 58%; 4× → ≈ 2×). Harga hancur
  // dengan likuiditas utuh ($SAYSLOP) = umpan rusak; likuiditas turun 45% tapi harga "1e-20×" juga
  // bukan gerakan nyata (rasio tidak sebanding, toleransi 3×). Bila sebanding, terima langsung —
  // termasuk yang tadinya ditolak (rug betulan tidak boleh tertahan).
  const liqPrev = prev.liquidity_usd ?? 0;
  const liqBaru = t.liquidityUsd ?? 0;
  const liqRasio = liqPrev > 0 && liqBaru > 0 ? liqBaru / liqPrev : null;
  const korob = liqRasio !== null
    && (sisi === "turun" ? liqRasio < 0.8 : liqRasio > 1.2)
    && Math.abs(Math.log(liqRasio) - 0.5 * Math.log(rasio)) < Math.log(3);
  if (korob) {
    if (ragu) kvDel(kunci);
    return t;
  }
  // Penolakan sumber independen yang sudah kedaluwarsa pada token tanpa posisi → mulai lagi dari awal
  // (agar data penemuan tidak beku selamanya); token berposisi diselesaikan ulang oleh penjagaHarga.
  if (ragu && !adaPosisi && ragu.ditolakSampai && ragu.ditolakSampai < now) ragu = { harga: ragu.harga, sisi: ragu.sisi, n: 0, sejak: now };
  const baru: HargaRagu = ragu && ragu.sisi === sisi ? { ...ragu, harga: t.priceUsd, n: ragu.n + 1 } : { harga: t.priceUsd, sisi, n: 1, sejak: now };
  // Tanpa posisi terbuka: terima sendiri setelah bertahan ≥ 3 pembacaan selama ≥ 90 dtk (token
  // penemuan/pantauan tidak boleh beku selamanya; pembukaan posisi tetap dijaga last look di
  // bukaPosisiUji). Dengan posisi terbuka: HANYA lewat koroborasi likuiditas atau sumber independen
  // (dagang/penjagaHarga.ts) — tidak pernah sendiri.
  if (!adaPosisi && !baru.ditolakOleh && baru.n >= 3 && now - baru.sejak >= 90_000) {
    kvDel(kunci);
    return t;
  }
  kvSetJson(kunci, baru);
  return { ...t, priceUsd: undefined, mcapUsd: undefined }; // harga lama dipertahankan
}

export function upsertToken(t: TokenUpsert): TokenRow {
  const db = getDb();
  const now = Date.now();
  t = {
    ...t,
    address: normalizeAddress(t.chain, t.address),
    symbol: bersihkanNama(t.symbol, 24),
    name: bersihkanNama(t.name, 64),
  };
  t = saringLonjakanHarga(t);
  db.prepare(
    `INSERT INTO tokens (chain, address, pair_address, symbol, name, first_seen_at, last_updated_at,
       pair_created_at, price_usd, mcap_usd, liquidity_usd, vol24h_usd, vol1h_usd,
       buys1h, sells1h, buys24h, sells24h, holder_count, source)
     VALUES (@chain, @address, @pairAddress, @symbol, @name, @now, @now,
       @pairCreatedAt, @priceUsd, @mcapUsd, @liquidityUsd, @vol24hUsd, @vol1hUsd,
       @buys1h, @sells1h, @buys24h, @sells24h, @holderCount, @source)
     ON CONFLICT(chain, address) DO UPDATE SET
       pair_address = COALESCE(excluded.pair_address, pair_address),
       symbol = COALESCE(excluded.symbol, symbol),
       name = COALESCE(excluded.name, name),
       last_updated_at = excluded.last_updated_at,
       pair_created_at = COALESCE(excluded.pair_created_at, pair_created_at),
       price_usd = COALESCE(excluded.price_usd, price_usd),
       mcap_usd = COALESCE(excluded.mcap_usd, mcap_usd),
       liquidity_usd = COALESCE(excluded.liquidity_usd, liquidity_usd),
       vol24h_usd = COALESCE(excluded.vol24h_usd, vol24h_usd),
       vol1h_usd = COALESCE(excluded.vol1h_usd, vol1h_usd),
       buys1h = COALESCE(excluded.buys1h, buys1h),
       sells1h = COALESCE(excluded.sells1h, sells1h),
       buys24h = COALESCE(excluded.buys24h, buys24h),
       sells24h = COALESCE(excluded.sells24h, sells24h),
       holder_count = COALESCE(excluded.holder_count, holder_count)`,
  ).run({
    chain: t.chain,
    address: t.address,
    pairAddress: t.pairAddress ?? null,
    symbol: t.symbol ?? null,
    name: t.name ?? null,
    now,
    pairCreatedAt: t.pairCreatedAt ?? null,
    priceUsd: t.priceUsd ?? null,
    mcapUsd: t.mcapUsd ?? null,
    liquidityUsd: t.liquidityUsd ?? null,
    vol24hUsd: t.vol24hUsd ?? null,
    vol1hUsd: t.vol1hUsd ?? null,
    buys1h: t.buys1h ?? null,
    sells1h: t.sells1h ?? null,
    buys24h: t.buys24h ?? null,
    sells24h: t.sells24h ?? null,
    holderCount: t.holderCount ?? null,
    source: t.source ?? null,
  });
  return getTokenByAddress(t.chain, t.address)!;
}

export function getTokenByAddress(chain: string, address: string): TokenRow | undefined {
  return getDb()
    .prepare("SELECT * FROM tokens WHERE chain = ? AND address = ?")
    .get(chain, normalizeAddress(chain, address)) as TokenRow | undefined;
}

export function getTokenById(id: number): TokenRow | undefined {
  return getDb().prepare("SELECT * FROM tokens WHERE id = ?").get(id) as TokenRow | undefined;
}

export function setTokenStatus(id: number, status: string, rejectReason?: string): void {
  getDb()
    .prepare("UPDATE tokens SET status = ?, reject_reason = COALESCE(?, reject_reason) WHERE id = ?")
    .run(status, rejectReason ?? null, id);
}

export function setTokenSecurity(id: number, securityJson: string): void {
  getDb().prepare("UPDATE tokens SET security_json = ? WHERE id = ?").run(securityJson, id);
}

export function setTokenHolders(id: number, holdersJson: string, holderCount?: number | null): void {
  getDb()
    .prepare("UPDATE tokens SET holders_json = ?, holder_count = COALESCE(?, holder_count) WHERE id = ?")
    .run(holdersJson, holderCount ?? null, id);
}

export function setTokenScore(id: number, score: number): void {
  getDb()
    .prepare("UPDATE tokens SET last_score = ?, last_scored_at = ? WHERE id = ?")
    .run(score, Date.now(), id);
}

export function setNarrativeHeat(keyword: string, heat: number, ttlMs: number, source: string): void {
  const now = Date.now();
  getDb()
    .prepare(
      `INSERT INTO narratives (keyword, heat, created_at, last_boost_at, expires_at, source, manual)
       VALUES (?, ?, ?, ?, ?, ?, 0)
       ON CONFLICT(keyword) DO UPDATE SET
         heat = excluded.heat,
         last_boost_at = excluded.last_boost_at,
         expires_at = excluded.expires_at`,
    )
    .run(keyword.toLowerCase(), heat, now, now, now + ttlMs, source);
}

export function setTokenNarrativeTags(id: number, tags: string[]): void {
  getDb().prepare("UPDATE tokens SET narrative_tags = ? WHERE id = ?").run(JSON.stringify(tags), id);
}

export function listTokensByStatus(status: string, limit = 50): TokenRow[] {
  return getDb()
    .prepare("SELECT * FROM tokens WHERE status = ? ORDER BY last_updated_at DESC LIMIT ?")
    .all(status, limit) as TokenRow[];
}

export function listRecentTokens(limit = 100): TokenRow[] {
  return getDb()
    .prepare("SELECT * FROM tokens ORDER BY last_updated_at DESC LIMIT ?")
    .all(limit) as TokenRow[];
}

// ---------- Snapshots ----------
export function insertSnapshot(tokenId: number, s: {
  priceUsd?: number | null;
  mcapUsd?: number | null;
  liquidityUsd?: number | null;
  vol24hUsd?: number | null;
  holderCount?: number | null;
  vol1hUsd?: number | null;
  buys1h?: number | null;
  sells1h?: number | null;
}): void {
  getDb()
    .prepare(
      `INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd, vol24h_usd, holder_count, vol1h_usd, buys1h, sells1h)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(tokenId, Date.now(), s.priceUsd ?? null, s.mcapUsd ?? null, s.liquidityUsd ?? null, s.vol24hUsd ?? null, s.holderCount ?? null, s.vol1hUsd ?? null, s.buys1h ?? null, s.sells1h ?? null);
}

export interface SnapshotRow {
  ts: number;
  price_usd: number | null;
  mcap_usd: number | null;
  liquidity_usd: number | null;
  vol24h_usd: number | null;
  holder_count: number | null;
  vol1h_usd: number | null;
  buys1h: number | null;
  sells1h: number | null;
}

export function getSnapshots(tokenId: number, sinceMs: number): SnapshotRow[] {
  return getDb()
    .prepare(
      "SELECT ts, price_usd, mcap_usd, liquidity_usd, vol24h_usd, holder_count, vol1h_usd, buys1h, sells1h FROM token_snapshots WHERE token_id = ? AND ts >= ? ORDER BY ts",
    )
    .all(tokenId, sinceMs) as SnapshotRow[];
}

// ---------- Narratives ----------
export function upsertNarrative(keyword: string, opts: { heat?: number; ttlMs: number; source?: string; manual?: boolean }): void {
  const now = Date.now();
  getDb()
    .prepare(
      `INSERT INTO narratives (keyword, heat, created_at, last_boost_at, expires_at, source, manual)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(keyword) DO UPDATE SET
         heat = heat + excluded.heat,
         last_boost_at = excluded.last_boost_at,
         expires_at = MAX(expires_at, excluded.expires_at)`,
    )
    .run(keyword.toLowerCase(), opts.heat ?? 1, now, now, now + opts.ttlMs, opts.source ?? null, opts.manual ? 1 : 0);
}

export function listActiveNarratives(): NarrativeRow[] {
  return getDb()
    .prepare("SELECT * FROM narratives WHERE expires_at > ? ORDER BY heat DESC")
    .all(Date.now()) as NarrativeRow[];
}

// Berapa token BERBEDA yang memakai kata ini di simbol/namanya?
// Dipakai untuk memisahkan NARASI (banyak yang meniru) dari sekadar NAMA satu token.
//
// Dihitung per KATA UTUH, bukan potongan huruf. Kalau pakai LIKE '%rat%', maka
// "ratrace", "strategy", dan "pirate" ikut terhitung sebagai narasi "rat" —
// angkanya jadi menggelembung dan kata sampah lolos gerbang.
// Seluruh peta frekuensi dibangun sekali lalu dipakai ulang beberapa menit.
let petaKata: Map<string, number> | null = null;
let petaDibuatPada = 0;

export function countTokensWithKeyword(keyword: string): number {
  if (!petaKata || Date.now() - petaDibuatPada > 5 * 60_000) {
    const rows = getDb().prepare("SELECT symbol, name FROM tokens").all() as Array<{
      symbol: string | null;
      name: string | null;
    }>;
    const peta = new Map<string, number>();
    for (const r of rows) {
      const teks = `${r.symbol ?? ""} ${r.name ?? ""}`.toLowerCase();
      if (teks.length > 60) continue; // nama spam (ratusan ticker) tidak dihitung
      const kata = new Set(teks.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/));
      for (const w of kata) if (w.length >= 2) peta.set(w, (peta.get(w) ?? 0) + 1);
    }
    petaKata = peta;
    petaDibuatPada = Date.now();
  }
  return petaKata.get(keyword.toLowerCase()) ?? 0;
}

export function deleteNarrative(keyword: string): boolean {
  const res = getDb().prepare("DELETE FROM narratives WHERE keyword = ?").run(keyword.toLowerCase());
  return res.changes > 0;
}

export function deleteExpiredNarratives(): number {
  const res = getDb().prepare("DELETE FROM narratives WHERE expires_at <= ? AND manual = 0").run(Date.now());
  return res.changes;
}

// ---------- Token Guru (bahan belajar dari call influencer yang profit) ----------
export interface GuruRow {
  id: number;
  chain: string;
  address: string;
  symbol: string | null;
  caller: string | null;
  perkalian_klaim: number | null;
  catatan: string | null;
  ditambahkan_pada: number;
  dianalisa_pada: number | null;
  status: string;
  pesan_gagal: string | null;
  laporan_json: string | null;
}

export function tambahGuru(g: {
  chain: string;
  address: string;
  caller?: string | null;
  perkalianKlaim?: number | null;
  catatan?: string | null;
}): number {
  const res = getDb()
    .prepare(
      `INSERT INTO guru_token (chain, address, caller, perkalian_klaim, catatan, ditambahkan_pada, status)
       VALUES (?, ?, ?, ?, ?, ?, 'MENUNGGU')
       ON CONFLICT(chain, address) DO UPDATE SET
         caller = COALESCE(excluded.caller, caller),
         perkalian_klaim = COALESCE(excluded.perkalian_klaim, perkalian_klaim),
         catatan = COALESCE(excluded.catatan, catatan)`,
    )
    .run(
      g.chain,
      normalizeAddress(g.chain, g.address),
      g.caller ?? null,
      g.perkalianKlaim ?? null,
      g.catatan ?? null,
      Date.now(),
    );
  if (res.lastInsertRowid) return Number(res.lastInsertRowid);
  const row = getDb()
    .prepare("SELECT id FROM guru_token WHERE chain = ? AND address = ?")
    .get(g.chain, normalizeAddress(g.chain, g.address)) as { id: number } | undefined;
  return row?.id ?? 0;
}

export function listGuru(): GuruRow[] {
  return getDb().prepare("SELECT * FROM guru_token ORDER BY ditambahkan_pada DESC").all() as GuruRow[];
}

export function getGuru(id: number): GuruRow | undefined {
  return getDb().prepare("SELECT * FROM guru_token WHERE id = ?").get(id) as GuruRow | undefined;
}

export function listGuruMenunggu(): GuruRow[] {
  return getDb().prepare("SELECT * FROM guru_token WHERE status = 'MENUNGGU'").all() as GuruRow[];
}

export function simpanLaporanGuru(
  id: number,
  status: "SELESAI" | "GAGAL",
  laporan: unknown,
  pesanGagal?: string,
): void {
  getDb()
    .prepare(
      "UPDATE guru_token SET status = ?, dianalisa_pada = ?, laporan_json = ?, pesan_gagal = ?, symbol = COALESCE(?, symbol) WHERE id = ?",
    )
    .run(
      status,
      Date.now(),
      laporan ? JSON.stringify(laporan) : null,
      pesanGagal ?? null,
      (laporan as { symbol?: string } | null)?.symbol ?? null,
      id,
    );
}

export function hapusGuru(id: number): boolean {
  getDb().prepare("DELETE FROM guru_wallet WHERE guru_token_id = ?").run(id);
  return getDb().prepare("DELETE FROM guru_token WHERE id = ?").run(id).changes > 0;
}

export function catatGuruWallet(w: {
  chain: string;
  address: string;
  guruTokenId: number;
  beliUsd?: number | null;
  profitUsd?: number | null;
  masihHold?: boolean;
  urutan?: number | null;
}): void {
  getDb()
    .prepare(
      `INSERT INTO guru_wallet (chain, address, guru_token_id, beli_usd, profit_usd, masih_hold, urutan_masuk, dicatat_pada)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(chain, address, guru_token_id) DO UPDATE SET
         beli_usd = excluded.beli_usd,
         profit_usd = excluded.profit_usd,
         masih_hold = excluded.masih_hold,
         urutan_masuk = excluded.urutan_masuk`,
    )
    .run(
      w.chain,
      normalizeAddress(w.chain, w.address),
      w.guruTokenId,
      w.beliUsd ?? null,
      w.profitUsd ?? null,
      w.masihHold ? 1 : 0,
      w.urutan ?? null,
      Date.now(),
    );
}

// Wallet yang muncul di BANYAK token guru — kandidat wallet influencer / smart money
export interface WalletBerulang {
  chain: string;
  address: string;
  jumlahToken: number;
  totalProfitUsd: number;
  simbol: string;
}

export function walletBerulangGuru(minToken = 2): WalletBerulang[] {
  return getDb()
    .prepare(
      `SELECT w.chain, w.address,
              COUNT(DISTINCT w.guru_token_id) jumlahToken,
              COALESCE(SUM(w.profit_usd), 0) totalProfitUsd,
              GROUP_CONCAT(DISTINCT g.symbol) simbol
       FROM guru_wallet w JOIN guru_token g ON g.id = w.guru_token_id
       GROUP BY w.chain, w.address
       HAVING jumlahToken >= ?
       ORDER BY jumlahToken DESC, totalProfitUsd DESC`,
    )
    .all(minToken) as WalletBerulang[];
}

// ---------- Proposals ----------
export function insertProposal(p: {
  tokenId: number;
  score: number;
  checklist: unknown;
  riskFlags: string[];
  thesis: string;
  plan: unknown;
  status: string;
}): ProposalRow {
  const res = getDb()
    .prepare(
      `INSERT INTO proposals (token_id, created_at, score, checklist_json, risk_flags, thesis, plan_json, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(p.tokenId, Date.now(), p.score, JSON.stringify(p.checklist), JSON.stringify(p.riskFlags), p.thesis, JSON.stringify(p.plan), p.status);
  return getProposal(Number(res.lastInsertRowid))!;
}

export function getProposal(id: number): ProposalRow | undefined {
  return getDb().prepare("SELECT * FROM proposals WHERE id = ?").get(id) as ProposalRow | undefined;
}

export function setProposalStatus(id: number, status: string): void {
  getDb().prepare("UPDATE proposals SET status = ?, decided_at = ? WHERE id = ?").run(status, Date.now(), id);
}

export function setProposalTelegramMsg(id: number, msgId: number): void {
  getDb().prepare("UPDATE proposals SET telegram_msg_id = ? WHERE id = ?").run(msgId, id);
}

export function countProposalsSince(sinceMs: number): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS n FROM proposals WHERE created_at >= ?")
    .get(sinceMs) as { n: number };
  return row.n;
}

export function hasActiveProposalForToken(tokenId: number): boolean {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS n FROM proposals WHERE token_id = ? AND status IN ('PENDING','APPROVED','AUTO')")
    .get(tokenId) as { n: number };
  return row.n > 0;
}

export function listRecentProposals(limit = 10): ProposalRow[] {
  return getDb()
    .prepare("SELECT * FROM proposals ORDER BY created_at DESC LIMIT ?")
    .all(limit) as ProposalRow[];
}

export function expireOldPendingProposals(maxAgeMs: number): ProposalRow[] {
  const cutoff = Date.now() - maxAgeMs;
  const rows = getDb()
    .prepare("SELECT * FROM proposals WHERE status = 'PENDING' AND created_at < ?")
    .all(cutoff) as ProposalRow[];
  for (const r of rows) setProposalStatus(r.id, "EXPIRED");
  return rows;
}

// ---------- Positions ----------
export function insertPosition(p: {
  tokenId: number;
  proposalId: number | null;
  capitalUsd: number;
  slPct: number | null;
  tpJson: string | null;
  trailingPct: number | null;
  progressionStep: number;
}): PositionRow {
  const res = getDb()
    .prepare(
      `INSERT INTO positions (token_id, proposal_id, opened_at, status, capital_usd, sl_pct, tp_json, trailing_pct, progression_step)
       VALUES (?, ?, ?, 'OPEN', ?, ?, ?, ?, ?)`,
    )
    .run(p.tokenId, p.proposalId, Date.now(), p.capitalUsd, p.slPct, p.tpJson, p.trailingPct, p.progressionStep);
  return getPosition(Number(res.lastInsertRowid))!;
}

export function getPosition(id: number): PositionRow | undefined {
  return getDb().prepare("SELECT * FROM positions WHERE id = ?").get(id) as PositionRow | undefined;
}

export function listOpenPositions(): PositionRow[] {
  return getDb().prepare("SELECT * FROM positions WHERE status = 'OPEN' ORDER BY opened_at").all() as PositionRow[];
}

export function listClosedPositions(limit = 50): PositionRow[] {
  return getDb()
    .prepare("SELECT * FROM positions WHERE status != 'OPEN' ORDER BY closed_at DESC LIMIT ?")
    .all(limit) as PositionRow[];
}

export function updatePositionAfterBuy(id: number, investedUsd: number, tokensQty: number, avgEntry: number, slPrice: number | null): void {
  getDb()
    .prepare(
      "UPDATE positions SET invested_usd = ?, tokens_qty = ?, avg_entry_price = ?, sl_price = ? WHERE id = ?",
    )
    .run(investedUsd, tokensQty, avgEntry, slPrice, id);
}

export function updatePositionAfterSell(id: number, tokensQty: number, realizedPnl: number): void {
  getDb()
    .prepare("UPDATE positions SET tokens_qty = ?, realized_pnl_usd = ? WHERE id = ?")
    .run(tokensQty, realizedPnl, id);
}

export function updatePositionHighestPrice(id: number, price: number): void {
  getDb().prepare("UPDATE positions SET highest_price = ? WHERE id = ?").run(price, id);
}

export function updatePositionSl(id: number, slPrice: number | null): void {
  getDb().prepare("UPDATE positions SET sl_price = ? WHERE id = ?").run(slPrice, id);
}

export function updatePositionTp(id: number, tpJson: string): void {
  getDb().prepare("UPDATE positions SET tp_json = ? WHERE id = ?").run(tpJson, id);
}

/** Batalkan posisi dari statistik (mis. terjual di harga tick glitch) — status CANCELLED, PnL tidak dihitung. */
export function batalkanPosisi(id: number, alasan: string): boolean {
  const p = getPosition(id);
  if (!p) return false;
  getDb()
    .prepare("UPDATE positions SET status = 'CANCELLED', closed_at = COALESCE(closed_at, ?), close_reason = ? WHERE id = ?")
    .run(Date.now(), `DIBATALKAN: ${alasan} (sebelumnya ${p.status}${p.close_reason ? " — " + p.close_reason : ""})`, id);
  return true;
}

export function closePosition(id: number, status: "CLOSED" | "RUG", reason: string): void {
  getDb()
    .prepare("UPDATE positions SET status = ?, closed_at = ?, close_reason = ? WHERE id = ?")
    .run(status, Date.now(), reason, id);
}

// ---------- Orders ----------
export function insertOrder(o: {
  positionId: number;
  kind: string;
  rungLabel: string | null;
  side: "BUY" | "SELL";
  targetPrice: number | null;
  usdAmount: number | null;
  sellFraction: number | null;
  expiresAt: number | null;
}): OrderRow {
  const res = getDb()
    .prepare(
      `INSERT INTO orders (position_id, kind, rung_label, side, target_price, usd_amount, sell_fraction, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(o.positionId, o.kind, o.rungLabel, o.side, o.targetPrice, o.usdAmount, o.sellFraction, Date.now(), o.expiresAt);
  return getOrder(Number(res.lastInsertRowid))!;
}

export function getOrder(id: number): OrderRow | undefined {
  return getDb().prepare("SELECT * FROM orders WHERE id = ?").get(id) as OrderRow | undefined;
}

export function listPendingOrders(positionId?: number): OrderRow[] {
  if (positionId !== undefined) {
    return getDb()
      .prepare("SELECT * FROM orders WHERE status = 'PENDING' AND position_id = ?")
      .all(positionId) as OrderRow[];
  }
  return getDb().prepare("SELECT * FROM orders WHERE status = 'PENDING'").all() as OrderRow[];
}

export function setOrderStatus(id: number, status: "FILLED" | "CANCELLED" | "EXPIRED"): void {
  const filledAt = status === "FILLED" ? Date.now() : null;
  getDb().prepare("UPDATE orders SET status = ?, filled_at = ? WHERE id = ?").run(status, filledAt, id);
}

// ---------- Rekam jejak wallet (conviction ala Fomo) ----------
export interface WalletStatsRow {
  chain: string;
  address: string;
  tokens_seen: number;
  wins: number;
  rugs: number;
  first_seen: number;
  last_seen: number;
  tag: string | null;
}

// Simpan snapshot top holder + catat wallet "pernah terlihat di token ini" (sekali per token)
export function saveHolderSnapshot(
  tokenId: number,
  chain: string,
  holders: Array<{ address: string; usdValue: number | null; tag?: string | null }>,
): void {
  const db = getDb();
  const now = Date.now();
  const insSnap = db.prepare(
    "INSERT INTO holder_snapshots (token_id, ts, address, usd_value) VALUES (?, ?, ?, ?)",
  );
  const seenBefore = db.prepare(
    "SELECT 1 FROM holder_snapshots WHERE token_id = ? AND address = ? LIMIT 1",
  );
  const upsertWallet = db.prepare(
    `INSERT INTO wallet_stats (chain, address, tokens_seen, wins, rugs, first_seen, last_seen, tag)
     VALUES (?, ?, 1, 0, 0, ?, ?, ?)
     ON CONFLICT(chain, address) DO UPDATE SET
       tokens_seen = tokens_seen + excluded.tokens_seen,
       last_seen = excluded.last_seen,
       tag = COALESCE(excluded.tag, tag)`,
  );
  const touchWallet = db.prepare(
    "UPDATE wallet_stats SET last_seen = ? WHERE chain = ? AND address = ?",
  );
  const tx = db.transaction(() => {
    for (const h of holders.slice(0, 20)) {
      if (!h.address) continue;
      // 10 Sep 2026 (wallet memory §6): alamat EVM dinormalkan (huruf kecil) supaya holder_snapshots/wallet_stats
      // cocok dengan creditWallets & tabel wallet_token — sebelumnya campuran checksum/lowercase membuat kredit hilang.
      const alamat = normalizeAddress(chain, h.address);
      const pernah = seenBefore.get(tokenId, alamat) !== undefined;
      insSnap.run(tokenId, now, alamat, h.usdValue);
      if (!pernah) upsertWallet.run(chain, alamat, now, now, h.tag ?? null);
      else touchWallet.run(now, chain, alamat);
    }
  });
  tx();
}

// Wallet yang hadir di snapshot AWAL token (dalam windowMs sejak snapshot pertama)
export function getEarlyHolderAddresses(tokenId: number, windowMs = 6 * 3_600_000): string[] {
  const db = getDb();
  const first = db
    .prepare("SELECT MIN(ts) AS t FROM holder_snapshots WHERE token_id = ?")
    .get(tokenId) as { t: number | null };
  if (!first.t) return [];
  const rows = db
    .prepare(
      "SELECT DISTINCT address FROM holder_snapshots WHERE token_id = ? AND ts <= ?",
    )
    .all(tokenId, first.t + windowMs) as Array<{ address: string }>;
  return rows.map((r) => r.address);
}

export function creditWallets(chain: string, addresses: string[], outcome: "win" | "rug"): void {
  if (addresses.length === 0) return;
  const db = getDb();
  const col = outcome === "win" ? "wins" : "rugs";
  // 10 Sep 2026 (wallet memory §6): dulu UPDATE saja & case-sensitive → kredit wallet yang belum ada barisnya
  // (atau alamatnya beda huruf besar/kecil) hilang senyap. Kini INSERT … ON CONFLICT + normalisasi alamat.
  const now = Date.now();
  const stmt = db.prepare(
    `INSERT INTO wallet_stats (chain, address, tokens_seen, wins, rugs, first_seen, last_seen)
     VALUES (?, ?, 1, ?, ?, ?, ?)
     ON CONFLICT(chain, address) DO UPDATE SET ${col} = ${col} + 1, last_seen = excluded.last_seen`,
  );
  const tx = db.transaction(() => {
    const unik = new Set(addresses.filter(Boolean).map((a) => normalizeAddress(chain, a)));
    for (const a of unik) stmt.run(chain, a, outcome === "win" ? 1 : 0, outcome === "rug" ? 1 : 0, now, now);
  });
  tx();
}

export function getWalletStatsFor(chain: string, addresses: string[]): Map<string, WalletStatsRow> {
  const out = new Map<string, WalletStatsRow>();
  if (addresses.length === 0) return out;
  const db = getDb();
  const stmt = db.prepare("SELECT * FROM wallet_stats WHERE chain = ? AND address = ?");
  for (const a of addresses) {
    const row = stmt.get(chain, a) as WalletStatsRow | undefined;
    if (row) out.set(a, row);
  }
  return out;
}

// Retensi holder: dari top holder ~N jam lalu, berapa persen yang MASIH ada sekarang ("hold lama")
export function holderRetention(tokenId: number, hoursAgo: number): number | null {
  const db = getDb();
  const now = Date.now();
  const target = now - hoursAgo * 3_600_000;
  // snapshot batch terdekat dengan waktu target (toleransi ±separuh window)
  const oldTs = db
    .prepare(
      "SELECT ts FROM holder_snapshots WHERE token_id = ? AND ts <= ? ORDER BY ts DESC LIMIT 1",
    )
    .get(tokenId, target + (hoursAgo * 3_600_000) / 2) as { ts: number } | undefined;
  if (!oldTs) return null;
  const latestTs = db
    .prepare("SELECT MAX(ts) AS t FROM holder_snapshots WHERE token_id = ?")
    .get(tokenId) as { t: number };
  if (latestTs.t === oldTs.ts) return null;
  const oldSet = (
    db
      .prepare("SELECT DISTINCT address FROM holder_snapshots WHERE token_id = ? AND ts = ?")
      .all(tokenId, oldTs.ts) as Array<{ address: string }>
  ).map((r) => r.address);
  if (oldSet.length === 0) return null;
  const nowSet = new Set(
    (
      db
        .prepare("SELECT DISTINCT address FROM holder_snapshots WHERE token_id = ? AND ts = ?")
        .all(tokenId, latestTs.t) as Array<{ address: string }>
    ).map((r) => r.address),
  );
  const masih = oldSet.filter((a) => nowSet.has(a)).length;
  return masih / oldSet.length;
}

// Token yang PERNAH punya likuiditas berarti dan belum ditandai rug — apa pun
// statusnya. Dipakai untuk menyapu rug pada token yang sudah kita tolak/berhenti
// pantau: rug justru sering terjadi SESUDAH kita berhenti melihat, sehingga
// tanpa sapuan ini rekam jejak wallet tidak pernah belajar dari rug tersebut.
// (A) Rug yang SUDAH TERBUKTI dari data tersimpan — tidak perlu panggilan API.
// Likuiditas terakhir yang kita catat sudah <20% dari puncak yang pernah terlihat.
// Contoh PEPEFART: puncak $65.996 → tersimpan $2.242 (3,4%). Selama ini token
// seperti ini tidak pernah ditandai karena statusnya REJECTED, jadi tidak dipantau.
export function listRugTerbuktiDariData(minPeakLiq: number, lantaiUsd: number, limit = 500): TokenRow[] {
  return getDb()
    .prepare(
      `SELECT t.* FROM tokens t
       JOIN (
         SELECT token_id, MAX(liquidity_usd) puncak
         FROM token_snapshots GROUP BY token_id
       ) s ON s.token_id = t.id
       WHERE t.status != 'RUGGED'
         AND s.puncak >= ?
         AND COALESCE(t.liquidity_usd, 0) < s.puncak * 0.2
         -- Lantai mutlak: rug menyisakan likuiditas nyaris nol. Tanpa syarat ini,
         -- token besar seperti WETH ikut tertandai hanya karena likuiditasnya
         -- berpindah pool ($116jt → $7,4jt = 6%), padahal jelas bukan rug.
         AND COALESCE(t.liquidity_usd, 0) < ?
       ORDER BY t.last_updated_at DESC
       LIMIT ?`,
    )
    .all(minPeakLiq, lantaiUsd, limit) as TokenRow[];
}

// (B) Token yang perlu DICEK ULANG lewat API: pernah punya likuiditas berarti,
// belum ketahuan rug, dan paling lama tidak ditengok.
export function listTokenUntukSapuanRug(minPeakLiq: number, sejakMs: number, limit = 120): TokenRow[] {
  return getDb()
    .prepare(
      `SELECT t.* FROM tokens t
       JOIN (
         SELECT token_id, MAX(liquidity_usd) puncak, MAX(ts) terakhir
         FROM token_snapshots GROUP BY token_id
       ) s ON s.token_id = t.id
       WHERE t.status != 'RUGGED'
         AND s.puncak >= ?
         AND s.terakhir >= ?
         AND COALESCE(t.liquidity_usd, 0) >= s.puncak * 0.2
       ORDER BY s.terakhir ASC
       LIMIT ?`,
    )
    .all(minPeakLiq, sejakMs, limit) as TokenRow[];
}

// Token RUGGED yang rekam jejak pembelinya BELUM dikredit — antrean terbatas
// (N per tick). Dulu sapuan pertama menembakkan ~500 permintaan GMGN sekaligus,
// menyumbat rate limit belasan menit, dan yang gagal tak pernah diulang karena
// tokennya sudah RUGGED dan tak terdaftar lagi: hanya 49 dari 1.075 rug yang
// pernah masuk rekam jejak wallet.
export function listRuggedBelumDikredit(limit = 8): TokenRow[] {
  return getDb()
    .prepare(
      `SELECT t.* FROM tokens t
       WHERE t.status = 'RUGGED'
         AND NOT EXISTS (SELECT 1 FROM kv WHERE key = 'wcredit_' || t.id || '_rug')
         AND NOT EXISTS (SELECT 1 FROM kv WHERE key = 'wcredit_gagal_' || t.id)
       ORDER BY t.last_updated_at DESC
       LIMIT ?`,
    )
    .all(limit) as TokenRow[];
}

// KANDIDAT YANG LOLOS PREFILTER, LANGSUNG DARI SQL.
// `listTokensByStatus` mengurutkan "terakhir disentuh" — dari 16.000 token WATCHING,
// yang memenuhi syarat pasar (726 saat diukur) hampir tidak pernah tersampel, dan
// bot hanya menilai 5 token penuh per siklus. Di sini syarat pasar dipakai sebagai
// filter SQL (ambang paling longgar lintas chain; `prefilter()` per-chain menyaring
// ulang di memori), dahulukan yang BELUM PERNAH dinilai, lalu yang paling lama.
export function listKandidatPrefilter(p: {
  liqMinUsd: number;
  vol1hMinUsd: number;
  mcapMaksUsd: number;
  umurMinMenit: number;
  umurMaksJam: number;
  limit: number;
}): TokenRow[] {
  const now = Date.now();
  return getDb()
    .prepare(
      `SELECT * FROM tokens
       WHERE status IN ('NEW', 'WATCHING')
         AND price_usd > 0
         AND COALESCE(liquidity_usd, 0) >= ?
         AND COALESCE(vol1h_usd, 0) >= ?
         AND COALESCE(mcap_usd, 0) >= 10000
         AND COALESCE(mcap_usd, 0) <= ?
         AND pair_created_at IS NOT NULL
         AND pair_created_at <= ?
         AND pair_created_at >= ?
       ORDER BY (last_scored_at IS NULL) DESC, last_scored_at ASC, COALESCE(vol1h_usd, 0) DESC
       LIMIT ?`,
    )
    .all(
      p.liqMinUsd,
      p.vol1hMinUsd,
      p.mcapMaksUsd,
      now - p.umurMinMenit * 60_000,
      now - p.umurMaksJam * 3_600_000,
      p.limit,
    ) as TokenRow[];
}

// ---------- Buku besar wallet per token (wallet_play) ----------
export interface WalletPlayInput {
  chain: string; wallet: string; tokenId: number; mcapUsd: number | null; avgCost: number | null;
  profitUsd: number | null; realizedUsd: number | null; usdValue: number | null; buyTx: number | null; sellTx: number | null;
  masihHold: boolean; didebu: boolean; tags: string[]; mencurigakan: boolean | null; pegangSejak: number | null;
}
export function upsertWalletPlay(rows: WalletPlayInput[]): void {
  if (rows.length === 0) return;
  const now = Date.now();
  const stmt = getDb().prepare(
    `INSERT INTO wallet_play (chain, wallet, token_id, first_seen, last_seen, mcap_first_seen, avg_cost, profit_usd, realized_usd, usd_value, buy_tx, sell_tx, masih_hold, didebu, tags, mencurigakan, pegang_sejak)
     VALUES (@chain, @wallet, @tokenId, @now, @now, @mcapUsd, @avgCost, @profitUsd, @realizedUsd, @usdValue, @buyTx, @sellTx, @masihHold, @didebu, @tags, @mencurigakan, @pegangSejak)
     ON CONFLICT(chain, wallet, token_id) DO UPDATE SET last_seen = excluded.last_seen,
       avg_cost = COALESCE(excluded.avg_cost, wallet_play.avg_cost), profit_usd = COALESCE(excluded.profit_usd, wallet_play.profit_usd),
       realized_usd = COALESCE(excluded.realized_usd, wallet_play.realized_usd), usd_value = COALESCE(excluded.usd_value, wallet_play.usd_value),
       buy_tx = COALESCE(excluded.buy_tx, wallet_play.buy_tx), sell_tx = COALESCE(excluded.sell_tx, wallet_play.sell_tx),
       masih_hold = excluded.masih_hold, didebu = excluded.didebu,
       tags = CASE WHEN excluded.tags <> '' THEN excluded.tags ELSE wallet_play.tags END,
       mencurigakan = COALESCE(excluded.mencurigakan, wallet_play.mencurigakan),
       pegang_sejak = COALESCE(wallet_play.pegang_sejak, excluded.pegang_sejak)`,
  );
  const tx = getDb().transaction(() => {
    for (const r of rows) {
      if (!r.wallet) continue;
      stmt.run({
        chain: r.chain, wallet: r.wallet, tokenId: r.tokenId, now, mcapUsd: r.mcapUsd, avgCost: r.avgCost, profitUsd: r.profitUsd,
        realizedUsd: r.realizedUsd, usdValue: r.usdValue, buyTx: r.buyTx, sellTx: r.sellTx, masihHold: r.masihHold ? 1 : 0,
        didebu: r.didebu ? 1 : 0, tags: r.tags.join(","), mencurigakan: r.mencurigakan === null ? null : r.mencurigakan ? 1 : 0, pegangSejak: r.pegangSejak,
      });
    }
  });
  tx();
}

// Puncak MCAP dari snapshot kita sendiri — cadangan bila feed tidak membawa
// history_highest_market_cap. Dipakai lajur early untuk menolak "sisa dump".
export function getMaxSnapshotMcap(tokenId: number): number | null {
  const row = getDb()
    .prepare("SELECT MAX(mcap_usd) AS m FROM token_snapshots WHERE token_id = ? AND mcap_usd < 1e9")
    .get(tokenId) as { m: number | null };
  return row.m;
}

// Puncak likuiditas dari snapshot; `sejak` membatasi ke jendela tertentu (mis. sejak
// posisi dibuka — thesis stop tidak boleh mengukur terhadap puncak sebelum entry).
/** Puncak likuiditas tahan glitch: nilai tertinggi KEDUA sejak `sejak` (satu pembacaan tinggi palsu diabaikan); bila cuma satu snapshot, pakai itu. */
export function getPuncakLikuiditasTahanGlitch(tokenId: number, sejak: number): number | null {
  const rows = getDb()
    .prepare("SELECT liquidity_usd AS l FROM token_snapshots WHERE token_id = ? AND ts >= ? AND liquidity_usd IS NOT NULL ORDER BY liquidity_usd DESC LIMIT 2")
    .all(tokenId, sejak) as Array<{ l: number }>;
  if (rows.length === 0) return null;
  return rows.length >= 2 ? rows[1]!.l : rows[0]!.l;
}

export function getMaxSnapshotLiquidity(tokenId: number, sejak?: number): number | null {
  const row = (
    sejak === undefined
      ? getDb().prepare("SELECT MAX(liquidity_usd) AS m FROM token_snapshots WHERE token_id = ?").get(tokenId)
      : getDb().prepare("SELECT MAX(liquidity_usd) AS m FROM token_snapshots WHERE token_id = ? AND ts >= ?").get(tokenId, sejak)
  ) as { m: number | null };
  return row.m;
}

// ---------- Wallet pantauan (whale/KOL yang diikuti) ----------
export interface WalletWatchRow {
  id: number;
  chain: string;
  address: string;
  label: string | null;
  gaya: string; // AUTO | HOLDER | FLIPPER | BOT
  aktif: number;
  added_at: number;
  stats_json: string | null;
  last_checked: number | null;
}

export function addWalletWatch(chain: string, address: string, label: string | null): WalletWatchRow | null {
  const db = getDb();
  try {
    db.prepare(
      "INSERT INTO wallet_watch (chain, address, label, added_at) VALUES (?, ?, ?, ?)",
    ).run(chain, address, label, Date.now());
  } catch {
    return null; // sudah ada
  }
  return db
    .prepare("SELECT * FROM wallet_watch WHERE chain = ? AND address = ?")
    .get(chain, address) as WalletWatchRow;
}

export function listWalletWatch(hanyaAktif = true): WalletWatchRow[] {
  return getDb()
    .prepare(`SELECT * FROM wallet_watch ${hanyaAktif ? "WHERE aktif = 1" : ""} ORDER BY added_at DESC`)
    .all() as WalletWatchRow[];
}

export function removeWalletWatch(id: number): boolean {
  return getDb().prepare("DELETE FROM wallet_watch WHERE id = ?").run(id).changes > 0;
}

export function setWalletWatchStats(id: number, statsJson: string, gaya: string): void {
  getDb()
    .prepare("UPDATE wallet_watch SET stats_json = ?, gaya = ?, last_checked = ? WHERE id = ?")
    .run(statsJson, gaya, Date.now(), id);
}

/** Tandai wallet DITOLAK permanen agar tidak pernah disarankan lagi. */
export function tandaiWalletDitolak(chain: string, address: string): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO wallet_stats (chain, address, tokens_seen, wins, rugs, first_seen, last_seen, tag)
     VALUES (?, ?, 0, 0, 0, ?, ?, 'DITOLAK')
     ON CONFLICT(chain, address) DO UPDATE SET tag = 'DITOLAK', wins = 0`,
  ).run(chain, address, Date.now(), Date.now());
}

export function activateWalletWatch(id: number): boolean {
  return getDb().prepare("UPDATE wallet_watch SET aktif = 1 WHERE id = ?").run(id).changes > 0;
}

// Kandidat hasil riset otomatis: masuk dengan aktif=0, menunggu persetujuan user
export function addWalletCandidate(
  chain: string,
  address: string,
  label: string,
  gaya: string,
  statsJson: string,
): boolean {
  const db = getDb();
  try {
    db.prepare(
      "INSERT INTO wallet_watch (chain, address, label, gaya, aktif, added_at, stats_json, last_checked) VALUES (?, ?, ?, ?, 0, ?, ?, ?)",
    ).run(chain, address, label, gaya, Date.now(), statsJson, Date.now());
    return true;
  } catch {
    return false; // sudah ada
  }
}

// Token yang HARGANYA terbang dalam 24 jam terakhir (dari snapshot kita sendiri) —
// sumber riset wallet: top trader dari pemenang inilah yang layak dibedah.
export function findRecentRisers(minRisePct: number, limit: number): Array<{
  token_id: number; chain: string; address: string; symbol: string | null; risePct: number;
}> {
  return getDb()
    .prepare(
      `SELECT s.token_id, t.chain, t.address, t.symbol,
              (MAX(s.price_usd) / MIN(s.price_usd) - 1) * 100 AS risePct
       FROM token_snapshots s
       JOIN tokens t ON t.id = s.token_id
       WHERE s.ts >= ? AND s.price_usd > 0
         AND t.status != 'RUGGED'
         AND (t.mcap_usd IS NULL OR t.mcap_usd >= 50000)
       GROUP BY s.token_id
       HAVING MIN(s.price_usd) > 0 AND risePct >= ?
       ORDER BY risePct DESC
       LIMIT ?`,
    )
    .all(Date.now() - 24 * 3_600_000, minRisePct, limit) as never;
}

// Kandidat wallet dari rekam jejak lokal: sering hadir di token pemenang.
//
// PENYARINGAN KETAT (pelajaran: bot sempat menyarankan 2 wallet terkoordinasi yang
// muncul di token-token yang sama dan mayoritas ditolak karena LP tidak terkunci):
//   1. Token tempat dia menang tidak boleh mayoritas REJECTED/RUGGED
//   2. Wallet yang muncul bersamaan di banyak token yang sama = satu operator → buang
export function suggestWalletsFromReputation(limit = 8): Array<WalletStatsRow & { catatan: string }> {
  const db = getDb();
  const kandidat = db
    .prepare(
      `SELECT * FROM wallet_stats WHERE wins >= 2 AND wins > rugs
       AND (tag IS NULL OR tag != 'DITOLAK')
       AND NOT EXISTS (SELECT 1 FROM wallet_watch w WHERE w.chain = wallet_stats.chain AND w.address = wallet_stats.address)
       ORDER BY wins DESC, rugs ASC LIMIT 40`,
    )
    .all() as WalletStatsRow[];
  if (kandidat.length === 0) return [];

  // Token yang pernah dipegang tiap kandidat
  const tokensOf = new Map<string, Set<number>>();
  const stmt = db.prepare("SELECT DISTINCT token_id FROM holder_snapshots WHERE address = ?");
  for (const k of kandidat) {
    const ids = (stmt.all(k.address) as Array<{ token_id: number }>).map((r) => r.token_id);
    tokensOf.set(k.address, new Set(ids));
  }

  // Buang wallet yang tokennya mayoritas bermasalah
  const mutuStmt = db.prepare(
    "SELECT SUM(CASE WHEN status IN ('REJECTED','RUGGED') THEN 1 ELSE 0 END) buruk, COUNT(*) total FROM tokens WHERE id IN (SELECT DISTINCT token_id FROM holder_snapshots WHERE address = ?)",
  );

  const hasil: Array<WalletStatsRow & { catatan: string }> = [];
  for (const k of kandidat) {
    const m = mutuStmt.get(k.address) as { buruk: number; total: number };
    if (m.total >= 3 && m.buruk / m.total > 0.5) continue; // mayoritas token bermasalah

    // Deteksi koordinasi: berbagi >60% token dengan kandidat lain yang sudah lolos
    const milikku = tokensOf.get(k.address)!;
    let terkoordinasi = false;
    for (const sudah of hasil) {
      const lain = tokensOf.get(sudah.address)!;
      let sama = 0;
      for (const id of milikku) if (lain.has(id)) sama++;
      const rasio = sama / Math.max(1, Math.min(milikku.size, lain.size));
      if (rasio > 0.6 && sama >= 3) {
        terkoordinasi = true;
        break;
      }
    }
    if (terkoordinasi) continue;

    hasil.push({
      ...k,
      catatan: `${m.total - m.buruk}/${m.total} token sehat`,
    });
    if (hasil.length >= limit) break;
  }
  return hasil;
}

// ---------- Trades ----------
export function insertTrade(t: {
  positionId: number;
  orderId: number | null;
  side: "BUY" | "SELL";
  price: number;
  qty: number;
  usd: number;
  feeUsd: number;
  slippagePct: number | null;
  reason: string;
}): void {
  getDb()
    .prepare(
      `INSERT INTO trades (position_id, order_id, ts, side, price, qty, usd, fee_usd, slippage_pct, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(t.positionId, t.orderId, Date.now(), t.side, t.price, t.qty, t.usd, t.feeUsd, t.slippagePct, t.reason);
}

export function listTrades(positionId: number): Array<{
  id: number;
  ts: number;
  side: string;
  price: number;
  qty: number;
  usd: number;
  fee_usd: number;
  reason: string | null;
}> {
  return getDb()
    .prepare("SELECT id, ts, side, price, qty, usd, fee_usd, reason FROM trades WHERE position_id = ? ORDER BY ts")
    .all(positionId) as never;
}

export function listTradesSince(sinceMs: number): Array<{ ts: number; side: string; usd: number; reason: string | null; position_id: number }> {
  return getDb()
    .prepare("SELECT ts, side, usd, reason, position_id FROM trades WHERE ts >= ? ORDER BY ts")
    .all(sinceMs) as never;
}
