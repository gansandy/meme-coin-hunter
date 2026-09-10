import { getDb } from "../db/database.js";
import { ringkasHitTrader } from "../belajar/validasiTrader.js";
import { formatJakarta } from "../util/time.js";

// Ringkasan hasil per varian (paper) untuk satu chain & jendela waktu — perintah Telegram
// /hasil <chain|semua> [jam]. Dibuat 4 Sep 2026 malam (user: "bsc pastikan dicek, saya mau
// trade di bsc") agar user bisa memeriksa sendiri tanpa menunggu saya.
// Catatan kejujuran: posisi yang dibuka sebelum 4 Sep 2026 14:45 WIB terdistorsi latensi monitor
// (TP/SL telat 3–73 menit) — ringkasan menandainya bila jendela mencakup masa itu.

const BATAS_LATENSI = 1788507900000; // 4 Sep 2026 14:45 WIB

interface Baris {
  id: number;
  status: string;
  opened_at: number;
  closed_at: number | null;
  capital_usd: number;
  tokens_qty: number;
  avg_entry_price: number | null;
  realized_pnl_usd: number;
  close_reason: string | null;
  symbol: string | null;
  chain: string;
  price_usd: number | null;
  varian: string;
}

export function ringkasHasil(chain: string | null, jam: number): string {
  const sejak = Date.now() - jam * 3600e3;
  const rows = getDb()
    .prepare(
      `SELECT p.id, p.status, p.opened_at, p.closed_at, p.capital_usd, p.tokens_qty, p.avg_entry_price, p.realized_pnl_usd, p.close_reason,
              t.symbol, t.chain, t.price_usd, COALESCE(k.value, 'proposal') AS varian
       FROM positions p JOIN tokens t ON t.id = p.token_id LEFT JOIN kv k ON k.key = 'varian_posisi_' || p.id
       WHERE p.opened_at > ? AND p.status != 'CANCELLED' ${chain ? "AND t.chain = ?" : ""}
       ORDER BY p.opened_at`,
    )
    .all(...(chain ? [sejak, chain] : [sejak])) as Baris[];
  const label = chain ?? "semua chain";
  if (rows.length === 0) return `Tidak ada posisi ${label} dalam ${jam} jam terakhir.`;

  const agg = new Map<string, { n: number; tutup: number; menang: number; pnl: number; buka: number; unreal: number }>();
  for (const r of rows) {
    const a = agg.get(r.varian) ?? { n: 0, tutup: 0, menang: 0, pnl: 0, buka: 0, unreal: 0 };
    a.n++;
    if (r.status === "OPEN") {
      a.buka++;
      a.unreal += r.tokens_qty * ((r.price_usd ?? 0) - (r.avg_entry_price ?? 0));
    } else {
      a.tutup++;
      a.pnl += r.realized_pnl_usd;
      if (r.realized_pnl_usd > 0) a.menang++;
    }
    agg.set(r.varian, a);
  }
  const usd = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;
  const baris: string[] = [`📊 Hasil paper ${label}, ${jam} jam terakhir (${rows.length} posisi)`];
  for (const [v, a] of [...agg.entries()].sort((x, y) => y[1].pnl - x[1].pnl)) {
    baris.push(`• ${v}: ${a.n} dibuka, ${a.tutup} tutup, ${a.menang} menang, PnL ${usd(a.pnl)}${a.buka ? ` | ${a.buka} terbuka (${usd(a.unreal)} belum terealisasi)` : ""}`);
  }
  const terakhir = rows.slice(-8);
  baris.push("Terbaru:");
  for (const r of terakhir) {
    const pct = r.avg_entry_price && r.price_usd ? `${((r.price_usd / r.avg_entry_price - 1) * 100).toFixed(0)}%` : "?";
    baris.push(
      r.status === "OPEN"
        ? `  ${r.varian} $${r.symbol ?? "?"} ${formatJakarta(r.opened_at).slice(-5)} terbuka ${pct}`
        : `  ${r.varian} $${r.symbol ?? "?"} ${formatJakarta(r.opened_at).slice(-5)} ${usd(r.realized_pnl_usd)} ${String(r.close_reason ?? "").slice(0, 38)}`,
    );
  }
  if (sejak < BATAS_LATENSI) baris.push("⚠️ Jendela ini memuat posisi sebelum 4 Sep 14:45 yang terdistorsi latensi monitor (TP/SL telat).");
  return baris.join("\n").slice(0, 3900);
}

/** Papan skor per trader copyfomo (F/F4/Fb/F4b) — /trader [jam]. Tier: inti (29 lama) vs baru. */
export function ringkasTrader(jam: number): string {
  const sejak = Date.now() - jam * 3600e3;
  const rows = getDb()
    .prepare(
      `SELECT p.id, p.status, p.opened_at, p.realized_pnl_usd, t.address, t.chain, k.value AS varian,
              (SELECT a.handle FROM kol_alert a WHERE lower(a.ca) = lower(t.address) AND a.arah = 'beli' AND a.pada <= p.opened_at + 5000 ORDER BY a.pada DESC LIMIT 1) AS handle
       FROM positions p JOIN tokens t ON t.id = p.token_id JOIN kv k ON k.key = 'varian_posisi_' || p.id
       WHERE p.opened_at > ? AND p.status != 'CANCELLED' AND k.value IN ('F','F4','Fb','F4b')`,
    )
    .all(sejak) as Array<{ id: number; status: string; opened_at: number; realized_pnl_usd: number; chain: string; varian: string; handle: string | null }>;
  if (rows.length === 0) return `Tidak ada posisi F/F4 dalam ${jam} jam terakhir.`;
  const inti = new Set(((JSON.parse((getDb().prepare("SELECT value FROM kv WHERE key = 'trader_inti'").get() as { value: string } | undefined)?.value ?? "[]") as string[])).map((h) => h.toLowerCase()));
  const agg = new Map<string, { n: number; tutup: number; menang: number; pnl: number; chains: Set<string> }>();
  for (const r of rows) {
    const h = r.handle ?? "?";
    const a = agg.get(h) ?? { n: 0, tutup: 0, menang: 0, pnl: 0, chains: new Set<string>() };
    a.n++; a.chains.add(r.chain);
    if (r.status !== "OPEN") { a.tutup++; a.pnl += r.realized_pnl_usd; if (r.realized_pnl_usd > 0) a.menang++; }
    agg.set(h, a);
  }
  const usd = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(0)}`;
  const baris = [`🏅 Trader copyfomo ${jam} jam terakhir (posisi F+F4; ★ inti, ☆ baru)`];
  // 10 Sep 2026 (validasi trader inti §6): baris "hit TP1 7h/30h" dari trader_validasi (beli pertama per CA → puncak 24 jam)
  const hit = ringkasHitTrader([...agg.keys()]);
  for (const [h, a] of [...agg.entries()].sort((x, y) => y[1].pnl - x[1].pnl)) {
    baris.push(`${inti.size === 0 || inti.has(h.toLowerCase()) ? "★" : "☆"} ${h}: ${a.n} posisi, ${a.menang}/${a.tutup} menang, ${usd(a.pnl)} (${[...a.chains].map((c) => c.slice(0, 3)).join(",")})`);
    const v = hit.get(h.toLowerCase());
    if (v) baris.push(`    ${v}`);
  }
  const tierAgg = (pred: (h: string) => boolean) => { let n = 0, menang = 0, tutup = 0, pnl = 0; for (const [h, a] of agg) if (pred(h)) { n += a.n; menang += a.menang; tutup += a.tutup; pnl += a.pnl; } return `${n} posisi, ${menang}/${tutup} menang, ${usd(pnl)}`; };
  if (inti.size > 0) baris.push("", `★ inti: ${tierAgg((h) => inti.has(h.toLowerCase()))}`, `☆ baru: ${tierAgg((h) => !inti.has(h.toLowerCase()))}`);
  return baris.join("\n").slice(0, 3900);
}
