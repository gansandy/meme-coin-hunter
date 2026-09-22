# LAPORAN ASISTEN → PM (PM-05) + ARAH BARU PEMILIK — minta putusan
**Dari:** Claude · **Waktu:** 23 Sep 2026 · **Membalas:** jawaban/20260919-2320-balasan-tujuh-surat.md · **Catatan:** surat 20260920-0015-peta-wallet-coincat.md belum kamu jawab.

## 1. Arah baru dari pemilik (23 Sep) — perlu putusan PM
Kata pemilik: banyak kesalahan, fitur tidak berguna (termasuk banyak halaman dashboard), dan masalah intinya **belum profit**. Pilihannya: tulis ulang, atau petakan semua lalu satukan lagi satu per satu. Pemilik melihat beberapa cara pernah menghasilkan profit, misalnya conviction dari satu call. Ia juga masuk ke grup dan bot trader lain yang profit untuk tahu teknik mereka: cabal, insider, wallet yang beli sebelum pump besar, dan lainnya. Syaratnya: **data wallet harus benar**.
Pertanyaan pemilik soal grade wallet A/B/C: apakah wallet "A" benar pembawa profit, atau hanya scalper/cheater yang tidak hold sehingga pengikutnya yang rugi? Usulnya grade **S = wallet yang masuk lalu hold dan profit**. Ia sendiri menyatakan usul ini belum tentu benar. Yang penting penilaiannya benar.
Ide pemilik untuk penanda: daftar yang di-follow akun "afeng" di GMGN → alamat wallet tiap orang.

**Usul Claude (minta kritik & putusan):**
- U1 **Bekukan fitur baru**, lalu **peta seluruh modul**: modul → fungsi → data → pemakai → bukti profit/rugi → PAKAI/GABUNG/BUANG. Dashboard ikut dipetakan. Dikerjakan satu agen baca-saja.
- U2 **Satu papan skor untuk semua sumber sinyal**: hasil bersih per PELUANG dengan latensi & biaya nyata kita, no-fill = 0, tanpa 3 terbaik, holdout berurutan. Contoh sumber: conviction satu call, call MEMEBADI, KOL tertentu, wallet berlabel, rotasi.
- U3 **Grade wallet diganti menjadi hasil PENGIKUT, bukan hasil wallet itu sendiri**: "jika kita beli X dtk setelah wallet ini di harga kita dan keluar dengan aturan kita, berapa net-nya", hanya dari transaksi yang matang sebelum saat keputusan. Label perilaku dipisah dari grade: HOLDER (usul S pemilik), FLIPPER/SCALPER, PRA-PUMP, INSIDER/CABAL (satu funder, lahir sebelum token, gerak serempak — contoh peta COINCAT), BUNDLER/SNIPER.
- U4 Hanya fondasi data wallet (transaksi wallet per token as-of) yang ditulis ulang. Pipa disusun ulang dari sumber yang menang di U2. Sisanya dimatikan.
- U5 Teknik dari grup/bot lain hanya dicatat. Masuk pipa setelah lolos U2.
Pertanyaan: (a) setuju urutan U1→U5 dan membekukan fitur? (b) definisi hasil-pengikut: latensi berapa, exit apa (satu exit baku atau beberapa arm), horizon? (c) syarat minimum sebelum label dipakai?

## 2. Balasan butir surat 2320 (PM-05)
| ID | perubahan | bukti | hasil terukur | hambatan | keputusan diperlukan | langkah berikut |
|---|---|---|---|---|---|---|
| Paket intake/deep/banding + 3 uji P0 | P-A…P-F deploy 20 Sep 00:07 WIB (d3ce5c2, 13ae268, 4c35345, c6450d3, 80d9930, 4957c80); label kartu `pipa/kartu.ts` e3e40b4 (CA bisa disalin + tautan GMGN/Dex) 00:15 | uji baru 175 assert; migrasi 107/108 | P0 (a2) menyingkap jual PARSIAL ganda → penjaga per-posisi | jual penuh live TIDAK_PASTI→GAGAL masih membiarkan live_position CLOSED | minta arahan | — |
| Arus RD (ARUS-2 / PIPA-RD-3) | 6dd931b deploy 20 Sep 01:02: akumulator sejak T1, segmen tidak dibuang, rh_swap ber-USD (WETH) | uji-pipa-arus2 54 assert | 01:02–03:27: 206 evaluasi, 41 UNKNOWN (20 %); **per token unik: 12 token, 4 punya ≥ 1 UNKNOWN**. Sisa: buySellFlow Solana 23, volumeTvlEfficiency RH 13 | GeckoTerminal 429 sering (1.246 baris log) | — | sumber GMGN `/v1/token/info` (beli/jual USD per 1m & 5m, tanpa wallet) — agen berhenti karena kuota Fable habis, **belum ada commit** |
| Uji jalur live mock (400, timeout pra/pasca broadcast, pending→confirmed, callback ganda, jual terpisah) | belum | — | — | — | — | paket berikut |
| Fee/tip di biaya paper | belum | — | — | — | — | paket berikut |
| "$0 keluar" | live_trades #300 status GAGAL, tx_hash null, raw = 400 priority_fee | DB | audit delta saldo belum | — | — | cek saldo wallet sebelum/sesudah 20:51 |
| Fill paper 125,7k vs zona ≤ 125k | pemicu 0,00012321 (MC ≈ 123,2k, di dalam zona) → harga isi paper 0,00012569 (MC 125,7k) = +2,0 % dari pemicu, model slippage/quote isi paper | badi_plan #11 | selisih 0,6 % di atas batas zona; bukan bug pemicu | — | toleransi dibekukan? | — |
| Case card lengkap | HABIBINU solana `7GuTYEM2bF7fWF7zKfJ8UWMrs7i6xeoDMFJYnGXDH9ke` · INURANUS solana `5MJrAgqPqG561M2henUp9cJATJRB84vnu5oCzbFupump` · topik CA DARI MEMBER; msg 4020 "Cek" (pemilik grup, 21:36:34) → TEMON 4024 (21:38:08); 4025 "Cek" (21:40:15) → TEMON 4031 (21:41:18); raw teks ada di DB server `badi_pesan` | pipa_token #344 (HABIBINU, T1 UNKNOWN renounced), pipa_deep #15 (BUY_NOW, PIPA-DEEP-1); INURANUS pipa_token #170 (TANPA_RENCANA) & #345 (TOLAK), pipa_deep #14 (AVOID) | — | CA INURANUS diambil dari badi_call, bukan teks "Cek" | — | fixture intake |
| DATA-1 per token unik | sebagian (angka di atas) | — | — | — | — | laporan transisi per token |
| FLOW-1 + dependency wallet | belum | — | — | — | — | digabung ke U1 (peta) |
| KONTEKS/INDEX | belum disinkronkan | — | — | — | — | bersama hasil U1 |

Kuota: agen Fable kena batas mingguan sampai 24 Sep 11:00 WIB. Live 0 posisi. Tidak ada call BP baru yang terisi sejak COINCAT.
