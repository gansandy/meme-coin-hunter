import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { addWalletWatch, getTokenById, listWalletWatch } from "../db/repos.js";
import { fetchFeedWallet, fetchTopTraders, fetchWalletStats } from "../collectors/gmgnOpen.js";
import { categoriesFor } from "./narasi.js";
import type { Chain } from "../collectors/types.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";

// ============================================================================
// WALLET BAGUS NON-BOT per chain (arahan user 4 Sep 2026 malam: "cari wallet bagus bukan bot di
// BSC … jumlah segitu terlalu sedikit, harus ditambah"). Dijalankan berkala (walletSmart.intervalMenit):
//   Sumber kandidat : feed GMGN smartmoney & KOL (bobot 1) · top trader token yang naik ≥ runnerKali
//                     dalam runnerHari (bobot 5, maks maksTokenRunner token/jalan) · pemenang nyata di
//                     data kita (wallet_play realized ≥ $1k pada ≥2 token).
//   Saringan        : wallet_stats 30 hari (bobot 3) — bot bila > botMaksTxPerHari; wajib ≥ minBeli beli
//                     & ≥ minJual jual (pernah mencairkan); realized ≥ minRealizedUsd; tanpa tag
//                     bot/sniper/bundler/rat/scam; KLUSTER SAMARAN (≥3 token sama dimasuki dalam 90 dtk)
//                     → hanya wallet utama (realized tertinggi) disimpan.
//   Hasil           : wallet_watch chain itu, label "smart-<chain> inti|percobaan (...)", aktif → bahan
//                     varian W & bendera WALLET_PANTAUAN_PEGANG. Tiap wallet dinilai ulang ≥ 7 hari.
// Fomo (leaderboard tanpa chain, tape Solana) dan Moby (Solana) tidak dipakai untuk BSC.
// ============================================================================

/** Daftar wallet smart aktif satu chain untuk Telegram (/wallet <chain>). */
export function daftarWalletSmart(chain: string, maks = 20): string {
  const rows = listWalletWatch(true).filter((w) => w.chain === chain && (w.label ?? "").startsWith("smart-"));
  if (rows.length === 0) return `Belum ada wallet smart-${chain}. Job wallet-smart jalan tiap ${getConfig().walletSmart.intervalMenit} menit.`;
  const inti = rows.filter((w) => (w.label ?? "").includes(" inti "));
  const baris = [`🧠 Wallet bagus ${chain}: ${rows.length} dipantau (${inti.length} inti, ${rows.length - inti.length} percobaan)`];
  const urut = [...rows].sort((a, b) => {
    const r = (w: typeof a) => Number((w.label ?? "").match(/realized \$(\d+)/)?.[1] ?? 0);
    return r(b) - r(a);
  });
  for (const w of urut.slice(0, maks)) {
    const l = w.label ?? "";
    const realized = l.match(/realized \$(\d+)/)?.[1] ?? "?";
    const tx = l.match(/([\d.]+) tx\/hari/)?.[1] ?? "?";
    const sumber = l.match(/\(([^)]*)\)/)?.[1] ?? "";
    const menang = l.includes("; menang di ") ? " · " + l.split("; menang di ")[1] : "";
    baris.push(`• ${w.address.slice(0, 6)}…${w.address.slice(-4)} ${l.includes(" inti ") ? "★" : "☆"} $${realized} realized, ${tx} tx/hari (${sumber})${menang}`);
  }
  return baris.join("\n").slice(0, 3900);
}

interface Kandidat {
  wallet: string;
  sumber: Set<string>;
  nama: string | null;
  tags: Set<string>;
  n: number;
}

interface Lolos extends Kandidat {
  tx: number;
  buys: number;
  sells: number;
  realized: number;
  rasio: number | null;
  kluster: number;
}

const TAG_BURUK = /bot|sniper|bundl|rat|scam|sandwich/i;

function normalisasi(chain: Chain, w: string | null | undefined): string | null {
  if (!w) return null;
  const s = String(w).trim();
  if (chain === "solana") return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) ? s : null;
  return /^0x[0-9a-fA-F]{40}$/.test(s) ? s.toLowerCase() : null;
}

export async function walletSmartTick(): Promise<void> {
  const cfg = getConfig().walletSmart;
  if (!cfg.aktif) return;
  for (const chain of cfg.chains as Chain[]) {
    try {
      await prosesChain(chain);
    } catch (err) {
      logger.warn({ err: String(err), chain }, "walletSmart gagal");
    }
  }
}

async function prosesChain(chain: Chain): Promise<void> {
  const cfg = getConfig().walletSmart;
  const db = getDb();
  const now = Date.now();
  const kandidat = new Map<string, Kandidat>();
  const tambah = (w: string | null | undefined, sumber: string, nama?: string | null, tags?: string[]) => {
    const a = normalisasi(chain, w);
    if (!a) return;
    const k = kandidat.get(a) ?? { wallet: a, sumber: new Set<string>(), nama: null, tags: new Set<string>(), n: 0 };
    k.sumber.add(sumber);
    k.n++;
    if (nama && !k.nama) k.nama = nama;
    for (const t of tags ?? []) k.tags.add(t);
    kandidat.set(a, k);
  };

  // 1) Feed GMGN smart money & KOL
  for (const jenis of ["smartmoney", "kol"] as const) {
    const list = await fetchFeedWallet(chain, jenis, 200);
    for (const m of list) tambah(m.wallet, jenis === "kol" ? "kol" : "smart", m.nama, m.tags);
  }
  // 2) Top trader token yang benar-benar naik (pemenang coin bagus) — sekali per token
  const runners = db
    .prepare(
      `SELECT t.id, t.address, t.symbol, MIN(s.price_usd) AS lo, MAX(s.price_usd) AS hi, MAX(s.ts) AS tAkhir
       FROM tokens t JOIN token_snapshots s ON s.token_id = t.id
       WHERE t.chain = ? AND t.pair_created_at > ? AND COALESCE(t.liquidity_usd, 0) >= ?
       GROUP BY t.id HAVING lo > 0 AND hi / lo >= ? ORDER BY tAkhir DESC LIMIT 60`,
    )
    .all(chain, now - cfg.runnerHari * 86400e3, cfg.runnerLiqMinUsd, cfg.runnerKali) as Array<{ id: number; address: string; symbol: string | null }>;
  let tokenDipakai = 0;
  for (const r of runners) {
    if (tokenDipakai >= cfg.maksTokenRunner) break;
    const kunciT = `smart_runner_${chain}_${r.id}`;
    if (kvGet(kunciT) !== null) continue;
    kvSet(kunciT, String(now));
    tokenDipakai++;
    const tt = await fetchTopTraders(chain, r.address);
    if (!tt.dataAda) continue;
    for (const t of tt.traders) {
      if ((t.realizedProfit ?? t.profit ?? 0) <= 0 || t.mencurigakan === true) continue;
      tambah(t.address, "pemenang-token", null, t.tags);
    }
  }
  // 2b) PEMENANG PROYEK BAGUS (user 4 Sep 2026 19:40: "wallet pemenang dari narasi/proyek bagus,
  //     kalau bukan bot & banyak profit kita ikut"): token yang benar-benar jadi — puncak MCAP ≥
  //     proyekMcapMinUsd, masih ≥ proyekRetensi × puncak (bukan pump lalu mati), likuiditas & holder
  //     cukup, umur ≥ 12 jam. Top trader yang untung terealisasi ≥ $1k dan masuk ≤ 6 jam sejak pair
  //     dibuat = pemenang; menang di ≥2 proyek = prioritas & tier inti. Narasi proyek ikut dicatat.
  const menang = new Map<string, Array<{ simbol: string; narasi: string; untung: number }>>();
  const proyek = db
    .prepare(
      `SELECT t.id, t.address, t.symbol, t.holder_count, t.liquidity_usd, t.pair_created_at, MAX(s.mcap_usd) AS puncak,
              (SELECT mcap_usd FROM token_snapshots WHERE token_id = t.id ORDER BY ts DESC LIMIT 1) AS kini
       FROM tokens t JOIN token_snapshots s ON s.token_id = t.id
       WHERE t.chain = ? AND t.pair_created_at BETWEEN ? AND ? AND COALESCE(t.liquidity_usd, 0) >= ? AND COALESCE(t.holder_count, 0) >= ?
       GROUP BY t.id HAVING puncak >= ? AND kini >= puncak * ? ORDER BY puncak DESC LIMIT 40`,
    )
    .all(chain, now - 14 * 86400e3, now - 12 * 3600e3, cfg.proyekLiqMinUsd, cfg.proyekHolderMin, cfg.proyekMcapMinUsd, cfg.proyekRetensi) as Array<{
    id: number; address: string; symbol: string | null; pair_created_at: number | null; puncak: number; kini: number;
  }>;
  let proyekDipakai = 0;
  for (const p of proyek) {
    if (proyekDipakai >= cfg.maksProyek) break;
    const kunciP = `smart_proyek_${chain}_${p.id}`;
    if (kvGet(kunciP) !== null) continue;
    kvSet(kunciP, String(now));
    proyekDipakai++;
    const tokenRow = getTokenById(p.id);
    const narasi = tokenRow ? categoriesFor(tokenRow).map((k) => k.replace("kategori:", "")).slice(0, 2).join("/") || "umum" : "umum";
    const tt = await fetchTopTraders(chain, p.address);
    if (!tt.dataAda) continue;
    for (const t of tt.traders) {
      const untung = t.realizedProfit ?? t.profit ?? 0;
      if (untung < 1000 || t.mencurigakan === true || t.tags.some((x) => TAG_BURUK.test(x))) continue;
      const masukAwal = t.pegangSejak !== null && p.pair_created_at !== null ? t.pegangSejak * 1000 - p.pair_created_at <= 6 * 3600e3 : false;
      if (!masukAwal) continue;
      const a = normalisasi(chain, t.address);
      if (!a) continue;
      tambah(a, "pemenang-proyek", null, t.tags);
      menang.set(a, [...(menang.get(a) ?? []), { simbol: p.symbol ?? "?", narasi, untung }]);
    }
  }
  // 3) Pemenang nyata di data kita
  const nyata = db
    .prepare(
      `SELECT wallet, COUNT(DISTINCT token_id) AS tok, SUM(realized_usd) AS r FROM wallet_play
       WHERE chain = ? AND first_seen > ? AND realized_usd >= 1000 GROUP BY wallet HAVING tok >= 2 ORDER BY r DESC LIMIT 60`,
    )
    .all(chain, now - 14 * 86400e3) as Array<{ wallet: string; tok: number; r: number }>;
  for (const p of nyata) tambah(p.wallet, "pemenang-nyata");

  // Saringan awal: tag buruk, sudah tercatat smart, sudah dinilai < 7 hari
  const sudahSmart = new Set(
    listWalletWatch(false)
      .filter((w) => w.chain === chain && (w.label ?? "").startsWith("smart-"))
      .map((w) => (chain === "solana" ? w.address : w.address.toLowerCase())),
  );
  const antre = [...kandidat.values()]
    .filter((k) => !sudahSmart.has(k.wallet))
    .filter((k) => ![...k.tags].some((t) => TAG_BURUK.test(t)))
    .filter((k) => now - Number(kvGet(`smart_dinilai_${chain}_${k.wallet}`) ?? 0) > 7 * 86400e3)
    // pemenang ≥2 proyek bagus paling dulu, lalu yang muncul di banyak sumber
    .sort((a, b) => (menang.get(b.wallet)?.length ?? 0) * 100 + b.sumber.size * 10 + b.n - ((menang.get(a.wallet)?.length ?? 0) * 100 + a.sumber.size * 10 + a.n))
    .slice(0, cfg.maksNilaiPerJalan);

  // Penilaian dengan statistik 30 hari
  const lolos: Lolos[] = [];
  let bot = 0, belumCair = 0, kecil = 0, tagBuruk = 0, gagal = 0;
  for (const k of antre) {
    kvSet(`smart_dinilai_${chain}_${k.wallet}`, String(now));
    const s = await fetchWalletStats(chain, k.wallet);
    if (!s) { gagal++; continue; }
    const buys = s.buys30d ?? 0, sells = s.sells30d ?? 0, tx = s.txPerHari ?? 0;
    const realized = s.realizedProfitUsd ?? s.pnl30dUsd ?? 0;
    const common = (s.raw.common ?? {}) as Record<string, unknown>;
    const tagsRaw = ([] as unknown[]).concat((common.tags as unknown[]) ?? (s.raw.tags as unknown[]) ?? []).map(String);
    if (tx > cfg.botMaksTxPerHari) { bot++; continue; }
    if (buys < cfg.minBeli || sells < cfg.minJual) { belumCair++; continue; }
    if (realized < cfg.minRealizedUsd) { kecil++; continue; }
    if (tagsRaw.some((t) => TAG_BURUK.test(t))) { tagBuruk++; continue; }
    for (const t of tagsRaw) k.tags.add(t);
    lolos.push({ ...k, tx, buys, sells, realized, rasio: s.realizedPnlRatio, kluster: 1 });
  }

  // Kluster samaran: ≥3 token sama dimasuki dalam 90 detik → simpan wallet utama saja
  const q = db.prepare("SELECT token_id, first_seen FROM wallet_play WHERE chain = ? AND lower(wallet) = lower(?) AND first_seen > ?");
  const masuk = new Map<string, Array<{ token_id: number; first_seen: number }>>();
  for (const l of lolos) masuk.set(l.wallet, q.all(chain, l.wallet, now - 14 * 86400e3) as Array<{ token_id: number; first_seen: number }>);
  const induk = new Map<string, string>();
  const cari = (w: string): string => { let r = w; while (induk.has(r) && induk.get(r) !== r) r = induk.get(r)!; return r; };
  for (let i = 0; i < lolos.length; i++) {
    for (let j = i + 1; j < lolos.length; j++) {
      const a = masuk.get(lolos[i]!.wallet) ?? [], b = masuk.get(lolos[j]!.wallet) ?? [];
      let sama = 0;
      for (const x of a) { if (b.some((y) => y.token_id === x.token_id && Math.abs(x.first_seen - y.first_seen) < 90e3)) sama++; if (sama >= 3) break; }
      if (sama >= 3) induk.set(cari(lolos[i]!.wallet), cari(lolos[j]!.wallet));
    }
  }
  const anggota = new Map<string, Lolos[]>();
  for (const l of lolos) { const r = cari(l.wallet); anggota.set(r, [...(anggota.get(r) ?? []), l]); }
  const utama: Lolos[] = [];
  let samaran = 0;
  for (const list of anggota.values()) {
    const best = [...list].sort((a, b) => b.realized - a.realized)[0]!;
    best.kluster = list.length;
    utama.push(best);
    samaran += list.length - 1;
  }

  // Simpan
  let baru = 0, diperbarui = 0;
  const ringkas: string[] = [];
  for (const l of utama.sort((a, b) => b.realized - a.realized)) {
    const wins = menang.get(l.wallet) ?? [];
    const tier = (l.tx <= cfg.intiMaksTxPerHari && l.realized >= cfg.intiMinRealizedUsd) || wins.length >= 2 ? "inti" : "percobaan";
    const teksMenang = wins.length ? `; menang di ${wins.map((w) => `$${w.simbol} (${w.narasi}, +$${Math.round(w.untung / 1000)}k)`).join(", ")}` : "";
    const label = `smart-${chain} ${tier} (${[...l.sumber].join("+")}${l.nama ? " " + l.nama : ""}): realized $${Math.round(l.realized)}${l.rasio !== null ? ` (${(l.rasio * 100).toFixed(0)}%)` : ""}, ${l.buys}/${l.sells} beli/jual 30h, ${l.tx.toFixed(1)} tx/hari${l.kluster > 1 ? `, utama kluster ${l.kluster}` : ""}${teksMenang}`;
    const row = addWalletWatch(chain, l.wallet, label);
    if (row) baru++;
    else { db.prepare("UPDATE wallet_watch SET label = ?, aktif = 1 WHERE chain = ? AND lower(address) = lower(?)").run(label, chain, l.wallet); diperbarui++; }
    if (ringkas.length < 5) ringkas.push(`${l.wallet.slice(0, 8)}… ${tier} $${Math.round(l.realized)} ${l.tx.toFixed(0)}tx/h`);
  }
  const total = listWalletWatch(true).filter((w) => w.chain === chain && (w.label ?? "").startsWith("smart-")).length;
  logger.info(`walletSmart ${chain}: proyek bagus dinilai ${proyekDipakai}/${proyek.length}, pemenang proyek ${[...menang.values()].filter((w) => w.length >= 2).length} wallet menang ≥2 proyek`);
  logger.info(`walletSmart ${chain}: kandidat ${kandidat.size}, dinilai ${antre.length}, bot ${bot}, belum cair ${belumCair}, realized kecil ${kecil}, tag buruk ${tagBuruk}, samaran ${samaran}, gagal ${gagal} → lolos ${utama.length} (baru ${baru}, diperbarui ${diperbarui}); total smart-${chain} aktif ${total}`);
  if (baru > 0) notify(`🧠 Wallet bagus ${chain}: +${baru} baru (total ${total} dipantau). Dinilai ${antre.length}: ${bot} bot, ${samaran} samaran kluster, ${kecil} untung kecil.\n${ringkas.join("\n")}`);
}
