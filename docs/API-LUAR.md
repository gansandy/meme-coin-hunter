# API Luar v1 — Meme Coin Hunter (0xalpha.space)

API **hanya baca** untuk aplikasi lain milik boss: sinyal, beli wallet bagus, alert KOL, thesis KOL, konfluensi, Cek CA, dan aliran seketika.
Semua isinya **DATA, bukan saran beli**.

- **Alamat dasar:** `https://0xalpha.space/api/luar/v1`
- **Indeks (tanpa kunci):** `GET /api/luar/v1` mengembalikan daftar endpoint.
- **Kode:** `src2/dashboard/apiLuar.ts`. Uji: `npx tsx src2/alat/uji-api-luar.ts`.

## Kunci API

1. Di chat pribadi bot Telegram, ketik `/apikey baru <nama-app>`, misalnya `/apikey baru trading-app`.
2. Bot membalas kunci `oxa_…` **satu kali**. Simpan kunci itu di aplikasi sebagai variabel lingkungan, jangan di kode publik.
   Server hanya menyimpan sidik sha256, jadi kunci yang hilang tidak bisa ditampilkan lagi. Buat kunci baru bila hilang.
3. Perintah lain: `/apikey` untuk daftar kunci, `/apikey hapus <nama>` untuk mencabut. Pencabutan langsung berlaku (app mendapat 401).

Kirim kunci dengan salah satu cara berikut:

| Cara | Contoh |
|---|---|
| Header (disarankan) | `X-API-Key: oxa_…` |
| Bearer | `Authorization: Bearer oxa_…` |
| Query | `?key=oxa_…` — hanya untuk `EventSource` (browser tidak bisa memasang header) |

Kunci API terpisah dari login dashboard: login dashboard tidak berlaku di `/api/luar`, dan kunci API tidak membuka `/api/v2`.

## Aturan umum

- **Waktu:** `waktu` = epoch milidetik (UTC), `waktuIso` = ISO 8601.
- **Nilai tak diketahui:** `null` (bukan 0).
- **`chain`:** `solana | bsc | robinhood | base`.
  - Alert dari chain yang belum didukung bot (misal Ethereum) punya `chain: null` dan `chainTeks: "ethereum"`.
- **`tautan`:** `{ gmgn, dexscreener }`. Link GMGN memakai referral `0xalpha_`.
- **`logo`:** URL gambar token (CDN DexScreener, `https://cdn.dexscreener.com/...`), ada di setiap item ber-CA: sinyal, alert KOL, thesis, konfluensi, beli wallet, performa, tonggak, Cek CA, dan event `/aliran`. `null` = belum terambil (biasanya terisi ±1 menit sesudah token pertama muncul) atau DexScreener belum punya gambar (dicek ulang tiap 6 jam). Tampilkan placeholder bila `null`. Diambil dari DexScreener saja, tanpa GMGN. Ukuran: URL bawaan 800 px; ganti `width=800&height=800` menjadi `64`, `128`, atau `256` untuk gambar kecil (ukuran lain ditolak CDN dengan 422).
- **Kestabilan:** field yang ada tidak akan diganti atau dihapus. Field baru boleh muncul, jadi aplikasi harus mengabaikan field yang tidak dikenal.
- **Batas pemakaian:**
  - 120 permintaan/menit per kunci.
  - Cek CA *baru* (memanggil GMGN/DexScreener) maksimal 30/jam per kunci. Cek CA yang ada di cache (≤ 60 dtk) gratis.
  - Melebihi batas → `429` + header `Retry-After` (detik).
  - Daftar di-cache server 5–10 detik. Polling lebih cepat dari itu tidak berguna; pakai `/aliran`.

**Kode galat:** jawaban selalu `{ "ok": false, "galat": "…" }`.

| Kode | Arti |
|---|---|
| 400 | Parameter salah |
| 401 | Kunci tidak ada atau salah |
| 404 | Token tidak ditemukan (Cek CA) |
| 429 | Batas pemakaian terlewati |
| 503 | API dimatikan pemilik |

## Endpoint

Semua contoh memakai `-H "X-API-Key: $KUNCI"`.

### `GET /sinyal` — kartu sinyal Telegram

Isinya sama dengan panel *Sinyal terbaru* di dashboard.

| Param | Nilai | Bawaan |
|---|---|---|
| `jenis` | `semua, early, top, conviction, konfluensi, toptrader, fundamental, phoenix, keluar` | `semua` |
| `chain` | chain | semua |
| `jam` | 1–336 | 24 |
| `limit` | 1–200 | 50 |
| `sejak` | epoch ms; hanya kartu sesudah waktu ini | — |

Contoh item `data[]`:

```json
{ "id": 9123, "waktu": 1791200000000, "waktuIso": "2026-10-05T01:33:20.000Z", "jenis": "konfluensi_top", "topik": "konfluensiTop",
  "aksi": "beli", "chain": "solana", "ca": "…", "simbol": "MEME", "judul": "🤝 KONFLUENSI TOP TRADER · $MEME · SOLANA — 2 top trader",
  "ringkas": "…", "mc": 300000, "teks": "teks kartu lengkap (tanpa HTML)", "sumberUrl": null, "pemicu": null,
  "pembeli": { "n": 3, "keluar": 1, "jualSebagian": 0, "pegang": 2, "terakhirJual": 1791199000000 },
  "tautan": { "gmgn": "https://gmgn.ai/sol/token/0xalpha_…", "dexscreener": "https://dexscreener.com/solana/…" } }
```

- Nilai `jenis` yang mungkin: `early, call_badi, top_tier, top_tier_update, conviction, conviction_update, konfluensi, konfluensi_top, phoenix, narasi, riset_x, fundamental, chain_lain, call_kol, …`
- Nilai `aksi`: `beli, tambah, jual_sebagian, keluar, ambigu, info`.
- `pembeli` = status pembeli KOL dari alert copyfomo. `null` bila token tidak punya pembeli KOL.

### `GET /beli-wallet` — beli wallet bagus 24 jam

| Param | Nilai | Bawaan |
|---|---|---|
| `chain` | chain atau `semua` | `semua` |
| `limit` | 1–300 | 100 |

Item `data[]`:

```json
{ "waktu": …, "chain": "solana", "ca": "…", "simbol": "MEME", "usd": 1200, "mcMasuk": 150000, "mcKini": 300000, "untungPct": 100,
  "sumber": "kol_alert|dt_tape|kol_fomo|fomo_wallet_tx|dompet_beli_alpha",
  "wallet": "…", "namaWallet": "…", "kategori": "🌱", "kol": "handle|null", "grupBoss": "Good Whale|null",
  "vonis": "UNTUNG|…|BELUM_DINILAI", "pnl30Usd": 5300, "winrate30": 0.58, "thesis": { "handle": "…", "teks": "…", "waktu": … } | null, "tautan": {…} }
```

- `kategori`: 🌱 Early · 🔁 Repeat winner · 💎 Conviction · ⚡.
- `vonis` dinilai per chain dari transaksi 40 hari.

### `GET /alert-kol` — alert trader copyfomo

| Param | Nilai | Bawaan |
|---|---|---|
| `chain` | chain | semua |
| `arah` | `beli` / `jual` | keduanya |
| `inti` | `1` = hanya trader inti ★ | — |
| `jam` | 1–24 | 2 |
| `limit` | 1–500 | 100 |
| `sejak` | epoch ms | — |

Item `data[]`:

```json
{ "id": 551, "waktu": …, "handle": "frankdegods", "traderInti": true, "arah": "beli", "simbol": "MEME", "nama": "…",
  "chain": "solana", "chainTeks": "solana", "ca": "…", "usd": 2000, "harga": 0.00012, "mcSaatAlert": 120000, "mcKini": 300000,
  "umurTokenMenit": 30, "kelipatan": null, "nKolBeli2Jam": 3, "tautan": {…} }
```

- `kelipatan` hanya ada pada alert jual ("sold at 12x").
- `nKolBeli2Jam` = jumlah KOL berbeda yang membeli CA ini dalam 2 jam.

### `GET /thesis-kol` — thesis yang ditulis KOL

| Param | Nilai | Bawaan |
|---|---|---|
| `chain` | chain | semua |
| `jam` | 1–72 | 6 |
| `limit` | 1–200 | 50 |

Item: `{ id, waktu, handle, traderInti, jenis: "baru|diperbarui", thesisKe, simbol, chain, ca, mcSaatThesis, mcKini, bagUsd, teks, tautan }`

### `GET /thesis-kol/:ca?chain=` — ringkasan thesis satu token

Isi `data`: `{ ca, chain, nCaller, konfluensi: { copyfomo, alpha, china, rhTape, total, jendelaJam }, conviction: [...], perCaller: [...], ringkasan }`

Tiap `perCaller[]` punya `jualDilacak` (boolean, ditambah 8 Okt 2026). `false` = sumber caller itu (grup alpha) hanya memuat posting, jadi `nJual: 0` berarti **tidak dilacak**, bukan "belum jual". Untuk caller `jualDilacak: true`, `nJual: 0` hanya berarti belum ada alert jual (alert bisa terlewat), bukan bukti masih memegang.

### `GET /konfluensi` — beberapa trader membeli CA yang sama

| Param | Nilai | Bawaan |
|---|---|---|
| `tingkat` | `top` (trader inti ★ + pantauan boss, sama dengan pesan ter-pin di Telegram) / `semua` (semua KOL copyfomo) | `top` |
| `chain` | chain | semua |
| `jam` | 1–72 | 24 |
| `min` | 2–10 trader | 2 |

Item `data[]`, diurutkan dari yang TERBARU (waktuTerakhir) di atas:

```json
{ "ca": "…", "chain": "solana", "chainTeks": "solana", "simbol": "MEME", "nTrader": 3, "waktuPertama": …, "waktuTerakhir": …,
  "mcAwal": 120000, "mcKini": 300000, "ubahPct": 150,
  "pembeli": [ { "handle": "frankdegods", "traderInti": true, "waktu": …, "usd": 2000, "mcSaatBeli": 120000, "status": "pegang|jual_sebagian|keluar", "sisaBag": 0 } ],
  "tautan": {…} }
```

Jawaban `tingkat=top` juga memuat `topTrader: [handle…]`.

### `GET /cek/:chain/:ca` — Cek CA

| Param | Nilai |
|---|---|
| `:chain` | `auto` (deteksi otomatis) atau chain |
| `segar=1` | paksa ambil ulang (masuk hitungan 30/jam) |
| `rinci=1` | sertakan objek lengkap internal di `rinci` (besar; bentuknya bisa berubah) |

Isi `data`:

```json
{ "ca": "…", "chain": "solana", "simbol": "MEME", "nama": "…", "waktu": …,
  "pasar": { "harga", "mc", "likuiditas", "umurPairMenit", "umurTokenMenit", "vol1Jam", "vol24Jam", "hargaH1Pct", "hargaH24Pct" },
  "keamanan": { "honeypot", "pajakBeliPct", "pajakJualPct", "mintable", "mintAuthority", "freezeAuthority", "lpLockedPct" },
  "distribusi": { "holder", "top10Pct", "bundlePct", "sniperPct", "devPct", "freshPct", "smartMoney", "kol", "scamTransferIn" },
  "filter": { "lolos", "nGagal", "nPeringatan", "item": [ { "kunci", "nama", "hasil": "LOLOS|GAGAL|PERINGATAN|SEBAGIAN|TIDAK_TAHU|TIDAK_BERLAKU", "nilai", "alasan" } ] },
  "walletBagus": { "n", "nPegang", "nKeluar", "conviction", "daftar": [ { "wallet", "nama", "kategori", "kol", "mcMasuk", "modalUsd", "untungPct", "status" } ] },
  "alertKol": { "n", "nBeliTraderInti", "daftar": [ { "waktu", "handle", "traderInti", "arah", "usd", "kiniPct" } ] },
  "thesis": { "nCaller", "konfluensi", "ringkasan" }, "bahaya": "teks peringatan wallet rugger|null", "tautan": {…}, "catatan": "DATA, bukan saran beli" }
```

- Satu Cek CA baru butuh ±3–15 detik. Jawaban `dariCache: true` berarti data ≤ 60 detik.
- Token yang tidak ditemukan → `404`.

### `GET /performa` — performa sinyal bot (ala "AWS GMGN Signals")

Satu **sinyal** = kartu sinyal pertama bot untuk satu token dalam 24 jam. Jenisnya: Early, Call Badi, Top Tier, Conviction, Konfluensi, Konfluensi top trader, Narasi, Pemimpin bangkit, Elit global, dan Phoenix.

Cara harga dihitung:
- Kelipatan dihitung dari **harga**, bukan MC. Harga sinyal = kutipan DexScreener ≤ 3 menit sesudah kartu; kartu yang terlambat dibaca = tidak terukur (tidak ditebak). Tanpa GMGN.
- Beberapa sinyal lama (5 Okt pagi) punya `callDari: "lilin5m"` / `"lilin15m"` dari uji isi balik yang sudah dihentikan.
- **Puncak** harus bertahan dua bacaan berturut, untuk menyaring lonjakan data palsu.
- Harga dipantau 24 jam (tiap 30 detik pada 6 jam pertama, lalu tiap 5 menit). Sesudah itu `status: "selesai"` dan `xKini` = nilai di jam ke-24.
- **Puncak ≠ untung yang bisa diambil.**

| Param | Nilai | Bawaan |
|---|---|---|
| `periode` | `24j` (24 jam terakhir), `hari` (sejak 00.00 WIB), `7h` | `24j` |
| `chain` | chain | semua |
| `jenis` | jenis kartu, misal `early`, `top_tier`, `narasi` | semua |
| `limit` | 0–500: jumlah item `semua` (daftar lengkap, terbaru dulu) | 0 |

Isi jawaban:

```json
{ "periode": "hari", "sejak": …,
  "ringkas": { "nSinyal": 214, "nTerukur": 201, "n2x": 38, "n3x": 21, "n5x": 12, "n10x": 2, "nDiAtasHargaSinyal": 10, "pct2x": 18.9, "medianXPuncak": 1.31, "xPuncakTertinggi": 25.39 },
  "top": [ ItemPerforma … 10 ],
  "tonggak": [ { "idTonggak", "waktuTonggak", "kelipatan": 5, …ItemPerforma } ],
  "semua": [ ItemPerforma … ] }
```

`ItemPerforma`:

```json
{ "id", "chain", "ca", "simbol", "jenis", "jenisSemua": ["early", "conviction"], "waktu", "waktuIso", "mcCall", "mcPuncak", "mcKini",
  "xPuncak": 6.2, "xKini": 6.2, "puncakPada", "menitKePuncak", "kiniPada", "status": "aktif|selesai|baru|isi_balik", "callDari": "live|lilin5m|lilin15m", "tonggak": 5, "tautan" }
```

### `GET /performa/tonggak` — peristiwa 🚀 2×/3×/5×/10×/20×/50×/100×

| Param | Nilai | Bawaan |
|---|---|---|
| `sejak` | epoch ms | 24 jam lalu |
| `limit` | 1–100 | 30 |

Item: `{ idTonggak, waktuTonggak, kelipatan, …ItemPerforma }`. Setara kartu "🚀 5X · $TEXCAT — Called / Peak / Now / Elapsed".

### `GET /aliran?key=…` — aliran seketika (Server-Sent Events)

Begitu kartu atau alert tercatat, server mengirim:

| Event | Isi `data` | `id` |
|---|---|---|
| `sinyal` | objek yang sama dengan item `/sinyal` (`pembeli` = null di aliran) | `k<id>` |
| `alert` | objek yang sama dengan item `/alert-kol` | `a<id>` |
| `tonggak` | objek yang sama dengan item `/performa/tonggak` | `t<id>` |

- Komentar `: detak` dikirim tiap 25 detik.
- Maksimal 10 sambungan serentak di seluruh server.

## Contoh

```bash
curl -s -H "X-API-Key: $KUNCI" "https://0xalpha.space/api/luar/v1/konfluensi?tingkat=top"
curl -s -H "X-API-Key: $KUNCI" "https://0xalpha.space/api/luar/v1/alert-kol?inti=1&arah=beli&jam=6"
curl -s -H "X-API-Key: $KUNCI" "https://0xalpha.space/api/luar/v1/cek/auto/61nBtbHTfxCJikoUQJUizYv2tKSHg2KJ3r9YsdLxpump"
```

```js
// Node / browser
const r = await fetch("https://0xalpha.space/api/luar/v1/sinyal?jenis=toptrader", { headers: { "X-API-Key": process.env.OXA_KUNCI } });
const { data } = await r.json();

// seketika (browser; kunci terlihat di URL — pakai hanya di app milik sendiri)
const es = new EventSource("https://0xalpha.space/api/luar/v1/aliran?key=" + KUNCI);
es.addEventListener("sinyal", (e) => console.log(JSON.parse(e.data)));
es.addEventListener("alert", (e) => console.log(JSON.parse(e.data)));
```

Pola sinkron yang hemat: muat sekali dengan `?sejak=<waktu terakhir>`, lalu dengarkan `/aliran`. Bila sambungan putus, muat ulang dengan `sejak`.
