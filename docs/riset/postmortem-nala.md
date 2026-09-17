# Post-mortem NALA (Arc, 17 Sep 2026) — kartu untuk token yang rug

**Token:** `0x60b40f49748b3618f22f33b06e57bbc916f3a996` — NALA / "Nala Cat", chain Arc.
**Pool utama:** `0xd0a4fa33d0921b8231a2f0a30edad916fd274ee980edd2f5ee991fb374991f17` (V4/USDC ERC-20, fee 1,00 %,
tickSpacing 200, hook `0x1ad99aaf25812a262a166ddc6204ccfb37bae044`).
**Sumber:** DB produksi `/opt/memehunter/data/hunter.db` (`arc_pool`, `arc_pool_liq`, `arc_swap`, `arc_peluncur`,
`arc_trader`, `kv`, `positions`) — baca-saja lewat jump host, 17 Sep 2026.

Pemilik menerima tiga hal untuk token ini: kartu **ARC MIKRO ke-1**, kartu radar **ARC RUNNER** (+ eskalasi),
dan posisi paper **RA**. Lalu tokennya rug. Dokumen ini menjawab dua pertanyaan: apa yang sebenarnya terjadi, dan
saringan mana yang bolong.

---

## 1. Kronologi (WIB, semua dari DB produksi)

| Waktu | Blok | Kejadian |
|---|---|---|
| 16:43:40 | 21308241 | Pool utama di-*Initialize*. Fee statis 10.000 ppm = **1,00 %** (wajar — sengaja). |
| 16:43:40 | 21308241 | **ModifyLiquidity pertama, di blok yang sama**, pengirim = `0x6049c9a0e26405c0985f9e3685c87d0ae917f82b`. Rentang penuh (tick −887.200 … 405.400), delta L = 1,575e18. **USDC nyata pada harga lahir = $0 → pool SATU SISI** (hanya token, tanpa USDC). |
| 16:43:40 | 21308241 | **Swap pertama, blok yang sama**: beli **$1.000** oleh `0xb021be53…`, disusul $100 (`0x4fca4a51…`), $1, lalu 3 × $19,80 dari satu wallet. Pola skrip peluncuran, bukan penemuan pasar. |
| 16:48 – 16:49 | 21308761–21308959 | Peluncur yang sama membuka **5 pool NALA lain** dengan fee **79 %, 80 %, 88 %, 89 %, 93 %** — perangkap untuk pembeli yang salah pool. Semua `pm_liq` = `0x6049c9a0…`. |
| 16:54 – 17:22 | — | Pool-pool jebakan itu diperdagangkan: 6–31 swap, volume total **$14** (debu). |
| **17:03:45** | — | **Kartu ARC MIKRO ke-1** (kv `arc_mikro_0x60b4…` = `{kartuKe:1, walletSudah:["0x00d78daf…"]}`) dan **kartu radar ARC RUNNER**, lalu posisi paper **RA #4600** dibuka: modal $21,43, harga sinyal 2,4336e-5, harga isi **2,8229e-5** (slippage 16 %), fee $0,43. |
| 17:07:23 | 21311—  | Penarikan likuiditas pertama keluarga NALA (pool `0xfd444a63…`, −$1,01 estimasi), pengirim `0x6049c9a0…`. |
| 17:10:21 | — | Penarikan di pool `0x57ec8e75…` (−$5,00 estimasi), pengirim `0x6049c9a0…`. |
| 17:11:23 | — | **Kartu radar eskalasi "ARC NAIK LAGI"** pada harga 5,863e-5 (kv `arc_radar_kirim_…`). |
| 17:11:33 | — | RA #4600 **TP +43 %**: jual 50 % di 3,9804e-5 → +$14,50. |
| 17:13:15 | 21311743 | `0x6049c9a0…` menaruh likuiditas **rentang sempit** (tick 372.800 … 379.600) di pool utama — dinding jual/beli di harga puncak. |
| **17:16:30** | 21312129 | **`0x6049c9a0…` MENARIK likuiditas rentang sempit itu** (`arc_pool_liq.tarik = 1`), **32 mnt 50 dtk sesudah pool lahir**. |
| 17:17:33 – 17:20 | 21312255+ | Peluncur membuka **3 pool NALA baru lagi** (fee 81 %, 89 %, 99 %) dan langsung ada jual di sana. |
| **17:18:37** | — | RA #4600 **ditutup Stop-loss** di 2,1658e-5 (puncak posisi 8,673e-5). Hasil akhir **+$1,40** — untung hanya karena TP1 kebetulan kena 5 menit sebelum dinding likuiditas ditarik. |
| 17:43 – 17:51 | 21315288–21316230 | Ekor: jual $12,85 → $6,73 → $0,07 → $0,24. Swap terakhir 17:51:07. |

**Harga:** dari 2,70e-6 (lahir) ke puncak **1,0019e-4** (≈ 37×) lalu kembali ke **2,7025e-6** — **−97,3 % dari puncak**,
persis kembali ke harga lahir. Pool utama: 3.585 swap, 2.133 beli / 1.452 jual, volume **$101.237**.

**Angka penarikan:** estimasi USDC yang tercatat kecil ($0 di pool utama, $1,01 dan $5,00 di dua pool lain) karena
likuiditas peluncuran ini **satu sisi** — pool tidak pernah memegang USDC pada harga lahir, jadi "USDC ditarik"
bukan ukuran yang benar di sini. Yang benar-benar ditarik adalah **posisi rentang sempit di harga puncak**
(delta L −2,158e15 pada 17:16:30), yaitu dinding yang menahan harga sampai pembeli kartu masuk.

## 2. Peluncurnya siapa

**Sama dengan audit `docs/riset/audit-arc-30.md`: `0x6049c9a0e26405c0985f9e3685c87d0ae917f82b`.**

* **Sepuluh** pool NALA di DB, **semuanya** `pm_liq = 0x6049c9a0…`.
* Dalam 24 jam terakhir, `arc_pool` memuat **6.143 pool dari `pm_liq` ini** (5.971 token berbeda). Peluncur
  terbesar berikutnya: 8 pool. Ini bukan "salah satu launchpad", ini **launchpad Arc**.
* Ringkasan `arc_peluncur` untuk pm ini (kelompok `kode_hash` belum terisi): 283 pool 24 j, 164 matang,
  **64 rug (39 %)**, median **81,5 dtk** ke penarikan. Kelompok `kode_hash` `0xb37bb4c9…`: **9/9 rug**, median
  **20,4 dtk**, setoran median **$7.000,53** — sidik jari yang sama persis dengan audit 30 pool.

**Deployer token** NALA = `0xe1d1cd9ba47d8544841189dae466b61b54a2dc03`: dompet segar, satu token.

## 3. Saringan mana yang bolong, dan mengapa

Kartu ARC MIKRO menjalankan lima syarat anti-rug. NALA lolos **semuanya**, dan bukan karena bug:

| Syarat | Nilai NALA | Kenapa lolos |
|---|---|---|
| fee pool ≤ 3 % | **1,00 %** | pool utama sengaja ber-fee wajar; yang ber-fee 79–99 % adalah pool jebakan di sebelahnya |
| ≥ 1 jual sukses (anti-honeypot) | **1.452 jual** | token memang bisa dijual — rug-nya lewat likuiditas, bukan lewat kode token |
| likuiditas USDC ≥ $300 | lolos | dihitung dari **L×√P** event Swap, bukan USDC nyata; USDC nyata pool ini pada harga lahir = **$0** (satu sisi) |
| holder puncak ≤ 30 % supply | lolos | supply disebar ke banyak alamat oleh skrip peluncur |
| deployer serial < 3 token/7 hari | **1 token** | **launchpad memakai dompet deployer BARU untuk setiap token** |
| wallet kelas A/B | `0x00d78daf78…` = **A** | kelasnya bukan dari rekam Arc, melainkan dari peta handle chain lain: `trader terpantau (econoar)`. Rekam Arc-nya: **1 token, beli $3.168, tidak pernah terlihat menjual.** |

Dua kesimpulan struktural:

1. **"Deployer serial" tidak akan pernah menyala untuk launchpad ini.** Satu dompet deployer per token adalah
   bagian dari skripnya. Aturan itu hanya menangkap rug-er amatir.
2. **Rug-rate berbasis USDC buta pada peluncuran satu sisi.** `statPool()` membuang pool yang setoran USDC-nya
   nol, jadi pool utama NALA **tidak pernah masuk penyebut rug-rate sama sekali**; dan kelompok `kode_hash`
   kosong milik pm ini hanya 39 % rug — **di bawah ambang hitam 50 %**. Artinya rug-rate saja tidak akan
   menolak NALA.

Semua saringan di atas menilai **token**. Satu-satunya hal yang konstan lintas ratusan pool adalah
**position manager likuiditas + hash bytecode token**. Itulah yang harus dinilai.

## 4. Yang dipasang sesudah post-mortem ini

`src2/belajar/arcPeluncur.ts` → `nilaiPeluncurPool(pool|token)` mengembalikan
`{kunci, nPool72j, rugRate, medianDetikRug, status}`:

* **hitam** — `pm_liq` ada di `arcPeluncur.hitam` (diisi `0x6049c9a0…`) **atau** rug-rate ≥ 50 % atas ≥ 10 pool
  matang → **kartu/posisi DITOLAK** (dicatat di log & penyebut). Daftar hitam config sengaja berdiri sendiri:
  seperti diuraikan di §3, rug-rate terukur untuk pm ini baru 39 %.
* **abu** — rug-rate 20–50 %, atau sampel < 10 pool dengan ≥ 1 rug → kartu tetap keluar dengan baris
  `Peluncur: ⚠ abu (n pool, rug %)`.
* **putih** — < 20 % atas ≥ 10 pool matang → `Peluncur: ✅ putih`.
* **belum** — tanpa data → `Peluncur: ❔ belum diketahui` (bukan berarti aman).

Dipakai oleh: **ARC MIKRO**, **radar runner/ramai**, **paper RA/AW**, **F4A**, **ARC SNIPER**. Baris statusnya
wajib ada di setiap kartu Arc. Ringkasan peluncur kini dihitung tiap **5 menit** (sebelumnya 10) karena kartu Arc
menilai pool berumur < 40 menit.

Tambahan untuk kelas wallet (`arcKelasWallet.ts`): wallet yang **≥ 50 % nilai belinya** ada di token dari peluncur
hitam **bukan kelas A/B** — dia pembeli skrip peluncur, bukan trader. Wallet yang punya handle terpantau dari
chain lain dikecualikan (rekam jejaknya memang ada di tempat lain) — seperti `0x00d78daf…` pada kasus NALA, yang
karena itu **tetap** A; yang menahan kartunya adalah gerbang peluncur, bukan aturan wallet.

Uji sintetis: `npx tsx src2/alat/uji-arc-peluncur.ts`.

## 5. Berapa banyak yang akan ditolak (hitungan retro, DB produksi 24 jam)

Semua kartu/posisi Arc yang jejaknya ada di `kv` dalam 24 jam terakhir, dinilai ulang dengan gerbang baru:

| Jalur | 24 jam | Ditolak gerbang (pm `0x6049c9a0…`) |
|---|---|---|
| kartu radar (runner/ramai) | 422 | **53** |
| posisi paper RA | 229 | **24** |
| posisi paper AW | 13 | **3** |
| kartu ARC MIKRO | 10 | **7** |
| **total** | **674** | **87 (13 %)** |

**7 dari 10 kartu ARC MIKRO 24 jam terakhir berasal dari launchpad ini** — NALA bukan kecelakaan tunggal, itu
jalur utamanya. Sisa 587 dari 674 tidak punya `pm_liq` tercatat sama sekali (`arc_pool.pm_liq` hanya terisi
untuk pool yang event ModifyLiquidity-nya sempat terlihat kolektor) dan karena itu berstatus **belum** — kartunya
tetap keluar dengan baris `❔ belum diketahui`. Menaikkan cakupan `pm_liq` adalah pekerjaan berikutnya, bukan
bagian dari gerbang ini.
