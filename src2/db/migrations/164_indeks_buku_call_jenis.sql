-- 2 Okt 2026 (profil CPU): penilaian buku-call-hasil memindai ±790 rb baris 10 hari (746 rb jenis 'wallet' dari degentape yang
-- tidak pernah sempat dinilai). Indeks jenis+waktu membuat kueri kandidat hanya menyentuh call non-wallet.
CREATE INDEX IF NOT EXISTS idx_buku_call_jenis_pada ON buku_call(jenis_caller, pada);
