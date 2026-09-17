# CROWBRAIN — audit keamanan, isi kode, bedah wallet (17 Sep 2026)

Diminta pemilik: "pelajari ini tapi hati-hati jangan kena hack atau scam", lalu "kamu sudah cek wallet
address-nya? bagaimana dia trade? dianalisa."
Sumber: <https://github.com/sopersone/CROWBRAIN> dan <https://crowbrain.live>.

**Cara kerja audit ini (aturan keamanan yang dipatuhi):** repo dikloning `git clone --depth 1` ke scratchpad
sesi, **hanya dibaca**. Tidak ada `pip install`, tidak ada `python app.py`, tidak ada skrip repo yang
dieksekusi. Situs hanya diambil teksnya (WebFetch) — tidak ada "connect wallet", tidak ada unduhan, tidak ada
kunci/seed/alamat wallet kita yang disentuh. Verifikasi wallet memakai RPC publik Solana **hanya-baca**
(`getBalance`, `getSignaturesForAddress`, `getTransaction`, `getTokenAccountsByOwner`) — **12 permintaan**,
jauh di bawah batas 600; tidak ada kunci yang dibaca atau dicetak, tidak ada transaksi yang dikirim.

---

## 1. Vonis keamanan: **AMAN DIBACA, dan sebenarnya aman dijalankan — tapi tidak ada gunanya dijalankan**

Repo berisi **6 berkas sumber, ±430 baris**, satu commit: `f54d8e8` "Initial CROW v0.1", 2026-09-15,
`sopersone <maksgd709@gmail.com>`. Pustaka standar Python saja — **tidak ada `requirements.txt`,
`package.json`, `setup.py`, postinstall, atau Actions yang mengunduh apa pun**.

Yang **TIDAK** ditemukan (dicari eksplisit): `eval` / `exec` / `compile`, `subprocess` atau pemanggilan
perintah shell, base64 atau string terobfuskasi, `private_key` / `seed` / `mnemonic` / `keypair`, akses
`~/.ssh`, `~/.config`, profil browser, keyring, variabel lingkungan, telemetry, `approve`/`transfer`/
penandatanganan transaksi, upload ke mana pun, dan **tidak ada satu pun endpoint eksekusi order**.

Permukaan yang ada, dengan path:baris:

| Hal | Lokasi | Catatan |
|---|---|---|
| Satu-satunya koneksi keluar | `crow/providers.py:11` | `https://api.dexscreener.com/latest/dex/pairs/<chain>/<pair>`, GET, timeout 10 dtk, respons dibatasi 2 MB (`providers.py:14-16`) |
| Server hanya lokal | `app.py:162` | `ThreadingHTTPServer(('127.0.0.1', port), …)` — tidak bind 0.0.0.0 |
| Header keamanan | `app.py:111-113` | `no-store`, `nosniff`, CSP `default-src 'self'; … object-src 'none'; frame-ancestors 'none'` |
| Allowlist berkas | `app.py:16`, `app.py:121-134` | `/api/source` hanya 7 berkas publik; rute statis kamus tetap → tidak ada path traversal, `config.json` & `data/` tidak bisa dibaca lewat HTTP |
| Mutasi hanya same-origin | `app.py:136-150` | Body dibatasi 1024 byte; hanya `mode`/`market` dari daftar tertutup (`app.py:39`) |
| Penyimpanan | `app.py:23`, `app.py:161` | SQLite lokal `data/crow.sqlite3`, satu tabel `signals` |

**Temuan minor (bukan bahaya, tapi menunjukkan kualitas rilis):**

1. `crow/__pycache__/*.pyc` dan `data/crow.sqlite3` **ikut di-commit**, padahal `README.md` mengklaim
   "`data/` is excluded by `.gitignore`" — **tidak ada `.gitignore` di repo**. Keduanya saya periksa:
   string dalam `.pyc` hanya cocok dengan sumber (satu-satunya URL = dexscreener), dan `crow.sqlite3`
   hanya berisi skema `CREATE TABLE signals …` tanpa satu baris data. Jadi tidak ada payload tersembunyi —
   tapi commit artefak biner adalah kebiasaan yang membuat repo ini tidak layak dipercaya buta di masa depan.
2. `app.py:138`: cek origin `self.headers.get('Origin') != 'http://' + self.headers.get('Host','')` —
   perbandingan string mentah, akan menolak HTTPS dan bisa dilewati bila Host dikendalikan. Dampaknya nol
   selama server hanya di 127.0.0.1 dan satu-satunya mutasi adalah ganti mode tampilan.
3. `README.md` dan situs menyebut repo `github.com/sopersone/CROW-v0.1`, sedangkan repo yang benar-benar ada
   bernama `CROWBRAIN`. Tidak ada LICENSE. Nama yang tidak konsisten = jalur mudah untuk versi palsu di
   kemudian hari.
4. `docs/START_RU.md` (panduan bahasa Rusia) + email pengarang Gmail generik: bukan bukti apa-apa, tapi
   konsisten dengan proyek promosi perorangan, bukan tim.

**Risiko sesungguhnya ada di luar repo, di sisi promosi:** situs menautkan **bot Telegram** dan sebuah repo
dengan nama berbeda. Repo yang saya audit bersih; bot Telegram, versi "v2/premium", installer, atau halaman
mana pun yang meminta *connect wallet* **belum dan tidak boleh** disentuh. Aturan tetap: **jangan hubungkan
wallet mana pun ke crowbrain.live atau bot Telegram-nya, jangan pasang biner apa pun dari sana.**

Klon di scratchpad boleh dibiarkan (tidak berbahaya disimpan), tidak dieksekusi.

---

## 2. Isi kode sebenarnya — dikutip persis

Seluruh "otak" CROWBRAIN adalah 8 baris di `crow/engine.py:5-13`:

```python
def decide(prices):
    if len(prices) < 20:
        return {'signal': 'WAIT', 'reason': f'Collecting samples: {len(prices)}/20', ...}
    fast, slow = sum(prices[-5:])/5, sum(prices[-20:])/20
    spread = fast/slow - 1
    signal = 'BUY' if spread > .003 else 'SELL' if spread < -.003 else 'WAIT'
```

Yaitu: **crossover SMA 5 vs SMA 20 dengan ambang ±0,30 %**, di atas harga polling. Tidak ada yang lain.

Yang **tidak ada sama sekali di kode** (dicari satu per satu):

- **Tidak ada saringan likuiditas** — tidak ada ambang $25k atau angka lain mana pun. `providers.py` hanya
  membaca `priceUsd` dan simbol (`providers.py:22-25`); `liquidity`, `volume`, `fdv`, `txns` dari respons
  DexScreener **tidak pernah dibaca**.
- **Tidak ada pemindaian token.** `config.json` mengunci **satu pasangan** yang di-hardcode:
  `solana / 58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2` — saya cek ke DexScreener: itu pool
  **Raydium WSOL/USDC**, jadi alat ini secara default mengamati harga SOL, **bukan meme coin sama sekali**.
  `robinhood.pair_address` = `""` (kosong) → pasar Robinhood tidak pernah menghasilkan sinyal.
- **Tidak ada eksekusi**: tidak ada router, slippage, ukuran posisi, wallet, atau tanda tangan. `app.py:80`
  menulis harfiah `f"{signal} saved · no order sent"`.
- **Tidak ada risk management v2 apa pun**: tidak ada TP parsial, SL dinamis, cooldown, batas rugi harian,
  anti re-entry, deteksi rezim, atau kesadaran posisi. `README.md` mengakui sendiri: "The engine has no
  position awareness, transaction cost model or demonstrated profitability."
- **Tidak ada backtest**: `docs/ARCHITECTURE.md` — "There is no execution, position model, backtest,
  commission accounting, neural training or claim of biological fidelity."

Parameter operasional: polling live **30 detik** (`app.py:93`), showcase 3 detik dengan harga **buatan**
(`app.py:59`, sinus deterministik); jendela sampel maks 180 (`app.py:73`); butuh 20 sampel ≈ **10 menit**
sebelum sinyal pertama; jeda umpan > 90 dtk me-reset jendela (`app.py:69-71`).

**`docs/VALIDATION.md` — pengakuan pengarang sendiri, lengkap:**
"Live Solana provider request: timed out in the build environment. Live connectivity is not verified." ·
"Robinhood Chain live pair: not configured or verified." · "Browser visual QA: not completed." ·
"No real orders attempted."

**Kesimpulan bagian ini: repo CROWBRAIN membantah materi promosinya sendiri.** Kode di GitHub tidak bisa
menghasilkan $100 → $1.362, tidak bisa trading otonom, tidak bisa membeli meme coin, dan bahkan belum pernah
terbukti tersambung ke umpan live. Apa pun yang menghasilkan angka-angka di artikel, **itu bukan kode ini**.

---

## 3. Bedah wallet `AD4vTDFY9RfFCdTmLPqzmoo61R6kwqskLk3BHSgXmrbf`

Pemilik minta bedah per posisi: waktu masuk, umur token, % dari puncak 24 j, ukuran, lama pegang, irisan
jual, PnL. **Bedah itu tidak bisa dibuat, karena wallet ini belum pernah melakukan satu pun trade.** Berikut
bukti lengkapnya, supaya bisa dicek ulang siapa pun.

### 3.1 Keadaan akun (RPC publik, 17 Sep 2026, slot 447.780.718)

| Yang diperiksa | Metode | Hasil |
|---|---|---|
| Saldo | `getBalance` | **0,506 SOL** = 506.000.000 lamport (**±$50,5** pada SOL $99,72) |
| Tipe akun | `getAccountInfo` | Akun sistem biasa, `owner 11111…111`, `space: 0` — **bukan** PDA, bukan akun program |
| Akun token SPL | `getTokenAccountsByOwner` (TokenkegQ…) | **0 akun** |
| Akun Token-2022 | `getTokenAccountsByOwner` (TokenzQdB…) | **0 akun** |
| Riwayat transaksi | `getSignaturesForAddress` limit 1000 | **2 tanda tangan** |
| Riwayat lebih tua | `getSignaturesForAddress` `before=<tx tertua>` | **`[]` — kosong.** Jadi 2 itu benar-benar seluruh riwayat, bukan halaman pertama |

Dua RPC berbeda (`api.mainnet-beta.solana.com` dan `solana-rpc.publicnode.com`) memberi hasil identik.

### 3.2 Kedua transaksi, di-parse penuh (`getTransaction` jsonParsed)

Keduanya **masuk**, keduanya hari ini, keduanya dari pengirim yang sama:

| # | Tanda tangan | Waktu (UTC) | Arah | Jumlah | Instruksi |
|---|---|---|---|---|---|
| 1 | `4HPTw7Z5…4e7B` | 2026-09-17 **07:49:17** | masuk | **+0,098 SOL** | `advanceNonce` + 2× ComputeBudget + 3× `system::transfer` (kita salah satu tujuan) |
| 2 | `2BNi5dCg…rdaB` | 2026-09-17 **08:08:48** | masuk | **+0,408 SOL** | `advanceNonce` + 2× ComputeBudget + 7× `system::transfer` (kita salah satu tujuan) |

Program yang tersentuh di seluruh riwayat wallet ini: **hanya System Program dan ComputeBudget**. Tidak ada
Raydium, Meteora, Pump.fun, Jupiter, Orca, Token Program, atau Associated Token Account — **nol interaksi
DEX, nol pembuatan akun token, nol swap**.

Pengirim `5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9` bersaldo **±2.007.639 SOL** dan membayar banyak
tujuan sekaligus dalam satu transaksi memakai *durable nonce* — pola khas **hot wallet bursa**. Jadi kedua
kiriman itu adalah **penarikan dari exchange**, bukan "profit bot" dan bukan setoran dari wallet bot lain.

### 3.3 Bedah per posisi

| Token | Waktu masuk | Umur token saat masuk | % dari puncak 24 j | Ukuran | Lama pegang | Irisan jual | Fraksi puncak ditangkap | PnL SOL |
|---|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | — | — |

**Kosong: tidak ada satu pun posisi untuk dibedah.** Tidak ada token yang pernah dipegang (0 akun token,
sekarang maupun dulu — akun token yang pernah dibuat lalu ditutup akan tetap meninggalkan jejak di riwayat
transaksi, dan riwayatnya hanya 2 setoran).

### 3.4 Ringkasan yang diminta

| Metrik | Nilai |
|---|---|
| n posisi | **0** |
| Menang % | tidak terdefinisi |
| PnL total sejak "deposit $50" | **±$0** — saldo 0,506 SOL = persis jumlah dua setoran (0,098 + 0,408), dikurangi nol biaya (wallet ini belum pernah membayar fee karena belum pernah mengirim transaksi) |
| Rata-rata lama pegang | tidak terdefinisi |
| Exit bertahap? | tidak terdefinisi |
| Usia wallet | **±3 jam** pada saat audit |

### 3.5 Apakah bot mengikuti aturan BUY/SELL di kodenya?

Pertanyaan ini terjawab dua kali, dan keduanya menutup kasus:

1. **Secara on-chain:** aturan `engine.py:12` tidak pernah menghasilkan aksi apa pun di wallet ini, karena
   wallet ini tidak pernah beraksi. BUY maupun SELL nol kali.
2. **Secara kode:** bahkan seandainya mesinnya jalan dan mengeluarkan BUY, **kode itu tidak punya jalur
   untuk membeli apa pun** — tidak ada wallet, kunci, router, atau pembuat transaksi di seluruh repo
   (`app.py:80` menulis "no order sent"). Yang mungkin terjadi hanyalah **eksekusi manual di luar kode**,
   dan itu berarti klaim "tes otonom" tidak bertumpu pada repo yang dipublikasikan.

### 3.6 Vonis

**Klaim "tes kedua, wallet publik, modal $50" TIDAK TERVERIFIKASI — karena belum ada apa pun untuk
diverifikasi.** Yang benar dan bisa diperiksa: sebuah wallet baru didanai ±$50 dari bursa beberapa jam lalu
dan **belum bertransaksi sama sekali**. Ini bukan bukti penipuan, tapi juga **bukan bukti kinerja apa pun**;
menampilkannya sebagai bukti otonomi bot sama dengan menunjukkan wallet kosong yang baru diisi.

Klaim $100 → $1.362 dan $50 → $420 → negatif **tidak dapat diverifikasi on-chain**: tidak ada alamat, tx
hash, atau stempel waktu yang dipublikasikan untuk keduanya. Situs crowbrain.live sendiri **tidak memuat satu
pun angka kinerja** (teksnya: "read-only observation", "no trades executed", "experimental research
interface") — jadi angka-angka itu hidup hanya di artikel, tanpa kaitan ke kode maupun ke rantai.

**Tindak lanjut yang jujur, bila pemilik mau:** alamat ini bisa dipantau ulang beberapa hari lagi. Bila nanti
muncul swap sungguhan, seluruh tabel §3.3 bisa diisi otomatis dengan alat kita (harga masuk dari
`token_snapshots`/DexScreener, umur token dari `pairCreatedAt`, puncak 24 j dari jalur harga kita). Sampai
itu terjadi, tidak ada data yang bisa dianalisis.

---

## 4. Perbandingan dengan riset kita

| Yang CROWBRAIN lakukan | Status di riset kita |
|---|---|
| BUY = momentum harga (SMA 5 > SMA 20 + 0,3 %) | **Sudah kami buktikan rugi.** Keluarga C (struktur on-chain/momentum) **0 lolos**; hasil-O: exit asimetris tidak menyelamatkan keluarga momentum; hasil-U netflow K3 −$35.965 atas 26.888 kesempatan. Yang membunuh bukan arah sinyal, tapi **fee ±9 %/putaran pada $40** (`kurva-quote.md`: roundtrip Solana **tidak pernah < 1 %**, hanya 1 dari 8 token < 2 %). Spread 0,30 % CROWBRAIN **satu digit di bawah lantai biaya kita** — sinyalnya secara aritmetika mustahil menutup ongkos. |
| Saringan likuiditas | **Tidak ada di kode** (klaim artikel saja). Kami sudah menguji: riset J — semesta bersih/higienis **tidak membalik tanda, malah memperburuk**. |
| Exit tanpa disiplin (tidak ada posisi, tidak ada SL/TP) | Riset E: **0 titik baru**; kontrol "tahan sampai jendela habis" mengalahkan semua mesin exit. Artikel mereka mengakui ini sendiri setelah tes otonom jadi negatif. |
| Tanpa backtest, tanpa kontrol, tanpa pecah-waktu | Justru ini standar minimum kita (`lib-bt.ts`/`lib-sim-u.ts`: dua paruh > 0, kontrol acak, tetangga exit, n ≥ 30). Riset S menunjukkan betapa mudah angka positif menguap: **AP dari +1.359 menjadi −$37,6** hanya karena 5 cacat simulator diperbaiki. Klaim tanpa kontrol tidak punya bobot bukti. |
| Poll 30 detik, satu pasangan hardcoded | Kami sudah jauh di depan: snapshot ±60 dtk (20 dtk saat berposisi), ribuan token, 4 chain, tape wallet, alert KOL. |

**Yang CROWBRAIN punya dan kita belum uji: tidak ada satu pun ide dagang.** Yang berguna dari repo ini
murni **higiene rekayasa** (bagian 5 nomor 3–4), bukan alpha.

Penilaian jujur: sinyal BUY-nya adalah **momentum telanjang tanpa saringan likuiditas sama sekali**, di atas
pool SOL/USDC, tanpa backtest, tanpa eksekusi. Klaim $100 → $1.362 **tanpa bukti waktu, tanpa kontrol, dan
wallet "bukti"-nya kosong**. Untuk tujuan kita, nilainya ≈ nol; nilai negatifnya adalah godaan untuk
menghubungkan wallet ke situs/bot Telegram pihak ketiga.

---

## 5. Lima ide yang layak diuji dengan alat kita

Semua bisa dijalankan dengan `src2/alat/lib-sim-u.ts` (simulator bebas 5 cacat riset S) + `bt-data.db`.
Tidak ada kode CROWBRAIN yang disalin — hanya definisi aturan, ditulis ulang sendiri.

1. **Kontrol "momentum bodoh" sebagai garis nol universal.**
   Definisi: pada tiap token di semesta uji, hitung `spread = mean(harga 5 snapshot terakhir)/mean(20 terakhir) − 1`;
   BUY saat `spread > +0,3 %`, exit saat `spread < −0,3 %`, fee nyata, modal $40, penyebut = seluruh kesempatan.
   Data: `token_snapshots` (±60 dtk) — sudah ada. Guna: memberi **garis dasar terpublikasi** yang wajib
   dikalahkan setiap keluarga baru, sekaligus mengukur besar kerugian murni-biaya. Prediksi: negatif kuat;
   itu justru hasil yang berguna. Biaya: satu skrip kecil.

2. **Gerbang anti-kejar berbasis spread 5/20 (ini yang belum kami uji dalam bentuk ini).**
   Definisi: pada sinyal AP/KOL/tape, hitung `spread` yang sama **pada saat sinyal**; buka posisi **hanya
   bila `spread ≤ +0,3 %`** (token belum lari), variasi ambang 0 / +0,3 % / +1 % / +3 %, dan cabang
   kebalikannya. Ini menguji langsung temuan hasil-O bahwa **alert mendarat di puncak lokal** dan memformalkan
   memori "anti-kejar" jadi angka. Data: `token_snapshots` + `copyfomo_alert`/`caller_post`. Kondisi stop
   ditulis dulu: gagal bila tidak lolos dua paruh atau kalah kontrol acak-sesudah.

3. **Aturan jeda-umpan eksplisit (`app.py:69-71`) sebagai perbaikan pengukuran.**
   Definisi: bila jarak antar snapshot > 90 dtk di dalam jendela entry, sinyal dinyatakan **no-fill dan tetap
   masuk penyebut**, bukan dibuang diam-diam. Ini menyerang langsung bias #1 dan #3 di `SINTESIS.md` (di riset
   S, 34 posisi unresolved adalah seluruh sumber angka positif AP). Data: sudah ada; hanya perubahan di
   `lib-sim-u.ts` + laporan **net per alasan keluar**.

4. **Penolakan harga basi (`providers.py:18-20` "no synthetic fallback").**
   Definisi: paper/live menolak mengisi bila quote tidak cocok chain+pair persis atau lebih tua dari N detik,
   dan penolakan itu **dihitung**. Ukur: berapa persen fill paper kita selama ini memakai harga basi.
   Data: `token_snapshots` + log fill paper. Ini mengoperasionalkan memori "penjaga harga" jadi metrik.

5. **Exit downcross 5/20 sebagai pembanding exit beku, khusus sel Arc.**
   Definisi: pada sel Arc yang masih hidup (pool V4/USDC dua sisi, USDC $5–20k, tanpa hook, entry +10 dtk),
   bandingkan exit beku SL40/TP+200/5 mnt melawan exit "jual saat `spread < −0,3 %`". Data: `arc_swap` —
   **syaratnya ≥ 72 jam dan ≥ 100 pool sesuai riset N**, jadi ini ditahan sampai kolektor AS matang.

Peringatan yang melekat pada kelimanya: pada modal $40, lantai biaya kita ±9 %/putaran, sedangkan pemicu
CROWBRAIN bergerak pada 0,3 %. Ide 1–2 layak karena **murah dan menghasilkan kontrol**, bukan karena ada
harapan momentum murni menguntungkan.

---

## Ringkasan satu paragraf

Kode CROWBRAIN **aman** (pustaka standar, satu URL DexScreener, server 127.0.0.1, allowlist berkas, tanpa
wallet/kunci/eksekusi/obfuskasi) dan sekaligus **kosong**: satu crossover SMA 5/20 ambang 0,3 % pada satu pool
SOL/USDC yang di-hardcode, tanpa saringan likuiditas, tanpa eksekusi, tanpa risk management, tanpa backtest —
dan `docs/VALIDATION.md` mengaku umpan live-nya belum pernah terverifikasi. Wallet `AD4v…` punya **tepat 2
transaksi seumur hidup, keduanya setoran masuk dari hot wallet bursa hari ini, total 0,506 SOL (±$50), nol
akun token (SPL maupun Token-2022), nol swap, PnL ±$0** — jadi tidak ada satu posisi pun untuk dibedah dan
angka $100 → $1.362 tidak punya jejak on-chain. Strateginya persis keluarga yang sudah kami buktikan rugi
setelah fee. **Jangan hubungkan wallet ke crowbrain.live maupun bot Telegram-nya.**
