---
name: mode-hanya-data
description: 23 Sep 2026 pemilik menghentikan SEMUA varian paper dan live; bot hanya merekam data call per address (config hanyaData.aktif)
metadata:
  type: project
---

23 Sep 2026 ±03:25 WIB, perintah pemilik: "hapus saja semua paper varian ini. hentikan semua… yang kita perlukan nanti adalah data signal call siapa yang profit per address. bukan per varian" dan "jalur live… hentikan. saya tidak sedang trading live".
Dipasang commit ccd840f: config `hanyaData {aktif, jobIzin, varianIzin}` — scheduler hanya mendaftarkan 13 job perekam (badi-resolusi, refresh-panas, refresh-watch, kol-fomo-*, fomo-wallet-temu, rhtrenches, pantau-channel, label-sinyal, pembaca-alpha, pantau-db, bersih-bersih, laporan-harian); `bukaPosisi` menolak semua varian. Server: gmgnTrade.aktif=false, badiPlan.live=false. Sesudahnya CPU bot ±2 %, RAM ±200 MB, lag hilang; kol_alert/dm_pantau/fomo_wallet_tx/rh_tape/token_snapshots tetap terisi. Riwayat posisi di DB TIDAK dihapus (bahan profit per address). Kode varian belum dihapus (menunggu cara baru).

**Why:** pemilik menilai varian tidak menghasilkan profit dan membebani server; arah baru = penilaian profit per address/caller.
**How to apply:** jangan menyalakan job/varian/live apa pun tanpa perintah pemilik; memori lama [[fwk-beku]], [[badi-plan-live]], [[live-gmgn]], [[uji-varian-berjalan]] kini hanya sejarah. Cara baru: papan skor per address (lihat docs/PETA-SISTEM-20260923.md).
