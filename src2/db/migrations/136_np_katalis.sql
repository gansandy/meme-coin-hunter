-- ARM PAPER np_katalis (24 Sep 2026, keputusan direktur): masuk OTOMATIS pada pemimpin klaster katalis, tanpa menunggu
-- putusan riset Claude (fakta pemicu: JIRACHI dipilih pemimpin klaster pukul 17:42, np_bayang kebetulan masuk 17:46, puncak 40x
-- — riset manual terlambat). Satu keputusan (masuk/lewat + alasan) dicatat PER KLASTER supaya penyebut terukur (docs/riset/PRAREG-NP-KATALIS.md).
ALTER TABLE katalis_klaster ADD COLUMN np_katalis_status TEXT;   -- NULL (belum dievaluasi) | masuk | lewat
ALTER TABLE katalis_klaster ADD COLUMN np_katalis_alasan TEXT;
ALTER TABLE katalis_klaster ADD COLUMN np_katalis_pada INTEGER;  -- ms, saat keputusan dicatat
