import { getConfig } from "../config.js";
import { fetchTokenSignals } from "../collectors/gmgnOpen.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Chain } from "../collectors/types.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getTokenByAddress, upsertToken, type TokenRow } from "../db/repos.js";
import { logger } from "../util/logger.js";

// ============================================================================
// SINYAL GMGN — uji coba (keputusan user 3 Sep 2026).
//
// Feed resmi GMGN memberi tahu saat smart money membeli (12) atau platform
// meng-call (13) sebuah token, termasuk Robinhood. Selama data Fomo belum bisa
// diakses, inilah pengganti otomatis terdekatnya. Token dicatat ke kv
// `call_smart_<id>` dengan sumber "gmgn-signal", sehingga ikut jalur yang sama
// dengan call yang diteruskan user (prioritas antrean tertinggi), tetapi
// benderanya SINYAL_GMGN (bukan CALL_SMART_MONEY) agar hasilnya bisa dibedakan.
// ============================================================================

const NAMA: Record<number, string> = {
  1: "lonjakan harga", 6: "harga naik", 11: "CTO", 12: "smart money beli", 13: "call platform",
};

export async function sinyalGmgnTick(): Promise<void> {
  const cfg = getConfig();
  if (!cfg.sinyalGmgn.aktif || !cfg.sumberData.gmgnApiKey) return;
  const chains = (Object.entries(cfg.chains) as Array<[Chain, boolean]>).filter(([, on]) => on).map(([c]) => c);
  let baru = 0;
  let lama = 0;
  for (const chain of chains) {
    const sinyal = await fetchTokenSignals(chain, cfg.sinyalGmgn.jenis, cfg.sinyalGmgn.maksPerChain);
    for (const s of sinyal) {
      const kunci = `sinyal_gmgn_${s.id}`;
      if (kvGet(kunci) !== null) continue;
      kvSet(kunci, String(Date.now()));
      // Feed bisa memuat riwayat — sinyal yang sudah lewat jendela diabaikan
      if (s.triggerAt > 0 && Date.now() - s.triggerAt > cfg.sinyalGmgn.umurMaksMenit * 60_000) {
        lama++;
        continue;
      }
      let token: TokenRow | undefined = getTokenByAddress(chain, s.tokenAddress);
      if (!token) {
        const pairs = await fetchPairsForTokens(chain, [s.tokenAddress]);
        token = pairs[0]
          ? upsertToken({ ...pairs[0], source: `gmgn-signal:${s.signalType}` })
          : upsertToken({
              chain,
              address: s.tokenAddress,
              symbol: s.symbol ?? undefined,
              name: s.name ?? undefined,
              mcapUsd: s.mcap ?? undefined,
              source: `gmgn-signal:${s.signalType}`,
            });
      }
      if (!token) continue;
      if (kvGet(`call_smart_${token.id}`) === null) {
        kvSet(
          `call_smart_${token.id}`,
          JSON.stringify({
            pada: Date.now(),
            oleh: `GMGN sinyal ${s.signalType} (${NAMA[s.signalType] ?? "?"})`,
            sumber: "gmgn-signal",
            jenis: s.signalType,
            triggerMc: s.triggerMc,
            teks: "",
          }),
        );
        if (token.status === "REJECTED" || token.status === "IGNORED") {
          getDb()
            .prepare("UPDATE tokens SET status = 'WATCHING', reject_reason = 'Sinyal GMGN — dinilai ulang' WHERE id = ?")
            .run(token.id);
        }
      }
      baru++;
      logger.info(
        `Sinyal GMGN: $${token.symbol ?? token.address} (${chain}) ${NAMA[s.signalType] ?? s.signalType}` +
          (s.triggerMc ? ` @MC $${Math.round(s.triggerMc).toLocaleString("en")}` : ""),
      );
    }
  }
  if (baru > 0 || lama > 0) logger.info(`Sinyal GMGN: ${baru} baru masuk antrean call, ${lama} kedaluwarsa diabaikan`);
}
