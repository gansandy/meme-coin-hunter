import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Chain } from "../collectors/types.js";
import { getDb, kvSet, rentangAwalan } from "../db/database.js";
import { getTokenByAddress, upsertToken, type TokenRow } from "../db/repos.js";
import { logger } from "../util/logger.js";
import { catatSinyal } from "./sinyal.js";

// ============================================================================
// CALL SMART MONEY — sinyal dari luar.
//
// Bot Telegram tidak bisa membaca pesan bot lain (copyfomo/Cielo), tapi bisa
// membaca pesan yang DITERUSKAN user. CA di dalamnya dicatat sebagai "call smart
// money": token langsung masuk antrean penilaian penuh dengan prioritas tertinggi
// dan mendapat bendera CALL_SMART_MONEY. Tetap harus lolos semua gerbang — call
// menaikkan prioritas & sedikit skor, bukan melewati pemeriksaan.
// ============================================================================

export interface CallSmartMoney {
  tokenId: number;
  symbol: string | null;
  chain: string;
  oleh: string | null;
  pada: number;
}

// "DumbCrayonEater bought DEMOTHREE" (format copyfomo) → nama trader
function tebakOleh(teks: string): string | null {
  const m =
    teks.match(/^\s*([A-Za-z0-9_.\-]{2,32})\s+bought\s/im) ??
    teks.match(/([A-Za-z0-9_.\-]{2,32})\s+(?:beli|membeli|buy)\b/i);
  return m ? m[1]! : null;
}

export async function catatCallSmartMoney(
  alamat: string[],
  teks: string,
  opsi: { oleh?: string | null; sumber?: string; jenis?: string; sizeUsd?: number | null; mcapUsd?: number | null } = {},
): Promise<CallSmartMoney[]> {
  const oleh = opsi.oleh ?? tebakOleh(teks);
  const chainTeks: Chain | null = /robinhood/i.test(teks)
    ? "robinhood"
    : /⛓\s*chain\s+arc\b|\barc chain\b/i.test(teks)
      ? "arc"
    : /\bbase\b/i.test(teks)
      ? "base"
      : /\bbsc\b|\bbnb\b|binance/i.test(teks)
        ? "bsc"
        : /solana|\bsol\b/i.test(teks)
          ? "solana"
          : null;
  const out: CallSmartMoney[] = [];
  for (const a of [...new Set(alamat)]) {
    const evm = a.startsWith("0x");
    const kandidatChain: Chain[] = evm
      ? chainTeks && chainTeks !== "solana"
        ? [chainTeks]
        : ["robinhood", "base", "bsc"]
      : ["solana"];
    let token: TokenRow | undefined;
    for (const c of kandidatChain) {
      token = getTokenByAddress(c, a);
      if (token) break;
    }
    if (!token) {
      for (const c of kandidatChain) {
        const pairs = await fetchPairsForTokens(c, [a]);
        if (pairs[0]) {
          token = upsertToken({ ...pairs[0], source: "call:smart-money" });
          break;
        }
      }
    }
    if (!token) continue;
    const pada = Date.now();
    kvSet(`call_smart_${token.id}`, JSON.stringify({ pada, oleh, sumber: opsi.sumber, jenis: opsi.jenis, sizeUsd: opsi.sizeUsd ?? null, mcapUsd: opsi.mcapUsd ?? null, teks: teks.slice(0, 300) }));
    catatSinyal({ tokenId: token.id, sumber: opsi.sumber ?? "telegram", kekuatan: opsi.sizeUsd ?? null, detail: `${oleh ?? ""} ${teks.replace(/\s+/g, " ").slice(0, 160)}` });
    // Token yang sudah dibuang dikembalikan ke pantauan supaya ikut kolam kandidat
    if (token.status === "REJECTED" || token.status === "IGNORED") {
      getDb()
        .prepare("UPDATE tokens SET status = 'WATCHING', reject_reason = 'Call smart money — dinilai ulang' WHERE id = ?")
        .run(token.id);
    }
    logger.info(`Call smart money: $${token.symbol ?? token.address} (${token.chain})${oleh ? " oleh " + oleh : ""}`);
    out.push({ tokenId: token.id, symbol: token.symbol, chain: token.chain, oleh, pada });
  }
  return out;
}

export function bacaCallSmartMoney(
  tokenId: number,
  maksUmurMs = 6 * 3_600_000,
): { pada: number; oleh: string | null; sumber?: string; jenis?: number | string; sinyalKe?: number; autoLayak?: boolean } | null {
  const v = getDb().prepare("SELECT value FROM kv WHERE key = ?").get(`call_smart_${tokenId}`) as { value: string } | undefined;
  if (!v) return null;
  try {
    const j = JSON.parse(v.value) as { pada: number; oleh: string | null; sumber?: string; jenis?: number | string; sinyalKe?: number; autoLayak?: boolean };
    return Date.now() - j.pada <= maksUmurMs ? j : null;
  } catch {
    return null;
  }
}

// Versi dengan waktu call — dipakai kandidat untuk memutar antrean (yang sudah ditolak
// SETELAH call-nya tidak dinilai ulang tiap siklus).
export function daftarCallSmartMoneyDetail(maksUmurMs = 6 * 3_600_000): Array<{ id: number; pada: number; sumber: string | null }> {
  const rows = getDb().prepare("SELECT key, value FROM kv WHERE key >= ? AND key < ?").all(...rentangAwalan("call_smart_")) as Array<{ key: string; value: string }>;
  const out: Array<{ id: number; pada: number; sumber: string | null }> = [];
  for (const r of rows) {
    try {
      const j = JSON.parse(r.value) as { pada: number; sumber?: string };
      if (Date.now() - j.pada <= maksUmurMs) out.push({ id: Number(r.key.slice("call_smart_".length)), pada: j.pada, sumber: j.sumber ?? null });
    } catch {}
  }
  return out;
}

export function daftarCallSmartMoney(maksUmurMs = 6 * 3_600_000): number[] {
  const rows = getDb().prepare("SELECT key, value FROM kv WHERE key >= ? AND key < ?").all(...rentangAwalan("call_smart_")) as Array<{ key: string; value: string }>;
  const out: number[] = [];
  for (const r of rows) {
    try {
      const j = JSON.parse(r.value) as { pada: number };
      if (Date.now() - j.pada <= maksUmurMs) out.push(Number(r.key.slice("call_smart_".length)));
    } catch {}
  }
  return out;
}
