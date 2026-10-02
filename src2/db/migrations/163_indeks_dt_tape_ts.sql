-- 2 Okt 2026: profil CPU bot (107 dtk) — 38 dtk di kawananDompet: "SELECT … FROM dt_tape WHERE ts >= ?" memindai 1,3 jt baris tiap 60 dtk
-- (SCAN dt_tape) → event loop tersendat 10–40 dtk, WhatsApp putus-sambung. Indeks waktu membuat kueri jendela 2 jam jadi SEARCH.
CREATE INDEX IF NOT EXISTS idx_dt_tape_ts ON dt_tape(ts);
