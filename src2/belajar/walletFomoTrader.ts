import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { fetchTopTradersMentah } from "../collectors/gmgnOpen.js";
import { catatWalletFomo } from "../db/fomoWallet.js";
import type { Chain } from "../collectors/types.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";
import { blokPada, desimalToken, hex, pad, rpc, verifikasiBeli, TOPIK_TRANSFER, type HasilVerifikasi, type LogRantai } from "./pantauWalletFomo.js";

// ============================================================================
// PENEMU WALLET TRADER COPYFOMO (varian FW, user 5 Sep 2026 14:00: "buat varian baru khusus wallet
// Fomo, jangan dicampur ke W"). Alert copyfomo hanya menyebut nama trader, ukuran, token, dan waktu —
// bukan alamat wallet. Kita cocokkan tiap alert BELI PERTAMA ke daftar top trader token itu di GMGN:
// wallet yang mulai memegang (start_holding_at) 0–jendelaMenit SEBELUM alert dan volume belinya
// 0,5–2× ukuran alert = kandidat; lalu tx belinya dicari di chain dan struknya diverifikasi
// (dibayar wallet itu sendiri, lewat swap). Wallet yang lolos dipantau langsung di chain oleh
// belajar/pantauWalletFomo.ts. Pengukuran 5 Sep: alert copyfomo 2–130 dtk di belakang transaksi
// aslinya — di sinilah keunggulan waktunya.
// ============================================================================

interface AlertRow {
  id: number;
  pada: number;
  handle: string;
  symbol: string | null;
  chain: string | null;
  ca: string;
  size_usd: number | null;
  kelipatan: number | null;
}

export async function temukanWalletFomoTick(): Promise<void> {
  const cfg = getConfig().fomoWallet;
  if (!cfg.aktif) return;
  const now = Date.now();
  const alerts = getDb()
    .prepare(
      `SELECT id, pada, handle, symbol, chain, ca, size_usd, kelipatan FROM kol_alert
       WHERE arah = 'beli' AND size_usd >= ? AND pada > ? AND pada < ? ORDER BY pada`,
    )
    .all(cfg.minBeliUsd, now - cfg.lihatMundurJam * 3600_000, now - 3 * 60_000) as AlertRow[];
  let diproses = 0;
  let cocok = 0;
  for (const a of alerts) {
    if (!a.chain || !(cfg.chains as string[]).includes(a.chain)) continue;
    if (getConfig().uji.handleBlokir.some((h) => h.toLowerCase() === a.handle.toLowerCase())) continue;
    if (!/^0x[0-9a-fA-F]{40}$/.test(a.ca)) continue; // hanya chain EVM
    if (kvGet(`fw_alert_${a.id}`) !== null) continue;
    if (diproses >= cfg.maksAlertPerTick) break;
    kvSet(`fw_alert_${a.id}`, String(now));
    diproses++;
    let list: Array<Record<string, unknown>> = [];
    try {
      list = await fetchTopTradersMentah(a.chain as Chain, a.ca, 100);
    } catch (err) {
      logger.debug({ err: String(err) }, "walletFomoTrader: top traders gagal");
      continue;
    }
    const ukuran = a.size_usd ?? 0;
    // Beli ULANG (kelipatan terisi): wallet sudah memegang sejak lama → cocokkan dengan last_active_timestamp
    // (aktivitas terakhir) dan syarat buy_tx_count ≥ 2; rasio volume kumulatif ≥ ukuran alert; harus kandidat tunggal.
    const ulang = a.kelipatan !== null && a.kelipatan !== undefined;
    // Temuan verifikasi on-chain 5 Sep 2026: start_holding_at GMGN = waktu blok persis. Wallet yang
    // beli SETELAH alert (dt < 0) = pengikut copyfomo. Wallet dengan buy_volume 0 yang "mulai memegang"
    // detik-detik sebelum alert = alokasi peluncuran/vault/airdrop (TANUKI/QUOTA: token dicetak pabrik
    // ke kontrak, bukan dibeli) — BUKAN trader. Trader asli: beli lewat swap (volume > 0, rasio ≈ 1)
    // 2–130 dtk SEBELUM alert (contoh FartmanSacks $ROBINVAULT: rasio 1,01, +98 dtk).
    const kandidat = list
      .map((t) => ({
        w: String(t.address ?? ""),
        mulai: Number((ulang ? (t.last_active_timestamp ?? t.start_holding_at) : t.start_holding_at) ?? 0) * 1000,
        beli: Number(t.buy_volume_cur ?? t.buy_volume ?? 0),
        nBeli: Number(t.buy_tx_count_cur ?? 0),
        tags: Array.isArray(t.tags) ? (t.tags as unknown[]).map(String) : [],
      }))
      .filter((t) => /^0x[0-9a-fA-F]{40}$/.test(t.w) && t.mulai > 0 && t.beli > 0 && ukuran > 0)
      .map((t) => ({ ...t, dt: a.pada - t.mulai, rasio: t.beli / ukuran }))
      .filter((t) => t.dt >= -2_000 && t.dt <= cfg.jendelaMenit * 60_000)
      .filter((t) => !t.tags.some((x) => /bot|sniper|bundl|wash|rat|sandwich/i.test(x)))
      .filter((t) => (ulang ? t.nBeli >= 2 && t.rasio >= 1 : t.rasio >= 0.5 && t.rasio <= 2))
      .sort((x, y) => Math.abs(Math.log(x.rasio)) - Math.abs(Math.log(y.rasio)));
    const c = kandidat[0];
    if (!c) continue;
    const c2 = kandidat[1];
    if (ulang && c2) continue; // beli ulang: hanya bila kandidat tunggal dalam jendela (tanpa rasio tepat, ambigu = lewati)
    if (!ulang && c2 && Math.abs(Math.log(c2.rasio)) < 0.2 && Math.abs(Math.log(c.rasio)) < 0.2) continue; // dua kandidat sama pas = ambigu
    // Verifikasi on-chain: cari tx tempat wallet menerima token itu di sekitar start_holding_at,
    // lalu periksa struknya (dibayar wallet sendiri, lewat swap). Lolos = bukti kuat tunggal.
    if (getConfig().fomoWallet.walletBlokir.some((x) => x.toLowerCase() === c.w.toLowerCase())) continue; // wallet busuk, jangan dipetakan lagi
    let v: HasilVerifikasi | null = null;
    try {
      v = await verifikasiKandidat(a.chain, c.w, a.ca, c.mulai);
    } catch (err) {
      logger.debug({ err: String(err) }, "walletFomoTrader: verifikasi on-chain gagal");
    }
    if (v && !v.ok) {
      logger.info(`walletFomoTrader: ${a.handle} kandidat ${c.w.slice(0, 10)} $${a.symbol} ditolak on-chain: ${v.alasan}`);
      continue;
    }
    const row = catatWalletFomo(a.handle, a.chain, c.w.toLowerCase(), {
      token: a.ca,
      simbol: a.symbol,
      alertPada: a.pada,
      txPada: c.mulai,
      ukuranAlert: ukuran,
      ukuranTx: v?.usd ?? c.beli,
      tags: c.tags,
      verifikasi: v?.ok ? "onchain" : undefined,
    });
    cocok++;
    if (v?.ok || row.hits === cfg.minHits) {
      const dasar = v?.ok ? `tx beli $${a.symbol} $${Math.round(v.usd ?? 0)} terverifikasi di chain (${v.alasan})` : `cocok di ${row.hits} token`;
      notify(`🔗 Wallet trader Fomo terkonfirmasi: ${a.handle} (${a.chain}) = ${c.w.slice(0, 8)}…${c.w.slice(-4)} — ${dasar}. Mulai dipantau langsung di chain (varian FW).`);
    }
  }
  if (diproses > 0) logger.info(`walletFomoTrader: ${diproses} alert dicocokkan, ${cocok} wallet cocok`);
}

/** Cari tx tempat `wallet` menerima `token` di sekitar `sekitarTs` (±1500 blok dari blok pada waktu itu), lalu verifikasi struknya. */
async function verifikasiKandidat(chain: string, wallet: string, token: string, sekitarTs: number): Promise<HasilVerifikasi | null> {
  const pusat = await blokPada(chain, sekitarTs);
  if (!pusat) return null;
  const logs = (await rpc(chain, "eth_getLogs", [
    { fromBlock: hex(Math.max(1, pusat - 1500)), toBlock: hex(pusat + 1500), address: token, topics: [TOPIK_TRANSFER, null, pad(wallet)] },
  ])) as LogRantai[] | null;
  if (!Array.isArray(logs) || logs.length === 0) return null;
  const terdekat = [...logs].sort((x, y) => Math.abs(parseInt(x.blockNumber, 16) - pusat) - Math.abs(parseInt(y.blockNumber, 16) - pusat))[0]!;
  const dec = await desimalToken(chain, token);
  return verifikasiBeli(chain, wallet, token, terdekat.transactionHash, dec);
}
