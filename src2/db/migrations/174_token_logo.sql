-- 🖼 LOGO TOKEN (5 Okt 2026, boss: "kita bisa dapat link untuk gambarnya ini untuk dikirim ke api penerima?") — belajar/logoToken.ts.
-- Link gambar token dari DexScreener (info.imageUrl, CDN cdn.dexscreener.com) untuk token yang muncul di sinyal/alert/thesis/performa.
-- url NULL = DexScreener belum punya gambar (dicek ulang sesudah 6 jam). Tanpa GMGN. Tanpa FK.
CREATE TABLE IF NOT EXISTS token_logo (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,                 -- normCa (EVM huruf kecil)
  url TEXT,
  dicek_pada INTEGER NOT NULL,
  PRIMARY KEY (chain, ca)
);
