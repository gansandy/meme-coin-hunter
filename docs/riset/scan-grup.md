# Grup scan (Rick + TokenScan) — apa yang benar-benar bekerja

Catatan uji NYATA, 18 Sep 2026 17:39 WIB. Kode: `src2/belajar/scanGrup.ts`, tabel `scan_bot` (migrasi 089),
uji `src2/alat/uji-scan-grup.ts`, pemasangan `scripts/pasang-scan-grup.cjs`.

## 1. Grupnya

| | |
|---|---|
| Judul persis | `Scan Group` |
| Chat id | `-1004408686881` (supergroup) |
| Anggota | 4: akun sesi pemilik (`SOLnBASE`), `tokenscan`, `rick`, `cuanlpbot` (GanAlpha) |

**Jebakan yang sudah memakan satu percobaan:** ada **DUA** dialog berjudul `Scan Group`. Yang kedua
(`-5517980127`) adalah sisa migrasi grup→supergrup dan berstatus `deactivated`. Resolusi berbasis judul saja
menemukan dua-duanya dan — sesuai pagar — mematikan fitur. `sesiPengguna.ts` kini membuang dialog
`deactivated`/`left` sebelum mencocokkan judul, dan `--id=-1004408686881` membuat resolusinya pasti.

## 2. Bentuk kiriman: CA polos CUKUP untuk KEDUANYA

Tangkapan layar info grup sempat menunjukkan Rick "has no access to messages" (mode privasi aktif → hanya
melihat perintah/mention). **Setelah pemilik mengundang ulang, Rick membalas CA POLOS.** Dua pesan CA polos
dikirim, keduanya dibalas Rick DAN TokenScan:

| CA | Rick | TokenScan |
|---|---|---|
| BONK (Solana) `DezXAZ8z…B263` | balas 2,7 dtk | balas 1,5 dtk |
| ARGUS (Arc/EVM) `0xece5ca8b…cb3c` | balas 1,9 dtk | balas 2,9 dtk |

Kesimpulan operasional: `scanGrup.formatPerBot` dibiarkan **kosong** → **satu kiriman melayani dua bot**
(kuota 150/hari jadi 150 token/hari, bukan 75). Isi `--format='rick=/x {ca}'` HANYA bila suatu saat Rick
berhenti membalas CA polos. `rencanaKirim()` juga membuang format duplikat, jadi dua format yang menghasilkan
teks sama tetap satu kiriman.

**Chain: Solana dan Arc/EVM dua-duanya didukung** oleh kedua bot — termasuk chain yang data kita paling tipis.

## 3. Bentuk balasan (yang sudah dikodekan di parser)

**TokenScan** — `MC`, `ATH: $X (−p% / durasi)`, `USD`, `LIQ`, `VOL`, `1H B/S`, `HLD`, `P` (pool), `DEV`
(alamat, bukan %), lalu blok `⚠️ Audit 🟧🟧` berisi `✅ DEX [PAID]`, `❌ LP Ratio [x%]`,
`❌ Top 10 Holders [x%]`, `⚠️ Bundled [x%]`, ditutup CA + `✨ First Call by <handle> @ <mcap>`.
Umur ditulis sebagai penanda `🌱1356d`, bukan label.

**Rick** — `Nama [FDV/perubahan] $SIMBOL`, `🌐 <chain> @ <launchpad>`, `USD`, `FDV: <sekarang> ⇨ <ATH> [umur ATH]`,
`Liq: X [xN] ⋅ 🔥` (🔥 = LP terbakar), `Vol … ⋅ Age: …`, `👥 TH: a⋅b⋅c⋅d⋅e [total%]`, `🤝 Total: <holder> ⋅ avg …`,
`🌱 Fresh 1D: x% ⋅ 7D: y%`.

Yang saling melengkapi: **bundle & top-10 & dex-paid dari TokenScan**, **fresh wallet & LP burn & ATH dari Rick**.
`gabungDataScan()` menyatukannya; jarak ATH yang TERUKUR (TokenScan) selalu mengalahkan yang kita hitung sendiri.

Jebakan parser yang sudah jadi regresi di uji: `Top 10 Holders [38.74%]` sempat terbaca sebagai "39 holder",
dan `Age: 3y` diikuti baris `1H:` sempat menambah 60 menit ke umur.

## 4. Yang TIDAK bisa diambil dari teks

Tautan sosial (TG / Web / 𝕏) pada kedua bot berupa **entitas `text_url`**, bukan URL di badan pesan — jadi
`sosial.*` akan null untuk kedua bot sampai entitas ikut disimpan. Tombol inline (Trojan/Axiom/Photon/…)
juga tidak pernah ditekan dan tidak dibaca sebagai data.

## 5. Status

Fitur **baku MATI**. Sebelum restart bot berikutnya jalankan di server:

```
node scripts/pasang-scan-grup.cjs --judul="Scan Group" --id=-1004408686881
```

Angka scan masuk kartu sebagai **LABEL** (ARC MIKRO, CEK CA, TESIS BARU, WATCHLIST TS, KAWANAN) dan kolom
`scan_*` di `observasi_ledger`. **Tidak ada satu pun gerbang yang memakainya** sampai ada bukti terukur —
sesuai aturan repo "fitur baru diukur dulu".
