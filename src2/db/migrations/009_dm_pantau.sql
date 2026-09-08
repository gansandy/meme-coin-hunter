-- DM dari bot lain (copyfomo, dll) yang dibaca lewat sesi akun user (MTProto).
-- Disimpan mentah agar pola pesannya bisa dipelajari/diparse ulang nanti.
CREATE TABLE IF NOT EXISTS dm_pantau (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,
  dari TEXT,
  chat_id TEXT,
  msg_id INTEGER,
  teks TEXT,
  ca_json TEXT,
  UNIQUE(chat_id, msg_id)
);
CREATE INDEX IF NOT EXISTS idx_dm_pantau_pada ON dm_pantau(pada DESC);
