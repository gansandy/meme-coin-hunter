import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { getTokenById, normalizeAddress } from "../db/repos.js";
import { hitungRotasiHolder, type BarisHolder } from "../runner/metrik.js";
import { bangunPetaIdentitas, hargaSekitar, paramDariConfig, pembeliToken, profilBanyak, type WalletProfilRow } from "./walletMemori.js";

// Wallet sebagai CONFIRMATION LAYER (rencana cari-runner §6, 10 Sep 2026).
// Kontrak dibekukan lebih dulu: Entry Score (src2/runner/skorMasuk.ts) memanggil kualitasWalletToken();
// bila datanya belum ada, kembalikan skor null supaya bobotnya dikeluarkan dari penyebut (pola hitungSkor).
// Implementasi (jalur B3, 10 Sep 2026): pembeli/pemegang token kini dikumpulkan dari wallet_token (hasil ingest
// wallet-memori: rh_tape/fomo_tx/kol_alert/kolfomo/gmgn/wb_tape/mikro) DITAMBAH sumber hidup yang mungkin belum
// tercerna kursor (mikro_wallet, rh_tape, fomo_wallet_tx, kol_alert via peta handle→wallet) dan pemegang teratas
// (holders_json kini / holder_snapshots ≤ tsKini), lalu di-join ke wallet_profil. Skor 0–100:
//   dikenal 40 (tier A 20 / B 10 / C 3 per wallet, X tidak dihitung) · repeat 20 (beli ≥2 & belum jual = menambah) ·
//   early 15 (masuk ≤ walletMemori.batasEarlyMenit[chain] setelah pair) · rotasi 15 (hitungRotasiHolder + pendatang
//   berkualitas + harga bertahan) · penalti −20 (sniper+bundler+fresh > 40 % dari gmgn_json −10, tier X hadir −10).
// Komponen tanpa data keluar dari penyebut. dataCukup = ≥1 wallet berprofil ATAU ≥3 pembeli + ada data mikro.
// Cache kv wq_<tokenId> 60 dtk (hanya untuk tsKini = sekarang). tsKini diberikan → hanya data ≤ tsKini (backtest).
// DB saja, target ≤ 50 ms.
export interface WalletDikenal { wallet: string; handle: string | null; tier: "A" | "B" | "C" | "X"; skorEdge: number; hitRate: number | null; nRunner: number; nToken: number; masukTs: number | null; masihPegang: boolean | null; sumber: string[] }
export interface RepeatBuyer { wallet: string; handle: string | null; nBeli: number; usdBeli: number; nJual: number; menambah: boolean; tier: string | null }
export interface EarlyWallet { wallet: string; menitSetelahPair: number; tier: string | null; usd: number | null }
export interface RotasiWallet { tsLama: number; tsBaru: number; keluar: number; masuk: number; masukBerkualitas: number; hargaBertahan: boolean | null }
export interface KomponenWallet { nilai: number; maks: number; adaData: boolean; catatan: string }
export interface KualitasWalletToken {
  skor: number | null; // 0–100; null = data belum cukup
  dataCukup: boolean;
  walletDikenal: WalletDikenal[];
  repeatBuyers: RepeatBuyer[];
  earlyWallets: EarlyWallet[];
  rotasi: RotasiWallet | null;
  komponen: Record<"dikenal" | "repeat" | "early" | "rotasi" | "penalti", KomponenWallet>;
  catatan: string[];
}
const KOSONG = (catatan = "lapisan wallet: belum ada data"): KualitasWalletToken => ({
  skor: null, dataCukup: false, walletDikenal: [], repeatBuyers: [], earlyWallets: [], rotasi: null,
  komponen: {
    dikenal: { nilai: 0, maks: 40, adaData: false, catatan: "belum ada data" },
    repeat: { nilai: 0, maks: 20, adaData: false, catatan: "belum ada data" },
    early: { nilai: 0, maks: 15, adaData: false, catatan: "belum ada data" },
    rotasi: { nilai: 0, maks: 15, adaData: false, catatan: "belum ada data" },
    penalti: { nilai: 0, maks: 0, adaData: false, catatan: "" },
  },
  catatan: [catatan],
});

// ---------------------------------------------------------------------------------------------
// Bagian MURNI: hitungKualitasWallet(masukan) — dipakai kualitasWalletToken() dan alat uji sintetis
// ---------------------------------------------------------------------------------------------
export interface PembeliMasukan {
  wallet: string; handle: string | null; nBeli: number; usdBeli: number; nJual: number; masukTs: number | null; masihPegang: boolean | null; sumber: string[];
}
export interface MasukanKualitas {
  chain: string;
  pairTs: number | null;
  tsKini: number;
  batasEarlyMenit: number;
  pembeli: PembeliMasukan[];
  /** wallet → baris wallet_profil */
  profil: Map<string, WalletProfilRow>;
  rotasi: { tsLama: number; tsBaru: number; keluar: number; masuk: number; pendatang: string[] } | null;
  hargaBertahan: boolean | null;
  /** sniper + bundler + fresh (0..1) dari gmgn_json; null = tidak ada */
  rasioBuruk: number | null;
  adaMikro: boolean;
  /** handle (huruf kecil) yang lolos ambang wallet hebat (kv wallet_hebat_daftar) — beli kecil pun dihitung (12 Sep 2026) */
  walletHebat?: Set<string>;
}

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const tierDari = (p: WalletProfilRow | undefined): "A" | "B" | "C" | "X" | null => (p?.tier === "A" || p?.tier === "B" || p?.tier === "C" || p?.tier === "X" ? p.tier : null);

export function hitungKualitasWallet(m: MasukanKualitas): KualitasWalletToken {
  const hasil = KOSONG();
  hasil.catatan = [];
  const pembeli = m.pembeli;
  const nBerprofil = pembeli.filter((p) => m.profil.has(p.wallet)).length;
  // --- dikenal (40)
  let poinDikenal = 0, nA = 0, nB = 0, nC = 0, nX = 0;
  for (const p of pembeli) {
    const pr = m.profil.get(p.wallet);
    const tier = tierDari(pr);
    if (!pr || !tier) continue;
    // 10 Sep 2026 malam (kasus $Elon Robinhood: walletQ 90 dari 25 wallet A/B yang memang membeli hampir semua token):
    // poin dikenal separuh dari semula (A 10, B 5, C 1 → penuh butuh 4 A atau 8 B) dan HANYA wallet yang masih memegang
    // (sudah keluar = bukan konfirmasi). Daftar walletDikenal tetap lengkap untuk dashboard.
    const masihKonfirmasi = p.masihPegang !== false && !(p.nJual > 0 && p.nJual >= p.nBeli);
    if (tier === "A") { if (masihKonfirmasi) poinDikenal += 10; nA++; } else if (tier === "B") { if (masihKonfirmasi) poinDikenal += 5; nB++; } else if (tier === "C") { if (masihKonfirmasi) poinDikenal += 1; nC++; } else nX++;
    hasil.walletDikenal.push({ wallet: p.wallet, handle: p.handle ?? pr.handle, tier, skorEdge: pr.skor_edge ?? 0, hitRate: pr.hit_rate, nRunner: pr.n_runner, nToken: pr.n_token, masukTs: p.masukTs, masihPegang: p.masihPegang, sumber: p.sumber });
  }
  hasil.walletDikenal.sort((a, b) => b.skorEdge - a.skorEdge);
  if (hasil.walletDikenal.length > 30) hasil.walletDikenal.length = 30;
  // WALLET HEBAT (12 Sep 2026): handle yang lolos penilaian on-chain ikut beli (ukuran berapa pun) → +8 per wallet, maks 16
  let nHebat = 0;
  if (m.walletHebat && m.walletHebat.size) for (const p of pembeli) if (p.handle && m.walletHebat.has(p.handle.toLowerCase())) nHebat++;
  poinDikenal += Math.min(16, nHebat * 8);
  hasil.komponen.dikenal = { nilai: Math.min(40, poinDikenal), maks: 40, adaData: pembeli.length > 0, catatan: (nHebat ? `${nHebat} wallet hebat; ` : "") + (pembeli.length ? `${pembeli.length} pembeli/pemegang; A ${nA}, B ${nB}, C ${nC}, X ${nX}` : "tidak ada pembeli terekam") };
  // --- repeat (20)
  let poinRepeat = 0, nMenambah = 0;
  for (const p of pembeli) {
    if (p.nBeli < 2) continue;
    const tier = tierDari(m.profil.get(p.wallet));
    const menambah = p.nJual === 0;
    if (menambah) { nMenambah++; poinRepeat += 7 + (tier === "A" || tier === "B" ? 3 : 0); } else poinRepeat += 2;
    hasil.repeatBuyers.push({ wallet: p.wallet, handle: p.handle, nBeli: p.nBeli, usdBeli: p.usdBeli, nJual: p.nJual, menambah, tier });
  }
  hasil.repeatBuyers.sort((a, b) => Number(b.menambah) - Number(a.menambah) || b.nBeli - a.nBeli);
  hasil.komponen.repeat = { nilai: Math.min(20, poinRepeat), maks: 20, adaData: pembeli.length > 0, catatan: pembeli.length ? `${hasil.repeatBuyers.length} beli ≥2×, ${nMenambah} menambah tanpa jual` : "belum ada data" };
  // --- early (15)
  let poinEarly = 0;
  if (m.pairTs !== null && m.pairTs > 0) {
    for (const p of pembeli) {
      if (p.masukTs === null) continue;
      const menit = (p.masukTs - m.pairTs) / 60_000;
      if (menit < 0 || menit > m.batasEarlyMenit) continue;
      const tier = tierDari(m.profil.get(p.wallet));
      poinEarly += tier === "A" || tier === "B" ? 7.5 : 0; // 10 Sep 2026: wallet tanpa rekam jejak tidak lagi diberi poin early (token muda: semua pembeli 'early')
      hasil.earlyWallets.push({ wallet: p.wallet, menitSetelahPair: Math.round(menit * 10) / 10, tier, usd: p.usdBeli > 0 ? p.usdBeli : null });
    }
    hasil.earlyWallets.sort((a, b) => a.menitSetelahPair - b.menitSetelahPair);
    hasil.komponen.early = { nilai: Math.min(15, poinEarly), maks: 15, adaData: pembeli.some((p) => p.masukTs !== null), catatan: `${hasil.earlyWallets.length} wallet masuk ≤ ${m.batasEarlyMenit} mnt setelah pair` };
  } else hasil.komponen.early = { nilai: 0, maks: 15, adaData: false, catatan: "waktu lahir pair tidak diketahui" };
  // --- rotasi (15)
  if (m.rotasi) {
    const masukBerkualitas = m.rotasi.pendatang.filter((w) => { const t = tierDari(m.profil.get(w)); return t === "A" || t === "B"; }).length;
    let poin = 0;
    if (masukBerkualitas >= 1 && m.hargaBertahan !== false) poin = 15;
    else if (m.rotasi.masuk > m.rotasi.keluar && m.hargaBertahan === true) poin = 8;
    else if (m.rotasi.masuk > 0 && m.hargaBertahan === true) poin = 5;
    hasil.rotasi = { tsLama: m.rotasi.tsLama, tsBaru: m.rotasi.tsBaru, keluar: m.rotasi.keluar, masuk: m.rotasi.masuk, masukBerkualitas, hargaBertahan: m.hargaBertahan };
    hasil.komponen.rotasi = { nilai: poin, maks: 15, adaData: true, catatan: `keluar ${m.rotasi.keluar}, masuk ${m.rotasi.masuk} (${masukBerkualitas} berkualitas), harga ${m.hargaBertahan === null ? "?" : m.hargaBertahan ? "bertahan" : "turun"}` };
  } else hasil.komponen.rotasi = { nilai: 0, maks: 15, adaData: false, catatan: "belum ada dua snapshot holder" };
  // --- penalti (−20)
  let penalti = 0; const alasan: string[] = [];
  if (m.rasioBuruk !== null && m.rasioBuruk > 0.4) { penalti -= 10; alasan.push(`sniper+bundler+fresh ${(m.rasioBuruk * 100).toFixed(0)}%`); }
  if (nX > 0) { penalti -= 10; alasan.push(`${nX} wallet tier X hadir`); }
  hasil.komponen.penalti = { nilai: penalti, maks: 0, adaData: m.rasioBuruk !== null || pembeli.length > 0, catatan: alasan.join("; ") };
  // --- skor
  const komp = [hasil.komponen.dikenal, hasil.komponen.repeat, hasil.komponen.early, hasil.komponen.rotasi].filter((c) => c.adaData);
  const maks = komp.reduce((a, c) => a + c.maks, 0);
  const nilai = komp.reduce((a, c) => a + c.nilai, 0);
  hasil.dataCukup = nBerprofil >= 1 || (pembeli.length >= 3 && m.adaMikro);
  hasil.skor = hasil.dataCukup && maks > 0 ? Math.round(clamp((nilai / maks) * 100 + penalti, 0, 100)) : null;
  if (!hasil.dataCukup) hasil.catatan.push(`data belum cukup: ${nBerprofil} wallet berprofil, ${pembeli.length} pembeli${m.adaMikro ? "" : ", tanpa mikro"}`);
  hasil.catatan.push(`komponen aktif ${komp.length}/4 (maks ${maks})${penalti ? `, penalti ${penalti}` : ""}`);
  return hasil;
}

// ---------------------------------------------------------------------------------------------
// Pengumpul DB
// ---------------------------------------------------------------------------------------------
let petaCache: { pada: number; peta: ReturnType<typeof bangunPetaIdentitas> } | null = null;
function petaIdentitas(db: Database.Database): ReturnType<typeof bangunPetaIdentitas> {
  if (!petaCache || Date.now() - petaCache.pada > 5 * 60_000) petaCache = { pada: Date.now(), peta: bangunPetaIdentitas(db, paramDariConfig()) };
  return petaCache.peta;
}

interface Akum { wallet: string; handle: string | null; nBeli: number; usdBeli: number; nJual: number; masukTs: number | null; masihPegang: boolean | null; sumber: Set<string> }

function rasioBurukDari(gmgnJson: string | null): number | null {
  if (!gmgnJson) return null;
  try {
    const g = JSON.parse(gmgnJson) as Record<string, unknown>;
    const ambil = (k: string): number | null => { const v = Number(g[k]); return Number.isFinite(v) ? (v > 1 ? v / 100 : v) : null; };
    const s = ambil("sniperRate"), b = ambil("bundlerRate"), f = ambil("freshWalletRate");
    if (s === null && b === null && f === null) return null;
    return (s ?? 0) + (b ?? 0) + (f ?? 0);
  } catch { return null; }
}

/** DB saja, tanpa RPC/GMGN. tsKini → hanya data ≤ tsKini (backtest); tanpa tsKini → cache kv wq_<tokenId> 60 dtk. */
export function kualitasWalletToken(tokenId: number, tsKini?: number): KualitasWalletToken {
  const mulai = Date.now();
  const kunciCache = `wq_${tokenId}`;
  if (tsKini === undefined) {
    try {
      const c = JSON.parse(kvGet(kunciCache) ?? "null") as { pada: number; hasil: KualitasWalletToken } | null;
      if (c && mulai - c.pada < 60_000) return c.hasil;
    } catch { /* cache rusak → hitung ulang */ }
  }
  const token = getTokenById(tokenId);
  if (!token) return KOSONG("token tidak dikenal");
  const db = getDb();
  const now = tsKini ?? mulai;
  const chain = token.chain;
  const ca = normalizeAddress(chain, token.address);
  const akum = new Map<string, Akum>();
  const ambil = (wallet: string, handle: string | null): Akum => {
    const w = wallet.startsWith("@") ? wallet.toLowerCase() : normalizeAddress(chain, wallet);
    let a = akum.get(w);
    if (!a) { a = { wallet: w, handle, nBeli: 0, usdBeli: 0, nJual: 0, masukTs: null, masihPegang: null, sumber: new Set() }; akum.set(w, a); }
    if (handle && !a.handle) a.handle = handle;
    return a;
  };
  // 1) wallet_token (hasil ingest wallet-memori — sudah dedup lintas sumber)
  for (const r of pembeliToken(chain, ca, tsKini, db)) {
    const a = ambil(r.wallet, r.handle);
    a.nBeli = Math.max(a.nBeli, r.n_beli); a.nJual = Math.max(a.nJual, r.n_jual); a.usdBeli = Math.max(a.usdBeli, r.usd_masuk ?? 0);
    if (r.masuk_ts !== null && (a.masukTs === null || r.masuk_ts < a.masukTs)) a.masukTs = r.masuk_ts;
    if (r.masih_pegang !== null) a.masihPegang = r.masih_pegang === 1;
    a.sumber.add(r.sumber ?? "wallet_token");
  }
  // 2) sumber hidup yang mungkin belum tercerna kursor (≤ 10 menit)
  let adaMikro = false;
  try {
    for (const r of db.prepare("SELECT wallet, n_beli, usd_beli, n_jual, first_ts FROM mikro_wallet WHERE token_id = ? AND n_beli > 0 AND (first_ts IS NULL OR first_ts <= ?)").all(tokenId, now) as Array<{ wallet: string; n_beli: number; usd_beli: number; n_jual: number; first_ts: number | null }>) {
      adaMikro = true;
      const a = ambil(r.wallet, null);
      a.nBeli = Math.max(a.nBeli, r.n_beli); a.nJual = Math.max(a.nJual, r.n_jual); a.usdBeli = Math.max(a.usdBeli, r.usd_beli);
      if (r.first_ts !== null && (a.masukTs === null || r.first_ts < a.masukTs)) a.masukTs = r.first_ts;
      a.sumber.add("mikro");
    }
  } catch { /* tabel belum ada */ }
  try {
    for (const r of db.prepare("SELECT wallet, handle, side, usd, ts_ms FROM rh_tape WHERE chain = ? AND lower(token) = ? AND ts_ms <= ? AND wallet IS NOT NULL ORDER BY ts_ms").all(chain, ca, now) as Array<{ wallet: string; handle: string | null; side: string | null; usd: number | null; ts_ms: number }>) {
      const a = ambil(r.wallet, r.handle);
      if (!a.sumber.has("rh_tape")) { a.sumber.add("rh_tape"); }
      if (a.sumber.has("wallet_token") || a.sumber.size > 1) continue; // sudah dihitung dari wallet_token
      if (r.side === "sell") a.nJual++; else { a.nBeli++; a.usdBeli += r.usd ?? 0; if (a.masukTs === null || r.ts_ms < a.masukTs) a.masukTs = r.ts_ms; }
    }
  } catch { /* tabel belum ada */ }
  try {
    for (const r of db.prepare("SELECT wallet, handle, usd, ts FROM fomo_wallet_tx WHERE chain = ? AND lower(token_address) = ? AND verifikasi = 'beli' AND ts <= ?").all(chain, ca, now) as Array<{ wallet: string; handle: string | null; usd: number | null; ts: number }>) {
      const a = ambil(r.wallet, r.handle?.replace(/^KANDIDAT:/, "") ?? null);
      if (a.sumber.size > 0 && !a.sumber.has("fomo_tx")) { a.sumber.add("fomo_tx"); continue; }
      a.sumber.add("fomo_tx"); a.nBeli++; a.usdBeli += r.usd ?? 0;
      if (a.masukTs === null || r.ts < a.masukTs) a.masukTs = r.ts;
    }
  } catch { /* tabel belum ada */ }
  try {
    const peta = petaIdentitas(db);
    for (const r of db.prepare("SELECT handle, arah, size_usd, pada FROM kol_alert WHERE lower(ca) = ? AND (chain = ? OR chain IS NULL) AND pada <= ? ORDER BY pada").all(ca, chain, now) as Array<{ handle: string; arah: string; size_usd: number | null; pada: number }>) {
      const w = peta.walletDariHandle.get(`${chain}|${r.handle.toLowerCase()}`) ?? `@${r.handle.toLowerCase()}`;
      const a = ambil(w, r.handle);
      if (a.sumber.size > 0 && !a.sumber.has("kol_alert")) { a.sumber.add("kol_alert"); continue; }
      a.sumber.add("kol_alert");
      if (r.arah === "jual") a.nJual++; else { a.nBeli++; a.usdBeli += r.size_usd ?? 0; if (a.masukTs === null || r.pada < a.masukTs) a.masukTs = r.pada; }
    }
  } catch { /* tabel belum ada */ }
  // 3) pemegang teratas: holders_json (kini) atau holder_snapshots ≤ tsKini
  let holderRows: BarisHolder[] = [];
  try {
    holderRows = (db.prepare("SELECT ts, address, usd_value FROM holder_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts").all(tokenId, now - 60 * 60_000, now) as Array<{ ts: number; address: string; usd_value: number | null }>).map((h) => ({ ts: h.ts, address: h.address, usd: h.usd_value }));
  } catch { holderRows = []; }
  if (tsKini === undefined && token.holders_json) {
    try {
      for (const h of JSON.parse(token.holders_json) as Array<{ address?: string }>) if (h.address) { const a = ambil(h.address, null); a.sumber.add("holders"); if (a.masihPegang === null) a.masihPegang = true; }
    } catch { /* abaikan */ }
  } else if (holderRows.length) {
    const tsAkhir = holderRows[holderRows.length - 1]!.ts;
    for (const h of holderRows) if (h.ts === tsAkhir) { const a = ambil(h.address, null); a.sumber.add("holders"); if (a.masihPegang === null) a.masihPegang = true; }
  }
  // 4) profil & rotasi
  const pembeli: PembeliMasukan[] = [...akum.values()].map((a) => ({ wallet: a.wallet, handle: a.handle, nBeli: a.nBeli, usdBeli: a.usdBeli, nJual: a.nJual, masukTs: a.masukTs, masihPegang: a.masihPegang, sumber: [...a.sumber] }));
  const profil = profilBanyak(chain, pembeli.map((p) => p.wallet), db);
  const rot = hitungRotasiHolder(holderRows, now);
  let rotasi: MasukanKualitas["rotasi"] = null, hargaBertahan: boolean | null = null;
  if (rot) {
    const lama = new Set(holderRows.filter((h) => h.ts === rot.tsLama).map((h) => normalizeAddress(chain, h.address)));
    const pendatang = [...new Set(holderRows.filter((h) => h.ts === rot.tsBaru).map((h) => normalizeAddress(chain, h.address)))].filter((w) => !lama.has(w));
    rotasi = { tsLama: rot.tsLama, tsBaru: rot.tsBaru, keluar: rot.keluar, masuk: rot.masuk, pendatang };
    const hLama = hargaSekitar(db, tokenId, rot.tsLama, 15 * 60_000), hBaru = hargaSekitar(db, tokenId, rot.tsBaru, 15 * 60_000);
    hargaBertahan = hLama !== null && hBaru !== null ? hBaru >= 0.95 * hLama : null;
  }
  const cfg = getConfig().walletMemori;
  const pairTs = token.pair_created_at ?? null;
  const hasil = hitungKualitasWallet({ chain, pairTs, tsKini: now, batasEarlyMenit: cfg.batasEarlyMenit[chain] ?? 60, pembeli, profil, rotasi, hargaBertahan, walletHebat: new Set(kvGetJson<string[]>("wallet_hebat_daftar", []).map((h) => h.toLowerCase())), rasioBuruk: rasioBurukDari((token as { gmgn_json?: string | null }).gmgn_json ?? null), adaMikro });
  const ms = Date.now() - mulai;
  if (ms > 50) hasil.catatan.push(`lambat: ${ms} ms`);
  if (tsKini === undefined) { try { kvSet(kunciCache, JSON.stringify({ pada: mulai, hasil })); } catch { /* abaikan */ } }
  return hasil;
}
