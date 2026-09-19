-- PIPA ARUS-2 (20 Sep 2026): "celah = celah". Sebelumnya rentang terliput per pool hanya SATU (pipa_trade_liput) dan saat 300 trade
-- Gecko tidak menyambung (PUTUS) rentang lama DIBUANG - bin lama yang sebenarnya terliput ikut menjadi UNKNOWN.
-- pipa_trade_segmen : rentang terliput LAMA yang diarsipkan saat PUTUS. Bin terukur bila seluruhnya di dalam SATU rentang
--                     (arsip atau rentang kini); celah di antara rentang tetap UNKNOWN. Retensi mengikuti pipa_trade (48 jam).
CREATE TABLE IF NOT EXISTS pipa_trade_segmen (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  chain   TEXT NOT NULL,
  pool    TEXT NOT NULL,
  dari    INTEGER NOT NULL,
  sampai  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipa_trade_segmen_pool ON pipa_trade_segmen(chain, pool, sampai);
