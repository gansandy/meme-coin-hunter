import { getConfig } from "../config.js";
import { getDb, kvDel, kvSet } from "../db/database.js";
import type { LivePositionRow } from "../db/live.js";
import type { Chain } from "../collectors/types.js";
import { batalkanStrategi, daftarStrategi, walletUntuk } from "./gmgnTrade.js";
import { formatJakarta } from "../util/time.js";
import { logger } from "../util/logger.js";

// PERINTAH /stop_gmgn (10 Sep 2026): melihat & membatalkan order stop mandiri GMGN (limit_order/stop_loss, grup
// "LimitOrder") yang dipasang bot sesudah TP1/TP2 (eksekutorLive.pasangStopDasar → kv live_sl_dasar[1]_<lp.id> =
// "order:<order_id>:<lantai>"). Latar: order LimitOrder hanya benar-benar batal bila body cancel memuat
// order_type:"limit_order" (uji 8 Sep 14:55: tanpa itu code 0 tapi order tetap running) — dari GMGN web pun
// order semacam ini pernah tidak terbatalkan, jadi perlu jalur dari Telegram. Semua panggilan GMGN berjarak
// ≥ 6 dtk (batas laju paket gratis; lihat tungguOrder).

const JARAK_GMGN_MS = 6_000;
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Satu catatan stop bot dari kv live_sl_dasar*. */
export interface CatatanStop {
  kunci: string; // live_sl_dasar_<id> (lantai TP2) / live_sl_dasar1_<id> (lantai TP1)
  tahap: "TP1" | "TP2";
  lpId: number;
  status: string; // nilai kv mentah
  orderId: string | null; // hanya bila status "order:<id>:<lantai>"
  lantai: number | null;
  lp: LivePositionRow | null;
}

/** Semua kv live_sl_dasar* + baris posisi live-nya (bisa CLOSED — order lama yang mungkin masih tergantung di GMGN). */
export function daftarCatatanStop(): CatatanStop[] {
  const rows = getDb().prepare("SELECT key, value FROM kv WHERE key LIKE 'live_sl_dasar%' ORDER BY key").all() as Array<{ key: string; value: string }>;
  const hasil: CatatanStop[] = [];
  for (const r of rows) {
    const m = r.key.match(/^live_sl_dasar(1?)_(\d+)$/);
    if (!m) continue; // mis. *_tembus (penghitung tembus lantai)
    const lpId = Number(m[2]);
    const lp = (getDb().prepare("SELECT * FROM live_positions WHERE id = ?").get(lpId) as LivePositionRow | undefined) ?? null;
    const mo = r.value.match(/^order:([^:]+):?(.*)$/);
    const lantai = mo?.[2] ? Number(mo[2]) : NaN;
    hasil.push({ kunci: r.key, tahap: m[1] === "1" ? "TP1" : "TP2", lpId, status: r.value, orderId: mo?.[1] ?? null, lantai: Number.isFinite(lantai) ? lantai : null, lp });
  }
  return hasil;
}

/** Chain live yang memakai wallet EVM (order LimitOrder Solana belum pernah dipasang bot). */
function chainEvmLive(): Chain[] {
  return (getConfig().gmgnTrade.chains as Chain[]).filter((c) => c !== "solana" && walletUntuk(c));
}

function daftarDariRespons(data: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
  const o = (data ?? {}) as Record<string, unknown>;
  for (const k of ["list", "orders", "items", "data"]) if (Array.isArray(o[k])) return o[k] as Array<Record<string, unknown>>;
  return [];
}

const s = (v: unknown): string => (v === undefined || v === null ? "" : String(v));
const angka = (v: unknown): string => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n.toPrecision(3) : s(v);
};

/** Satu baris ringkas untuk order GMGN (bentuk field mengikuti uji-strategi-gmgn.ts 8 Sep). */
function barisOrderGmgn(o: Record<string, unknown>): string {
  const id = s(o.order_id ?? o.id);
  const st = s(o.strategy_status ?? o.status);
  const tipe = [s(o.order_type), s(o.sub_order_type)].filter(Boolean).join("/");
  const token = s(o.base_token ?? o.token_address);
  const harga = s(o.check_price ?? o.trigger_price ?? o.open_price);
  const dibuat = Number(o.create_time ?? 0);
  const kapan = dibuat > 0 ? formatJakarta(dibuat < 1e12 ? dibuat * 1000 : dibuat) : "";
  return `  • \`${id}\` ${st}${tipe ? ` ${tipe}` : ""} token ${token.slice(0, 10)}… pemicu ${angka(harga)}${kapan ? ` (${kapan})` : ""}`;
}

/**
 * Teks daftar: (1) catatan bot (kv), (2) order LimitOrder di GMGN per chain live EVM (GET /v1/trade/strategy/orders?
 * group_tag=LimitOrder). Order GMGN yang tidak dikenal bot ditandai — kandidat untuk /stop_gmgn batal.
 * `tanpaApi` = hanya bagian kv (untuk uji lokal tanpa kunci GMGN).
 */
export async function teksDaftarStopGmgn(tanpaApi = false): Promise<string> {
  const baris: string[] = [];
  const catatan = daftarCatatanStop();
  const aktif = catatan.filter((c) => c.orderId);
  baris.push(`🛡️ *Stop GMGN tercatat bot* (${aktif.length} order, ${catatan.length} kv)`);
  if (catatan.length === 0) baris.push("  (tidak ada kv live_sl_dasar*)");
  for (const c of catatan) {
    const lp = c.lp;
    const nama = lp ? `LIVE #${lp.id} $${lp.symbol ?? "?"} ${lp.chain} ${lp.status}${lp.status === "OPEN" ? ` sisa ${(lp.sisa_bps / 100).toFixed(0)}%` : ""}` : `LIVE #${c.lpId} (baris tidak ada)`;
    if (c.orderId) baris.push(`  • ${nama} — ${c.tahap} order \`${c.orderId}\` lantai ${c.lantai !== null ? c.lantai.toPrecision(3) : "?"}`);
    else baris.push(`  • ${nama} — ${c.tahap} status ${c.status.slice(0, 40)}`);
  }
  if (tanpaApi) return baris.join("\n");

  const dikenal = new Set(aktif.map((c) => c.orderId as string));
  const chains = chainEvmLive();
  if (chains.length === 0) baris.push("\n(tidak ada chain live dengan wallet EVM — GMGN tidak diperiksa)");
  let pertama = true;
  for (const chain of chains) {
    if (!pertama) await tidur(JARAK_GMGN_MS);
    pertama = false;
    baris.push(`\n📡 *GMGN LimitOrder ${chain}*`);
    try {
      const res = await daftarStrategi(chain, { group_tag: "LimitOrder" });
      if (!res.ok) { baris.push(`  gagal: ${(res.msg || `HTTP ${res.http}`).slice(0, 120)}`); continue; }
      const semua = daftarDariRespons(res.data);
      if (semua.length === 0) { baris.push("  (tidak ada order)"); continue; }
      for (const o of semua) {
        const id = s(o.order_id ?? o.id);
        baris.push(barisOrderGmgn(o) + (id && !dikenal.has(id) ? " ⚠️ tidak dikenal bot" : ""));
      }
    } catch (err) {
      baris.push(`  gagal: ${String(err).slice(0, 120)}`);
    }
  }
  baris.push("\nBatalkan: /stop\\_gmgn batal <order\\_id> [chain]");
  return baris.join("\n");
}

/**
 * Batalkan satu order LimitOrder di GMGN (POST /v1/trade/strategy/cancel + order_type:"limit_order"), lalu bersihkan kv:
 * live_sl_dasar*_<id> → "batal_manual:<ts>" (bukan dihapus — kv kosong membuat pasangStopDasar memasang ulang stop pada
 * tick berikutnya; nilai ini membuatnya diam, sama seperti "diganti") dan penghitung *_tembus dihapus.
 * Chain: dari catatan bot bila dikenal; kalau tidak, argumen chain; kalau tidak ada, dicoba tiap chain live EVM berjarak 6 dtk.
 */
export async function batalStopGmgn(orderId: string, chainArg?: string | null): Promise<string> {
  const id = orderId.trim();
  if (!/^[A-Za-z0-9-]{8,80}$/.test(id)) return "order_id tidak valid.";
  const catatan = daftarCatatanStop().filter((c) => c.orderId === id);
  let chains: Chain[];
  if (catatan[0]?.lp) chains = [catatan[0].lp.chain as Chain];
  else if (chainArg) {
    if (!["bsc", "base", "robinhood", "solana"].includes(chainArg)) return `chain "${chainArg}" tidak dikenal (bsc|base|robinhood|solana).`;
    chains = [chainArg as Chain];
  } else chains = chainEvmLive();
  if (chains.length === 0) return "Tidak ada chain live dengan wallet — sebutkan chain: /stop_gmgn batal <order_id> <chain>.";

  const hasil: string[] = [];
  let sukses: Chain | null = null;
  let pertama = true;
  for (const chain of chains) {
    const from = walletUntuk(chain);
    if (!from) { hasil.push(`${chain}: wallet belum diisi`); continue; }
    if (!pertama) await tidur(JARAK_GMGN_MS);
    pertama = false;
    try {
      const res = await batalkanStrategi(chain, from, id, { order_type: "limit_order" });
      if (res.ok) { sukses = chain; hasil.push(`${chain}: dibatalkan (code 0)`); break; }
      // "Operation is forbidden"/not found = order sudah tertutup/terisi di GMGN — bersihkan kv juga
      if (/forbidden|not found|closed|finished|not exist/i.test(res.msg)) { sukses = chain; hasil.push(`${chain}: ${res.msg.slice(0, 80)} (sudah tertutup di GMGN)`); break; }
      hasil.push(`${chain}: gagal — ${(res.msg || `HTTP ${res.http}`).slice(0, 120)}`);
    } catch (err) {
      hasil.push(`${chain}: gagal — ${String(err).slice(0, 120)}`);
    }
  }
  if (sukses) {
    for (const c of catatan) {
      kvSet(c.kunci, `batal_manual:${Date.now()}`);
      kvDel(`${c.kunci}_tembus`);
    }
    logger.info(`stop GMGN ${id.slice(0, 8)}… dibatalkan manual (${sukses}); kv dibersihkan: ${catatan.map((c) => c.kunci).join(", ") || "-"}`);
  }
  const catatanTeks = catatan.length
    ? `\nCatatan bot: ${catatan.map((c) => `${c.kunci}${c.lp ? ` (LIVE #${c.lp.id} $${c.lp.symbol ?? "?"})` : ""}`).join(", ")}${sukses ? " → batal_manual; bot tidak memasang ulang stop untuk posisi ini." : ""}`
    : "\nOrder ini tidak tercatat bot (tidak ada kv)."
  return `${sukses ? "✅" : "❌"} Batal stop GMGN \`${id}\`\n${hasil.join("\n")}${catatanTeks}${sukses && catatan.some((c) => c.lp?.status === "OPEN") ? "\n⚠️ Posisi live masih OPEN tanpa stop GMGN — hanya dijaga bot (TP/thesis/time stop)." : ""}`;
}
