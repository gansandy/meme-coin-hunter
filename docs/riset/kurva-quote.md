# Kurva kelayakan quote roundtrip — modal $40

Dijalankan 2026-09-17, **hanya-baca**. Tidak ada swap, transaksi, approval, atau kunci wallet
yang disentuh. Semua angka Solana berasal dari **quote** (simulasi harga) API publik; semua angka Arc
berasal dari **state pool on-chain yang sudah tersimpan** di DB riset.

Menjawab permintaan Astra (`astra/jawaban/20260917-1600-tanggapan-probe.md` §Prioritas):
*"Bangun kurva quote untuk $4/$8/$12/$20 dan ukuran maksimum setelah reserve, pada kedua arah di pool eligible.
Itu kurva kelayakan, bukan grid untuk memilih ukuran berdasarkan pemenang masa lalu."*

Data mentah: [`kurva-quote.json`](kurva-quote.json).

---

## 0. Ringkasan dalam satu paragraf

Pada modal $40 (maks posisi $38 setelah cadangan gas $2), **biaya pulang-pergi Solana tidak pernah turun
di bawah 1 %** pada satu pun dari 8 token nyata yang diuji, dan hanya turun **di bawah 2 % pada satu token
($38 di PAID, pool $2,5 jt: 1,62 %)**. Yang membunuh ukuran kecil bukan price impact — impact pada $4–$38
hanya 0,00007–0,076 % — melainkan (a) biaya tetap $0,414/posisi dan (b) selisih fee+spread pool yang **tidak
mengecil** saat ukuran mengecil. Di Arc, biaya tetap praktis nol ($0,008/posisi) tetapi fee pool 1 %/sisi
membuat lantai biaya ±4 % per putaran pada ukuran berapa pun.

---

## 1. Cara mengukur (dan apa yang sengaja TIDAK dihitung dua kali)

### Solana — Jupiter quote API (terukur)

Untuk tiap (token, ukuran):

1. `GET /swap/v1/quote?inputMint=SOL&outputMint=<token>&amount=<lamport>&slippageBps=100`
2. `GET /swap/v1/quote?inputMint=<token>&outputMint=SOL&amount=<outAmount kaki 1>&slippageBps=100`
3. **rugi roundtrip %** = 1 − lamportKembali / lamportMasuk

`outAmount` Jupiter **sudah** setelah fee AMM dan platform fee; `slippageBps` hanya toleransi, bukan biaya.
Jadi fee **tidak** ditambahkan lagi di atas `outAmount` — persis peringatan Astra. `platformFee` yang
dilaporkan pada semua 80 quote = `null` (tidak ada fee platform Jupiter di jalur ini).

Jeda ≥ 1,2 dtk antar panggilan. Harga SOL diambil dari quote 1 SOL → USDC pada slot 447746661:
**$100,0449**. Ukuran dolar dikonversi ke lamport pada harga itu.

### Solana — biaya tetap (ASUMSI PROYEK, bukan hasil pengukuran)

Dari `config/config.json` + `src2/dagang/biaya.ts`:

| Komponen | $/tx | Sumber |
| --- | ---: | --- |
| priority fee | 0,103 | `paper.priorityFeeUsd` |
| Jito tip | 0,103 | `paper.jitoTipUsd` |
| base fee | 0,001 | `paper.baseFeeUsd` |
| **jumlah** | **0,207** | = angka $0,21/tx yang dipakai Astra |
| sewa ATA | 0,209 | `paper.sewaAkunTokenUsd` — **refundable**, `klaimSewaAkun: true` → tidak dihitung |

**Biaya tetap per posisi (beli + jual) = $0,414.** Bila sewa ATA tidak diklaim kembali, tambahkan $0,209
(total $0,623/posisi). Angka priority+tip ini adalah setelan bawaan bot dan menurut komentar di `biaya.ts`
"100–500× harga jaringan sesungguhnya" — artinya lantai biaya tetap ini **bisa ditekan** dan patut diuji.

### Arc — simulasi pool V4 dari state on-chain (bukan quote)

Tidak ada API quote Arc yang bisa dipanggil hari ini (lihat §5). Yang dipakai: state `Initialize` /
`ModifyLiquidity` / `Swap` mentah dari `scratchpad/arc-lahir.db`, didekode dengan konvensi
`src2/alat/bt-arc-lahir.ts` (harga = (s0/s)² atau (s/s0)², kedalaman L×√P, USDC-yang-benar-benar-ada
dibatasi rentang tick LP).

Rumus roundtrip memakai matematika V3/V4 **eksak pada rentang aktif**, bukan aproksimasi produk-konstan:

```
USDC = currency1 :  s' = s + dU/L          token keluar q = L (1/s − 1/s')
USDC = currency0 :  1/s' = 1/s + dU/L      token keluar q = L (s − s')
```

Menjual q token seketika mengembalikan s ke nilai semula. **Konsekuensi penting: di dalam satu rentang
aktif, dampak harga BATAL secara eksak pada roundtrip.** Yang tersisa sebagai biaya hanyalah fee pool
tiap sisi + fee pelaksana + gas + batas kapasitas rentang. Itu sebabnya kolom "impact beli" di §3 besar
tetapi kolom "rugi RT" tidak ikut membesar.

State acuan = swap terakhir sebelum **+60 detik** dari kelahiran pool (titik entry yang masuk akal untuk
bot kita, bukan blok lahir milik peluncur). Gas $0,004/tx (asumsi proyek, `bt-arc-lahir.ts`).

---

## 2. Solana — tabel ukuran × token × biaya

8 token Solana dari `docs/riset/x-scan-2026-09-17.md` (server produksi tidak bisa dihubungi hari ini,
lihat §5), dipilih menyebar likuiditas. Kolom = **rugi roundtrip quote % / total biaya %**, di mana
total = rugi roundtrip + $0,414 biaya tetap dibagi ukuran posisi.

| Token | Likuiditas (DexScreener) | $4 | $8 | $12 | $20 | $38 |
| --- | ---: | --- | --- | --- | --- | --- |
| ILY | $967 | 1,06 / **11,41** | 1,23 / **6,40** | 1,37 / **4,82** | 1,65 / **3,72** | 2,26 / **3,35** |
| SOURCE | $16.969 | 8,99 / **19,34** | 9,14 / **14,31** | 9,24 / **12,69** | 9,41 / **11,48** | 9,78 / **10,87** |
| LinkedInu | $20.909 | 4,69 / **15,04** | 4,76 / **9,93** | 4,83 / **8,28** | 4,98 / **7,05** | 5,30 / **6,39** |
| ETAC | $28.246 | 8,65 / **19,00** | 8,71 / **13,88** | 8,76 / **12,21** | 8,86 / **10,93** | 9,17 / **10,26** |
| SALAMI | $36.869 | 2,87 / **13,22** | 3,63 / **8,81** | 4,46 / **7,91** | 4,91 / **6,98** | 5,12 / **6,21** |
| lockinu | $69.647 | 2,05 / **12,40** | 2,06 / **7,24** | 2,08 / **5,53** | 2,10 / **4,17** | 2,16 / **3,25** |
| ELON | $428.805 | 1,04 / **11,39** | 1,05 / **6,22** | 1,05 / **4,50** | 1,06 / **3,13** | 1,07 / **2,16** |
| PAID | $2.555.415 | 0,60 / **10,95** | 0,60 / **5,78** | 0,61 / **4,06** | 0,46 / **2,53** | 0,53 / **1,62** |

**Komponen biaya tetap sendiri** ($0,414 / ukuran): $4 → 10,35 % · $8 → 5,17 % · $12 → 3,45 % ·
$20 → 2,07 % · $38 → 1,09 %.

**Sebaran total biaya per ukuran (8 token):**

| Ukuran | terbaik | median | terburuk | ≤ 2 % | ≤ 3 % | ≤ 5 % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| $4 | 10,95 % | 13,22 % | 19,34 % | 0/8 | 0/8 | 0/8 |
| $8 | 5,78 % | 8,81 % | 14,31 % | 0/8 | 0/8 | 0/8 |
| $12 | 4,06 % | 7,91 % | 12,69 % | 0/8 | 0/8 | 3/8 |
| $20 | 2,53 % | 6,98 % | 11,48 % | 0/8 | 1/8 | 4/8 |
| $38 | 1,62 % | 6,21 % | 10,87 % | 1/8 | 2/8 | 4/8 |

**Gerak harga bersih minimum untuk impas** = 1/(1 − biaya) − 1. Pada median $38 (6,21 %) token harus
naik **6,62 %** hanya untuk balik modal; pada ETAC $8 (13,88 %) butuh **16,12 %**; pada PAID $38 (1,62 %)
butuh **1,65 %**.

### Grafik teks — total biaya % vs ukuran posisi

```
biaya %   0        5       10       15       20
          |--------|--------|--------|--------|
PAID      $4  ███████████████████████ 10,95
(2,5 jt)  $8  ████████████ 5,78
          $12 ████████ 4,06
          $20 █████ 2,53
          $38 ███ 1,62                          <-- satu-satunya sel <= 2 %
ELON      $4  ████████████████████████ 11,39
(429 rb)  $8  █████████████ 6,22
          $12 █████████ 4,50
          $20 ██████ 3,13
          $38 ████ 2,16
lockinu   $4  ██████████████████████████ 12,40
(70 rb)   $8  ███████████████ 7,24
          $12 ███████████ 5,53
          $20 ████████ 4,17
          $38 ██████ 3,25
ETAC      $4  ████████████████████████████████████████ 19,00
(28 rb)   $8  █████████████████████████████ 13,88
          $12 █████████████████████████ 12,21
          $20 ███████████████████████ 10,93
          $38 █████████████████████ 10,26        <-- fee/spread pool, bukan ukuran
ARC       $4  █████████ 4,16
(fee 1 %) $8  ████████ 4,06
          $12 ████████ 4,03
          $20 ████████ 4,00
          $38 ████████ 3,98                      <-- datar: gas ~nol, fee 2×1 % + 1 %
```

Bentuk kurvanya menjelaskan semuanya: **Solana = hiperbola** (biaya tetap / ukuran), turun tajam sampai
sekitar $20 lalu melandai; **Arc = garis datar** pada level fee pool.

---

## 3. Arc — simulasi pool V4

Semesta: 3.466 pool USDC dengan swap; **831 dua sisi** (punya USDC sungguhan di rentangnya);
**148 dua sisi dengan USDC $5–20k**; 147 di antaranya juga lolos fee ≤ 1 % tanpa hook.

> **Temuan yang harus dicatat Astra:** dari 148 pool "dua sisi, USDC $5–20k" hanya ada **3 kombinasi
> (likuiditas, fee) yang berbeda**. Nilai USDC-nya berulang persis ($6.421 dan $7.001). Itu bukan 148
> peluang independen — itu pool kembar dari satu template/deployer. Langsung relevan dengan poin
> "ketergantungan cluster" di daftar audit 30 pool.

### Panel A — 5 pool dua sisi USDC $5–20k (yang diminta)

| Pool | USDC nyata | L$ (kedalaman) | fee pool | kapasitas rentang | $4 | $8 | $12 | $20 | $38 |
| --- | ---: | ---: | ---: | ---: | --- | --- | --- | --- | --- |
| `0xbfd7775b…` | $6.421 | $8.049 | 1,00 % | $8.049 | 4,16 | 4,06 | 4,03 | 4,00 | 3,98 |
| `0xa09c6d91…` | $6.421 | $8.359 | 1,00 % | $8.359 | 4,16 | 4,06 | 4,03 | 4,00 | 3,98 |
| `0xce5b50a0…` | $6.421 | $7.784 | 1,00 % | $7.784 | 4,16 | 4,06 | 4,03 | 4,00 | 3,98 |
| `0x35e1c03e…` | $7.001 | $10.538 | 1,00 % | $10.538 | 4,16 | 4,06 | 4,03 | 4,00 | 3,98 |
| `0x01ee1635…` | $7.001 | $10.846 | 1,00 % | $10.846 | 4,16 | 4,06 | 4,03 | 4,00 | 3,98 |

Angka = **rugi roundtrip %** dengan fee pool + fee pelaksana 1 % + gas $0,004/tx. Tanpa fee pelaksana
(kalau suatu hari eksekusi Arc dilakukan sendiri tanpa router berbayar): 2,19 / 2,09 / 2,06 / 2,03 / 2,01 %.

Dampak harga beli (dilaporkan, tapi **batal pada roundtrip**): $4 → 0,07–0,10 %; $38 → 0,70–0,97 %.
Semua ukuran $4–$38 muat di rentang aktif (kapasitas $7,8 rb–$10,8 rb).

### Panel B — sensitivitas terhadap fee pool (pool dua sisi, USDC ≥ $500)

| Pool | USDC nyata | fee pool | hook | rugi RT $8 (fee pool saja) | + pelaksana 1 % | impas $8 |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| `0xf136b175…` | $4.500 | 0,00 % | ya | 0,10 % | 2,09 % | 2,13 % |
| `0xb4beac35…` | $1.098 | 0,00 % | ya | 0,10 % | 2,09 % | 2,13 % |
| `0xba9840bc…` | $23.352 | 0,98 % | tidak | 2,05 % | 4,02 % | 4,19 % |
| `0x163d50f2…` | $7.001 | 1,00 % | tidak | 2,09 % | 4,06 % | 4,23 % |
| `0x2f4040d5…` | $900 | 3,00 % | tidak | 6,01 % | 7,93 % | 8,62 % |
| `0xc7b62142…` | $1.000 | 3,40 % | tidak | 6,78 % | 8,70 % | 9,53 % |

Dua baris "fee 0,00 %" **memakai hook** — hook V4 boleh memungut fee sendiri yang tidak terlihat di field
`fee` event Swap dan **tidak dimodelkan di sini**. Jangan membaca 0,10 % sebagai peluang; baca sebagai
"belum diketahui, perlu quote/simulasi eksekusi nyata".

**Sebaran fee seluruh 3.466 pool USDC:** ≤ 1 % → 2.960 · 1–5 % → 279 · 5–30 % → 50 · **> 30 % → 168** ·
dinamis → 9. Ekor > 30 % itu nyata (ada pool ber-fee 80 %, 99 %, bahkan 100 %) — penyaring fee ≤ 1 %
bukan kosmetik, itu yang memisahkan pool dari perangkap.

---

## 4. Ukuran minimum menurut ambang biaya

Pertanyaan Astra: *pada ukuran berapa biaya ≤ 2 % dan ≤ 1 % per jalur?*

| Jalur | ≤ 2 % tercapai pada | ≤ 1 % tercapai pada |
| --- | --- | --- |
| Solana, token terdalam yang diuji (PAID, $2,5 jt) | **$38** (1,62 %) — pas di batas modal | **tidak tercapai** dengan modal $40 (butuh ± $60–70) |
| Solana, token $70 rb–$430 rb (lockinu/ELON) | **tidak tercapai** ($38 → 2,16–3,25 %) | tidak tercapai |
| Solana, token < $40 rb (SOURCE/ETAC/SALAMI/LinkedInu) | **tidak pernah** — rugi roundtrip quote-nya sendiri sudah 4,7–9,8 % sebelum biaya tetap | tidak pernah |
| Arc, pool fee 1 % + pelaksana 1 % | **tidak tercapai** pada ukuran mana pun (lantai 3,98 %) | tidak tercapai |
| Arc, pool fee 1 % **tanpa** fee pelaksana | **$20** (2,03 %) / hampir di $12 (2,06 %) | tidak tercapai (lantai 2,0 %) |
| Arc hipotetis fee pool 0 % + pelaksana 1 % | $4 (2,19 %) | tidak tercapai (lantai 2,0 %) |

Kesimpulan aritmetiknya: **ambang "biaya ≤ 1 %" tidak dapat dicapai oleh modal $40 di jalur mana pun yang
terukur hari ini.** Ambang 2 % hanya dapat dicapai di Solana pada token berlikuiditas jutaan dolar dengan
posisi penuh $38 — yaitu justru token yang paling kecil peluang gerak besarnya.

---

## 5. Keterbatasan — apa yang TIDAK bisa diukur hari ini

1. **GMGN tidak terukur.** Instruksi meminta perbandingan GMGN vs Jupiter pada ukuran & waktu yang sama.
   Tidak bisa dijalankan dari laptop: `config/config.json` **tidak punya blok `gmgnTrade` sama sekali**
   (tidak ada `apiKey`, tidak ada `kunciTandaTangan`, tidak ada wallet) — kunci dagang ada di server
   produksi. Endpoint router publik `gmgn.ai/defi/router/v1/sol/tx/get_swap_route` dijawab **Cloudflare
   "Attention Required"** (bukan JSON). Jadi selisih GMGN−Jupiter di dokumen ini **hanya dimodelkan**
   (fee GMGN 1 %/sisi sesuai `paper.feeGmgnPct`), bukan diukur. Ini harus diulang di server.
2. **Quote GMGN Arc juga tidak dijalankan** karena alasan yang sama; permintaan "1 quote $1 dan $8 untuk
   3 token Arc" tidak dapat dipenuhi tanpa kunci. Angka Arc di §3 adalah simulasi state on-chain.
3. **Server produksi tidak bisa dihubungi.** Dua percobaan SSH lewat jump host `143.198.87.76`
   habis waktu (`Connection timed out`), jadi 8 token Solana tidak diambil dari `semesta30` terkini
   melainkan dari `docs/riset/x-scan-2026-09-17.md` (17 Sep). `data/hunter.db` lokal punya tabel
   `semesta30` kosong (0 baris).
4. **Angka likuiditas DexScreener bisa basi.** ILY dilaporkan $967 tetapi quote Jupiter $4–$38 hanya rugi
   1,1–2,3 % lewat rute 3 hop. Uji kedalaman: $200 → 7,52 %, $2.000 → 41,64 %. Jadi pool ILY memang tipis;
   yang menyelamatkan ukuran kecil adalah routing multi-hop, bukan kedalaman pool utamanya.
   Untuk kelayakan ukuran, **quote adalah otoritasnya, bukan angka likuiditas**.
5. **Satu snapshot waktu.** Semua quote diambil dalam jendela ±3 menit (slot 447746661 dst.). Fee dan
   spread pool memecoin berubah sepanjang hari; kurva ini kelayakan, bukan janji.
6. **Hook Arc tidak dimodelkan** (lihat catatan Panel B).
7. **Biaya percobaan gagal tidak dihitung** — tx gagal, quote kedaluwarsa, dan slippage revert menambah
   biaya nyata di atas semua angka di sini.

---

## 6. Rancangan ledger $8 × 3 vs $40 × 1 (rancangan saja, tidak disimulasikan)

Mengikuti catatan Astra: **jangan** membandingkan sebagai trade independen agregat, dan **jangan**
mensimulasikan hasil masa lalu. Yang ditulis di sini hanya rancangan ledger-nya.

Satu ledger, saldo awal $40, tiga lengan dijalankan **prospektif** pada aliran sinyal yang sama:

| Lengan | Posisi | Modal terekspos maks | Cadangan |
| --- | --- | ---: | --- |
| L1 | 1 × $38 | $38 | $2 gas |
| L2 | 3 × $8 (paralel) | $24 | $16 idle + gas |
| L3 (pembanding modal sama) | 1 × $24 | $24 | $16 idle + gas |

Aturan yang harus dibekukan **sebelum** data dikumpulkan:

1. **Satu sumber sinyal, satu antrian.** Ketiga lengan melihat sinyal yang sama pada stempel waktu yang
   sama. Bila lengan penuh, sinyal dicatat sebagai **skip**, bukan dihilangkan dari denominator.
2. **Kas idle dicatat.** L2 dan L3 memegang $16 menganggur; ledger mencatat saldo per menit sehingga
   "return atas modal $40" dapat dihitung, bukan "return atas modal yang kebetulan dipakai".
3. **Biaya per kaki dari dokumen ini**, bukan dari persentase seragam: $0,414 tetap per posisi Solana
   (+$0,209 bila ATA tidak diklaim) + rugi roundtrip quote **pada ukuran kaki itu** — yaitu $8 memakai
   kolom $8, bukan kolom $38.
4. **Reserve gas tidak boleh dipinjam.** Bila saldo < $2 + ukuran posisi, sinyal = skip, dicatat.
5. **Cluster risiko dicatat**, bukan diasumsikan independen: tiga token L2 yang lahir dari deployer/
   template/narasi yang sama dihitung sebagai **satu taruhan** dalam laporan dispersi (§3 menunjukkan
   ini bukan kekhawatiran teoretis di Arc: 148 pool "eligible" = 3 kombinasi berbeda).
6. **Kondisi stop tertulis di muka**: jumlah posisi minimum, periode, dan ambang net $40 yang membuat
   lengan dihentikan.
7. **Yang dilaporkan**: net saldo $40 per lengan, paired lift L2−L3 (modal terekspos sama), coverage/
   unresolved, dan jumlah skip. Bukan win rate.

Catatan aritmetika yang sudah pasti tanpa simulasi: pada ukuran $8, lantai biaya Solana **median 8,81 %**
(terbaik 5,78 %). Artinya L2 harus menemukan gerak bersih ≥ 6–10 % lebih sering daripada L1 harus
menemukan ≥ 1,6–6,6 % — tiga kali lebih banyak kesempatan hanya menutup biayanya bila hit rate-nya
setidaknya sama besar. Itulah beban pembuktian yang harus dipikul rancangan $8 × 3.

---

## 7. Kesimpulan (8 baris)

1. Modal $40 **tidak bisa mencapai biaya roundtrip ≤ 1 %** di jalur mana pun yang terukur hari ini.
2. Solana ≤ 2 % hanya tercapai di **$38 pada token berlikuiditas jutaan** (PAID: 1,62 %); 0/8 token pada $4–$20.
3. Biaya tetap $0,414/posisi = 10,35 % pada $4 dan 1,09 % pada $38 — **ukuran $4 mustahil secara aritmetika**.
4. Price impact **bukan** pembatasnya (0,00007–0,076 % pada $4–$38); fee+spread pool dan biaya tetap yang membatasi.
5. Token $17 rb–$37 rb punya rugi roundtrip **4,7–9,8 %** yang tidak mengecil dengan ukuran — dinding biaya, bukan masalah sizing.
6. Arc datar ±**4 %** per putaran (fee pool 1 % × 2 sisi + pelaksana 1 %); tanpa fee pelaksana turun ke ±2 % dan ≤ 2 % tercapai pada $20.
7. 148 pool Arc "dua sisi $5–20k" hanya punya **3 kombinasi (likuiditas, fee) berbeda** → pool kembar, bukan 148 peluang independen.
8. **Yang paling berharga diperbaiki bukan ukuran posisi, melainkan lantai biaya**: priority+tip $0,206/tx adalah setelan bawaan bot yang menurut `biaya.ts` 100–500× harga jaringan; menekannya memindahkan seluruh kurva Solana ke bawah lebih banyak daripada memperbesar posisi.

---

## Sumber

- **Jupiter Swap API v1 — Get Quote** (definisi `outAmount`, `platformFee`, `slippageBps`, `priceImpactPct`,
  `contextSlot`): <https://developers.jup.ag/docs/swap/v1/get-quote>
  — endpoint publik tanpa kunci yang dipakai: `https://lite-api.jup.ag/swap/v1/quote`
- **Jupiter API portal / rate limit & endpoint lite**: <https://dev.jup.ag/docs/api-setup>
- **Uniswap v3 whitepaper** (matematika √P, likuiditas L, rentang tick yang dipakai untuk simulasi Arc):
  <https://app.uniswap.org/whitepaper-v3.pdf>
- **Uniswap v4 — fee & hooks** (bendera fee dinamis `0x800000`, fee per-pool di event Swap):
  <https://docs.uniswap.org/contracts/v4/concepts/dynamic-fees>
- **Solana — transaction fees & prioritization fees** (base fee + priority fee):
  <https://solana.com/docs/core/fees>
- **Solana — rent & Associated Token Account** (sewa ATA dapat diklaim kembali saat akun ditutup):
  <https://solana.com/docs/core/accounts#rent>
- **DexScreener API** (angka likuiditas pembanding, dipakai hanya untuk stratifikasi sampel):
  <https://docs.dexscreener.com/api/reference>
- **GMGN OpenAPI dagang** (jalur yang seharusnya dibandingkan, tidak dapat dipanggil hari ini):
  <https://docs.gmgn.ai/index/cooperation-api-integrate-gmgn-solana-trading-api>
- Berkas proyek: `src2/dagang/gmgnTrade.ts` (klien quote/swap GMGN), `src2/dagang/biaya.ts` +
  `config/config.json` `paper.*` (model biaya tetap), `src2/alat/bt-arc-lahir.ts` (dekoder & konvensi
  harga/kedalaman Arc), `docs/riset/x-scan-2026-09-17.md` (daftar token sampel),
  `astra/jawaban/20260917-1600-tanggapan-probe.md` (permintaan).
