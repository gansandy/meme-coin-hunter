# 🐾 Meme Coin Hunter — Panduan Lengkap

Bot pemburu meme coin: screening otomatis di **Solana, BNB Chain, dan Base**, cek risiko (honeypot/rug/holder), analisa support, lalu buat rencana beli bertahap. Semua notifikasi & kontrol lewat **Telegram**, pantauan lengkap lewat **dashboard** di browser.

> ⚠️ **Mode sekarang: SIMULASI (paper trading).** Semua uang virtual. Tidak ada uang asli yang dipakai. Jangan pindah ke uang asli sebelum hasil simulasi terbukti bagus minimal beberapa minggu.

---

## Cara mulai (sekali saja)

1. Buka folder `scripts`, klik dua kali **`setup.bat`**
   - Ikuti petunjuk membuat bot Telegram lewat @BotFather (gratis, 1 menit)
   - Tempel token, lalu kirim pesan ke bot Anda — chat ID terdeteksi otomatis
2. Klik dua kali **`start.bat`** — bot mulai jalan
   - Anda akan terima pesan "Bot aktif ✅" di Telegram
   - Dashboard: buka browser ke **http://127.0.0.1:8787**
3. (Opsional) Supaya bot otomatis jalan tiap nyalakan laptop:
   - Klik kanan PowerShell → Run as Administrator, lalu:
     `powershell -ExecutionPolicy Bypass -File "scripts\install-autostart.ps1"`

**PENTING — setelan Windows:** Settings → System → Power → ubah "Sleep" ke **Never** saat dicolok listrik. Kalau laptop tidur, bot ikut tidur.

---

## Perintah Telegram

| Perintah | Fungsi |
|---|---|
| `/mulai` | Daftar perintah |
| `/status` | Kas, brankas, ekuitas, progresi modal |
| `/posisi` | Posisi terbuka + tombol Jual 50% / Jual Semua |
| `/sinyal` | Daftar sinyal terakhir |
| `/mode_auto` | Bot eksekusi sendiri tanpa tanya |
| `/mode_semi` | Bot tanya dulu (tombol ✅ Setuju / ❌ Tolak) |
| `/jeda` `/lanjut` | Pause / lanjutkan screening (posisi tetap dipantau) |
| `/laporan` | Laporan hari ini |
| `/backtest` | Uji strategi pada candle 3 hari terakhir (±1–3 menit) |
| `/stop_darurat` | Batalkan semua order pending, opsi jual semua |

## Cara membaca sinyal

Setiap sinyal berisi **checklist** sesuai panduan screening Anda:
likuiditas sehat → volume sehat → MCAP di area favorit → keamanan kontrak → holder berkualitas → holder bertambah → struktur chart → floor teruji → tekanan beli → narasi.

Lalu **rencana posisi** contoh:
- Beli sekarang: $20 (20%)
- Beli di S1: $40 kalau harga turun ke support 1
- Beli di S2: $40 kalau turun lagi ke support 2
- SL -35% dari rata-rata (dihitung ulang tiap rung terisi) / jebol support
- TP +60% jual 50%, TP +150% jual 50%

Rung support yang tidak tersentuh dalam 24 jam otomatis batal — uangnya aman di kas.

## Sistem progresi modal ("ala Genting")

- Menang → bid berikutnya dilipat (contoh $100 → $200 → $400)
- Menang beruntun sampai langkah maksimal → **profit dikunci ke Brankas**, bid balik ke $100
- Kalah → bid langsung balik ke $100 (TIDAK ada gandakan-saat-kalah / martingale)
- Atur di dashboard → Setelan → `progresiModal`

> Catatan jujur: sistem ini mengatur ritme modal & mengunci profit. Dia TIDAK menambah peluang menang per trade — keunggulan tetap datang dari kualitas screening.

## Setelan penting (dashboard → Setelan)

| Kunci | Arti | Default |
|---|---|---|
| `umum.modeEksekusi` | `SEMI_AUTO` (tanya dulu) / `AUTO` | SEMI_AUTO |
| `screener.skorMinimum` | Skor minimal jadi sinyal | 65 |
| `screener.likuiditasMinUsd` | Likuiditas minimum | 20000 |
| `strategi.ladder` | Porsi & tahap beli | 20/40/40 |
| `strategi.offsetSupportLevel` | "Support biasanya ditembus 1 level" → order dipasang N level lebih dalam | 1 |
| `strategi.antiKejarNaikPct` | Harga sudah naik > X% dari base → porsi market dialihkan ke support (tidak ape di pucuk) | 40 |
| `strategi.undercutSupportPct` | Order dipasang X% di bawah level support (wick sering menembus) | 2 |
| `strategi.stopLossPct` | Stop loss % | 35 |
| `strategi.takeProfit` | Target jual bertahap | +60%/+150% |
| `progresiModal.modalDasarUsd` | Bid dasar | 100 |
| `risiko.*` | Ambang keamanan (honeypot, holder, dll) | — |

## Simulasi ini jujur

- Slippage + price impact + fee DEX + estimasi fee GMGN + gas dihitung semua
- Kalau token kena **rug** (likuiditas ditarik), kerugian dicatat di harga hancur — bot TIDAK pura-pura berhasil keluar di stop-loss
- Statistik di tab Riwayat menghitung SEMUA posisi termasuk rug

Hasil uang asli biasanya tetap lebih buruk dari simulasi (MEV, transaksi gagal, antrean jaringan). Anggap hasil simulasi sebagai **batas atas**, bukan janji.

## Pindah ke VPS (jalan 24 jam tanpa laptop menyala)

1. Sewa VPS **region Amerika Serikat** (penting: RPC Robinhood Chain hanya bisa diakses dari IP AS). Spesifikasi cukup: 1 vCPU, 1–2 GB RAM, Ubuntu 22.04.
2. Salin folder proyek ke VPS (lewat `git clone` atau `scp`), lalu jalankan:
   ```
   bash scripts/deploy-vps.sh
   ```
   Script ini memasang Node.js, dependensi, zona waktu Jakarta, dan **layanan systemd** — bot jalan 24/7, otomatis restart kalau crash, dan hidup lagi setiap VPS reboot.
3. Salin `config/config.json` dari laptop ke VPS (berisi semua API key & setelan Anda).
4. Akses dashboard dari laptop lewat terowongan SSH (dashboard TIDAK diekspos ke internet — ini disengaja demi keamanan):
   ```
   ssh -N -L 8787:127.0.0.1:8787 user@IP_VPS
   ```
   lalu buka `http://127.0.0.1:8787` di browser laptop.

Perintah perawatan di VPS: `sudo systemctl status memecoinhunter` (cek), `sudo journalctl -u memecoinhunter -f` (log langsung), `sudo systemctl restart memecoinhunter`.

## Setelan khusus per chain

Tiap chain bisa punya ambang berbeda lewat `screener.perChain`. Contoh yang sudah aktif untuk Robinhood Chain:

| Syarat | Nilai | Alasan |
|---|---|---|
| `likuiditasMinUsd` | $5.000 | Chain baru, likuiditas wajar lebih kecil dari Solana |
| `volume24JamMinUsd` | $25.000 | Aktivitas harian harus nyata |
| `feePoolMinUsd` | $250 | Fee pool = bukti transaksi sungguhan, sulit dipalsukan |
| `wajibAuditLolos` | true | Audit kontrak harus lengkap, bukan "data terbatas" |

Chain lain (Solana/BNB/Base) tetap memakai setelan global. Tambahkan blok baru di `perChain` kalau mau membedakan chain lain.

## Kalau ada masalah

- Bot tidak kirim pesan → cek `start.bat` masih jalan; cek internet
- "Telegram BELUM dikonfigurasi" → jalankan `setup.bat` lagi
- Error terus-menerus → kirim file log di `data\logs\` ke Claude untuk dianalisa
- Data GMGN kadang diblokir — bot otomatis lanjut pakai Birdeye (kalau key diisi) atau GoPlus (sinyal tetap jalan, ditandai "data terbatas")

## Sangat disarankan: isi API key Birdeye (gratis, 5 menit)

Data holder ala Fomo (nominal per holder, deteksi wallet farming) jadi jauh lebih stabil:
1. Buka https://bds.birdeye.so → daftar akun gratis (paket Standard)
2. Salin API key dari dashboard-nya
3. Buka dashboard bot → Setelan → isi `"birdeyeApiKey": "KEY_ANDA"` → Simpan

Catatan: avg-entry & PnL per holder (persis tampilan Fomo) hanya tersedia saat GMGN bisa diakses — Birdeye memberi daftar holder + nominal, cukup untuk cek conviction & farming.

## Batasan yang perlu Anda tahu

- **Sinyal X/Twitter** belum ada (tidak ada API gratis yang stabil) — digantikan tren DexScreener boost + GeckoTerminal trending + berita RSS
- **Data entry/PnL per holder** (ala Fomo) diambil dari GMGN bila bisa; kalau tidak, bot menilai dari distribusi & jumlah holder
- Trading **uang asli belum aktif** (Fase 3): butuh apply API GMGN + hasil simulasi bagus dulu
