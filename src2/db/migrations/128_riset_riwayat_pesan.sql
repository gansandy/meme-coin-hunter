-- Riset (24 Sep 2026 05:00): riwayat pesan topik grup yang dibaca SEKALI lewat sesi pengguna (mis. AWSnum topik GMGN 🎯) untuk backtest.
-- Terpisah dari dm_pantau supaya tidak memicu uji kertas / buku call. Hanya pesan sinyal ber-CA dari topik yang diminta.
CREATE TABLE IF NOT EXISTS riset_riwayat_pesan (
  chat TEXT NOT NULL,
  topik INTEGER,
  msg_id INTEGER NOT NULL,
  pada INTEGER NOT NULL,      -- ms (tanggal pesan Telegram)
  teks TEXT,                  -- 300 karakter pertama
  ca_json TEXT,
  PRIMARY KEY (chat, msg_id)
);
