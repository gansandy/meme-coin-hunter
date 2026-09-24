# Prosedur riset new pair — putaran Claude tiap 30 menit (24 Sep 2026)

Tujuan: profit dari new pair Solana yang **bertahan hidup**, memakai metode @pr6spr ("The Insider Delusion in Memecoins") dan
"A complete (meme)coin guide" (@spyzer). Semua eksekusi = **PAPER** (tabel `riset_np_kertas`, $5, quote Jupiter). Live tidak disentuh.
Pembanding jujur: arm `np_mek` (lolos gerbang, tanpa riset) dan `np_bayang` (SEMUA token yang diberi putusan, masuk saat putusan
pertama apa pun isinya). Riset hanya berguna bila `np_riset` > `np_bayang` per PELUANG setelah biaya (idle = 0).

**Semesta (jujur):** radar = token Solana umur ≤ 6 jam yang SUDAH masuk top-100 volume 1 jam GMGN — bukan pemindai semua peluncuran,
bukan uji antisipasi peluncuran ala X7. Kolom keamanan yang kosong = UNKNOWN (`gerbang_cakupan` < 1), bukan aman; np_mek hanya masuk
bila cakupan lengkap.

**Kontrak paper v2 (tinjauan Astra 24 Sep 08:40):** keputusan keluar (stop/trailing/48 j/KELUAR) dicatat lalu menunggu quote jual jumlah
tepat — quote gagal apa pun TIDAK menutup posisi (inventori belum terselesaikan; dinilai 0 hanya di baris STRES; > 7 hari tanpa quote →
`belum_selesai`). Jual parsial di-quote untuk raw yang benar-benar dijual. Rekening per arm $50 / 10 slot / batas rugi $25; posisi yang
belum terselesaikan tetap menahan modal & slot. Biaya = `kontrakPaper.bersihPaper` (sama untuk rekening dan evaluator).

## Alur satu putaran (maks ±20 menit)
1. `ssh root@100.79.160.47 'cd /opt/memehunter && LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts daftar 8'` → kandidat antre (≤ 3 jam, skor tertinggi) +
   posisi `np_riset` aktif.
2. **Posisi aktif dulu** (manajemen > entry, PDF bab 9): untuk tiap posisi tanya "kalau aku belum pegang, apakah aku beli di harga
   ini?". Thesis/invalidasi patah (dev jual besar, akun X hilang/ganti nama, CA palsu, narasi mati) → `KELUAR`.
3. **Kandidat** (urut skor). Per token, berhenti begitu ada tanda merah keras:
   a. **Keamanan (PDF bab 2)** — GMGN web di tab browser (`/api/v1/mutil_window_token_info`, `/vas/api/v1/token_holder_stat`,
      halaman token). Label vendor (wallet fresh, bundler, sniper, holder terbesar selain LP > 3,5 %, jumlah token dev) = FITUR
      hipotesis yang akurasinya belum diaudit — tulis angkanya di thesis & skor, BUKAN vonis otomatis. HINDARI butuh bukti yang bisa
      disebut: mint/freeze aktif, honeypot, CA palsu, satu klaster sumber dana terbukti memegang porsi besar, dev menjual besar, chart
      ber-bot jelas (lilin seragam, tangga, satu lilin raksasa), atau beberapa fitur negatif sekaligus yang dijelaskan. Fee terlalu
      kecil vs MC (MC 15K ≈ ≥ 0,5 SOL) = fitur negatif.
   b. **Dev + proyek sebelumnya (pr6spr)** — `/api/v1/dev_created_tokens/sol/<creator>`: dev pabrik (≥ 10 token) = nilai negatif
      (data 24 Sep: 1,8 % jadi ≥ $1 jt vs dev baru 9,2 %); token lama dev yang pernah besar + tema terkait = nilai positif (STAMP).
   c. **Website / GitHub / docs / API** — WebFetch situs: dibuat serius (bukan template), docs/GitHub aktif, API publik yang
      mencantumkan mint (X7) = verifikasi resmi.
   d. **Validasi resmi & CA** — sah dari X (akun proyek memposting/menyematkan CA) ATAU dari situs/API/docs/GitHub proyek sendiri yang
      mencantumkan mint ini; catat asal-usulnya (URL) di `sumber`. X dibaca saja, ≤ 5 profil per putaran: akun X proyek memposting/menyematkan CA ini? Umur akun,
      ganti nama (tw rename), "Followed by … you follow" (akun pemilik kini follow 15 KOL dari daftar PDF). Kelompok tiruan yang
      menautkan akun yang sama tetapi akun itu belum memposting CA → PANTAU, bukan beli.
   e. **Narasi (PDF bab 3 & 8)** — apa narasinya dalam satu kalimat? sedang panas (tema token lain yang lari hari ini, meta dari
      `metaTema`, trending GMGN)? kasus "Japanese Ape": token nama salah bisa di-vamp token nama benar.
4. Putusan per kandidat — tulis thesis 1–2 kalimat + invalidasi SEBELUM memilih (ENTRY/LIMIT tanpa thesis, invalidasi, dan minimal
   satu URL sumber DITOLAK bot). Quote jual yang gagal bukan alasan KELUAR:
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
`npx tsx src2/alat/riset-np.ts ringkas` + /ujikertas: per arm terealisasi / belum terealisasi / stres / kas / ekuitas stres, dan
pembanding per PELUANG (semua token yang diberi putusan pertama, termasuk HINDARI/PANTAU): np_riset − np_bayang (np_riset tidak
berposisi = idle 0; mark basi = UNKNOWN, dipisah) + seleksi (bayang ENTRY/LIMIT vs HINDARI/PANTAU). Setelah ≥ 30 posisi per arm:
PnL bersih, median, tanpa-2-terbaik, bootstrap blok per hari.

## v3 (24 Sep ±15:30) — riset FUNDAMENTAL cara pr6spr (menggantikan urutan "saring angka dulu")
Pemilik: "fundamentalmu kok ga jalan? … mereka ga cuma mengukur2 angka"; "30k angka dari mana?" → batas MC $30K dkk. adalah karangan
Claude (bukan PDF/X) dan dicabut untuk jalur riset. Sumber: thread pr6spr 20 Agu ("$200 into multi millions") + artikel 23 Sep.
- **Semesta riset** = radar GMGN (urut volume 1 j + urut waktu pembuatan / new pair terbaru, umur ≤ 6 j) + token temuan X
  (`riset-np.ts tambah <ca> x`, umur ≤ 30 hari). Tolak keras hanya honeypot, mint/freeze aktif, wash trading, tanpa X & website.
  np_mek (pembanding tanpa riset) tetap gerbang lama.
- **Urutan putaran:** timeline Following (KOL PDF) → tambah CA → daftar → posisi → riset checklist → putusan → jurnal.
- **Checklist pr6spr:** (a) meme vs proyek; (b) dev pernah membuat coin tembus jutaan? diikuti founder/tokoh? (STAMP); (c) kualitas
  situs/GitHub/docs/API; (d) validasi mint resmi lewat X ATAU API/situs proyek (X7); (e) bukti sosial akun proyek; (f) meta hari ini —
  narasi dicari & belum ada runner; coin PERTAMA (ticker pendek, gambar jelas) menang, deploy ulang yang gagal biasanya gagal lagi;
  (g) distribusi/bundling/fresh = fitur, bukan vonis ("coin yang cukup bagus naik apa pun distribusinya").
- **Ukuran & jual (catatan, paper tetap $5):** pr6spr 3–10 % port per coin, ±5 % saat yakin; di 2× jual 25–50 %, sisanya ditahan bila bagus.
- **Keterbatasan jujur:** pr6spr masuk dalam hitungan menit (pra-bond); putaran kita 30 mnt → cocok untuk PROYEK yang butuh jam
  (X7: CA baru diumumkan beberapa jam kemudian), kurang cocok untuk meme cepat.

## Cara memilih token Lord Jewawut (dari tweet & balasannya 24 Sep) — dipakai di checklist riset
1. **Proyek masih jalan?** dev update, kolaborasi nama besar (contoh $PAIR: "holder strong + increasing, project still running, dev keeps
   updating + lots of collaborations with some big names").
2. **Narasi masih relevan?** pair meta (memecoin di-pair saham token: ORBIO↔NVDA, OPTIMUS↔Tesla, Agrippa↔META) & musim ekosistem
   ("RBNHD SZN / PNS SZN").
3. **Siapa yang shill?** CT/KOL besar yang ikut.
4. **Holder** kuat & bertambah.
5. **Chain hidup?** "kalau volume chain tidak oke, proyek bagus pun chart beku" — bandingkan volume chain (DexScreener).
6. **Token aktif?** volume 1h/4h/24h + jumlah tx beli vs jual.
7. **Masuk bertingkat:** tangga 3 level MC di dip (mis. 15–11–6 jt), DCA 10/20/70 %, tidak pernah all in, sisakan ±10 % saat exit;
   "TP/SL sesuai conviction", "slow cook". Diukur lewat paper `tangga_kol` (src2/belajar/tanggaKol.ts).
