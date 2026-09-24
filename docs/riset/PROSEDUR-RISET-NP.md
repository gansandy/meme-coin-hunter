# Prosedur riset new pair — putaran Claude tiap 30 menit (24 Sep 2026)

Tujuan: profit dari new pair Solana yang **bertahan hidup**, memakai metode @pr6spr ("The Insider Delusion in Memecoins") dan
"A complete (meme)coin guide" (@spyzer). Semua eksekusi = **PAPER** (tabel `riset_np_kertas`, $5, quote Jupiter). Live tidak disentuh.
Pembanding jujur: arm `np_mek` (lolos gerbang, tanpa riset). Riset hanya berguna bila `np_riset` > `np_mek` setelah biaya.

## Alur satu putaran (maks ±20 menit)
1. `ssh root@100.79.160.47 'cd /opt/memehunter && LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts daftar 8'` → kandidat antre (≤ 3 jam, skor tertinggi) +
   posisi `np_riset` aktif.
2. **Posisi aktif dulu** (manajemen > entry, PDF bab 9): untuk tiap posisi tanya "kalau aku belum pegang, apakah aku beli di harga
   ini?". Thesis/invalidasi patah (dev jual besar, akun X hilang/ganti nama, CA palsu, narasi mati) → `KELUAR`.
3. **Kandidat** (urut skor). Per token, berhenti begitu ada tanda merah keras:
   a. **Keamanan (PDF bab 2)** — GMGN web di tab browser (`/api/v1/mutil_window_token_info`, `/vas/api/v1/token_holder_stat`,
      halaman token): holder terbesar selain LP > 3,5 % → HINDARI; banyak wallet fresh / mayoritas bundler / sumber dana sama ≥ 3–5
      wallet → HINDARI; chart ber-bot (lilin seragam, tangga, satu lilin raksasa) → HINDARI; fee terlalu kecil vs MC (MC 15K ≈ ≥ 0,5 SOL).
   b. **Dev + proyek sebelumnya (pr6spr)** — `/api/v1/dev_created_tokens/sol/<creator>`: dev pabrik (≥ 10 token) = nilai negatif
      (data 24 Sep: 1,8 % jadi ≥ $1 jt vs dev baru 9,2 %); token lama dev yang pernah besar + tema terkait = nilai positif (STAMP).
   c. **Website / GitHub / docs / API** — WebFetch situs: dibuat serius (bukan template), docs/GitHub aktif, API publik yang
      mencantumkan mint (X7) = verifikasi resmi.
   d. **Validasi resmi & CA di X** (baca saja, ≤ 5 profil per putaran): akun X proyek memposting/menyematkan CA ini? Umur akun,
      ganti nama (tw rename), "Followed by … you follow" (akun pemilik kini follow 15 KOL dari daftar PDF). Kelompok tiruan yang
      menautkan akun yang sama tetapi akun itu belum memposting CA → PANTAU, bukan beli.
   e. **Narasi (PDF bab 3 & 8)** — apa narasinya dalam satu kalimat? sedang panas (tema token lain yang lari hari ini, meta dari
      `metaTema`, trending GMGN)? kasus "Japanese Ape": token nama salah bisa di-vamp token nama benar.
4. Putusan per kandidat — tulis thesis 1–2 kalimat + invalidasi SEBELUM memilih:
   - `ENTRY` — thesis kuat, resmi/terverifikasi, struktur sehat, belum dipompa berlebihan (bukan kejar FOMO).
   - `LIMIT` — thesis kuat tetapi harga sedang di pucuk: `limitMc` di zona retracement 0,5–0,786 dari impuls terakhir (tarik dari
     badan lilin), `berlakuJam` 6–24.
   - `PANTAU` — menarik tetapi belum terverifikasi (mis. CA belum diposting akun resmi).
   - `HINDARI` — tanda merah (sebutkan).
5. Simpan JSON `[{ca, putusan, skor 0–100, thesis, invalidasi, sumber:[url…], limitMc?, berlakuJam?}]`, scp ke server `/tmp/putusan-np.json`,
   lalu `LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts putusan /tmp/putusan-np.json` (cek `tolak` di keluaran). Bot memberi kabar ke chat utama & mengeksekusi paper.
6. Catat satu baris ringkasan putaran di `docs/riset/jurnal-riset-np.md` (jam WIB dari `date`, jumlah kandidat, putusan, pelajaran).

## Larangan
- Tidak follow/like/post/DM apa pun di X (rate limit & risiko akun pemilik); hanya membaca. X menolak / menantang → lewati langkah 3d.
- Tidak mengisi kata sandi, tidak menyentuh wallet, tidak mengubah config live, tidak restart bot kecuali deploy terencana.
- Tidak mengubah gerbang/exit di tengah uji; perubahan = versi baru yang dicatat.

## Evaluasi
`npx tsx src2/alat/riset-np.ts ringkas` + /ujikertas. Setelah ≥ 30 posisi per arm: bandingkan PnL bersih, median, tanpa-2-terbaik,
dan selisih berpasangan pada kandidat yang sama (np_riset vs np_mek di token yang juga diambil np_mek).
