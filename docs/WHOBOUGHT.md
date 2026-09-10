# whobought.xyz — kolektor pasif tape swap trader (10 Sep 2026)

"Who's buying what, live": tape swap trader berlabel **fomo.family** / **pump.fun** / KOL. Riset dikerjakan **hanya
dengan curl** (tanpa menjalankan JavaScript situs, tanpa login, tanpa unduhan selain teks HTML/JS untuk di-grep).
Setiap endpoint dicoba beberapa kali GET saja (10 Sep 2026 05:00–05:08 UTC).

Kesimpulan: ada **route JSON resmi yang dipakai halaman itu sendiri** (`/api/v2/wallets/feed`), ±4 KB per tarikan, filter
di server (chain, sumber, arah, minUsd), jauh lebih hemat daripada halaman 50 KB. Saat ini **hanya Solana yang berisi**;
BNB dan Robinhood di UI berstatus "soon" dan enum chain API belum mengenal Robinhood. Tape hanya menyimpan
**±10 menit terakhir** — parameter `minutes` besar pun tidak memberi histori lebih panjang → polling 20 detik memang perlu.

---

## 1. Anatomi situs

| Hal | Temuan |
|---|---|
| Stack | SvelteKit (`x-sveltekit-page: true`) di Cloudflare (edge CGK); backend **OpenDEX** (`x-opendex-org`, CSP `connect-src` ke `*.opendex.ws`). Penulis @jess3th |
| Halaman `/` | 50 KB HTML server-rendered; skrip `__sveltekit_<id>.resolve(1, () => [{items:[…70 swap…],error:null,status:200}])` — **literal objek JS, bukan JSON** (kunci tanpa kutip, angka `.22`, `photoId:null`) |
| Param halaman | `__data.json` menyatakan `uses.search_params: ["src","side","min"]` → hanya `src` (FOMO/PUMPFUN/ALL), `side` (BUY/SELL), `min` (USD; default 10) yang dibaca server. `?chain=…` **diabaikan** |
| `/__data.json` | 36 KB format devalue SvelteKit (array indeks silang) — lebih repot diurai daripada JSON API, tidak dipakai |
| `/fomo/<handle>` | 26 KB HTML profil; `/fomo/<handle>/__data.json` = `{"type":"data","nodes":[null,null]}` (kosong, data dimuat klien) |
| Live di browser | `wss://<host opendex>/v2/ws` (tidak dipakai bot — WebSocket tidak perlu, polling cukup) |
| Tombol chain UI | `Solana` aktif; `BNB Chain · soon`, `Robinhood Chain · soon` **disabled**. Kode klien bahkan membuang item dengan `chain !== "SOL"` |
| Rate limit | Tidak ada header rate-limit; `CF-Cache-Status: DYNAMIC`. Halaman sendiri polling tiap 8 dtk → 20 dtk kita jauh lebih sopan |
| Route yang tidak ada | `/api`, `/api/trades`, `/api/feed`, `/api/data`, `/api/tape` → 404 kosong (proxy); `/feed`, `/trades`, `/data.json` → 404 HTML |

## 2. Route JSON (dipakai kolektor)

```
GET https://whobought.xyz/api/v2/wallets/feed?sources=FOMO&chain=SOL&limit=200&minutes=1&minUsd=100[&side=BUY][&labels=…]
Accept: application/json
```

| Parameter | Nilai | Catatan |
|---|---|---|
| `sources` | `FOMO`, `PUMPFUN`, `KOL`, boleh koma (`FOMO,PUMPFUN`) | nilai lain → 400 `sources must be FOMO, PUMPFUN or KOL` |
| `chain` | `SOL` \| `BSC` \| `BASE` \| `ETH` | `BNB`/`HOOD` → 400 `unknown variant`. BSC/BASE/ETH saat ini `{"swaps":[]}` walau `minutes=1440` |
| `limit` | angka | 1000 diterima |
| `minutes` | angka | jendela; **praktis maksimal ±10 menit** (minutes=100000 → 290 swap, rentang 10 mnt) |
| `minUsd` | angka | filter nilai swap |
| `side` | `BUY` \| `SELL` | opsional |

Respons `{"swaps":[…]}`; satu swap:

```json
{"id":"<txHash>:<idx>","walletAddress":"4kNr…","labels":[{"label":"dandannn","handle":"dandannn","source":"FOMO","photoId":null}],
 "chain":"SOL","token":{"address":"Ax5d…","name":"Minirouter.sh","symbol":"MINI","pairAddress":"5xko…"},
 "side":"BUY","ageSeconds":3,"timestamp":1789016554000,"timestampStr":"2026-09-10T05:02:34+00:00",
 "amountUsd":133.3781,"amountUsdStr":"133.3781","amountNative":1.30,"amountNativeStr":"1.308","txHash":"3kV9…"}
```

`labels` bisa lebih dari satu (wallet yang sama berlabel FOMO + PUMPFUN/KOL); kolektor memilih label sesuai urutan
`config.whobought.sumber` dan membuang swap tanpa label yang diizinkan. `timestamp` ms (dijaga: bila < 1e12 dianggap detik).

## 3. Kolektor (`src2/collectors/whobought.ts`)

* Job `whobought` di `src2/index.ts` tiap `whobought.pollDetik` (default 20 dtk; scheduler bertick 5 dtk). **Mati default**
  (`whobought.aktif=false`).
* Per chain di `whobought.chains`: satu GET JSON dengan `minutes = 3 × pollDetik` (jendela tumpang tindih supaya satu
  tarikan gagal tidak membuat celah). `robinhood` dilewati dengan satu baris log (belum ada di API). `bsc` ditarik
  (12 byte kosong) supaya otomatis terisi begitu situs menyalakan BNB.
* Cadangan: bila route JSON menjawab 4xx (dihapus/berubah), ambil halaman `/?src=FOMO&min=100` dan urai array tersemat
  dengan regex per kunci (`parseTapeTersemat`) — tahan urutan kunci berubah/kunci baru; hanya berarti untuk Solana.
* Simpan ke `wb_tape` (`INSERT OR IGNORE`, `id_sumber` UNIQUE = `txHash:idx`; dedup lintas jalur API/halaman sudah diuji:
  80 item halaman → 10 baru setelah tarikan API). kv `whobought_terakhir` = hasil tick terakhir.
* Tidak membuka posisi, tidak notify, tidak menulis `fomo_wallet`, tidak memanggil RPC.

Config (`src2/config.ts`):

```json
"whobought": { "aktif": false, "pollDetik": 20, "chains": ["solana","bsc","robinhood"], "minUsd": 100, "sumber": ["FOMO"] }
```

## 4. Hasil uji 10 Sep 2026 12:08 WIB (`npx tsx src2/alat/uji-whobought.ts --menit=1440 --min=100 --referensi=<dump server>`)

* solana: 262 swap FOMO ≥ $100 dalam 10 menit (121 BUY $67,5 rb / 141 SELL $78,1 rb), **187 handle = 187 wallet** (1:1, tanpa
  handle/wallet kosong). bsc: 0. robinhood: dilewati.
* Token teramai: Brian (25 trader beli, $13,9 rb), STONK (8, $10,3 rb), ANSEM (4, $10,6 rb), KIRKVERSE (5).
* Banding dengan DB server (readonly): **0/32 `trader_inti` muncul** (inti adalah trader BSC/Robinhood; tape hanya Solana);
  0 handle sudah punya wallet di `fomo_wallet[solana]`; **187 wallet Solana baru** yang belum kita punya; 1 handle
  (`DNS_ERR`) sudah dikenal `fomo_wallet` di Robinhood (wallet EVM berbeda — Solana bukan EVM, jadi ini pasangan baru).
* Artinya: whobought hari ini = **sumber handle→wallet Solana trader fomo.family** yang cepat (`ageSeconds` 2–3 dtk),
  bukan sumber BSC. Berguna untuk komponen Solana (Helius sudah terpasang) dan untuk memetakan wallet Solana handle yang
  sudah kita kenal di EVM. Untuk BSC/Robinhood tetap pakai 985monitor/rhtrenches (docs/SUMBER-CHINA.md).

**Aturan pakai wallet dari tape:** `daftarWalletWhobought(chain)` hanya mengembalikan ringkasan (beli/jual/usd/pertama/
terakhir + apakah sudah ada di `fomo_wallet`). Wallet TIDAK otomatis masuk `fomo_wallet` — aturan FW ketat tetap berlaku
(verifikasi struk beli / ≥ 2 bukti). Ambang ide: ≥ 3 swap beli ≥ $100 di jendela 24 jam sebelum jadi kandidat.

## 5. Yang belum diuji / risiko

* Belum diuji berjam-jam di server (worktree laptop saja): stabilitas route, apakah Cloudflare menantang UA non-browser
  setelah ribuan GET (saat riset 0 tantangan).
* `bsc`/`base`/`eth` kosong — belum diketahui apakah backend memang belum mengindeks atau hanya belum ada trader berlabel.
* `KOL` sebagai sumber belum diamati isinya (1 label KOL terlihat menumpang pada wallet FOMO).
* Jalur cadangan halaman bergantung pada bentuk skrip SvelteKit (`items:[…],error:`); bila situs pindah ke muat-klien
  penuh, cadangan ikut kosong (kolektor tetap aman: hanya log peringatan).
