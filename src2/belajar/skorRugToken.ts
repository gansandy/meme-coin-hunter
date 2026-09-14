// SKOR RUG PER TOKEN (Profit v1 A4, PM 15 Sep 2026) — lapisan DB di atas keputusan/skorRug.ts (murni).
//   • nilaiSkorRugToken: skor dari tokens.security_json + gmgn_json (+ data segar GMGN saat beli live), disimpan ke tabel skor_rug.
//   • skorRugTick (job skor-rug, 5 mnt): semua token baru dinilai ≥ tundaMenit setelah pertama terlihat (konteks 'baru'), lalu baris
//     yang berumur ≥ 26 jam diberi label rug24 (status RUGGED, likuiditas < 20 % puncak, atau harga < 15 % puncak dalam 24 jam).
//   • kalibrasiSkorRug: tingkat rug per rentang skor — dibaca laporan PM & /rug; bahan kalibrasi Tahap B.
import type Database from "better-sqlite3";
import type { SecurityReport } from "../collectors/types.js";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import type { TokenRow } from "../db/repos.js";
import { alasanScamDariGmgnJsonStr } from "../keputusan/scamTransferIn.js";
import { hitungSkorRug, type HasilSkorRug } from "../keputusan/skorRug.js";
import { logger } from "../util/logger.js";

export interface InfoSegarRug { top10Pct?: number | null; bundleRatio?: number | null; devHoldRatio?: number | null; liquidity?: number | null; mcap?: number | null }

export function nilaiSkorRugToken(
  token: TokenRow,
  segar: { security?: SecurityReport | null; info?: InfoSegarRug | null } = {},
  konteks: "baru" | "live" | "cek" = "cek",
  simpan = true,
  db: Database.Database = getDb(),
): HasilSkorRug {
  let security: Partial<SecurityReport> | null = null;
  try { security = token.security_json ? (JSON.parse(token.security_json) as Partial<SecurityReport>) : null; } catch { security = null; }
  if (segar.security) {
    const gabung: Record<string, unknown> = { ...(security ?? {}) };
    for (const [k, v] of Object.entries(segar.security)) if (v !== null && v !== undefined) gabung[k] = v; // nilai kosong tidak menimpa data lama
    security = gabung as Partial<SecurityReport>;
  }
  let gmgn: Record<string, unknown> | null = null;
  try { gmgn = token.gmgn_json ? (JSON.parse(token.gmgn_json) as Record<string, unknown>) : null; } catch { gmgn = null; }
  const h = hitungSkorRug({
    chain: token.chain, security, gmgn, liquidityUsd: token.liquidity_usd, mcapUsd: token.mcap_usd, vol24hUsd: token.vol24h_usd,
    scam: alasanScamDariGmgnJsonStr(token.gmgn_json), segar: segar.info ?? null,
  });
  if (simpan) {
    db.prepare("INSERT INTO skor_rug (token_id, chain, pada, konteks, skor, keras, komponen_json) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(token.id, token.chain, Date.now(), konteks, h.skor, h.keras ? 1 : 0, JSON.stringify(h.komponen));
  }
  return h;
}

/** 1 = rug/ambruk dalam 24 jam, 0 = tidak, null = data harga tidak cukup. */
export function labelRug24(db: Database.Database, tokenId: number, sejak: number): 0 | 1 | null {
  const t = db.prepare("SELECT status FROM tokens WHERE id = ?").get(tokenId) as { status: string } | undefined;
  if (t?.status === "RUGGED") return 1;
  const sn = db.prepare("SELECT price_usd p, liquidity_usd l FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts").all(tokenId, sejak, sejak + 24 * 3600e3) as Array<{ p: number | null; l: number | null }>;
  if (sn.length < 4) return null;
  let pkP = 0, pkL = 0;
  for (const s of sn) {
    if (s.p && s.p > 0) { if (s.p > pkP) pkP = s.p; else if (s.p < pkP * 0.15) return 1; }
    if (s.l && s.l > 0) { if (s.l > pkL) pkL = s.l; else if (s.l < pkL * 0.2) return 1; }
  }
  return 0;
}

let sedangJalan = false;
export async function skorRugTick(): Promise<void> {
  if (sedangJalan) return;
  sedangJalan = true;
  try {
    const db = getDb();
    const cfg = getConfig().skorRug;
    const now = Date.now();
    let kursor = Number(kvGet("skor_rug_kursor") ?? 0);
    if (!kursor) {
      // mulai dari token yang terlihat mulai sekarang (riwayat lama tidak dinilai massal)
      kursor = (db.prepare("SELECT MAX(id) AS m FROM tokens").get() as { m: number | null }).m ?? 0;
      kvSet("skor_rug_kursor", String(kursor));
    }
    const rows = db.prepare("SELECT * FROM tokens WHERE id > ? ORDER BY id LIMIT ?").all(kursor, cfg.maksPerTick) as TokenRow[];
    let dinilai = 0;
    db.transaction(() => {
      for (const t of rows) {
        if (t.first_seen_at > now - cfg.tundaMenit * 60e3) break; // data keamanan biasanya menyusul beberapa menit setelah terlihat
        nilaiSkorRugToken(t, {}, "baru", true, db);
        kursor = t.id;
        dinilai++;
      }
    })();
    kvSet("skor_rug_kursor", String(kursor));
    const belum = db.prepare("SELECT id, token_id, pada FROM skor_rug WHERE dilabel_pada IS NULL AND pada < ? ORDER BY pada LIMIT 1500").all(now - 26 * 3600e3) as Array<{ id: number; token_id: number; pada: number }>;
    const upd = db.prepare("UPDATE skor_rug SET rug24 = ?, dilabel_pada = ? WHERE id = ?");
    db.transaction(() => { for (const b of belum) upd.run(labelRug24(db, b.token_id, b.pada), now, b.id); })();
    if (dinilai > 0 || belum.length > 0) logger.info(`skor rug: ${dinilai} token baru dinilai, ${belum.length} dilabel hasil 24 jam`);
  } catch (err) {
    logger.warn({ err: String(err) }, "skor rug tick gagal");
  } finally {
    sedangJalan = false;
  }
}

export interface BarisKalibrasi { rentang: string; n: number; rug: number; tingkat: number | null }
export function kalibrasiSkorRug(hari = 7, db: Database.Database = getDb()): BarisKalibrasi[] {
  const rows = db.prepare("SELECT skor, rug24 FROM skor_rug WHERE konteks = 'baru' AND rug24 IS NOT NULL AND pada > ?").all(Date.now() - hari * 86400e3) as Array<{ skor: number; rug24: number }>;
  const rentang: Array<[string, number, number]> = [["0–25", 0, 25], ["26–40", 26, 40], ["41–55", 41, 55], ["56–70", 56, 70], ["71–100", 71, 100]];
  return rentang.map(([nama, a, b]) => {
    const v = rows.filter((r) => r.skor >= a && r.skor <= b);
    const rug = v.filter((r) => r.rug24 === 1).length;
    return { rentang: nama, n: v.length, rug, tingkat: v.length ? rug / v.length : null };
  });
}

/** Teks untuk /rug <CA>: skor kini + komponen + kalibrasi 7 hari. */
export function ringkasSkorRug(ca: string): string {
  const db = getDb();
  const alamat = ca.trim();
  const rows = (/^0x/i.test(alamat)
    ? db.prepare("SELECT * FROM tokens WHERE chain IN ('robinhood', 'bsc', 'base') AND address = ?").all(alamat.toLowerCase())
    : db.prepare("SELECT * FROM tokens WHERE chain = 'solana' AND address = ?").all(alamat)) as TokenRow[];
  const kal = kalibrasiSkorRug(7, db);
  const teksKal = kal.map((k) => `${k.rentang}: ${k.n ? `${Math.round((k.tingkat ?? 0) * 100)}% dari ${k.n}` : "-"}`).join(" · ");
  if (rows.length === 0) return `Token ${alamat.slice(0, 10)}… belum ada di DB bot.\nKalibrasi 7 hari (rug 24 jam per skor): ${teksKal}`;
  return rows.map((t) => {
    const h = nilaiSkorRugToken(t, {}, "cek", false, db);
    const batas = getConfig().gmgnTrade.gerbangV2.skorRugMaks;
    return `🧯 Skor rug $${t.symbol ?? "?"} (${t.chain}): ${h.skor}/100 ${h.skor > batas ? `— DITOLAK gerbang live (> ${batas})` : `— lolos (≤ ${batas})`}${h.keras ? " · ada vektor rug keras" : ""}\n${h.ringkas}`;
  }).join("\n\n") + `\n\nKalibrasi 7 hari (rug 24 jam per skor): ${teksKal}`;
}
