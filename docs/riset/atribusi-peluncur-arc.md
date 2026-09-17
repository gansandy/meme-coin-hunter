# Atribusi peluncur Arc — position manager ≠ operator

Dijalankan 17 September 2026 oleh Claude (pelaksana), atas peringatan Astra
(`astra/jawaban/20260917-1745-banting-setir.md` §5: *"satu position manager/router tidak dengan sendirinya
berarti satu operator … Blacklist kontrak infrastruktur bersama tanpa atribusi bisa menghapus semesta yang
sebenarnya berbeda"*).

**Astra benar.** `0x6049c9a0e26405c0985f9e3685c87d0ae917f82b` adalah **PositionManager v4 resmi Arc**, bukan
kontrak operator. Gerbang peluncur yang dipasang 17 Sep 18:04 memblokir **97,3 % seluruh pool Arc** tanpa
atribusi apa pun.

Sumber data: **±660 permintaan RPC** ke `rpc.mainnet.arc.io` (serial, jeda ≥ 420 ms), dokumentasi resmi Uniswap,
dan `docs/riset/audit-arc-30.json`. Tidak ada DB produksi yang dipakai (jump host sedang tidak stabil);
seluruh angka di bawah dihitung langsung dari rantai, yang justru lebih kuat daripada ringkasan DB.

---

## 1. Identitas kontrak — tegas: INFRASTRUKTUR BERSAMA

`eth_getCode` + `eth_call` langsung ke tiga alamat:

| | `0x6049c9a0…f82b` | `0x43d894e2…41d5` (router hasil-rr) | `0x8366a39c…0951` |
|---|---|---|---|
| ukuran bytecode | 23.877 byte | 20.472 byte | 24.009 byte |
| proxy (slot EIP-1967) | kosong — bukan proxy | kosong | kosong |
| `name()` | **"Uniswap v4 Positions NFT"** | — | — |
| `symbol()` | **"UNI-V4-POSM"** | — | — |
| `poolManager()` | **`0x8366a39c…0951`** | — | — |
| `permit2()` | `0x000000000022d473…` (kanonik) | — | — |
| `nextTokenId()` | **163.050** posisi tercetak | — | — |
| `owner()` | — | — | `0xbca30b54…5a75` |
| selector ERC-721 (`ownerOf`/`tokenURI`/`safeTransferFrom`/`supportsInterface`) | **ada semua** | tidak ada | tidak ada |
| `modifyLiquidities(bytes,uint256)` | ada | ada | tidak ada |
| `multicall(bytes[])`, `positionInfo`, `getPositionLiquidity`, `permit(…)` | ada | tidak ada | tidak ada |

Dokumentasi resmi Uniswap untuk Arc (chain id 5042) menyebut alamat yang **persis sama**:

> PoolManager `0x8366a39CC670B4001A1121B8F6A443A643e40951` · PositionManager
> `0x6049c9a0e26405C0985f9E3685C87d0aE917f82B` · Universal Router `0x4fcA4a51Ab4F23A7447b3284fBd7D73289A89Fb1`
> · Quoter `0x8Dc178eFB8111BB0973Dd9d722ebeFF267c98F94` · StateView `0xF3334192D15450CdD385c8B70e03f9A6bD9E673b`
> — <https://developers.uniswap.org/contracts/v4/deployments>

**Kesimpulan tegas: infrastruktur bersama.** `0x6049c9a0…` = PositionManager v4 singleton; `0x43d894e2…` =
kontrak router 20 KB (bukan wallet, bukan ERC-721); `0x8366a39c…` = PoolManager singleton.

### Kenapa "167/168 dari satu pengirim" itu artefak

`sender` (topics[2]) event `ModifyLiquidity` V4 adalah `msg.sender` **ke PoolManager**. Siapa pun yang memakai
antarmuka Uniswap normal akan tercatat lewat PositionManager. Jadi angka itu mengukur *arsitektur Uniswap v4*,
bukan identitas siapa pun.

Skala kesalahannya, dari sapuan penuh 24 jam (blok 21.158.575–21.331.375, 181.193 event `ModifyLiquidity`):

| | pool | porsi |
|---|---|---|
| pool unik 24 jam | 100.519 | 100 % |
| **`sender` = PositionManager (→ DIHITAMKAN gerbang lama)** | **97.843** | **97,3 %** |
| pool matang (umur > 60 mnt) | 94.039 | |
| **rug NYATA seluruh chain** (tarik ≥ 80 % setoran dalam 60 mnt) | **1.859** | **2,0 %** |

Gerbang lama menolak 97,3 % chain untuk menangkap populasi yang rug-nya 2,0 %.

---

## 2. Atribusi yang benar

Diterapkan pada **60 pool acak 24 jam** (LCG seed 20260918 atas 100.519 pool, urut id) + **30 pool sel audit**
`audit-arc-30.json`. Per pool: `eth_getTransactionReceipt` transaksi `ModifyLiquidity` pertama → `from`, `to`,
dan seluruh log (Transfer ERC-721 di PositionManager = pemilik NFT posisi; Initialize = token).

| kunci | 60 pool acak 24 j | 30 pool sel audit |
|---|---|---|
| `sender` log (**kunci lama**) | **1 nilai** untuk 58 pool | **1 nilai** untuk 30 pool |
| **pemilik LP = `tx.from`** | **52 alamat berbeda** | **28 alamat berbeda** |
| pemilik NFT posisi (Transfer ERC-721) | 55 alamat berbeda | 26 alamat berbeda |
| deployer token (`audit.deployerTx`) | — | 28 alamat berbeda |
| rute (`tx.to`) | 9 kontrak; 47/60 lewat `0xb021be53…` | 4 kontrak; 24/30 langsung ke PositionManager |

Dua fakta penentu pada sel audit: **pemilik LP = deployer token pada 30/30 pool** (dompet segar satu token per
dompet), dan **pemilik NFT = pemilik LP pada 24/30**. Irisan pemilik LP antara sel audit dan sampel acak 24 jam:
**nol**.

### Pendana — tidak ada dompet induk

Blok pendanaan pertama dicari dengan membagi dua rentang `eth_getBalance` (rentang 172.800 blok), lalu blok itu
diambil penuh untuk membaca pengirimnya. 14 dompet ditelusuri:

- 3 dompet **sudah bersaldo > 24 jam sebelum** peluncuran (bukan dompet segar).
- 11 dompet segar, didanai median **64 blok (±32 detik)** sebelum meluncurkan → **28 pendana berbeda**.
- Hanya **4 pendana muncul dua kali**, dan keempatnya **hot wallet**: nonce 1.512 / 1.341 / 1.453 / 1.277,
  tanpa bytecode. Itu profil bursa/dompet panas, bukan dompet induk sebuah operasi.

### Vonis

**Factory publik yang dipakai banyak orang.** Bukan satu operator, bukan beberapa.
90 pool → 80 pemilik LP berbeda, 81 pemilik NFT berbeda, 28 pendana berbeda tanpa induk bersama.

Yang **tetap** benar dari audit lama: template peluncuran itu nyata, dan sebagiannya beracun. Bytecode token
membedakan dengan tajam — tetapi sebagai **label risiko**, bukan identitas:

| template (hash bytecode) | pool sampel | matang | rug |
|---|---|---|---|
| `0x3684b7d8…` (dominan 24 jam) | 51 | 50 | **0 (0 %)** |
| `0xdad72031…` | 2 | 2 | 0 |
| `0xb37bb4c9…` (dominan sel audit, 149/168 token) | — | — | **93 %** menurut `audit-arc-30.md` |

Template sel audit tidak muncul sama sekali di sampel acak 24 jam. Jadi "sel sniper 93 % rug" adalah sifat
**satu template pada satu jendela**, bukan sifat Arc dan bukan sifat PositionManager.

---

## 3. Perbaikan gerbang

`src2/belajar/arcPeluncur.ts`, `src2/belajar/arcSwap.ts`, `src2/config.ts`, migrasi
`067_arc_atribusi_peluncur.sql`.

1. **Kunci peluncur = `induk|kodeHash`**, induk = `arc_pool.lp_owner` (`tx.from` ModifyLiquidity) → `pendana` →
   `deployer`. `pm_liq` dipertahankan sebagai kolom diagnostik dan **tidak pernah lagi** menjadi kunci.
2. **`INFRA_ARC`** — daftar keras 8 kontrak infrastruktur (PositionManager, PoolManager, Universal Router,
   Quoter, StateView, Permit2, `0x43d894e2…`, `0xb021be53…`). Alamat di sini tidak pernah menjadi kunci, tidak
   pernah menghasilkan baris peluncur, dan **diabaikan kalau seseorang menuliskannya lagi di daftar hitam**.
3. **Daftar hitam config dikosongkan** (`hitam: []`), dan kini menerima tiga bentuk: `0xinduk…`,
   `0xinduk…|0xkode…`, atau `*|0xkode…` (template, siapa pun pemiliknya).
4. **Dua lapis vonis.** Karena hampir setiap pemilik LP hanya punya 1–3 pool (60 pool → 50 pemilik), lapis
   peluncur sendirian nyaris selalu "belum". Maka baris **TEMPLATE** (`*|kodeHash`) dihitung terpisah dengan
   penyebut sendiri `templateMinPool = 30` (vs `hitamMinPool = 10` untuk identitas). Template hanya boleh
   **memperburuk** vonis, tidak pernah memutihkan pemilik LP yang rekam rug-nya sendiri sudah buruk.
5. **Pool tanpa atribusi = "belum", bukan "hitam".** Gerbang yang tidak tahu harus diam.
6. **Kartu Arc menampilkan kunci peluncur yang benar**: `Peluncur LP 0x1234…abcd · kode 3684b7d8: ✅ putih (…)`.
   Diuji sebagai syarat wajib di `uji-arc-peluncur.ts` §2 (baris harus memuat pemilik LP dan **tidak boleh**
   memuat position manager).
7. **Kolektor** `arcSwap.ts`: `isiLpOwner()` = 1 × `eth_getTransactionByHash` per pool sekali seumur hidup
   (`maksLpOwnerPerTick = 6` ≈ 0,1 req/dtk). `isiPendana()` = bagi-dua `eth_getBalance` (±19 panggilan/dompet),
   **baku MATI** (`maksPendanaPerTick = 0`) karena §2 membuktikan pendana tidak mengelompokkan peluncur Arc;
   kolomnya ada dan job bisa dinyalakan bila ada dugaan konkret.

### Retro — berapa yang berubah

| | pool 24 jam | porsi |
|---|---|---|
| **sebelum**: hitam karena `pm_liq` = PositionManager | **97.843** | 97,3 % |
| **sesudah**: batas ATAS pool yang masih bisa hitam (semua pool yang benar-benar rug) | **≤ 1.859** | ≤ 2,0 % |
| **berubah dari hitam → tidak hitam** | **≥ 95.984** | **≥ 98,1 % dari yang tadinya hitam** |

Batas atas itu longgar dengan sengaja: ia mengandaikan setiap pool yang rug kebetulan berada di klaster yang
penyebutnya sudah cukup untuk memvonis. Pada sampel 60 pool acak, klaster pemilik LP terbesar hanya 3 pool
(jauh di bawah `hitamMinPool` 10) dan template dominan 51 pool dengan rug 0 % → **0 pool sampel yang hitam**.
Praktisnya gerbang berhenti memblokir chain dan hanya menyala kalau sebuah template benar-benar beracun
seperti `0xb37bb4c9…`.

---

## 4. Yang TIDAK diklaim

- Rug diukur dari **delta likuiditas** event ModifyLiquidity (≥ 80 % ditarik dalam 60 menit), bukan dolar
  mutlak. Rasio cukup untuk pertanyaan "apakah setoran awal ditarik kembali"; angka dolarnya perkiraan.
- 60 + 30 pool adalah **diagnosis atribusi**, bukan penaksir populasi. Angka populasi (100.519 / 97.843 /
  94.039 / 1.859) dihitung atas **seluruh** 24 jam, dan itulah yang menopang vonis gerbang.
- Rug-rate per template chain-wide **belum** diukur: bytecode hanya diambil untuk 55 token sampel. Job
  `arc-peluncur` akan mengumpulkannya sendiri; sampai penyebutnya ≥ 30, tidak ada template yang bisa memvonis.
- "Factory publik dipakai banyak orang" **tidak** berarti pool-nya aman. Ia berarti *identitas* tidak bisa
  disimpulkan dari infrastruktur, dan label risiko harus dibangun dari perilaku yang terukur per klaster.
- `0xb37bb4c9…` rug 93 % berasal dari sel audit lama (`audit-arc-30.md`), bukan dari pengukuran baru di sini.
  Karena itu ia **tidak** dimasukkan ke daftar hitam config; biarkan job mengumpulkan penyebutnya sendiri.

## Sumber

- <https://developers.uniswap.org/contracts/v4/deployments> — alamat resmi Uniswap v4 Arc (5042)
- <https://developers.uniswap.org/docs/protocols/v4/concepts/poolmanager> — PoolManager v4 singleton (rujukan Astra)
- `docs/riset/audit-arc-30.md`, `docs/riset/audit-arc-30.json`, `docs/riset/hasil-rr.md`
- `astra/jawaban/20260917-1745-banting-setir.md` §5
