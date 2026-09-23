-- 23 Sep 2026: penilaian buku call kini hanya BELI PERTAMA tiap caller per token (NOT EXISTS beli lebih awal, caller & CA
-- sama). Tanpa indeks ini query kandidat butuh ±7 dtk di server 1 core (memblokir event loop tiap 5 mnt).
CREATE INDEX IF NOT EXISTS idx_buku_call_ca_caller_aksi ON buku_call(ca, caller, aksi, pada);
