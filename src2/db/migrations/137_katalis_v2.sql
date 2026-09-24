-- KATALIS v2 (24 Sep 2026 ~19:30, keputusan direktur): perbaikan atas bug banjir kartu JIRACHI (9 baris klaster
-- sym:JIRACHI 17:42-18:46 dalam data server 24 Sep 17:10-19:11) — klasterKatalis berjangkar pada token PERTAMA
-- dalam cache 60 mnt; tiruan terus lahir → jendela bergeser → "klaster baru" (kunci + pertama_pada beda) tiap tick.
-- v2: SATU klaster aktif per kunci (gabung selama diperbarui_pada <= 6 jam lalu, pertama_pada TIDAK berubah lagi),
-- kartu dibatasi n_token naik >= 3 & jeda >= 30 mnt sejak kartu terakhir kunci itu & maks 8 kartu katalis/jam total,
-- pemimpin tidak boleh berganti ke kandidat dengan holder < 50% pemimpin lama (lihat pilihPemimpinStabil).
-- Lihat docs/riset/PRAREG-NP-KATALIS.md ("v2, 24 Sep ±19:30") & belajar/katalis.ts.
ALTER TABLE katalis_klaster ADD COLUMN kartu_terkirim_pada INTEGER; -- ms, kapan kartu TERAKHIR dikirim untuk klaster ini (gate jeda 30 mnt)

-- Log kirim kartu (dipakai hitung batas 8 kartu katalis/jam LINTAS klaster — kolom kartu_terkirim_pada per baris
-- klaster tidak cukup karena satu klaster bisa kirim beberapa kartu dalam sejam, tapi tiap kirim harus tetap dihitung
-- ke batas global).
CREATE TABLE IF NOT EXISTS katalis_kartu_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  klaster_id INTEGER NOT NULL REFERENCES katalis_klaster(id),
  pada INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_katalis_kartu_log_waktu ON katalis_kartu_log (pada);
