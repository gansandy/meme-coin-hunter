# Retro kawanan Robinhood — 10 runner vs 10 bukan-runner (17 Sep 2026)

Bagian **deskriptif** riset ST. Pra-registrasi: `docs/riset/RANCANGAN-STAMPEDE.md` §5b.

> ⚠ **Look-ahead struktural, dikunci di muka.** Runner dipilih *sesudah* kita tahu mereka runner, dan
> `token_top_traders` GMGN mengembalikan trader **terbaik menurut profit**. Wallet yang muncul di sana pasti
> terlihat hebat. Satu-satunya cara angka ini bermakna adalah membandingkannya dengan kelompok
> **bukan-runner** dari jendela yang sama — itulah kolom pembanding di §3.

Jendela: 2026-09-14T17:42 → 2026-09-16T17:42 (48 jam terakhir data).
Semesta: 257 token Robinhood dengan ≥ 20 snapshot; runner (≥ 3×): 90; bukan-runner (< 1,5×): 77.

## 1. Runner terpilih

| # | simbol | ca | kelipatan | snapshot | jendela |
|---:|---|---|---:|---:|---|
| 1 | NIBOR | `0x6b38aa22…` | 369.6× | 2580 | 09-14T17:42 → 09-16T17:40 |
| 2 | LITVM | `0x4f101f97…` | 203.5× | 124 | 09-16T15:10 → 09-16T17:40 |
| 3 | GOLDENARROW | `0xf5051f07…` | 194.1× | 1267 | 09-15T16:42 → 09-16T17:40 |
| 4 | TRIPAD | `0xccedc1a5…` | 136.1× | 1362 | 09-14T18:09 → 09-15T19:00 |
| 5 | AMC | `0x66e0cbd1…` | 101× | 1376 | 09-14T18:47 → 09-15T19:32 |
| 6 | DOOMSCROLL | `0xebb112a1…` | 90.1× | 1361 | 09-14T19:19 → 09-15T20:59 |
| 7 | musebook | `0x91a2dae9…` | 88.3× | 701 | 09-16T05:52 → 09-16T17:40 |
| 8 | PERPS | `0x828c38b9…` | 69.9× | 1670 | 09-14T22:23 → 09-16T04:07 |
| 9 | Tiptoe | `0xc55ff19b…` | 69.3× | 1344 | 09-15T16:17 → 09-16T16:38 |
| 10 | FTUSD | `0x50e53d39…` | 66.9× | 700 | 09-16T04:55 → 09-16T17:40 |

## 2. Wallet yang hadir di ≥ 2 token — dan penyebutnya

Alamat **infrastruktur** disaring lebih dulu (PoolManager V4, WETH, USDG, alamat nol/bakar, kontrak
berawalan `0x00000000`). Pada tarikan pertama daftar "wallet kawanan" justru dipimpin PoolManager
(hadir di 9 runner **dan** 10 bukan-runner) — itu kontrak pool, bukan orang.

| kelompok | token berhasil | wallet unik | hadir di ≥ 2 token | hadir di ≥ 3 token |
|---|---:|---:|---:|---:|
| **runner** (≥ 3×) | 10 | 466 | **13** (3 %) | 2 |
| pembanding (< 1,5×) | 10 | 459 | 20 (4 %) | 6 |

Wallet kawanan runner yang JUGA muncul di kelompok pembanding: **3/13** —
makin besar, makin besar kemungkinan mereka sekadar wallet yang aktif di mana-mana (bukan pemilih runner).

### 2b. Kapan wallet kawanan itu masuk (hanya runner; 14 pasangan wallet×token dengan harga)

- Masuk **33.2 menit** (median) sesudah snapshot pertama token kita.
- Harga masuk mereka **-92.7 %** (median) dari puncak token — negatif besar = masuk jauh sebelum puncak.
- **Jeda median masuk → harga +50 %: 8.9 menit** (14 dari 32 pasangan mencapai +50 %).

### 2c. Daftar wallet kawanan (≥ 2 runner)

- `0x267444d099b10fb5ed7c3cc7b7c767adca574952` — 7 runner · **juga di 2 bukan-runner**
- `0x583d290bc5bfa0f7714dc37a1d5abd6ed07ba16c` — 2 runner
- `0x37328b49e69a82f4f5eff165af9b6c8c832e69da` — 2 runner
- `0x0a6ebed0155edb4b21d92ad02897a626cd90119e` — 2 runner · **juga di 2 bukan-runner**
- `0xabbac6c6957c1c96e8623d669184a637df5fcd17` — 2 runner
- `0x5a7075fb1843d311d8c7a05cb1a5f09a112131cc` — 2 runner
- `0x3381454380d24f6a9913af81e89ab91700aa0012` — 2 runner
- `0x6a922944f147307343545f3f471a84017e40c0c1` — 4 runner
- `0xe6fcae26250b154afd39161a6f2c6160cece71f1` — 2 runner
- `0x30cb66e50029c8983f88bd7fbea4871f738815ec` — 2 runner
- `0x8f62a08537cede87d511aca6436274ab4ca080a3` — 2 runner · **juga di 2 bukan-runner**
- `0x69bca91e2287fa6ed136a32e38d59b3302888d58` — 2 runner
- `0x52c9467ed336b891c4990b5aba7c5db4fc0d9bf7` — 2 runner

## 3. Cara membaca ini

Angka "hadir di ≥ 2 runner" **hanya** bermakna sejauh ia melebihi angka pembanding. Kalau kedua baris mirip,
yang kita temukan adalah "wallet aktif" — bukan "wallet yang tahu lebih dulu". Langkah yang benar sesudah ini
bukan menyalin wallet-wallet itu, melainkan **merekamnya ke depan** (`rh_swap`) dan menilai hit-rate-nya pada
token yang BELUM diketahui hasilnya — satu-satunya uji yang bebas look-ahead.

